import { describe, expect, it } from 'vitest';
import { MAT, ROOF, type Building, type FlatsType } from '../data/types';
import { flatsPieces, hasFireEscape, sideRuns, streetSides, type FlatsPlan, type PieceApi } from './flats';
import { facadeParams, type DoorSpec, type WallRun } from './buildingDetail';
import { buildingSeed } from './shellFilter';

const rect = (x0: number, z0: number, x1: number, z1: number): [number, number][] => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
/** Streets as lines: the distance to the nearest. */
const roads = (...lines: ((x: number, z: number) => number)[]) => ({ nearest: (x: number, z: number, max: number) => Math.min(max, ...lines.map((f) => f(x, z))) }) as never;

describe('the street sides of a building', () => {
  const ring = rect(0, 0, 16, 22);
  it('is the wall the street lies in front of, whichever way the ring runs', () => {
    const south = roads((_x, z) => Math.abs(z - 34));
    for (const r of [ring, [...ring].reverse()]) {
      const s = streetSides(r, south);
      expect(s).toHaveLength(1);
      expect(s[0]).toMatchObject({ x: 8, z: 22 });
      expect([s[0].nx, s[0].nz]).toEqual([expect.closeTo(0), expect.closeTo(1)]);
    }
  });
  it('has both walls on a corner, and none away from streets', () => {
    const corner = roads((_x, z) => Math.abs(z - 32), (x) => Math.abs(x - 26));
    const s = streetSides(ring, corner);
    expect(s).toHaveLength(2);
    expect(Math.abs(s[0].nx * s[1].nx + s[0].nz * s[1].nz)).toBeLessThan(0.01);
    expect(streetSides(ring, roads(() => 400))).toEqual([]);
  });
});

