import { describe, expect, it } from 'vitest';
import { MAT, PART, ROOF, type Building, type Facade, type MeshChunk, type Shop, type Shops } from '../data/types';
import { decodeShops, type ShopsJson } from '../data/load';
import {
  doorAt, frontLines, frontOnWall, frontPieces, frontUnits, kerbDistance, lettering, packRows, shopHolesFor, shopMask, shopOpen,
  shopSpan, signLayout, linesByBuilding, FRONT_RISE, type FrontInput, type FrontLine,
} from './shopfronts';
import { buildingPieces, facadeParams, runWindows, type WallRun } from './buildingDetail';

function shop(o: Partial<Shop> = {}): Shop {
  return { name: 'Mezzo', cat: 'cafe', front: 0, s0: 0, s1: 6, bg: 0x3e2a1e, fg: 0xf2e6cc, key: 42, brand: false, seats: false, ...o };
}

function bld(index: number, ring: [number, number][], o: Partial<Building> = {}): Building {
  return {
    index, id: `w${index}`, mat: MAT.stucco, roof: ROOF.flat, roofColor: 0x888888, wallColor: 0xddccbb, base: 10, eave: 22, top: 22,
    levels: 4, footprint: ring, holes: [], center: [0, 0], ...o,
  };
}

describe('opening hours', () => {
  const s = shop({ hours: [[11, 22], [11, 22], [11, 22], [11, 22], [11, 26], [12, 26], null] });
  it('uses the day span, Monday first in the data and Sunday = 0 in the game', () => {
    expect(shopSpan(s, 1)).toEqual([11, 22]); // Monday
    expect(shopSpan(s, 0)).toBeNull(); // Sunday
    expect(shopOpen(s, 1, 12)).toBe(true);
    expect(shopOpen(s, 1, 10.9)).toBe(false);
    expect(shopOpen(s, 1, 22)).toBe(false);
  });
  it('counts late closings from the day before', () => {
    // Friday 11-26 -> open Saturday 01:30, closed Saturday 02:30
    expect(shopOpen(s, 6, 1.5)).toBe(true);
    expect(shopOpen(s, 6, 2.5)).toBe(false);
    // Saturday 12-26 -> open early Sunday although Sunday itself is closed
    expect(shopOpen(s, 0, 1)).toBe(true);
    expect(shopOpen(s, 0, 13)).toBe(false);
  });
  it('falls back to category hours', () => {
    const bank = shop({ cat: 'bank', hours: undefined });
    expect(shopOpen(bank, 3, 10)).toBe(true);
    expect(shopOpen(bank, 3, 18)).toBe(false);
    expect(shopOpen(bank, 0, 10)).toBe(false); // Sunday
    const bar = shop({ cat: 'bar', hours: undefined });
    expect(shopOpen(bar, 6, 1)).toBe(true); // Friday night into Saturday
    expect(shopOpen(bar, 2, 11)).toBe(false);
  });
});

describe('units and signs on a front', () => {
  it('fills the gaps with plain units and keeps the shops', () => {
    const u = frontUnits(30, [shop({ s0: 6, s1: 12 }), shop({ name: 'B', s0: 12.5, s1: 18 })]);
    expect(u[0]).toMatchObject({ shop: null, s0: 0, s1: 6 });
    expect(u[1].shop?.name).toBe('Mezzo');
    // the 0.5 m gap goes to the first shop
    expect(u[1].s1).toBe(12.5);
    expect(u[2].shop?.name).toBe('B');
    // 12 m left: two plain units of at most 8 m
    expect(u.slice(3).map((x) => x.shop)).toEqual([null, null]);
    expect(u[u.length - 1].s1).toBe(30);
    for (let i = 1; i < u.length; i++) expect(u[i].s0).toBeCloseTo(u[i - 1].s1);
  });
  it('sizes the fascia to the name, never past the pilasters', () => {
    const short = signLayout(6, 2);
    const long = signLayout(6, 14);
    expect(short.w).toBeLessThan(long.w);
    expect(long.w).toBeLessThanOrEqual(6 - 0.2 + 1e-9);
    expect(short.w).toBeGreaterThanOrEqual(1.8 - 1e-9);
    expect(signLayout(1.0, 10).w).toBeLessThanOrEqual(1.0);
    expect(signLayout(6, 3).h).toBeCloseTo(0.62);
  });
  it('puts the door inside the unit', () => {
    for (const w of [2.5, 4, 7.5]) for (let k = 0; k < 6; k++) {
      const d = doorAt(w, k);
      expect(d - 0.5).toBeGreaterThanOrEqual(0);
      expect(d + 0.5).toBeLessThanOrEqual(w);
    }
  });
  it('picks plain lettering by category', () => {
    expect(lettering(shop({ cat: 'books' })).font).toMatch(/Garamond/);
    expect(lettering(shop({ cat: 'fastfood' })).upper).toBe(true);
  });
  it('packs atlas rows without overlap', () => {
    const { rects, height } = packRows([1000, 2000, 1500, 300, 4000], 4096, 68);
    for (let i = 0; i < rects.length; i++) {
      const a = rects[i];
      expect(a.x + a.w).toBeLessThanOrEqual(4096);
      expect(a.y + a.h).toBeLessThanOrEqual(height);
      for (let j = 0; j < i; j++) {
        const b = rects[j];
        const overlap = a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
        expect(overlap).toBe(false);
      }
    }
  });
  it('measures sidewalk depth to the kerb', () => {
    expect(kerbDistance(0, 10, [{ width: 10, points: [[-50, 0], [50, 0]] }])).toBeCloseTo(5);
  });
});

