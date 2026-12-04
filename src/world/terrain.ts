/**
 * Terrain: the lidar core as tile-aligned chunks (four per ground-map tile) whose mesh step follows the
 * camera distance, and the outer ring (hills, the Bay floor, Marin, San Francisco) as one mesh with the core
 * cut out. The core's materials come from the baked surface tiles (groundShader.ts), far off from the baked colour
 * map; the outer ring is coloured procedurally (golden hills, oak woodland on north slopes, the city on the flats).
 */
import * as THREE from 'three';
import type { GroundTile, World } from '../data/types';
import type { Engine } from '../engine/types';
import { makeRenderHeights, gridHeight, gridRect, type Rect, type RenderHeights } from './heights';
import { chunkGeometry, quadChunkGeometry, ringGeometry } from './terrainGeometry';
import { distToBox, pickLod, TERRAIN_STEPS } from './lod';
import { HAZE_FOG_FRAGMENT, HAZE_GLSL, NOISE_GLSL, ROUGH_IBL_FRAGMENT } from './glsl';
import { noiseLatticeTexture, TEX_NOISE_SWAP_GLSL } from './noiseTex';
import { GROUND_EMISSIVE, GROUND_MAP, GROUND_NORMAL, GROUND_PARS } from './groundShader';
import type { WorldTier } from './settings';
import { loadSurface, surfaceAxes, surfacePalette, surfaceTexture } from './surface';
import { deckTops } from './terraces';
import type { SharedUniforms } from './uniforms';

interface Chunk {
  x0: number; z0: number; size: number;
  minY: number; maxY: number;
  mesh: THREE.Mesh;
  /** LOD state (drives hysteresis). */
  level: number;
  want: number;
  /** Finest level only: which quadrants get the 1 m step (bits 1, 2, 4, 8 as in quadChunkGeometry). */
  mask: number;
  /** Geometry key on the mesh / wanted (see geoKey). */
  shown: number;
  wantKey: number;
  geos: Map<number, THREE.BufferGeometry>;
}

/** All four quadrants at 1 m. */
const FULL = 15;
/** Geometry cache key: the level, or for the finest level 100 + the quadrant mask. */
const geoKey = (level: number, mask: number) => (level === 0 ? 100 + mask : level);

/** A ground-map tile: its four chunks, or one merged mesh when all four are far away (fewer draw calls). */
interface TileRec {
  x0: number; z0: number; size: number;
  chunks: Chunk[];
  mesh: THREE.Mesh;
  geos: Map<number, THREE.BufferGeometry>;
  merged: boolean;
}

/** Levels at or beyond this index can be drawn as one mesh per tile. */
const MERGE_LEVEL = 3;

/**
 * Opaque draw order of the ground: after everything standing on it (buildings, landmarks, trees, props, people,
 * street surfaces), so the depth test skips the ground shader wherever something covers it. Drawn first, the
 * ground shader ran under every wall and crown as well (the GPU's own hidden-surface removal didn't catch it):
 * 5-8 ms a frame at player height and from the hill. The Bay goes after the ground; the sky last of all.
 */
export const GROUND_RENDER_ORDER = 500_000;

export interface Terrain {
  group: THREE.Group;
  /** Heights of the drawn ground, raised decks included. */
  heights: RenderHeights;
  /** The rectangle covered by core chunks (the outer ring's hole). */
  coreRect: Rect;
  tiles: GroundTile[];
  update(camera: THREE.Camera, tier: WorldTier, budgetMs: number): void;
  /** Builds every chunk at the level the camera needs right now (no gradual streaming). */
  settle(camera: THREE.Camera, tier: WorldTier): void;
  setDetail(on: boolean): void;
  setAnisotropy(a: number): void;
  stats(): { chunks: number; levels: number[]; mergedTiles: number };
  dispose(): void;
}

// ------------------------------------------------------------------------------------------------
// Core chunks: material (shader in groundShader.ts).

const WPOS_VERTEX = /* glsl */ `
#include <project_vertex>
vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
`;

