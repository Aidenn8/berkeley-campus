import { describe, expect, it } from 'vitest';
import { MAT, PART, ROOF, type Building, type World } from '../data/types';
import { classify, footprintRects, houseStyle, institutional, maxRect, obbAxis, porchFor, roofChunks, roofRects, runAt, type HousePlan } from './houses';
import { BAND, buildingPieces, extractWalls, facadeParams, SegmentGrid, STRIDE, type WallRun } from './buildingDetail';
import { buildingSeed } from './shellFilter';
import type { MeshChunk } from '../data/types';

/** Wall quads as the pipeline bakes them (u along the ring, v above the base, outward normals). */
function bakeWalls(b: Building): MeshChunk {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], part: number[] = [], bid: number[] = [], idx: number[] = [];
  let u = 0;
  const ring = b.footprint, h = b.eave - b.base;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], c = ring[(i + 1) % ring.length];
    const len = Math.hypot(c[0] - a[0], c[1] - a[1]);
    const out = [(c[1] - a[1]) / len, 0, -(c[0] - a[0]) / len];
    const i0 = pos.length / 3;
    for (const [x, z, uu, vv] of [[a[0], a[1], u, 0], [c[0], c[1], u + len, 0], [c[0], c[1], u + len, h], [a[0], a[1], u, h]]) {
      pos.push(x, b.base + vv, z); nor.push(...out); uv.push(uu, vv); part.push(PART.wall); bid.push(b.index);
    }
    idx.push(i0, i0 + 1, i0 + 2, i0, i0 + 2, i0 + 3);
    u += len;
  }
  return {
    min: [0, 0, 0], max: [0, 0, 0], position: Float32Array.from(pos), normal: Float32Array.from(nor), uv: Float32Array.from(uv),
    mat: new Uint8Array(bid.length), part: Uint8Array.from(part), bid: Uint16Array.from(bid), index: Uint32Array.from(idx),
  };
}

const rect = (x0: number, z0: number, x1: number, z1: number): [number, number][] => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];

function building(over: Partial<Building> = {}): Building {
  return {
    index: 0, id: 'w1', mat: MAT.stucco, roof: ROOF.flat, roofColor: 0x555555, wallColor: 0xddccbb,
    base: 10, eave: 17, top: 17.6, levels: 2, footprint: rect(200, 800, 208, 812), holes: [], center: [204, 806], ...over,
  };
}

describe('house geometry helpers', () => {
  it('finds the largest all-true rectangle in a grid', () => {
    // 5 x 4, an L: full bottom two rows, left two columns above.
    const g = Uint8Array.from([
      1, 1, 0, 0, 0,
      1, 1, 0, 0, 0,
      1, 1, 1, 1, 1,
      1, 1, 1, 1, 1,
    ]);
    expect(maxRect(g, 5, 4)).toEqual([0, 4, 2, 3]);
    expect(maxRect(new Uint8Array(6), 3, 2)).toBeNull();
  });

  it('orients the bounding rectangle along the footprint edges', () => {
    const a = Math.PI / 6, c = Math.cos(a), s = Math.sin(a);
    const ring = rect(0, 0, 10, 6).map(([x, z]) => [x * c - z * s, x * s + z * c] as [number, number]);
    const [ax, az] = obbAxis(ring);
    expect(Math.abs(ax * c + az * s)).toBeCloseTo(1, 5); // along the 10 m side (or its opposite)
  });

  it('splits an L-shaped footprint into a main rectangle and a wing, snapped to the walls', () => {
    const L: [number, number][] = [[0, 0], [12, 0], [12, 5], [5, 5], [5, 10], [0, 10]];
    const { rects } = footprintRects(L);
    expect(rects.length).toBe(2);
    const area = (r: { u0: number; u1: number; v0: number; v1: number }) => (r.u1 - r.u0) * (r.v1 - r.v0);
    expect(area(rects[0])).toBeCloseTo(60, 0); // 12 x 5
    expect(area(rects[1])).toBeCloseTo(25, 0); // 5 x 5
  });

  it('pitches a rectangular roof along its long side, capped in height', () => {
    const [r] = roofRects(rect(0, 0, 14, 8), 0.8, false);
    expect(r.hl).toBeCloseTo(7, 1);
    expect(r.hw).toBeCloseTo(4, 1);
    expect(r.rise).toBeCloseTo(3.2, 1);
    expect(Math.abs(r.ax)).toBeCloseTo(1, 5);
    const [big] = roofRects(rect(0, 0, 30, 20), 1, true);
    expect(big.rise).toBeLessThanOrEqual(4.6);
    // The wing's ridge runs into the main roof (extended, no gable wall there).
    const L: [number, number][] = [[0, 0], [12, 0], [12, 5], [5, 5], [5, 10], [0, 10]];
    const rs = roofRects(L, 0.8, false);
    expect(rs.length).toBe(2);
    expect(rs[1].extA + rs[1].extB).toBeGreaterThan(0);
    expect(rs[1].rise).toBeLessThanOrEqual(rs[0].rise + 1e-9);
  });
});

