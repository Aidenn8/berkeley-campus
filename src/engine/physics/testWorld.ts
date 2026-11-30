/** Fixtures for the physics tests: a flat world with optional water. */
import type { XZ } from '../../data/types';
import type { PhysicsSource } from './world';

export function flatSource(extra: Partial<PhysicsSource> = {}): PhysicsSource {
  return {
    heightAt: () => 0,
    meta: {
      version: 'test', origin: { lat: 37.87207, lon: -122.25779 },
      bounds: { minX: -500, maxX: 500, minZ: -500, maxZ: 500 }, spawn: { x: 0, z: 0, yaw: 0 }, attributions: [],
    },
    ponds: [],
    creeks: [],
    ...extra,
  };
}

export const rect = (x0: number, z0: number, x1: number, z1: number): XZ[] => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
