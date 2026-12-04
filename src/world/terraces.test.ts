import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import type { GroundTile, Terraces, XZ } from '../data/types';
import { deckLevel, rampLevel, terraceHeights } from '../data/terraces';
import { clipToCell, createTerraces, deckTops, terraceWalls } from './terraces';

// An L-shaped deck, 14 m high and rising to 14.4 in the east, with steps down on its west side and a bridge in the north.
const ring: XZ[] = [[20, 10], [45, 10], [45, 40], [32, 40], [32, 25], [20, 25]];
const nx = 11, nz = 13;
const t: Terraces = {
  decks: [{ ring, x0: 18, z0: 8, cell: 3, nx, base: 14, y: Array.from({ length: nx * nz }, (_, i) => (i % nx) * 4) }],
  ramps: [{ width: 3, pts: [[20, 18, 14], [14, 18, 11], [12, 18, 11], [8, 14, 9]] }],
  walls: [[20, 10, 30, 10, 14, 14.1, 10, 1], [30, 10, 33, 10, 14.1, 14.2, 10, 0], [33, 10, 45, 10, 14.2, 14.4, 10, 1]],
  bridges: [{ ring: [[30, 2], [33, 2], [33, 10], [30, 10]], y: 14.1 }],
};
const tiles: GroundTile[] = [{ url: '', x0: 0, z0: 0, x1: 32, z1: 64 }, { url: '', x0: 32, z0: 0, x1: 64, z1: 64 }];
const area = (r: readonly XZ[]) => Math.abs(r.reduce((s, [x, z], i) => { const [u, v] = r[(i + 1) % r.length]; return s + x * v - u * z; }, 0)) / 2;

describe('raised decks', () => {
  it('knows the height of decks and steps, and of nothing beside them', () => {
    const at = terraceHeights(t);
    expect(at(21, 11)).toBeCloseTo(14.04, 6);
    expect(at(42, 38)).toBeCloseTo(14.32, 6);
    for (const [x, z] of [[25, 32], [19.9, 22], [46, 20], [500, -300], [31, 5]]) expect(at(x, z)).toBe(-Infinity);
    expect(at(17, 19.4)).toBeCloseTo(12.5, 6);
    expect(at(17, 19.6)).toBe(-Infinity);
    expect(at(13, 18)).toBeCloseTo(11, 6);
    expect(rampLevel(t.ramps[0], 7, 13)).toBeNaN(); // square end
    expect(deckLevel(t.decks[0], 0, 0)).toBeCloseTo(14, 6); // the grid's edge goes on outside it
  });

  it('cuts a ring to a cell', () => {
    const p = clipToCell(ring, 30, 22, 36, 28);
    expect(area(p)).toBeCloseTo(6 * 3 + 4 * 3, 9);
    expect(clipToCell(ring, 21, 30, 24, 33)).toHaveLength(0);
  });

  it('covers the decks and steps once, facing up, at the height one stands on', () => {
    const tops = deckTops(t, tiles), at = terraceHeights(t);
    expect(tops.map((q) => q.tile)).toEqual([0, 1]);
    let sum = 0;
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    for (const { geometry } of tops) {
      const p = geometry.getAttribute('position'), n = geometry.getAttribute('normal');
      for (let i = 0; i < p.count; i += 3) {
        a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2);
        expect(n.getY(i)).toBeGreaterThan(0.8);
        sum += Math.abs((b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x)) / 2;
        const x = (a.x + b.x + c.x) / 3, z = (a.z + b.z + c.z) / 3, y = (a.y + b.y + c.y) / 3;
        if (x > 20) expect(at(x, z)).toBeCloseTo(y, 2);
      }
    }
    const steps = 3 * (6 + 2 + Math.hypot(4, 4));
    expect(sum).toBeCloseTo(area(ring) + steps, 1);
  });

  it('leaves what a landmark builds to the landmark, but knows its height', () => {
    const own: Terraces = { ...t, decks: [{ ...t.decks[0], built: 'hall' }], ramps: [{ ...t.ramps[0], built: 'hall' }] };
    expect(deckTops(own, tiles)).toHaveLength(0);
    expect(terraceHeights(own)(21, 11)).toBeCloseTo(14.04, 6);
  });

  it('puts parapets on the walls and bridges, none where the bridge leads off, and leaves the way under it free', () => {
    const { boxes, colliders } = terraceWalls(t);
    const inside = (c: (typeof colliders)[number], x: number, y: number, z: number) => {
      if (c.kind !== 'prism' || y < c.yMin || y > c.yMax) return false;
      let hit = false;
      c.polygon.forEach(([xi, zi], i) => { const [xj, zj] = c.polygon[(i + c.polygon.length - 1) % c.polygon.length]; if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) hit = !hit; });
      return hit;
    };
    const solid = (x: number, y: number, z: number) => colliders.some((c) => inside(c, x, y, z));
    expect(solid(25, 14.8, 10.15)).toBe(true); // parapet, inside the outline
    expect(solid(25, 14.8, 9.9)).toBe(false);
    expect(solid(31.5, 14.8, 10.15)).toBe(false); // onto the bridge
    expect(solid(31.5, 13.9, 6)).toBe(true); // its deck
    expect(solid(31.5, 12, 6)).toBe(false); // under it
    expect(solid(30.1, 14.8, 6) && solid(32.9, 14.8, 6)).toBe(true); // its parapets
    const box = new THREE.Box3().setFromBufferAttribute(boxes.geometry().getAttribute('position') as THREE.BufferAttribute);
    expect(box.max.y).toBeLessThan(15.6);
    expect(box.min.z).toBeGreaterThan(1.9);
  });

  it('opens the parapets that have slots: light comes through, nobody does', () => {
    const open = terraceWalls({ ...t, slots: [1, 0, 0] }), shut = terraceWalls(t);
    expect(open.colliders).toEqual(shut.colliders);
    // a ray across the first wall at half the parapet's height: through a slot every metre, against a panel between them
    const m = new THREE.Mesh(open.boxes.geometry(), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
    const hit = (x: number, y: number) => new THREE.Raycaster(new THREE.Vector3(x, y, 8), new THREE.Vector3(0, 0, 1), 0, 4).intersectObject(m).length > 0;
    expect([21, 25, 29].map((x) => hit(x, 14.6))).toEqual([false, false, false]);
    expect([20.5, 25.5, 28.5].every((x) => hit(x, 14.6))).toBe(true);
    expect(hit(25, 14.02) && hit(25, 15.0)).toBe(true); // plinth and rail go through
  });

  it('is empty for older bakes', () => {
    const v = createTerraces(undefined);
    expect(v.group.children).toHaveLength(0);
    expect(v.colliders).toHaveLength(0);
    v.dispose();
  });
});