describe('fronts on walls', () => {
  // a 20 x 12 m block; its south wall (z = 12) faces a street
  const b = bld(0, [[0, 0], [0, 12], [20, 12], [20, 0]]);
  const shops: Shops = { fronts: [{ building: 0, a: [2, 12], c: [18, 12], n: [0, 1], street: 'Durant Avenue' }], list: [shop({ s0: 2, s1: 8 })] };
  const flat = () => 10;
  const [line] = frontLines(shops, [b], flat);

  it('reaches 3.75 m over the sidewalk, or the whole wall on one-storey shops', () => {
    expect(line.top).toBeCloseTo(FRONT_RISE);
    expect(line.length).toBeCloseTo(16);
    const [rise] = frontLines(shops, [b], () => 11); // sidewalk 1 m above the wall base
    expect(rise.top).toBeCloseTo(FRONT_RISE + 1);
    const [low] = frontLines(shops, [bld(0, b.footprint, { eave: 13.5 })], flat);
    expect(low.top).toBeCloseTo(3.25);
  });

  it('finds its u range on the wall it lies on, and only there', () => {
    // wall from (0, 12) to (20, 12) with u running from 100
    const wall = { x0: 0, z0: 12, u0: 100, u1: 120, dx: 1, dz: 0, nx: 0, nz: 1 };
    const r = frontOnWall(line, wall)!;
    expect(r[0]).toBeCloseTo(102);
    expect(r[1]).toBeCloseTo(118);
    // u running the other way along the same wall
    const back = frontOnWall(line, { x0: 20, z0: 12, u0: 0, u1: 20, dx: -1, dz: 0, nx: 0, nz: 1 })!;
    expect(back[0]).toBeCloseTo(2);
    expect(back[1]).toBeCloseTo(18);
    expect(frontOnWall(line, { ...wall, nz: -1 })).toBeNull(); // the inside face
    expect(frontOnWall(line, { ...wall, z0: 0 })).toBeNull(); // the north wall
  });

  it('masks the facade where the front is, in the shell u of each wall quad', () => {
    // one wall quad along z = 12 (u 100..120), one on the east wall
    const position = new Float32Array([0, 10, 12, 20, 10, 12, 20, 22, 12, 0, 22, 12, 20, 10, 12, 20, 10, 0, 20, 22, 0, 20, 22, 12]);
    const normal = new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0]);
    const uv = new Float32Array([100, 0, 120, 0, 120, 12, 100, 12, 120, 0, 132, 0, 132, 12, 120, 12]);
    const chunk: MeshChunk = {
      min: [0, 10, 0], max: [20, 22, 12], position, normal, uv,
      mat: new Uint8Array(8), part: new Uint8Array(8).fill(PART.wall), bid: new Uint16Array(8), index: new Uint32Array([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]),
    };
    const m = shopMask(chunk, linesByBuilding([line]));
    for (let v = 0; v < 4; v++) {
      expect(m[v * 3] / 50).toBeCloseTo(102, 1);
      expect(m[v * 3 + 1] / 50).toBeCloseTo(118, 1);
      expect(m[v * 3 + 2] / 50).toBeCloseTo(FRONT_RISE, 1);
    }
    for (let v = 4; v < 8; v++) expect([m[v * 3], m[v * 3 + 1], m[v * 3 + 2]]).toEqual([0, 0, 0]);
  });

  it('masks walls that bring their own windows, on chunks whose normals are rounded', () => {
    const wall = (a: [number, number], c: [number, number], n: [number, number], clear: boolean): Facade => ({ building: 0, a, c, n, clear, boxes: [], fine: [], quads: [], polys: [], signs: [] });
    const shops2: Shops = { fronts: [], list: [], facades: [wall([0, 12], [20, 12], [0, 1], true), wall([0, 0], [20, 0], [0, -1], false)] };
    const lines = frontLines(shops2, [b], flat);
    expect(lines).toHaveLength(1); // only the cleared wall
    expect(lines[0]).toMatchObject({ clear: true, front: -1 });
    const position = new Float32Array([0, 10, 12, 20, 10, 12, 20, 22, 12, 0, 22, 12]);
    const normal = new Float32Array(12).map((_, i) => (i % 3 === 2 ? 0.9921 : i % 3 === 0 ? 0.0157 : 0)); // as decoded from bytes
    const uv = new Float32Array([100, 0, 120, 0, 120, 12, 100, 12]);
    const m = shopMask({
      min: [0, 10, 0], max: [20, 22, 12], position, normal, uv, mat: new Uint8Array(4), part: new Uint8Array(4).fill(PART.wall), bid: new Uint16Array(4), index: new Uint32Array([0, 1, 2, 0, 2, 3]),
    }, linesByBuilding(lines));
    expect(m[2] / 50).toBeGreaterThan(400); // over any wall: told apart from a shop front's height
    expect([m[0] / 50, m[1] / 50]).toEqual([expect.closeTo(100, 1), expect.closeTo(120, 1)]);
  });

  it('lets building detail leave out ground-floor frames and doors there', () => {
    const run: WallRun = { bid: 0, x0: 0, z0: 12, dx: 1, dz: 0, nx: 0, nz: 1, yaw: 0, u0: 100, u1: 120, top: 12, level: true };
    const holes = shopHolesFor([run], [line]);
    expect(holes.get(run)).toEqual([{ u0: expect.closeTo(102), u1: expect.closeTo(118), top: FRONT_RISE }]);
    const bb = bld(0, b.footprint);
    const p = facadeParams(bb, 0.37);
    const style = { b: bb, p, wall: [0.7, 0.6, 0.5] as const, parapet: 0 };
    const ctx = { heightAt: () => 10 };
    const plain = buildingPieces(style, [run], [{ run, u: 110, main: true }], ctx);
    const withShops = buildingPieces(style, [run], [{ run, u: 110, main: true }], ctx, holes);
    expect(plain.doors.length).toBe(1);
    expect(withShops.doors.length).toBe(0);
    // windows: those over the front's ground floor go, the upper ones stay
    const cells = runWindows(run, p, 0.16);
    const low = cells.filter((c) => c.v0 < FRONT_RISE + 0.15 && c.uc + c.w / 2 > 102 && c.uc - c.w / 2 < 118).length;
    expect(low).toBeGreaterThan(0);
    expect(plain.windows - withShops.windows).toBe(low);
  });

  it('builds a front: glass, door, sign; open shops are lit, closed ones dark', () => {
    const atlas = () => ({ uv: [0, 0, 0.1, 0.02] as [number, number, number, number], aspect: 5 });
    const input = (open: boolean, night: boolean): FrontInput => ({
      line, units: frontUnits(line.length, shops.list), wall: [0.7, 0.6, 0.5], base: 10, heightAt: flat, sidewalk: () => 5,
      state: () => ({ open, night }), night, text: atlas, nameKey: (s) => s.name, neonKey: (w) => w, full: true, seating: true,
    });
    const day = frontPieces(input(true, false));
    expect(day.signs.some((s) => s.mode === 0)).toBe(true);
    expect(day.panes.length).toBeGreaterThan(0);
    const mezzo = day.panes.filter((p) => p.cat === 0);
    expect(mezzo.every((p) => p.light === 1)).toBe(true);
    const night = frontPieces(input(false, true));
    expect(night.panes.filter((p) => p.cat === 0).every((p) => p.light < 0.35)).toBe(true);
    // light spill on the sidewalk only at night, in front of the wall, within the sidewalk
    expect(day.spills.length).toBe(0);
    const lit = frontPieces(input(true, true));
    expect(lit.spills.length).toBeGreaterThan(0);
    for (const sp of lit.spills) {
      expect(sp.depth).toBeLessThanOrEqual(4.75);
      expect(sp.k).toBeGreaterThan(0);
      expect(sp.nx * line.nx + sp.nz * line.nz).toBeCloseTo(1, 5);
    }
    // every piece stands in front of the wall line (z >= 12), within the front's span
    for (const bx of day.boxes) expect(bx.z).toBeGreaterThan(11.9);
    for (const pn of day.panes) expect(pn.x).toBeGreaterThan(1.9);
    // signs and awnings only on the low tier
    const low = frontPieces({ ...input(true, false), full: false });
    expect(low.boxes.length).toBe(0);
    expect(low.panes.length).toBe(0);
    expect(low.signs.length).toBeGreaterThan(0);
  });
});

