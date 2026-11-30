/** Per-tier world settings: draw distances, LOD limits and which extras are on. */
import type { Quality } from '../engine/types';

export interface WorldTier {
  /** Terrain chunk LOD limits (metres from the camera to the chunk box) for steps 1, 2, 4, 8 m; 16 m beyond. */
  terrainLimits: number[];
  /** Trees closer than this use the fine close-up mesh (0 = never). */
  treeClose: number;
  /** Trees closer than this use the full mesh; up to treeFar the simple mesh; beyond, none. */
  treeNear: number;
  treeFar: number;
  /** Lamps, benches, racks drawn within this distance (instances re-picked as the camera moves). */
  propFar: number;
  /** Ground detail noise, facade relief and water ripples. */
  detail: boolean;
  /** Rooftop units on big flat roofs. */
  rooftops: boolean;
  /** Tree shadows (shadows themselves are switched by the engine tier). */
  treeShadows: boolean;
  /** Max anisotropy for the ground map. */
  anisotropy: number;
  /** Generated houses around the core. */
  suburbs: boolean;
}

export const WORLD_TIERS: Record<Quality, WorldTier> = {
  low: { terrainLimits: [0, 90, 300, 900], treeClose: 0, treeNear: 70, treeFar: 900, propFar: 220, detail: false, rooftops: false, treeShadows: false, anisotropy: 4, suburbs: false },
  medium: { terrainLimits: [70, 220, 600, 1400], treeClose: 32, treeNear: 160, treeFar: 1800, propFar: 450, detail: true, rooftops: true, treeShadows: true, anisotropy: 8, suburbs: true },
  high: { terrainLimits: [100, 300, 850, 1900], treeClose: 48, treeNear: 230, treeFar: 3200, propFar: 800, detail: true, rooftops: true, treeShadows: true, anisotropy: 16, suburbs: true },
};