/** Textures of one tile: the colour map, and the surface data where the bake has it. */
interface TileMaps { color: THREE.Texture | null; surface: THREE.Texture | null }
/** What all tiles share. */
interface GroundShared { tint: THREE.Texture | null; tintRect: THREE.Vector4; palette: THREE.Vector3[]; axes: THREE.Vector2[] }

/** detail: all the grain of the materials, or (the low tier) only their edges, joints and colours. Without surface data the ground is the colour map. */
function groundMaterial(maps: TileMaps, tile: GroundTile, shared: SharedUniforms, g: GroundShared, detail: boolean): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.97, metalness: 0 });
  mat.name = 'ground';
  const surface = maps.surface !== null && g.tint !== null;
  const uniforms = {
    uGround: { value: maps.color ?? shared.whiteTex },
    uTile: { value: new THREE.Vector4(tile.x0, tile.z0, tile.x1 - tile.x0, tile.z1 - tile.z0) },
    uLampMap: shared.uLampMap,
    uLampRect: shared.uLampRect,
    uNight: shared.env.uNight,
    uLitter: shared.uLitterMap,
    uLitterRect: shared.uLitterRect,
    uNoiseLat: { value: noiseLatticeTexture() },
    ...(surface ? {
      uSurf: { value: maps.surface },
      uTint: { value: g.tint },
      uTintRect: { value: g.tintRect },
      uPal: { value: g.palette },
      uAxes: { value: g.axes },
    } : {}),
  };
  mat.defines = surface ? (detail ? { SURFACE: '' } : { SURFACE: '', LITE: '' }) : {};
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;')
      .replace('#include <project_vertex>', WPOS_VERTEX);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${GROUND_PARS}`)
      .replace('#include <map_fragment>', GROUND_MAP)
      .replace('#include <normal_fragment_maps>', GROUND_NORMAL)
      .replace('#include <emissivemap_fragment>', GROUND_EMISSIVE)
      // roughness 0.97: the sky reflection from the irradiance lookup (see ROUGH_IBL_FRAGMENT)
      .replace('#include <lights_fragment_maps>', ROUGH_IBL_FRAGMENT);
  };
  mat.customProgramCacheKey = () => `ground-v13|${surface ? (detail ? 2 : 1) : 0}`;
  return mat;
}

// ------------------------------------------------------------------------------------------------
// Outer ring shader: colour from height, slope, aspect and noise.

const OUTER_PARS = /* glsl */ `
uniform float uNightO;
varying vec3 vWPos;
varying vec3 vWNormal;
float gCity = 0.0;
float gGrid = 0.0;
${NOISE_GLSL}
${TEX_NOISE_SWAP_GLSL}
${HAZE_GLSL}
`;

const OUTER_MAP = /* glsl */ `
  {
    vec3 n = normalize(vWNormal);
    float h = vWPos.y;
    float slope = 1.0 - n.y;
    vec2 p = vWPos.xz;
    float big = wFbm3(p * 0.0011);
    float mid = wFbm3(p * 0.006);
    float fine = wNoise(p * 0.035);
    float speck = wNoise(p * 0.09);
    // Regions (world metres): San Francisco south of the Golden Gate strait, Marin + Angel Island north of it,
    // the East Bay the rest. The Berkeley Hills ridge runs ~2.6 km east of the campus.
    float sf = smoothstep(-10600.0, -11600.0, p.x) * smoothstep(6300.0, 7100.0, p.y);
    float marin = smoothstep(-12200.0, -13200.0, p.x) * smoothstep(6500.0, 5700.0, p.y);
    float beyond = smoothstep(2300.0, 3300.0, p.x) * (1.0 - smoothstep(6000.0, 7500.0, p.x) * smoothstep(230.0, 170.0, h));
    // Parks in San Francisco: Golden Gate Park and the Presidio.
    float ggp = smoothstep(-22300.0, -22000.0, p.x) * smoothstep(-17100.0, -17400.0, p.x) * smoothstep(10850.0, 11000.0, p.y) * smoothstep(11800.0, 11650.0, p.y);
    float presidio = smoothstep(-19700.0, -19300.0, p.x) * smoothstep(-16300.0, -16700.0, p.x) * smoothstep(6800.0, 7200.0, p.y) * smoothstep(9200.0, 8900.0, p.y);
    vec3 gold = vec3(0.50, 0.36, 0.14);
    vec3 grassG = vec3(0.24, 0.27, 0.10);
    vec3 oak = vec3(0.065, 0.095, 0.035);
    vec3 roofs = vec3(0.30, 0.28, 0.24);
    vec3 roofsSF = vec3(0.46, 0.44, 0.40);
    vec3 trees = vec3(0.07, 0.10, 0.04);
    vec3 mud = vec3(0.30, 0.28, 0.21);
    vec3 seabed = vec3(0.08, 0.11, 0.10);
    // Wild hills: golden grass, olive where damper, oak/bay woodland on north-facing slopes and in hollows.
    vec3 hill = mix(gold, grassG, smoothstep(0.45, 0.8, big) * 0.6);
    hill *= 0.88 + 0.24 * mid;
    float north = smoothstep(0.05, -0.35, n.z) * smoothstep(0.05, 0.18, slope);
    float wood = clamp(north * 0.95 + smoothstep(0.58, 0.82, mid + 0.25 * big) * 0.8, 0.0, 1.0);
    hill = mix(hill, oak * (0.8 + 0.4 * fine), wood * 0.85);
    // Street grid (East Bay grid runs roughly north-south).
    float gx = abs(fract(p.x / 115.0) - 0.5), gz = abs(fract(p.y / 95.0) - 0.5);
    float fw = max(fwidth(p.x / 115.0), fwidth(p.y / 95.0));
    float grid = (1.0 - smoothstep(0.0, 0.03 + fw, min(gx, gz))) * (1.0 - smoothstep(0.15, 0.4, fw));
    // Flats: roofs and streets with street trees.
    float house = wNoise(p * 0.11);
    vec3 flats = mix(roofs * (0.85 + 0.3 * speck), trees * (0.85 + 0.3 * mid), clamp(smoothstep(0.35, 0.75, house) * 0.7 + smoothstep(0.5, 0.8, fine) * 0.3, 0.0, 1.0));
    flats *= 0.88 + 0.24 * mid;
    flats = mix(flats, vec3(0.16, 0.16, 0.17), grid * 0.4);
    // Hill neighbourhoods: houses under a heavy tree canopy.
    vec3 wooded = mix(trees * (0.8 + 0.4 * mid), roofs * (0.9 + 0.2 * speck), smoothstep(0.62, 0.9, house) * 0.5);
    // San Francisco: pale stucco city, fewer trees.
    vec3 city = mix(roofsSF * (0.85 + 0.3 * speck), trees, smoothstep(0.62, 0.9, fine) * 0.4);
    city = mix(city, vec3(0.2, 0.2, 0.21), grid * 0.3);
    float eastBay = (1.0 - sf) * (1.0 - marin);
    float town = eastBay * (1.0 - beyond) * smoothstep(300.0, 240.0, h) * smoothstep(0.45, 0.3, slope);
    float hillTown = smoothstep(55.0, 110.0, h);
    vec3 col = hill;
    col = mix(col, mix(flats, wooded, hillTown), town * smoothstep(1.0, 3.0, h));
    float sfTown = sf * smoothstep(300.0, 240.0, h) * (1.0 - ggp) * (1.0 - presidio);
    col = mix(col, city, sfTown * smoothstep(1.0, 3.0, h));
    col = mix(col, mix(trees, grassG, 0.3) * (0.85 + 0.3 * fine), sf * max(ggp, presidio) * smoothstep(1.0, 3.0, h));
    col = mix(col, flats, marin * smoothstep(30.0, 15.0, h) * smoothstep(1.0, 3.0, h) * smoothstep(0.4, 0.6, big));
    gCity = clamp(town * (1.0 - 0.45 * hillTown) + sfTown + marin * smoothstep(30.0, 15.0, h) * 0.5, 0.0, 1.0) * smoothstep(1.0, 3.0, h);
    gGrid = grid;
    col = mix(col, mud, smoothstep(2.5, 0.6, h));
    col = mix(col, seabed, smoothstep(0.3, -1.2, h));
    diffuseColor.rgb *= col;
  }
