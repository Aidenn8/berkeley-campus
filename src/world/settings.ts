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
  /** Grain of the ground (its edges and joints are drawn on every tier), facade relief and water ripples. */
  detail: boolean;
  /** Rooftop units on big flat roofs. */
  rooftops: boolean;
  /** Tree shadows (shadows themselves are switched by the engine tier). */
  treeShadows: boolean;
  /** Max anisotropy for the ground map. */
  anisotropy: number;
  /** Generated houses around the core. */
  suburbs: boolean;
  /** Hedges, shrubs and brush drawn within this distance (flowers within ~0.4 of it). */
  plantFar: number;
  /** Share of the planned shrubs and flowers drawn (hedges are never thinned). */
  plantDensity: number;
  /** Bins, bikes, kiosks drawn within this distance; tables, café sets and sculptures within 1.6x it. */
  smallPropFar: number;
}

export const WORLD_TIERS: Record<Quality, WorldTier> = {
  low: { terrainLimits: [45, 110, 300, 900], treeClose: 0, treeNear: 55, treeFar: 900, propFar: 220, detail: false, rooftops: false, treeShadows: false, anisotropy: 4, suburbs: false, plantFar: 55, plantDensity: 0.45, smallPropFar: 30 },
  medium: { terrainLimits: [70, 220, 600, 1400], treeClose: 24, treeNear: 100, treeFar: 1800, propFar: 450, detail: true, rooftops: true, treeShadows: true, anisotropy: 8, suburbs: true, plantFar: 100, plantDensity: 0.75, smallPropFar: 60 },
  high: { terrainLimits: [100, 300, 850, 1900], treeClose: 28, treeNear: 125, treeFar: 3200, propFar: 800, detail: true, rooftops: true, treeShadows: true, anisotropy: 16, suburbs: true, plantFar: 140, plantDensity: 1, smallPropFar: 90 },
};

/**
 * Close-up building detail (buildingDetail.ts) per tier: band radius scale (0 = off) and whether its far pieces
 * (cornices, ledges, steps, canopies) cast sun shadows.
 */
export const DETAIL_TIERS: Record<Quality, { scale: number; shadows: boolean }> = {
  low: { scale: 0, shadows: false },
  medium: { scale: 0.75, shadows: true },
  high: { scale: 1, shadows: true },
};

/**
 * Street detail (streets.ts) per tier, radii in metres: road surfaces, kerbs and paint (ground); signals and
 * utility poles (big); signs and hydrants (small, pedestrian heads 1.3x); wires (0 = off). Prop shadows.
 */
export interface StreetTier { ground: number; big: number; small: number; wires: number; shadows: boolean }

export const STREET_TIERS: Record<Quality, StreetTier> = {
  low: { ground: 150, big: 170, small: 60, wires: 0, shadows: false },
  medium: { ground: 240, big: 280, small: 120, wires: 110, shadows: true },
  high: { ground: 330, big: 380, small: 170, wires: 170, shadows: true },
};

/**
 * Shop fronts (shopfronts.ts) per tier: drawn within `radius` m; low draws signs and awnings only, near.
 */
export const SHOP_TIERS: Record<Quality, { radius: number; full: boolean; seating: boolean; shadows: boolean }> = {
  low: { radius: 60, full: false, seating: false, shadows: false },
  medium: { radius: 120, full: true, seating: true, shadows: false },
  high: { radius: 170, full: true, seating: true, shadows: true },
};
