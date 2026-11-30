/** Level-of-detail selection, kept pure so it can be unit-tested. */

/** Distance from a point to an axis-aligned box (0 inside). */
export function distToBox(px: number, py: number, pz: number,
  minX: number, minY: number, minZ: number, maxX: number, maxY: number, maxZ: number): number {
  const dx = Math.max(minX - px, 0, px - maxX);
  const dy = Math.max(minY - py, 0, py - maxY);
  const dz = Math.max(minZ - pz, 0, pz - maxZ);
  return Math.hypot(dx, dy, dz);
}

/**
 * LOD index for a distance: 0 while dist < limits[0], 1 while < limits[1], ... limits.length beyond.
 * With hysteresis, a chunk currently at `current` keeps its level until the distance is `hyst` metres past
 * the boundary, so a camera hovering on a threshold doesn't flip the mesh back and forth.
 */
export function pickLod(dist: number, limits: readonly number[], current = -1, hyst = 0): number {
  let lod = limits.length;
  for (let i = 0; i < limits.length; i++) {
    if (dist < limits[i]) { lod = i; break; }
  }
  if (current < 0 || hyst <= 0 || lod === current) return lod;
  if (lod > current) {
    // Coarser: only once clearly past the outer edge of the current level.
    return dist < limits[current] + hyst ? current : lod;
  }
  // Finer: only once clearly inside the next finer level.
  return dist > limits[lod] - hyst ? Math.min(current, lod + 1) : lod;
}

/** Step (metres) of each terrain LOD level. Steps must divide the chunk size. */
export const TERRAIN_STEPS = [1, 2, 4, 8, 16] as const;

/** Vertex count of a chunk mesh at a step, including skirts. */
export function chunkVertexCount(size: number, step: number): number {
  const n = Math.round(size / step);
  return (n + 1) * (n + 1) + 4 * (n + 1);
}

/** Split a tree list into near/far/culled by distance; returns counts. Pure helper for the tree LOD pass. */
export function treeBand(dist: number, near: number, far: number): 0 | 1 | 2 {
  return dist < near ? 0 : dist < far ? 1 : 2;
}
