import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { COVER_CELL, COVER_GROW, createLandmarkCover, rasterTriangle } from './landmarkCover';

const ground = (x: number, z: number) => 10 + 0.05 * x + 0.02 * z;

/** A flat quad draped `lift` metres over the ground, as a landmark's paving. */
function slab(x0: number, z0: number, x1: number, z1: number, lift: number, mat = new THREE.MeshStandardMaterial()): THREE.Mesh {
  const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0, 8, 8);
  g.rotateX(-Math.PI / 2);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) + (x0 + x1) / 2, z = p.getZ(i) + (z0 + z1) / 2;
    p.setXYZ(i, x, ground(x, z) + lift, z);
  }
  return new THREE.Mesh(g, mat);
}

describe('landmark ground cover', () => {
  it('rasterises a triangle, grown by a margin, with either winding', () => {
    for (const flip of [false, true]) {
      const set = new Set<string>();
      const bits = { set: (i: number, j: number) => { set.add(`${i},${j}`); } };
      if (flip) rasterTriangle(bits, 0, 0, 0, 4, 4, 0); else rasterTriangle(bits, 0, 0, 4, 0, 0, 4);
      const has = (x: number, z: number) => set.has(`${Math.floor(x / COVER_CELL)},${Math.floor(z / COVER_CELL)}`);
      expect(has(1, 1)).toBe(true);
      expect(has(0.1, 3.5)).toBe(true);
      expect(has(-COVER_GROW / 2, 1)).toBe(true); // inside the grown margin
      expect(has(3, 3)).toBe(false); // past the hypotenuse
      expect(has(-0.6, 1)).toBe(false);
    }
  });

  it('marks paving and bridge decks near the ground, not roofs, walls or the landmark lawns', () => {
    const root = new THREE.Group();
    root.add(slab(0, 0, 20, 10, 0.04)); // plaza pavers
    root.add(slab(30, 0, 40, 10, 0.6)); // a deck a little above the ground
    root.add(slab(50, 0, 60, 10, 12)); // a roof
    root.add(slab(70, 0, 80, 10, 0.03, Object.assign(new THREE.MeshStandardMaterial(), { name: 'landmark grass' })));
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(10, 4), new THREE.MeshStandardMaterial());
    wall.position.set(95, ground(95, 5) + 2, 5);
    root.add(wall);
    const cover = createLandmarkCover(root, ground);
    expect(cover.covered(10, 5)).toBe(true);
    expect(cover.covered(19.9, 9.9)).toBe(true);
    expect(cover.covered(35, 5)).toBe(true);
    expect(cover.covered(55, 5)).toBe(false);
    expect(cover.covered(75, 5)).toBe(false);
    expect(cover.covered(95, 5)).toBe(false);
    expect(cover.covered(25, 5)).toBe(false);
    expect(cover.covered(10, 11)).toBe(false);
    expect(cover.triangles).toBeGreaterThan(0);
  });
});