describe('fronts described from photos', () => {
  const b = bld(0, [[0, 0], [0, 12], [20, 12], [20, 0]]);
  const atlas = () => ({ uv: [0, 0, 0.1, 0.02] as [number, number, number, number], aspect: 5 });
  const build = (shops: Shops) => {
    const [line] = frontLines(shops, [b], () => 10), f = shops.fronts[0];
    return frontPieces({
      line, units: frontUnits(line.length, shops.list, f.units), wall: [0.7, 0.6, 0.5], base: 10, heightAt: () => 10, sidewalk: () => 5,
      state: () => ({ open: true, night: false }), night: false, text: atlas, nameKey: (s) => s.name, neonKey: (w) => w, full: true, seating: false, style: f.style,
    });
  };
  const front = (o: Partial<Shops['fronts'][0]> = {}): Shops['fronts'][0] => ({ building: 0, a: [0, 12], c: [20, 12], n: [0, 1], street: 'Telegraph Avenue', ...o });

  it('keeps the units the data names: empty, lobby, quiet, plain wall', () => {
    const known = [{ s0: 0, s1: 6, kind: 'empty' }, { s0: 12, s1: 20, kind: 'wall' }] as const;
    const u = frontUnits(20, [shop({ s0: 6, s1: 12 })], [...known]);
    expect(u.map((x) => [x.s0, x.s1, x.shop?.name ?? x.kind])).toEqual([[0, 6, 'empty'], [6, 12, 'Mezzo'], [12, 20, 'wall']]);
    // nothing is built on a plain wall: the wall stays
    const pc = build({ fronts: [front({ units: [...known] })], list: [shop({ s0: 6, s1: 12 })] });
    for (const p of pc.panes) expect(p.x).toBeLessThan(12.1);
    // only the shop has a name
    expect(pc.signs.filter((s) => s.mode === 0 && s.yaw === pc.signs[0].yaw).every((s) => s.x > 6 && s.x < 12)).toBe(true);
  });

  it('builds the shop front the photos show: height, glass, colours, letters or no sign', () => {
    const list = [shop({ s0: 0, s1: 20 })];
    const plain = build({ fronts: [front()], list }), tall = build({ fronts: [front({ style: { h: 5, glaze: 4.2, letters: true } })], list });
    const top = (pc: typeof plain) => Math.max(...pc.panes.map((p) => p.y + p.h));
    expect(frontLines({ fronts: [front({ style: { h: 5 } })], list }, [b], () => 10)[0].top).toBeCloseTo(5);
    expect(top(tall)).toBeGreaterThan(top(plain) + 0.5);
    expect(tall.signs[0].mode).toBe(2);
    expect(build({ fronts: [front({ style: { sign: false } })], list }).signs.filter((s) => s.mode !== 1)).toHaveLength(0);
  });
});