describe('residential classification', () => {
  it('keeps campus and downtown out, and finds houses, sheds and apartments elsewhere', () => {
    expect(institutional(-60, -110)).toBe(true); // Memorial Glade
    expect(institutional(-800, 100)).toBe(true); // downtown
    expect(institutional(250, 900)).toBe(false); // Benvenue
    expect(institutional(-90, -640)).toBe(false); // Le Roy, Northside
    expect(classify(building())).toBe('house');
    expect(classify(building({ center: [-60, -110] }))).toBeNull();
    expect(classify(building({ name: 'Some Hall' }))).toBeNull();
    expect(classify(building({ mat: MAT.brick }))).toBeNull();
    expect(classify(building({ footprint: rect(200, 800, 205, 806), eave: 13 }))).toBe('shed');
    expect(classify(building({ footprint: rect(200, 800, 224, 820), levels: 4, eave: 22 }))).toBe('apartment');
    expect(classify(building({ index: 7 }), { shops: new Set([7]) })).toBeNull();
    expect(classify(building(), { commercial: () => true })).toBeNull();
  });

  it('styles houses deterministically from Berkeley palettes', () => {
    const b = building();
    const a = houseStyle(b, 'house'), c = houseStyle(b, 'house');
    expect(a).toEqual(c);
    expect(['shingle', 'craftsman', 'victorian', 'stucco']).toContain(a.style);
    expect(a.mat === MAT.wood || a.mat === MAT.stucco).toBe(true);
    // Mapped brown shingle stays mostly brown shingle.
    let shingle = 0;
    for (let i = 0; i < 40; i++) if (houseStyle(building({ id: `w${i}`, index: i, mat: MAT.wood }), 'house').style === 'shingle') shingle++;
    expect(shingle).toBeGreaterThan(24);
  });
});

