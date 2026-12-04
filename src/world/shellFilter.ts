/** Pure helpers for building shells: which triangles to keep, and the per-building style seed. */
import { PART, ROOF, type Building, type MeshChunk } from '../data/types';
import { hash1 } from './glsl';

export interface ShellSplit {
  /** Triangles to draw (vertex indices into the chunk). */
  keep: Uint32Array;
  /** Pitched-roof triangles of kept buildings (for walkable roof meshes). */
  roofs: Uint32Array;
  /** Triangles dropped because a landmark replaces their building. */
  dropped: number;
}

/**
 * Drops triangles of buildings with `landmark` set, and the roof and parapet triangles of buildings flagged in
 * `roofless` (houses.ts gives them a roof of its own); collects pitched-roof triangles of the rest.
 */
export function splitShell(buildings: readonly Building[], chunk: MeshChunk, roofless?: ArrayLike<number>): ShellSplit {
  const idx = chunk.index;
  const keep = new Uint32Array(idx.length);
  const roofs: number[] = [];
  let k = 0, dropped = 0;
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t], b = idx[t + 1], c = idx[t + 2];
    const bld = buildings[chunk.bid[a]];
    if (bld?.landmark) { dropped++; continue; }
    if (roofless && roofless[chunk.bid[a]] && chunk.part[a] !== PART.wall) { dropped++; continue; }
    keep[k++] = a; keep[k++] = b; keep[k++] = c;
    if (chunk.part[a] === PART.roof && bld && (bld.zones?.[chunk.zone?.[a] ?? 0] ?? bld).roof !== ROOF.flat) roofs.push(a, b, c);
  }
  return { keep: keep.slice(0, k), roofs: Uint32Array.from(roofs), dropped };
}

/** Stable per-building seed in [0, 1) (drives window layout, lit windows and colour jitter). */
export function buildingSeed(b: Pick<Building, 'id' | 'index'>): number {
  let h = 2166136261;
  for (let i = 0; i < b.id.length; i++) h = Math.imul(h ^ b.id.charCodeAt(i), 16777619);
  return hash1(h ^ b.index);
}

/** Floor height used by the facade shader: the storey height of a building of several masses, else wall height over
 * levels, kept in a believable range. */
export function floorHeight(b: Pick<Building, 'base' | 'eave' | 'levels' | 'floor'>): number {
  if (b.floor) return Math.min(6.5, Math.max(2.6, b.floor));
  const wall = Math.max(0.5, b.eave - b.base);
  const levels = Math.max(1, Math.round(b.levels));
  let fh = wall / levels;
  if (fh > 6.5) fh = wall / Math.max(1, Math.round(wall / 4.5));
  return Math.min(6.5, Math.max(2.6, fh));
}

/**
 * Window-light hash for a window cell, mirrored in the facade shader (wHash12 of (column, floor) + seed).
 * A window is lit when this is below the lit share scaled by the building's activity.
 */
export function windowHash(col: number, floor: number, seed: number): number {
  // Same arithmetic as GLSL wHash12(vec2(col, floor) + seed * 113.0).
  const px = col + seed * 113.0, py = floor + seed * 113.0;
  const fr = (v: number) => v - Math.floor(v);
  let x = fr(px * 0.1031), y = fr(py * 0.1031), z = fr(px * 0.1031);
  const d = x * (y + 33.33) + y * (z + 33.33) + z * (x + 33.33);
  x += d; y += d; z += d;
  return fr((x + y) * z);
}

export function windowLit(col: number, floor: number, seed: number, litShare: number): boolean {
  const activity = 0.6 + 0.8 * ((seed * 3.7) % 1);
  return windowHash(col, floor, seed) < litShare * activity;
}
