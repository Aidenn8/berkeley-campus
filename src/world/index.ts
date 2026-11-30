/**
 * The world view: terrain + ground map, building shells with the facade shader, trees, street furniture,
 * water, the horizon set (San Francisco, the bridges) and Bay fog, plus every world collider.
 *
 *   const view = await buildWorld(engine, world, mats?)
 *
 * Call markReplaced(world) (src/landmarks/registry.ts) before this so landmark buildings are skipped, and
 * buildLandmarks(...) after it. All materials follow the engine's time of day and quality tier on their own.
 */
import * as THREE from 'three';
import type { GroundTile, Trees, World } from '../data/types';
import type { Engine, Quality } from '../engine/types';
import type { EngineInternals } from '../engine/engine';
import type { SharedMaterials } from '../landmarks/types';
import { createSharedMaterials } from '../landmarks/materials';
import { createSharedUniforms, litFraction } from './uniforms';
import { createTerrain } from './terrain';
import { createLampMap } from './lampLight';
import { createBuildings } from './buildings';
import { createTrees } from './trees';
import { createProps } from './props';
import { createWater } from './water';
import { createHorizon } from './horizon';
import { createSuburbs, type SuburbTree } from './suburbs';
import { bayFogAmount, createFogBank } from './fogbank';
import { pointsOutsideLandmarks, registerColliders, type ColliderCounts } from './colliders';
import { gridRect } from './heights';
import { WORLD_TIERS, type WorldTier } from './settings';
import { fillGrove, GROVE_PLACE_ID, pointInPolygon, polygonMask } from './grove';
import { createGrass } from './grass';
import { treeColliders } from './colliders';

export interface WorldStats {
  quality: Quality;
  terrainLevels: number[];
  /** Ground-map tiles currently drawn as one merged far mesh. */
  mergedTiles: number;
  treesClose: number;
  treesNear: number;
  treesFar: number;
  /** Blue gums added to fill the Eucalyptus Grove. */
  groveTrees: number;
  /** Grass tufts drawn round the camera. */
  grassTufts: number;
  buildingTriangles: number;
  suburbHouses: number;
  colliders: ColliderCounts;
}

export interface WorldView {
  group: THREE.Group;
  /** Number of colliders registered with engine.physics. */
  colliders: number;
  /** Height of the drawn ground (equals world.heightAt on the playable core). */
  heightAt(x: number, z: number): number;
  /**
   * Baked ground-map colour (sRGB, 0..1) at (x, z), or null outside the map or while the map is still being
   * decoded (decoding starts on the first call). For minimaps.
   */
  groundColorAt(x: number, z: number): [number, number, number] | null;
  /** The ground-map tiles (image URL + world bounds), e.g. to draw a map. */
  groundTiles: GroundTile[];
  /** Adds night light pools on the ground under extra lights (e.g. landmark lamps). */
  addLightPools(points: readonly { x: number; z: number; strength?: number; radius?: number }[]): void;
  /** Lamp head positions (world), e.g. for a lights-on intro. */
  lampHeads: THREE.Vector3[];
  stats(): WorldStats;
  dispose(): void;
}

/** The data trees plus generated ones (drawn only: colliders use world.trees). */
function withExtraTrees(t: Trees, extra: readonly SuburbTree[]): Trees {
  const n = t.count + extra.length;
  const out: Trees = {
    count: n, x: new Float32Array(n), z: new Float32Array(n), y: new Float32Array(n),
    height: new Float32Array(n), radius: new Float32Array(n), species: new Uint8Array(n),
  };
  out.x.set(t.x); out.z.set(t.z); out.y.set(t.y); out.height.set(t.height); out.radius.set(t.radius); out.species.set(t.species);
  extra.forEach((e, i) => {
    const k = t.count + i;
    out.x[k] = e.x; out.z[k] = e.z; out.y[k] = e.y; out.height[k] = e.h; out.radius[k] = e.r; out.species[k] = e.species;
  });
  return out;
}