describe('decodeShops', () => {
  it('maps fronts and drops ones on unknown buildings', () => {
    const j: ShopsJson = {
      fronts: [{ b: 5, a: [0, 0], c: [10, 0], n: [0, 1], street: 'X' }, { b: 0, a: [0, 0], c: [10, 0], n: [0, 1], street: 'Y' }],
      list: [
        { name: 'Gone', cat: 'cafe', f: 0, s0: 0, s1: 5, bg: 1, fg: 2, key: 3 },
        { name: 'Kept', cat: 'bar', f: 1, s0: 1, s1: 6, bg: 1, fg: 2, key: 4, aw: 9, brand: 1, hours: [[1, 2], 0, 0, 0, 0, 0, 0], seats: 1 },
      ],
    };
    const s = decodeShops(j, 2);
    expect(s.fronts.length).toBe(1);
    expect(s.list).toEqual([{ name: 'Kept', cat: 'bar', front: 0, s0: 1, s1: 6, bg: 1, fg: 2, key: 4, brand: true, seats: true, awning: 9, hours: [[1, 2], null, null, null, null, null, null] }]);
  });
  it('reads units, styles and described walls', () => {
    const s = decodeShops({
      fronts: [{ b: 0, a: [0, 0], c: [10, 0], n: [0, 1], street: 'Y', units: [[0, 4, 1], [4, 10, 2]], style: { h: 4 } }], list: [],
      facades: [{ b: 0, a: [0, 0], c: [10, 0], n: [0, 1], clear: 1, boxes: [1, 0, 2, 1, 0, 0.1, 0xff0000] }, { b: 9, a: [0, 0], c: [10, 0], n: [0, 1] }],
    } as unknown as ShopsJson, 2);
    expect(s.fronts[0].units!.map((u) => [u.s0, u.s1])).toEqual([[0, 4], [4, 10]]);
    expect(new Set(s.fronts[0].units!.map((u) => u.kind)).size).toBe(2);
    expect(s.fronts[0].style).toEqual({ h: 4 });
    expect(s.facades).toHaveLength(1);
    expect(s.facades![0]).toMatchObject({ building: 0, clear: true });
  });
});

export type { FrontLine };
