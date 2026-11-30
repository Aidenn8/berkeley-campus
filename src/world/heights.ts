/**
 * Render heights. Inside the 1 m lidar core this is exactly world.heightAt (what the player stands on).
 * Outside it, the coarse outer DEM is shifted to meet the core edge and the shift fades out over `fade`
 * metres, so the two grids join without the step the raw data has (0.4 m north edge, ~2 m east edge).
 * Underwater outer ground is pushed a little lower so the Bay's water plane covers the shoreline cleanly.
 */
import type { HeightGrid, World } from '../data/types';

/** Bilinear height on a grid, NaN outside it. */
export function gridHeight(g: HeightGrid, x: number, z: number): number {
  const fx = (x - g.x0) / g.cell, fz = (z - g.z0) / g.cell;
  if (!(fx >= 0 && fz >= 0 && fx <= g.nx - 1 && fz <= g.nz - 1)) return NaN;
  const ix = Math.min(Math.floor(fx), g.nx - 2), iz = Math.min(Math.floor(fz), g.nz - 2);
  const tx = fx - ix, tz = fz - iz;
  const d = g.data, i = iz * g.nx + ix;
  const a = d[i] * (1 - tx) + d[i + 1] * tx;
  const b = d[i + g.nx] * (1 - tx) + d[i + g.nx + 1] * tx;
  return a * (1 - tz) + b * tz;
}

export interface Rect { minX: number; minZ: number; maxX: number; maxZ: number }

export function gridRect(g: HeightGrid): Rect {
  return { minX: g.x0, minZ: g.z0, maxX: g.x0 + (g.nx - 1) * g.cell, maxZ: g.z0 + (g.nz - 1) * g.cell };
}

function smooth01(t: number): number {
  const c = t < 0 ? 0 : t > 1 ? 1 : t;
  return c * c * (3 - 2 * c);
}

/** Outer DEM height with water/ground handling: NaN → 0, ground under the Bay lowered by up to 1.5 m. */
export function outerHeight(world: Pick<World, 'outer'>, x: number, z: number): number {
  const h = gridHeight(world.outer, x, z);
  const v = Number.isNaN(h) ? 0 : h;
  return v - 1.5 * smooth01((1 - v) / 2);
}

export interface RenderHeights {
  /** Height used for drawing the ground at (x, z). */
  at(x: number, z: number): number;
  /** The lidar core rectangle. */
  core: Rect;
  fade: number;
}

export function makeRenderHeights(world: Pick<World, 'terrain' | 'outer' | 'heightAt'>, fade = 40): RenderHeights {
  const core = gridRect(world.terrain);
  const at = (x: number, z: number): number => {
    if (x >= core.minX && x <= core.maxX && z >= core.minZ && z <= core.maxZ) return world.heightAt(x, z);
    const cx = Math.min(core.maxX, Math.max(core.minX, x));
    const cz = Math.min(core.maxZ, Math.max(core.minZ, z));
    const d = Math.hypot(x - cx, z - cz);
    const outerHere = outerHeight(world, x, z);
    if (d >= fade) return outerHere;
    const delta = world.heightAt(cx, cz) - outerHeight(world, cx, cz);
    return outerHere + delta * (1 - smooth01(d / fade));
  };
  return { at, core, fade };
}
