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
import { createBuildingDetail, type BuildingDetailStats } from './buildingDetail';
import { createTrees } from './trees';
import { createSites } from './sites';
import { createTerraces } from './terraces';
import { createProps, MAST_REACH } from './props';
import { createWater } from './water';
import { createHorizon } from './horizon';
import { createSuburbs, type SuburbTree } from './suburbs';
import { planHouses } from './houses';
import { bayFogAmount, createFogBank } from './fogbank';
import { pointsOutsideLandmarks, registerColliders, type ColliderCounts } from './colliders';
import { gridRect } from './heights';
import { DETAIL_TIERS, SHOP_TIERS, WORLD_TIERS, type WorldTier } from './settings';
import { createShopfronts, frontLines, type ShopfrontsStats } from './shopfronts';
import { fillGrove, GROVE_PLACE_ID, pointInPolygon, polygonMask } from './grove';
import { createGrass } from './grass';
import type { LandmarkCover } from './landmarkCover';
import { createPlants, solidAt, type PlantsView } from './plants';
import { LANDMARKS } from '../landmarks/registry';
import { createRoofFields } from './roofFields';
import { berkeleyToday, createCampusProps, type CampusPropsView } from './campusProps';
import { treeColliders } from './colliders';
import { uploadBatched } from './batched';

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
  /** Hedges, shrubs, flowers drawn and planned cells (src/world/plants.ts). */
  plants: ReturnType<PlantsView['stats']>;
  /** Bins, bikes, club tables, café sets, art (src/world/campusProps.ts). */
  campusProps: ReturnType<CampusPropsView['stats']>;
  buildingTriangles: number;
  /** Close-up building detail (src/world/buildingDetail.ts). */
  buildingDetail: BuildingDetailStats;
  /** Shop fronts on the commercial streets (src/world/shopfronts.ts). */
  shopfronts: ShopfrontsStats;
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
  /** Ground the landmarks pave (src/world/landmarkCover.ts): no grass tufts on it. Set once the landmarks exist. */
  setLandmarkCover(cover: LandmarkCover): void;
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
  // (a street mast lights a wider pool, out over the road)
  lampMap.add(points.lamps.map(([x, z, arm]) => (arm === undefined ? { x, z }
    : { x: x - Math.sin(arm) * MAST_REACH, z: z - Math.cos(arm) * MAST_REACH, radius: 14 })));
  shared.uLampMap.value = lampMap.texture;
  shared.uLampRect.value.copy(lampMap.rect);
  shared.uLampRange.value.copy(lampMap.range);

  // Shop fronts on the commercial streets: their walls lose the painted ground-floor windows and detail.
  const shopLines = world.shops ? frontLines(world.shops, world.buildings, terrain.heights.at) : [];
  // Residential houses and apartment blocks (houses.ts): styles, fitted roofs, porches. Re-clads the houses.
  const houses = planHouses(world, { shops: new Set(shopLines.map((l) => l.building)), heightAt: terrain.heights.at });
  // Maxwell and Underhill fields lie on garage roofs (takes the survey's roof units off them first).
  const roofFields = createRoofFields(world);
  if (roofFields) group.add(roofFields);
  const buildings = createBuildings(world, shared, { rooftops: true, shopFronts: shopLines, houses });
  if (buildings.rooftops) buildings.rooftops.visible = tier.rooftops;
  group.add(buildings.group);
  // Close-up building detail (window frames, sills, ledges, cornices, doors), built lazily round the camera.
  const detail = createBuildingDetail({ world, shared, heightAt: terrain.heights.at, seed: buildings.seed, wallColor: buildings.wallColor, shopFronts: shopLines, houses: houses.plans });
  group.add(detail.group);
  const shopfronts = createShopfronts({
    world, shared, heightAt: terrain.heights.at, wallColor: buildings.wallColor, lines: shopLines,
    addCollider: engine.physics.addCollider.bind(engine.physics), removeCollider: engine.physics.removeCollider.bind(engine.physics),
  });
  group.add(shopfronts.group);
  lampMap.add(shopfronts.lightPools());

  // Generated suburbs around the core (houses + trees), so the city continues past the data.
  const suburbs = createSuburbs(terrain.heights.at, terrain.coreRect, core, 1300, buildings.material, world.paths as { width: number; points: [number, number][] }[], world.traffic, world.buildings);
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

  // Grass tufts on lawns near the camera (not on the grove's woodland floor, nor on landmark paving the ground
  // map still calls lawn, e.g. Upper Sproul).
  const gp = grovePlace?.polygon;
  let cover: LandmarkCover | null = null;
  const grass = createGrass(world.ground, shared, terrain.heights.at,
    (x, z) => (gp ? pointInPolygon(x, z, gp) : false) || (cover ? cover.covered(x, z) : false) || suburbs.onStreet(x, z));
  group.add(grass.mesh);

  const props = createProps(world, shared, materials.granite, points);
  group.add(props.group);

  // Fences, containers and tower cranes of the building sites. Their colliders go in before plants and props plan.
  const sites = createSites(world.buildings, terrain.heights.at);
  group.add(sites.group);
  // Walls of the raised decks and their footbridges, likewise.
  const terraces = createTerraces(world.groundDetail?.terraces);
  group.add(terraces.group);
  const siteHandles = [...sites.colliders, ...terraces.colliders].map((c) => engine.physics.addCollider(c));

  // Plants (hedges, shrubs, flower beds, brush) and campus props (bins, bikes, club tables, café sets, art).
  // Both place themselves from the first update on, once the landmarks' colliders exist to keep clear of.
  const solid = solidAt(engine.physics, terrain.heights.at);
  const physicsOps = { addCollider: engine.physics.addCollider.bind(engine.physics), removeCollider: engine.physics.removeCollider.bind(engine.physics) };
  // Landmark camera views (title flyover, photo angles) stay clear of generated plants, start and end of each
  // slow push-in included.
  // Views near the ground also keep a widening wedge of ground ahead clear for 12 m: what stands there fills the
  // bottom of the frame (a dark shrub sat in the foreground of the Wheeler title shot).
  const viewSpots = LANDMARKS.flatMap((l) => l.views ?? []).flatMap((v) => {
    const spots = [
      { x: v.pos[0], z: v.pos[2], r: 6 },
      { x: v.pos[0] + (v.target[0] - v.pos[0]) * 0.08, z: v.pos[2] + (v.target[2] - v.pos[2]) * 0.08, r: 6 },
    ];
    const dx = v.target[0] - v.pos[0], dz = v.target[2] - v.pos[2], len = Math.hypot(dx, dz);
    if (len > 1 && v.pos[1] - terrain.heights.at(v.pos[0], v.pos[2]) < 8) {
      for (const [d, r] of [[4, 6], [8, 7], [12, 8]]) spots.push({ x: v.pos[0] + (dx / len) * d, z: v.pos[2] + (dz / len) * d, r });
    }
    return spots;
  });
  const keepClear = [
    ...points.bikeRacks.map((r) => ({ x: r.x, z: r.z, r: 1.7 })),
    ...(world.details?.trashCans ?? []).map(([x, z]) => ({ x, z, r: 0.6 })),
    ...viewSpots,
  ];
  const plants = createPlants({ buildings: world.buildings, paths: world.paths, trees: world.trees, details: world.details, entrances: world.traffic?.entrances, keepClear },
    world.ground, shared, tier, { heightAt: terrain.heights.at, blocked: solid, ...physicsOps });
  // Props keep out of the same camera views (a flyer column opened the Sather Gate title shot).
  const inViewSpot = (x: number, z: number, r: number) => viewSpots.some((v) => (x - v.x) ** 2 + (z - v.z) ** 2 < (v.r + r) ** 2);
  const campusProps = createCampusProps({ buildings: world.buildings, paths: world.paths, points, details: world.details, traffic: world.traffic },
    shared, { heightAt: terrain.heights.at, blocked: (x, z, r) => inViewSpot(x, z, r) || solid(x, z, r), ...physicsOps });
  group.add(plants.group, campusProps.group);

  const water = createWater(world, shared, terrain.heights.at, gridRect(world.outer));
  group.add(water.group);

  const horizon = createHorizon(world, shared);
  group.add(horizon.group);

  const fog = createFogBank(shared);
  group.add(fog.mesh);

  // Colliders.
  const { handles, counts } = registerColliders(world, engine.physics, points);
  handles.push(...siteHandles);
  for (const c of treeColliders(grove)) handles.push(engine.physics.addCollider(c));
  for (const c of houses.colliders) handles.push(engine.physics.addCollider(c));
  for (const rm of buildings.roofMeshes) {
    rm.updateMatrixWorld(true);
    engine.physics.addWalkable(rm);
  }

  // First placement of every LOD for the current camera, so the first frame is complete.
  engine.camera.updateMatrixWorld(true);
  terrain.settle(engine.camera, tier);
  trees.update(engine.camera, tier, true);
  props.update(engine.camera, tier, engine.env.night, true);
  sites.update(engine.camera);
  detail.update(engine.camera, DETAIL_TIERS[quality], true);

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
    sites.update(engine.camera);
    detail.update(engine.camera, DETAIL_TIERS[quality]);
    shopfronts.update(engine.camera, SHOP_TIERS[quality], hours, berkeleyToday().weekday, engine.env.night);
    // Props first: their colliders (bins, tables) are then there for the plants to keep clear of.
    const today = berkeleyToday();
    campusProps.update(engine.camera, tier, hours, today.weekday, today.day);
    // Its draw list goes up now, not in the middle of a pass.
    for (const o of campusProps.group.children) {
      if ((o as THREE.BatchedMesh).isBatchedMesh) uploadBatched(engine.renderer, o as THREE.BatchedMesh, engine.camera);
    }
    plants.update(engine.camera, tier);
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
    setLandmarkCover(c) {
      cover = c;
      grass.update(engine.camera, tier.detail, true);
    },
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
        plants: plants.stats(),
        campusProps: campusProps.stats(),
        buildingTriangles: buildings.triangles,
        buildingDetail: detail.stats(),
        shopfronts: shopfronts.stats(),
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
      if (roofFields) { roofFields.geometry.dispose(); for (const m of roofFields.material as THREE.Material[]) m.dispose(); }
      detail.dispose();
      shopfronts.dispose();
      suburbs.dispose();
      trees.dispose();
      grass.dispose();
      props.dispose();
      sites.dispose();
      terraces.dispose();
      plants.dispose();
      campusProps.dispose();
      water.dispose();
      horizon.dispose();
      fog.dispose();
    },
  };
}