`;

// City lights at night: street grid lines and scattered windows/lamps, averaged smoothly with distance so they
// glow rather than sparkle.
const OUTER_EMIT = /* glsl */ `
#include <emissivemap_fragment>
{
  vec2 cell = floor(vWPos.xz / 14.0);
  float fwc = fwidth(vWPos.x / 14.0);
  float far = smoothstep(0.25, 0.8, fwc);
  // Round lights at a random spot in each 14 m cell (no square pixels from the air).
  vec2 spot = (cell + 0.2 + 0.6 * wHash22(cell)) * 14.0;
  float dl = length(vWPos.xz - spot);
  float dots = step(0.55, wHash12(cell)) * (1.0 - smoothstep(0.6, 3.2, dl)) * (0.6 + wHash12(cell + 3.1));
  // Streets: only some blocks' edges are lit, unevenly, so the grid never reads as a waffle.
  vec2 block = floor(vWPos.xz / vec2(115.0, 95.0));
  float street = gGrid * step(0.45, wHash12(block * 1.7 + 11.0)) * (0.4 + 0.6 * wNoise(vWPos.xz * 0.02));
  float lights = mix(dots * 1.4 + street * 0.7, 0.09, far);
  vec3 sodium = vec3(1.0, 0.6, 0.28), led = vec3(0.95, 0.9, 0.85);
  vec3 lc = mix(sodium, led, step(0.65, wHash12(cell + 7.0)) * 0.6);
  totalEmissiveRadiance += lc * lights * gCity * uNightO * 0.5 * (0.6 + 0.8 * wNoise(vWPos.xz * 0.003));
}
`;

function outerMaterial(shared: SharedUniforms): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0 });
  mat.name = 'outer terrain';
  mat.onBeforeCompile = (s) => {
    s.uniforms.uNightO = shared.env.uNight;
    s.uniforms.uNoiseLat = { value: noiseLatticeTexture() };
    s.uniforms.uHazeCap = shared.uHazeCap;
    s.uniforms.uHazeCapFar = shared.uHazeCap;
    s.uniforms.uHazeStretch = shared.uHazeStretch;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;\nvarying vec3 vWNormal;')
      .replace('#include <project_vertex>', `${WPOS_VERTEX}\nvWNormal = normalize(mat3(modelMatrix) * objectNormal);`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${OUTER_PARS}`)
      .replace('#include <map_fragment>', OUTER_MAP)
      .replace('#include <emissivemap_fragment>', OUTER_EMIT)
      .replace('#include <fog_fragment>', HAZE_FOG_FRAGMENT);
  };
  mat.customProgramCacheKey = () => 'outer-terrain-v2';
  return mat;
}