describe('house roofs', () => {
  it('builds roofs facing up, soffits facing down and gable walls, for the planned buildings only', () => {
    const b = building();
    const plan: HousePlan = {
      bid: 0, kind: 'house', style: 'craftsman', wall: 0x8f9c7c, trim: 0xf0ebdc, roof: 0x4a4744, mat: MAT.wood,
      roofs: roofRects(b.footprint, 0.7, false), slope: 0.7, overhang: 0.6, porch: null, bay: false, chimney: false, balconies: false, tails: true,
    };
    const world = { buildings: [b] } as unknown as World;
    const [c] = roofChunks(world, new Map([[0, plan]]));
    const n = c.position.length / 3;
    let up = 0, down = 0, gable = 0;
    for (let v = 0; v < n; v++) {
      expect(c.bid[v]).toBe(0);
      const ny = c.normal[v * 3 + 1];
      if (c.part[v] === PART.roof) { expect(ny).toBeGreaterThan(0.3); up++; }
      if (c.part[v] === PART.trim && ny < -0.5) down++;
      if (c.part[v] === PART.wall) { expect(Math.abs(ny)).toBeLessThan(1e-6); expect(c.uv[v * 2 + 1]).toBeGreaterThanOrEqual(b.eave - b.base - 1e-6); gable++; }
    }
    expect(up).toBeGreaterThan(0);
    expect(down).toBeGreaterThan(0);
    expect(gable).toBe(6); // two gable triangles
    // Ridge at eave + rise; eaves overhang the walls.
    let maxY = -Infinity, minX = Infinity;
    for (let v = 0; v < n; v++) { maxY = Math.max(maxY, c.position[v * 3 + 1]); minX = Math.min(minX, c.position[v * 3]); }
    expect(maxY).toBeCloseTo(b.eave + plan.roofs[0].rise, 3);
    expect(minX).toBeLessThan(200 - 0.4);
  });

  it('finds the wall run a porch door point lies on', () => {
    const run = (x0: number, z0: number, dx: number, dz: number, len: number): WallRun => ({
      bid: 0, x0, z0, dx, dz, nx: dz, nz: -dx, yaw: 0, u0: 10, u1: 10 + len, top: 7, level: true,
    });
    const a = run(0, 0, 1, 0, 8), b = run(8, 0, 0, 1, 12);
    expect(runAt([a, b], 3, 0.1)?.run).toBe(a);
    expect(runAt([a, b], 3, 0.1)?.u).toBeCloseTo(13, 5);
    expect(runAt([a, b], 8.1, 6)?.run).toBe(b);
    expect(runAt([a, b], 20, 20)).toBeNull();
  });
});

describe('house porches', () => {
  it('put the door on a porch facing the street: raised sill, deck, steps out to the path, posts and a roof', () => {
    const b = building({ mat: MAT.wood, roof: ROOF.gabled, eave: 16.5, top: 19, footprint: rect(0, 0, 9, 12), center: [4.5, 6] });
    const runs = extractWalls([b], bakeWalls(b)).runs.get(0)!;
    // A street 10 m south of the house (z = 12 + 10), 8 m wide.
    const roads = new SegmentGrid([{ points: [[-50, 26], [50, 26]], width: 8 }]);
    const p = facadeParams(b, buildingSeed(b));
    const got = porchFor(b, p, runs, roads, () => false, () => 10, { style: 'craftsman', bid: 0 })!;
    expect(got).not.toBeNull();
    expect(got.porch.nz).toBeGreaterThan(0.9); // the south wall
    expect(got.door.sill).toBeCloseTo(got.porch.deck, 5);
    expect(got.porch.steps).toBeGreaterThanOrEqual(1);
    const plan: HousePlan = {
      bid: 0, kind: 'house', style: 'craftsman', wall: 0x8f9c7c, trim: 0xf0ebdc, roof: 0x4a4744, mat: MAT.wood,
      roofs: roofRects(b.footprint, 0.6, false), slope: 0.6, overhang: 0.6, porch: got.porch, bay: true, chimney: true, balconies: false, tails: true,
    };
    const style = { b, p, wall: [0.4, 0.45, 0.35] as const, parapet: 0 };
    const flat = { heightAt: () => 10 };
    const at = runAt(runs, got.porch.x, got.porch.z)!;
    const withHouse = buildingPieces({ ...style, house: plan }, runs, [{ run: at.run, u: at.u, main: false }], flat);
    const plain = buildingPieces(style, runs, [{ run: at.run, u: at.u, main: false }], flat);
    expect(withHouse.doors).toHaveLength(1);
    expect(withHouse.doors[0].sill).toBeCloseTo(got.porch.deck, 5);
    // Deck top at the threshold, in the far layer.
    const far = withHouse.layers[4];
    let deck = 0;
    for (let i = 0; i < far.n; i++) {
      const o = i * STRIDE;
      if (Math.abs(far.data[o + 1] + far.data[o + 5] / 2 - (b.base + got.porch.deck)) < 0.01 && far.data[o + 3] === BAND.run * 8 + 1) deck++;
    }
    expect(deck).toBeGreaterThanOrEqual(1);
    const total = (x: typeof plain) => x.layers.reduce((n, l) => n + l.n, 0);
    expect(total(withHouse)).toBeGreaterThan(total(plain) + 20);
  });
});