describe('blocks of flats by type', () => {
  const b: Building = {
    index: 3, id: 'w3', mat: MAT.stucco, roof: ROOF.flat, roofColor: 0x999999, wallColor: 0xddccbb, base: 10, eave: 19.2, top: 19.2, levels: 3,
    footprint: rect(0, 0, 18, 24), holes: [], center: [9, 12],
  };
  // the south wall, 18 m, and the north one
  const south: WallRun = { bid: 3, x0: 0, z0: 24, dx: 1, dz: 0, nx: 0, nz: 1, yaw: 0, u0: 0, u1: 18, top: 9.2, level: true };
  const north: WallRun = { bid: 3, x0: 18, z0: 0, dx: -1, dz: 0, nx: 0, nz: -1, yaw: Math.PI, u0: 42, u1: 60, top: 9.2, level: true };
  const p = facadeParams(b, buildingSeed(b));
  interface Box { r: WallRun; u: number; v0: number; v1: number; w: number; o0: number; o1: number }
  const build = (type: FlatsType, parts?: string, doors: DoorSpec[] = [], shops: { u0: number; u1: number; top: number }[] = [], index = 3) => {
    const boxes: Box[] = [];
    const api: PieceApi = { box: (_b, r, u, v0, v1, w, o0, o1) => boxes.push({ r, u, v0, v1, w, o0, o1 }), raw: () => {}, layers: [], heightAt: () => 10, shops: () => shops };
    const plan: FlatsPlan = { type, parts, sides: [{ x: 9, z: 24, nx: 0, nz: 1 }] };
    flatsPieces(plan, { b: { ...b, index }, p, wall: [0.6, 0.55, 0.5], parapet: 0 }, [south, north], doors, api);
    return boxes;
  };

  it('takes the runs of a side', () => {
    expect(sideRuns([south, north], { x: 9, z: 24, nx: 0, nz: 1 })).toEqual([south]);
  });

  it('puts every type on the street side only, in front of the wall, at believable sizes', () => {
    for (const t of ['dingbat', 'fifties', 'prewar', 'medit', 'revival', 'infill'] as FlatsType[]) {
      let n = 0;
      for (let i = 0; i < 24; i++) for (const q of build(t, undefined, [], [], i)) {
        n++;
        expect(q.r).toBe(south);
        expect(q.o1).toBeLessThan(2);
        expect(q.o1).toBeGreaterThan(q.o0);
        expect(q.v1).toBeGreaterThan(q.v0);
        expect(q.u - q.w / 2).toBeGreaterThan(-1.6);
        expect(q.u + q.w / 2).toBeLessThan(19.6);
      }
      expect(n, t).toBeGreaterThan(24);
      expect(n / 24, t).toBeLessThan(420);
    }
  });

  it('the same block is built the same way each time', () => {
    expect(build('dingbat')).toEqual(build('dingbat'));
  });

  it('builds the parts photos show instead of its own picks', () => {
    const deep = (q: Box[]) => q.filter((x) => x.o1 > 1.1 && x.w > 15).length; // galleries as long as the wall
    expect(deep(build('dingbat', 'garage gallery bars slab'))).toBeGreaterThan(0);
    const balconies = build('dingbat', 'balconies solid');
    expect(deep(balconies)).toBe(0);
    expect(balconies.some((x) => x.o1 > 1 && x.w < 5)).toBe(true);
    // no carports without the word
    expect(balconies.some((x) => x.v0 < 0.1 && x.w > 2)).toBe(false);
    expect(build('dingbat', 'carport').some((x) => x.v0 < 0.1 && x.w > 2)).toBe(true);
    // prewar: bays stand out of the wall, tiles run along its top
    expect(build('prewar', 'bays').some((x) => x.o1 > 0.5 && x.v1 - x.v0 > 5)).toBe(true);
    expect(build('prewar', '').some((x) => x.o1 > 0.5 && x.v1 - x.v0 > 5)).toBe(false);
    expect(build('prewar', 'tiles').some((x) => x.v1 > 9 && x.w > 17)).toBe(true);
  });

  it('keeps carports clear of the entrance and of shops', () => {
    const door = { run: south, u: 9, w: 1.2, h: 2.2, sill: 0, frame: 0.1, main: true } as unknown as DoorSpec;
    const dark = (q: Box[]) => q.filter((x) => x.v0 < 0.1 && x.o1 < 0.05 && x.w > 2);
    const withDoor = dark(build('dingbat', 'carport', [door]));
    expect(withDoor.length).toBeGreaterThan(0);
    for (const x of withDoor) expect(x.u + x.w / 2 < 8.4 || x.u - x.w / 2 > 9.6).toBe(true);
    for (const x of dark(build('dingbat', 'carport', [], [{ u0: 0, u1: 9, top: 3.7 }]))) expect(x.u - x.w / 2).toBeGreaterThan(9);
  });

  it('keeps bays, volumes and balconies off the shop fronts and their signs', () => {
    const shop = { u0: 0.5, u1: 17.5, top: 4.4 }; // higher than the first floor: the street falls along the wall
    for (const t of ['prewar', 'infill', 'medit'] as FlatsType[]) for (let i = 0; i < 40; i++) {
      const open = build(t, undefined, [], [], i), over = build(t, undefined, [], [shop], i);
      for (const q of over) if (q.o1 > 0.25) expect(q.v0, t + i).toBeGreaterThan(shop.top - 0.05);
      // the stacks are still there, one floor up
      expect(over.some((q) => q.o1 > 0.45 && q.v0 < 8)).toBe(open.some((q) => q.o1 > 0.45 && q.v0 < 8 && q.v1 > 6.2));
    }
  });

  it('hangs a fire escape on some prewar blocks only', () => {
    const share = (type: FlatsType, levels: number) => { let n = 0; for (let i = 0; i < 400; i++) if (hasFireEscape({ type, sides: [] }, i, levels)) n++; return n / 400; };
    expect(share('prewar', 4)).toBeGreaterThan(0.08);
    expect(share('prewar', 4)).toBeLessThan(0.35);
    expect(share('prewar', 2)).toBe(0);
    expect(share('dingbat', 4) + share('fifties', 4) + share('infill', 5)).toBe(0);
    expect(hasFireEscape({ type: 'prewar', parts: 'escape', sides: [] }, 1, 4)).toBe(true);
    expect(hasFireEscape({ type: 'prewar', parts: 'bays', sides: [] }, 1, 4)).toBe(false);
  });
});