// ------------------------------------------------------------------------------------------------

/** Tiles to chunk: the ground-map tiles, or a synthetic grid over the core when there is no ground map. */
function tilesFor(world: World): { tiles: GroundTile[]; synthetic: boolean } {
  if (world.ground.length) return { tiles: world.ground, synthetic: false };
  const r = gridRect(world.terrain);
  const size = 256;
  const tiles: GroundTile[] = [];
  for (let z = r.minZ; z < r.maxZ - 1; z += size) {
    for (let x = r.minX; x < r.maxX - 1; x += size) tiles.push({ url: '', x0: x, z0: z, x1: x + size, z1: z + size });
  }
  return { tiles, synthetic: true };
}

async function loadTexture(url: string, anisotropy: number): Promise<THREE.Texture | null> {
  try {
    const tex = await new THREE.TextureLoader().loadAsync(url);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = anisotropy;
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    return tex;
  } catch (err) {
    console.warn('ground tile failed to load', url, err);
    return null;
  }
}

async function loadTint(url: string): Promise<THREE.Texture | null> {
  try {
    const tex = await new THREE.TextureLoader().loadAsync(url);
    tex.flipY = false;
    tex.colorSpace = THREE.NoColorSpace;
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.generateMipmaps = false;
    tex.minFilter = tex.magFilter = THREE.LinearFilter;
    return tex;
  } catch (err) {
    console.warn('ground tint failed to load', url, err);
    return null;
  }
}

