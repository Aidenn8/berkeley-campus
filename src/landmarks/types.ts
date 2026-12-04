import type * as THREE from 'three';
import type { Building, World } from '../data/types';
import type { Collider, Env } from '../engine/types';

/**
 * Shared, lit, fogged materials that follow the engine's time of day. Landmarks use these (or clone them)
 * so every building sits in the same light.
 */
export interface SharedMaterials {
  granite: THREE.Material; // pale Sierra granite, the Beaux-Arts buildings and the Campanile
  graniteDark: THREE.Material; // weathered / shaded trim
  redTile: THREE.Material; // clay roof tile
  brick: THREE.Material;
  concrete: THREE.Material;
  stucco: THREE.Material;
  bronze: THREE.Material; // Sather Gate, statues
  copper: THREE.Material; // green patina
  glass: THREE.Material; // dark windows (lit at night by the engine's night value)
  wood: THREE.Material;
  gold: THREE.Material; // the Big C, clock hands
  paintWhite: THREE.Material;
  metalDark: THREE.Material;
  grass: THREE.Material;
  water: THREE.Material;
  lampGlow: THREE.Material; // emissive, brighter at night
  /**
   * Ground paving, vertex-coloured: warm colours are laid as herringbone brick, the rest as concrete slabs.
   * Clone it and set userData.pave (PaveLayout in materials.ts) for the frame bearing, slab size and circles.
   */
  paving?: THREE.Material;
}

export interface LandmarkCtx {
  THREE: typeof import('three');
  world: World;
  env: Env;
  heightAt(x: number, z: number): number;
  /** Find an OSM building by exact name, or by id ("w123"). */
  building(nameOrId: string): Building | undefined;
  mats: SharedMaterials;
  addCollider(c: Collider): void;
  addWalkable(mesh: THREE.Mesh): void;
  /** A lamp: glow sprite + light contribution at night. */
  addLamp(x: number, y: number, z: number, opts?: { intensity?: number; color?: number }): void;
}

/** A named camera position for screenshots, the title flyover and checks against reference photos. */
export interface LandmarkView {
  name: string;
  /** Camera position (world metres). */
  pos: [number, number, number];
  /** Point the camera looks at. */
  target: [number, number, number];
}

export interface Landmark {
  id: string;
  name: string;
  /** OSM building names or ids whose baked shells this landmark replaces. */
  replaces: string[];
  /** Good viewpoints of this landmark (e.g. matching well-known photos). */
  views?: LandmarkView[];
  /** Circles (world metres) where lidar-detected trees are false (e.g. on top of walls) and are removed. */
  clearTrees?: { x: number; z: number; r: number }[];
  /** Decks (middle line and half the width, world metres) that tree trunks are moved off, see world/trunks.ts. */
  decks?: { a: readonly [number, number]; b: readonly [number, number]; half: number }[];
  /**
   * Circles (world metres) where the world's street furniture (lamps, benches, bike racks, fountains from the
   * data) is removed because the landmark models its own there. `art`: public art and name boards (World.details.artwork, info signs) as well.
   */
  clearProps?: { x: number; z: number; r: number; art?: boolean }[];
  /** Removes the generated shop fronts (World.shops) from the buildings this one replaces: the model has its own ground floor. */
  clearShops?: boolean;
  /**
   * Stairwells and shafts in the ground (one height per metre cannot hold them): inside `ring` (world metres) one stands at
   * `height`, not on the terrain. The module draws the shaft and cuts the ground over it out (downtown-berkeley-station).
   */
  pits?: { ring: [number, number][]; height(x: number, z: number): number }[];
  /** Returns an object in world coordinates (already positioned). */
  build(ctx: LandmarkCtx): THREE.Object3D | Promise<THREE.Object3D>;
}