function groundSampler(tiles: GroundTile[]) {
  let state: 'idle' | 'loading' | 'ready' = 'idle';
  const decoded: { tile: GroundTile; data: Uint8ClampedArray; w: number; h: number }[] = [];
  async function load() {
    state = 'loading';
    for (const tile of tiles) {
      try {
        const res = await fetch(tile.url);
        const bmp = await createImageBitmap(await res.blob());
        const c = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(bmp.width, bmp.height) : Object.assign(document.createElement('canvas'), { width: bmp.width, height: bmp.height });
        const ctx = c.getContext('2d') as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
        if (!ctx) continue;
        ctx.drawImage(bmp, 0, 0);
        decoded.push({ tile, data: ctx.getImageData(0, 0, bmp.width, bmp.height).data, w: bmp.width, h: bmp.height });
        bmp.close();
      } catch (err) { console.warn('ground sampler: tile failed', tile.url, err); }
    }
    state = 'ready';
  }
  return (x: number, z: number): [number, number, number] | null => {
    if (state === 'idle' && tiles.length && typeof createImageBitmap === 'function') void load();
    if (state !== 'ready') return null;
    for (const d of decoded) {
      const t = d.tile;
      if (x < t.x0 || x >= t.x1 || z < t.z0 || z >= t.z1) continue;
      const i = Math.min(d.w - 1, Math.floor(((x - t.x0) / (t.x1 - t.x0)) * d.w));
      const j = Math.min(d.h - 1, Math.floor(((z - t.z0) / (t.z1 - t.z0)) * d.h));
      const k = (j * d.w + i) * 4;
      return [d.data[k] / 255, d.data[k + 1] / 255, d.data[k + 2] / 255];
    }
    return null;
  };
}