export async function createTerrain(engine: Engine, world: World, shared: SharedUniforms, tier: WorldTier): Promise<Terrain> {
  const group = new THREE.Group();
  group.name = 'terrain';
  const heights = makeRenderHeights(world, 40);
  // The height grid alone: it stays low under the raised decks, which are drawn over it.
  const terraces = world.groundDetail?.terraces;
  const bare = terraces
    ? makeRenderHeights({ terrain: world.terrain, outer: world.outer, heightAt: (x, z) => { const h = gridHeight(world.terrain, x, z); return Number.isNaN(h) ? world.heightAt(x, z) : h; } }, 40)
    : heights;
  const { tiles, synthetic } = tilesFor(world);
  const maxAniso = engine.renderer.capabilities.getMaxAnisotropy?.() ?? 8;
  const aniso = Math.min(maxAniso, tier.anisotropy);
  const textures = synthetic ? tiles.map(() => null) : await Promise.all(tiles.map((t) => loadTexture(t.url, aniso)));
  // Decode and upload every ground tile now, behind the loading screen; otherwise each tile's first
  // appearance (in the flyover, or riding into a new area) stalls a frame on the image decode.
  for (const t of textures) if (t) engine.renderer.initTexture(t);
  const gd = world.groundDetail;
  const tint = gd ? await loadTint(gd.tint.url) : null;
  const common: GroundShared = {
    tint,
    tintRect: gd ? new THREE.Vector4(gd.tint.x0, gd.tint.z0, gd.tint.x1 - gd.tint.x0, gd.tint.z1 - gd.tint.z0) : new THREE.Vector4(0, 0, 1, 1),
    palette: surfacePalette(),
    axes: surfaceAxes(gd?.axes),
  };
  const maps: TileMaps[] = textures.map((color) => ({ color, surface: null }));
  await Promise.all(tiles.map(async (t, i) => {
    const s = await loadSurface(t);
    if (!s) return;
    maps[i].surface = surfaceTexture(s);
    engine.renderer.initTexture(maps[i].surface!);
  }));
  let detail = tier.detail;
  const materials = tiles.map((t, i) => groundMaterial(maps[i], t, shared, common, detail));

  // Chunks: 2 x 2 per tile.
  const chunks: Chunk[] = [];
  const tileRecs: TileRec[] = [];
  const coreRect: Rect = { minX: Infinity, minZ: Infinity, maxX: -Infinity, maxZ: -Infinity };
  tiles.forEach((t, ti) => {
    const half = (t.x1 - t.x0) / 2;
    const rec: TileRec = { x0: t.x0, z0: t.z0, size: t.x1 - t.x0, chunks: [], mesh: new THREE.Mesh(undefined, materials[ti]), geos: new Map(), merged: false };
    rec.mesh.name = `terrain tile ${ti}`;
    rec.mesh.receiveShadow = true;
    rec.mesh.renderOrder = GROUND_RENDER_ORDER;
    rec.mesh.matrixAutoUpdate = false;
    rec.mesh.visible = false;
    group.add(rec.mesh);
    tileRecs.push(rec);
    coreRect.minX = Math.min(coreRect.minX, t.x0); coreRect.maxX = Math.max(coreRect.maxX, t.x1);
    coreRect.minZ = Math.min(coreRect.minZ, t.z0); coreRect.maxZ = Math.max(coreRect.maxZ, t.z1);
    for (let cz = 0; cz < 2; cz++) {
      for (let cx = 0; cx < 2; cx++) {
        const x0 = t.x0 + cx * half, z0 = t.z0 + cz * half;
        const coarse = chunkGeometry(bare.at, x0, z0, half, TERRAIN_STEPS[TERRAIN_STEPS.length - 1], 12);
        const bb = coarse.boundingBox!;
        const mesh = new THREE.Mesh(coarse, materials[ti]);
        mesh.name = `terrain ${ti}.${cz * 2 + cx}`;
        mesh.receiveShadow = true;
        mesh.renderOrder = GROUND_RENDER_ORDER;
        mesh.matrixAutoUpdate = false;
        group.add(mesh);
        const lvl = TERRAIN_STEPS.length - 1;
        const c: Chunk = { x0, z0, size: half, minY: bb.min.y + 12, maxY: bb.max.y, mesh, level: lvl, want: lvl, mask: FULL, shown: lvl, wantKey: lvl, geos: new Map([[lvl, coarse]]) };
        chunks.push(c);
        rec.chunks.push(c);
      }
    }
  });

  const decks = (terraces ? deckTops(terraces, tiles) : []).map(({ tile, geometry }) => {
    const mesh = new THREE.Mesh(geometry, materials[tile]);
    mesh.name = `decks ${tile}`;
    mesh.receiveShadow = true;
    mesh.renderOrder = GROUND_RENDER_ORDER;
    mesh.matrixAutoUpdate = false;
    group.add(mesh);
    return mesh;
  });

  // Outer ring.
  const outerRect = gridRect(world.outer);
  const ring = ringGeometry(bare.at, outerRect, coreRect, [[1500, 60], [5000, 120], [12000, 240], [Infinity, 480]]);
  const outerMat = outerMaterial(shared);
  const outerMesh = new THREE.Mesh(ring, outerMat);
  outerMesh.name = 'outer terrain';
  outerMesh.renderOrder = GROUND_RENDER_ORDER;
  outerMesh.matrixAutoUpdate = false;
  group.add(outerMesh);

  const camPos = new THREE.Vector3();
  const desired = (c: Chunk, limits: number[]) => {
    const d = distToBox(camPos.x, camPos.y, camPos.z, c.x0, c.minY, c.z0, c.x0 + c.size, c.maxY, c.z0 + c.size);
    return pickLod(d, limits, c.level, 25);
  };
  /**
   * At the finest level only the quadrants within its distance get the 1 m step; the rest of the 256 m chunk
   * uses 2 m (far 1 m triangles are sub-pixel slivers that cost the ground shader several times over).
   */
  const fineMask = (c: Chunk, limit: number) => {
    const h = c.size / 2;
    const was = c.level === 0 ? c.mask : 0;
    let mask = 0;
    for (let q = 0; q < 4; q++) {
      const qx = c.x0 + (q & 1) * h, qz = c.z0 + (q >> 1) * h;
      const d = distToBox(camPos.x, camPos.y, camPos.z, qx, c.minY, qz, qx + h, c.maxY, qz + h);
      if (d < limit + ((was >> q) & 1 ? 25 : 0)) mask |= 1 << q;
    }
    return mask;
  };
  const geoFor = (c: Chunk, key: number) => {
    let g = c.geos.get(key);
    if (!g) {
      if (key >= 100 && key !== 100 + FULL) {
        const m = key - 100;
        const st = (q: number) => ((m >> q) & 1 ? TERRAIN_STEPS[0] : TERRAIN_STEPS[1]);
        g = quadChunkGeometry(bare.at, c.x0, c.z0, c.size, [st(0), st(1), st(2), st(3)]);
      } else {
        const step = TERRAIN_STEPS[key >= 100 ? 0 : key];
        g = chunkGeometry(bare.at, c.x0, c.z0, c.size, step, Math.max(2, step * 0.75));
      }
      c.geos.set(key, g);
    }
    return g;
  };
  const apply = (c: Chunk, key: number) => {
    const g = geoFor(c, key);
    c.mesh.geometry = g;
    c.shown = key;
    // Keep the coarsest and the current geometry; drop the rest (the finest ones are big).
    for (const [l, old] of c.geos) {
      if (l !== key && l !== TERRAIN_STEPS.length - 1) { old.dispose(); c.geos.delete(l); }
    }
  };

  const tileGeo = (r: TileRec, level: number) => {
    let g = r.geos.get(level);
    if (!g) {
      const step = TERRAIN_STEPS[level];
      g = chunkGeometry(bare.at, r.x0, r.z0, r.size, step, Math.max(4, step));
      r.geos.set(level, g);
    }
    return g;
  };

  /** Chooses merged/split per tile; returns chunks whose geometry still has to be built. */
  function plan(t: WorldTier): Chunk[] {
    const pending: Chunk[] = [];
    for (const r of tileRecs) {
      let lo = Infinity;
      for (const c of r.chunks) {
        c.want = desired(c, t.terrainLimits);
        lo = Math.min(lo, c.want);
        if (c.want === 0) {
          const m = fineMask(c, t.terrainLimits[0]);
          c.mask = m;
          c.wantKey = m === 0 ? 1 : geoKey(0, m);
        } else {
          c.wantKey = c.want;
        }
      }
      if (lo >= MERGE_LEVEL) {
        r.mesh.geometry = tileGeo(r, lo);
        r.mesh.visible = true;
        r.merged = true;
        for (const c of r.chunks) { c.mesh.visible = false; c.level = c.want; if (c.want !== 0) c.mask = FULL; }
        continue;
      }
      r.merged = false;
      r.mesh.visible = false;
      for (const c of r.chunks) {
        c.mesh.visible = true;
        c.level = c.want;
        if (c.want !== 0) c.mask = FULL;
        if (c.wantKey === c.shown) continue;
        if (c.geos.has(c.wantKey)) apply(c, c.wantKey);
        else pending.push(c);
      }
    }
    return pending;
  }

  const chunkDist = (c: Chunk) => distToBox(camPos.x, camPos.y, camPos.z, c.x0, c.minY, c.z0, c.x0 + c.size, c.maxY, c.z0 + c.size);

  function update(camera: THREE.Camera, t: WorldTier, budgetMs: number) {
    camera.getWorldPosition(camPos);
    const pending = plan(t);
    if (!pending.length) return;
    pending.sort((a, b) => chunkDist(a) - chunkDist(b));
    const t0 = performance.now();
    for (const c of pending) {
      apply(c, c.wantKey);
      if (performance.now() - t0 > budgetMs) break;
    }
  }

  function settle(camera: THREE.Camera, t: WorldTier) {
    camera.getWorldPosition(camPos);
    for (const c of chunks) c.level = -1;
    for (const c of plan(t)) apply(c, c.wantKey);
  }

  return {
    group,
    heights,
    coreRect,
    tiles,
    update,
    settle,
    setDetail(on: boolean) {
      if (on === detail) return;
      detail = on;
      materials.forEach((m, i) => {
        const fresh = groundMaterial(maps[i], tiles[i], shared, common, detail);
        for (const c of chunks) if (c.mesh.material === m) c.mesh.material = fresh;
        for (const r of tileRecs) if (r.mesh.material === m) r.mesh.material = fresh;
        for (const d of decks) if (d.material === m) d.material = fresh;
        m.dispose();
        materials[i] = fresh;
      });
    },
    setAnisotropy(a: number) {
      for (const t of textures) if (t) { t.anisotropy = Math.min(maxAniso, a); t.needsUpdate = true; }
    },
    stats() {
      const levels = TERRAIN_STEPS.map(() => 0);
      for (const c of chunks) levels[c.level]++;
      return { chunks: chunks.length, levels, mergedTiles: tileRecs.filter((r) => r.merged).length };
    },
    dispose() {
      for (const c of chunks) for (const g of c.geos.values()) g.dispose();
      for (const r of tileRecs) for (const g of r.geos.values()) g.dispose();
      for (const d of decks) d.geometry.dispose();
      ring.dispose();
      outerMat.dispose();
      materials.forEach((m) => m.dispose());
      textures.forEach((t) => t?.dispose());
      maps.forEach((m) => m.surface?.dispose());
      tint?.dispose();
    },
  };
}
