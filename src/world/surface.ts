/**
 * What the ground is made of: the bake's lossless surface tiles (pipeline/bake/surfaces.py). Every half metre holds
 * the surface class, the distance to the nearest place where the class changes (to 15 mm, up to 0.945 m) and which
 * way the paving runs. The ground shader draws sharp, straight edges and real materials from them; grass and plants
 * ask `surfaceAt` where they may grow. All readers share one decoded copy per tile.
 */
import * as THREE from 'three';
import type { GroundTile } from '../data/types';

/** Order as in pipeline/bake/surfaces.py CLASSES. */
export const SURFACE = {
  none: 0, asphalt: 1, road: 2, concrete: 3, slab: 4, brick: 5, tile: 6, stone: 7, gravel: 8, lawn: 9, dry: 10, ivy: 11,
  mulch: 12, woodland: 13, turf: 14, court: 15, track: 16, pool: 17, pond: 18, creekBed: 19, creekBank: 20, clay: 21,
  steps: 22, aqua: 23, dirt: 24, planting: 25, sand: 26, bare: 27, yard: 28, scrub: 29, field: 30, courtEdge: 31,
} as const;
export type SurfaceId = (typeof SURFACE)[keyof typeof SURFACE];
export type SurfaceName = keyof typeof SURFACE;
export const SURFACE_COUNT = 32;

/**
 * Colour of each class, sRGB: the same numbers as pipeline/palette.json (checked by a test). Lawns are as green as photos of
 * November to February show them (Commons: Valley Life Sciences Building and the Campanile from the west), campus asphalt as pale
 * against concrete as in the aerial.
 */
export const SURFACE_COLORS: Record<SurfaceName, number> = {
  none: 0x9c978b, asphalt: 0x86837d, road: 0x626264, concrete: 0xaaa598, slab: 0xada392, brick: 0x915e50, tile: 0xad8878,
  stone: 0x9c9890, gravel: 0xa8946f, lawn: 0x6c8a3c, dry: 0x9b8b60, ivy: 0x425730, mulch: 0x87725c, woodland: 0x6b604c,
  turf: 0x3f6a44, court: 0x3a6488, track: 0xbb8c47, pool: 0x5fb3d2, pond: 0x4f86a8, creekBed: 0x6d7c78, creekBank: 0x55613f,
  clay: 0xa5765c, steps: 0xa7a193, aqua: 0x4b8579, dirt: 0x937a55, planting: 0x526a3c, sand: 0xc4b388, bare: 0x9b8775,
  yard: 0x728049, scrub: 0x6d6e41, field: 0x668a3a, courtEdge: 0x45694f,
};

/** Distances are kept up to here (m), in 63 steps. */
export const SURFACE_REACH = 0.945;

/** Two bytes per texel: class and direction number, direction number and distance (see packTexel). */
export interface SurfaceTile { tile: GroundTile; size: number; data: Uint8Array<ArrayBuffer> }

export function packTexel(cls: number, dir: number, dist: number, out: Uint8Array, k: number) {
  out[k] = (cls << 3) | (dir >> 2);
  out[k + 1] = ((dir & 3) << 6) | dist;
}
export function unpackTexel(data: Uint8Array, k: number): { cls: number; dir: number; dist: number } {
  return { cls: data[k] >> 3, dir: ((data[k] & 7) << 2) | (data[k + 1] >> 6), dist: ((data[k + 1] & 63) * SURFACE_REACH) / 63 };
}

const pending = new Map<string, Promise<SurfaceTile | null>>();
const ready = new Map<GroundTile, SurfaceTile | null>();

async function decode(tile: GroundTile): Promise<SurfaceTile | null> {
  try {
    const res = await fetch(tile.surface!);
    if (!res.ok) throw new Error(`${res.status}`);
    const bmp = await createImageBitmap(await res.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
    const n = bmp.width;
    const c = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(n, n) : Object.assign(document.createElement('canvas'), { width: n, height: n });
    const ctx = c.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
    if (!ctx) return null;
    ctx.drawImage(bmp, 0, 0);
    bmp.close();
    const px = ctx.getImageData(0, 0, n, n).data;
    const data = new Uint8Array(n * n * 2);
    for (let i = 0, k = 0; k < data.length; i += 4, k += 2) packTexel(px[i] & 31, px[i + 2] & 31, px[i + 1] & 63, data, k);
    return { tile, size: n, data };
  } catch (err) {
    console.warn('ground surface tile failed to load', tile.surface, err);
    return null;
  }
}

/** The decoded surface tile (shared by every caller), or null when the bake has none or it failed. */
export function loadSurface(tile: GroundTile): Promise<SurfaceTile | null> {
  if (!tile.surface || typeof createImageBitmap !== 'function') return Promise.resolve(null);
  let p = pending.get(tile.surface);
  if (!p) {
    p = decode(tile).then((s) => { ready.set(tile, s); return s; });
    pending.set(tile.surface, p);
  }
  return p;
}

/**
 * Surface class at (x, z): undefined while its tile is loading (the call starts it), null where there is no surface
 * data (outside the map, or a bake without surface tiles).
 */
export function surfaceAt(tiles: readonly GroundTile[], x: number, z: number): SurfaceId | null | undefined {
  for (const t of tiles) {
    if (x < t.x0 || x >= t.x1 || z < t.z0 || z >= t.z1) continue;
    const s = ready.get(t);
    if (s === undefined) {
      if (!t.surface || typeof createImageBitmap !== 'function') return null;
      void loadSurface(t);
      return undefined;
    }
    return s ? classIn(s, x, z) : null;
  }
  return null;
}

export function classIn(s: SurfaceTile, x: number, z: number): SurfaceId {
  const t = s.tile, n = s.size;
  const i = Math.min(n - 1, Math.max(0, Math.floor(((x - t.x0) / (t.x1 - t.x0)) * n)));
  const j = Math.min(n - 1, Math.max(0, Math.floor(((z - t.z0) / (t.z1 - t.z0)) * n)));
  return (s.data[(j * n + i) * 2] >> 3) as SurfaceId;
}

/** Surface data as a texture (RG8, read with texelFetch; row 0 is the north edge). */
export function surfaceTexture(s: SurfaceTile): THREE.DataTexture {
  const t = new THREE.DataTexture(s.data, s.size, s.size, THREE.RGFormat, THREE.UnsignedByteType);
  t.magFilter = t.minFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.unpackAlignment = 2;
  t.name = 'ground surface';
  t.needsUpdate = true;
  return t;
}

const lin = (v: number) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };

/** Linear colours by class, for the shader. */
export function surfacePalette(): THREE.Vector3[] {
  const out = Array.from({ length: SURFACE_COUNT }, () => new THREE.Vector3());
  for (const [name, hex] of Object.entries(SURFACE_COLORS)) out[SURFACE[name as SurfaceName]].set(lin((hex >> 16) & 255), lin((hex >> 8) & 255), lin(hex & 255));
  return out;
}

/** Unit vectors of the bake's paving directions (degrees from +x toward +z). */
export function surfaceAxes(degrees: readonly number[] | undefined): THREE.Vector2[] {
  return Array.from({ length: 32 }, (_, i) => {
    const a = ((degrees?.[i] ?? 0) * Math.PI) / 180;
    return new THREE.Vector2(Math.cos(a), Math.sin(a));
  });
}