export async function buildWorld(engine: Engine, world: World, mats?: SharedMaterials): Promise<WorldView> {
  const shared = createSharedUniforms(engine);
  const materials = mats ?? createSharedMaterials(engine);
  let quality: Quality = engine.quality;
  let tier: WorldTier = WORLD_TIERS[quality];

  const group = new THREE.Group();
  group.name = 'world';

  const core = gridRect(world.terrain);
  shared.uCoreRect.value.set(core.minX, core.minZ, core.maxX, core.maxZ);
  const terrain = await createTerrain(engine, world, shared, tier);
  group.add(terrain.group);

  // Street furniture, minus anything inside a landmark's footprint (the landmark models its own ground).
  // Read here, after markReplaced: the registry may have replaced world.points / world.trees.
  const points = pointsOutsideLandmarks(world);

  // Night light pools under the street lamps.
  let y0 = Infinity, y1 = -Infinity;
  for (const v of world.terrain.data) if (Number.isFinite(v)) { y0 = Math.min(y0, v); y1 = Math.max(y1, v); }
  if (!(y1 > y0)) { y0 = 0; y1 = 512; }
  const lampMap = createLampMap(terrain.coreRect, 1.25, terrain.heights.at, [y0 - 2, y1 + 2]);
  lampMap.add(points.lamps.map(([x, z]) => ({ x, z })));
  shared.uLampMap.value = lampMap.texture;
  shared.uLampRect.value.copy(lampMap.rect);
  shared.uLampRange.value.copy(lampMap.range);

  const buildings = createBuildings(world, shared, { rooftops: true });
  if (buildings.rooftops) buildings.rooftops.visible = tier.rooftops;
  group.add(buildings.group);

  // Generated suburbs around the core (houses + trees), so the city continues past the data.
  const suburbs = createSuburbs(terrain.heights.at, terrain.coreRect, core, 1300, buildings.material, world.paths as { width: number; points: [number, number][] }[]);
  suburbs.group.visible = tier.suburbs;
  group.add(suburbs.group);

  // Eucalyptus Grove: fill the closed canopy the lidar saw as one tree, and give it a woodland floor.
  const grovePlace = world.places.find((p) => p.id === GROVE_PLACE_ID && p.polygon && p.polygon.length >= 3);
  const grove = grovePlace ? fillGrove(world, grovePlace.polygon!) : [];
  if (grovePlace) {
    const m = polygonMask(grovePlace.polygon!, 0.5, 3);
    const tex = new THREE.DataTexture(m.data, m.w, m.h, THREE.RedFormat, THREE.UnsignedByteType);
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearFilter;
    tex.needsUpdate = true;
    tex.name = 'grove litter';
    shared.uLitterMap.value = tex;
    shared.uLitterRect.value.set(...m.rect);
  }

  const trees = createTrees(withExtraTrees(world.trees, [...suburbs.trees, ...grove]), shared, tier);
  group.add(trees.group);

  // Grass tufts on lawns near the camera (not on the grove's woodland floor).
  const gp = grovePlace?.polygon;
  const grass = createGrass(world.ground, shared, terrain.heights.at, gp ? (x, z) => pointInPolygon(x, z, gp) : undefined);
  group.add(grass.mesh);

  const props = createProps(world, shared, materials.granite, points);
  group.add(props.group);

  const water = createWater(world, shared, terrain.heights.at, gridRect(world.outer));
  group.add(water.group);

  const horizon = createHorizon(world, shared);
  group.add(horizon.group);

  const fog = createFogBank(shared);
  group.add(fog.mesh);

  // Colliders.
  const { handles, counts } = registerColliders(world, engine.physics, points);
  for (const c of treeColliders(grove)) handles.push(engine.physics.addCollider(c));
  for (const rm of buildings.roofMeshes) {
    rm.updateMatrixWorld(true);
    engine.physics.addWalkable(rm);
  }

  // First placement of every LOD for the current camera, so the first frame is complete.
  engine.camera.updateMatrixWorld(true);
  terrain.settle(engine.camera, tier);
  trees.update(engine.camera, tier, true);
  props.update(engine.camera, tier, engine.env.night, true);

  engine.scene.add(group);

  const applyTier = (q: Quality) => {
    quality = q;
    tier = WORLD_TIERS[q];
    terrain.setDetail(tier.detail);
    terrain.setAnisotropy(tier.anisotropy);
    trees.setShadows(tier.treeShadows);
    if (buildings.rooftops) buildings.rooftops.visible = tier.rooftops;
    suburbs.group.visible = tier.suburbs;
    trees.update(engine.camera, tier, true);
    props.update(engine.camera, tier, engine.env.night, true);
  };

  const off = engine.onUpdate(() => {
    if (engine.quality !== quality) applyTier(engine.quality);
    const hours = engine.env.hours;
    shared.uLitFrac.value = litFraction(hours);
    shared.uBayFog.value = bayFogAmount(hours);
    terrain.update(engine.camera, tier, 4);
    trees.update(engine.camera, tier);
    grass.update(engine.camera, tier.detail);
    props.update(engine.camera, tier, engine.env.night);
    // Point lights are sized in render pixels: adaptive resolution renders below the canvas's pixel ratio.
    horizon.update(engine.env.night, (engine as Engine & Partial<Pick<EngineInternals, 'pixelRatio'>>).pixelRatio ?? engine.renderer.getPixelRatio());
  });

  const sampleGround = groundSampler(world.ground);

  return {
    group,
    colliders: handles.length,
    heightAt: terrain.heights.at,
    groundColorAt: sampleGround,
    groundTiles: world.ground,
    addLightPools(points) { lampMap.add(points); },
    lampHeads: props.lampHeads,
    stats() {
      const ts = trees.stats();
      return {
        quality,
        terrainLevels: terrain.stats().levels,
        mergedTiles: terrain.stats().mergedTiles,
        treesClose: ts.close,
        treesNear: ts.near,
        treesFar: ts.far,
        groveTrees: grove.length,
        grassTufts: grass.count(),
        buildingTriangles: buildings.triangles,
        suburbHouses: suburbs.houses,
        colliders: counts,
      };
    },
    dispose() {
      off();
      for (const h of handles) engine.physics.removeCollider(h);
      engine.scene.remove(group);
      terrain.dispose();
      lampMap.dispose();
      if (shared.uLitterMap.value.name === 'grove litter') shared.uLitterMap.value.dispose();
      buildings.dispose();
      suburbs.dispose();
      trees.dispose();
      grass.dispose();
      props.dispose();
      water.dispose();
      horizon.dispose();
      fog.dispose();
    },
  };
}
