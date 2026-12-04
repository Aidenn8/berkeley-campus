/**
 * Fountain basins the generic granite bowl with a jet does not fit, by their names in the data. Both are flat pools of still,
 * dark water in a low broad ring. Sizes: satellite picture of 2025-26 (the dark discs are 16.6 and 6 m across);
 * rims and water: photos of the Hearst Memorial Mining Building (Flickr) and "Reflections on a still fountain near UC
 * Berkeley's law school" (Commons, 2022).
 */
import type { Points } from '../data/types';

export interface Basin {
  x: number; z: number;
  /** Outer radius. */
  r: number;
  /** Width of the rim, its height over the ground and the water's. */
  rim: number; top: number; water: number;
  /** Still, dark water and no jet. */
  still: boolean;
}

const POOLS: Record<string, Partial<Basin>> = {
  'Hearst Mining Fountain': { r: 9.15, rim: 0.85, top: 0.42, water: 0.28, still: true },
  'Class of 1914 Fountain': { r: 3.65, rim: 0.65, top: 0.36, water: 0.2, still: true },
};

export function basinOf(f: Points['fountains'][number]): Basin {
  const r = Math.max(1.2, f.r);
  return { x: f.x, z: f.z, r, rim: 0.36, top: 0.52, water: 0.4, still: false, ...POOLS[f.name ?? ''] };
}
