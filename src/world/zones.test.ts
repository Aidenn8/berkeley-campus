import { describe, expect, it } from 'vitest';
import { MAT, PART, ROOF, type Building, type BuildingZone, type MeshChunk, type XZ } from '../data/types';
import { createPhysics } from '../engine/physics/world';
import { extractWalls, facadeParams, runWindows, SILL_CLEAR, wallRunRanges, zoneKey } from './buildingDetail';
import { splitShell } from './shellFilter';
import { gableColliders, worldColliders } from './colliders';
import { makeStubWorld } from '../data/stub';
import { buildingSolids, insideBuilding, keyhole, zoneArea, zoneBehind, zoneViews, zonesAt } from './zones';

// A podium 30 x 20 m and 8 m high with a tower 20 m high on its west third, and a lean-to on the tower's roof edge.
const rect = (x0: number, z0: number, x1: number, z1: number): XZ[] => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
const zone = (ring: XZ[], eave: number, more: Partial<BuildingZone> = {}): BuildingZone => ({ roof: ROOF.flat, eave: 10 + eave, top: 10 + eave, ring, holes: [], ...more });
const make = (zones: BuildingZone[], more: Partial<Building> = {}): Building => ({
  index: 0, id: 'w1', mat: MAT.concrete, roof: ROOF.flat, roofColor: 0x888888, wallColor: 0xddccbb, base: 10, eave: zones[0].eave,
  top: Math.max(...zones.map((z) => z.top)), levels: 5, floor: 4, footprint: rect(0, 0, 30, 20), holes: [], center: [15, 10], zones, ...more,
});

/** Wall quads a-b-top(b)-top(a) as pipeline/bake/shells.py writes them; heights above the base. */
function chunkOf(walls: { a: XZ; b: XZ; u: number; lo: [number, number]; hi: [number, number]; zone: number; part?: number }[]): MeshChunk {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], part: number[] = [], zones: number[] = [], idx: number[] = [];
  for (const w of walls) {
    const len = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]);
    const n = [(w.b[1] - w.a[1]) / len, 0, -(w.b[0] - w.a[0]) / len];
    const i = pos.length / 3;
    for (const [p, u, v] of [[w.a, w.u, w.lo[0]], [w.b, w.u + len, w.lo[1]], [w.b, w.u + len, w.hi[1]], [w.a, w.u, w.hi[0]]] as [XZ, number, number][]) {
      pos.push(p[0], 10 + v, p[1]); nor.push(...n); uv.push(u, v); part.push(w.part ?? PART.wall); zones.push(w.zone);
    }
    if (w.lo[1] < w.hi[1]) idx.push(i, i + 1, i + 2); // the bake leaves out triangles of no height
    if (w.lo[0] < w.hi[0]) idx.push(i, i + 2, i + 3);
  }
  const nv = part.length;
  return {
    min: [0, 0, 0], max: [0, 0, 0], position: Float32Array.from(pos), normal: Float32Array.from(nor), uv: Float32Array.from(uv),
    mat: new Uint8Array(nv), part: Uint8Array.from(part), bid: new Uint16Array(nv), zone: Uint8Array.from(zones), index: Uint32Array.from(idx),
  };
}

const tower = zone(rect(0, 0, 10, 20), 20), podium = zone(rect(10, 0, 30, 20), 8);
const b = make([podium, tower]);
// South front (z = 0): tower then podium on one line; the tower's east wall stands on the podium's roof.
const front = [
  { a: [0, 0] as XZ, b: [10, 0] as XZ, u: 0, lo: [0, 0] as [number, number], hi: [20, 20] as [number, number], zone: 1 },
  { a: [10, 0] as XZ, b: [30, 0] as XZ, u: 10, lo: [0, 0] as [number, number], hi: [8, 8] as [number, number], zone: 0 },
  { a: [10, 0] as XZ, b: [10, 20] as XZ, u: 10, lo: [8, 8] as [number, number], hi: [20, 20] as [number, number], zone: 1 },
];

describe('walls of a building of several masses', () => {
  it('runs stop where the mass changes, and walls on a lower roof start there', () => {
    const runs = extractWalls([b], chunkOf(front)).runs.get(0)!;
    expect(runs).toHaveLength(3);
    const t = runs.find((r) => r.zone === 1 && r.bottom === 0)!, p = runs.find((r) => r.zone === 0)!, up = runs.find((r) => r.bottom! > 1)!;
    expect([t.u0, t.u1, t.top]).toEqual([0, 10, 20]);
    expect([p.u0, p.u1, p.top]).toEqual([10, 30, 8]);
    expect([up.zone, up.u0, up.u1, up.bottom, up.top]).toEqual([1, 10, 30, 8, 20]);
    for (const r of runs) expect(r.level).toBe(true);
    const ranges = wallRunRanges([b], chunkOf(front));
    expect([...ranges.slice(0, 3)]).toEqual([0, 10, 0]);
    expect([...ranges.slice(8 * 3, 8 * 3 + 3)]).toEqual([10, 30, 8]);
  });

  it('a wall over a pitched roof starts at the highest point of its foot, also where it runs out to nothing', () => {
    const steep = [
      { a: [0, 0] as XZ, b: [10, 0] as XZ, u: 0, lo: [4, 12] as [number, number], hi: [12, 12] as [number, number], zone: 1 }, // no height at b
      { a: [10, 0] as XZ, b: [20, 0] as XZ, u: 10, lo: [12, 5] as [number, number], hi: [12, 12] as [number, number], zone: 1 }, // none at a
    ];
    const runs = extractWalls([make([podium, zone(rect(0, 0, 20, 20), 12)])], chunkOf(steep)).runs.get(0)!;
    expect(runs.map((r) => r.bottom)).toEqual([12]);
    expect(runs[0].u1 - runs[0].u0).toBeCloseTo(20);
  });

  it('windows keep the floors of the building and stay clear of the roof below', () => {
    const runs = extractWalls([b], chunkOf(front)).runs.get(0)!;
    const p = facadeParams(zoneViews(b)[1], 0.3);
    const at = (bottom: number) => runWindows(runs.find((r) => r.zone === 1 && r.bottom === bottom)!, p, 0);
    const ground = at(0), up = at(8);
    expect(up.length).toBeGreaterThan(0);
    for (const c of up) expect(c.v0).toBeGreaterThanOrEqual(8 + SILL_CLEAR);
    const sills = new Set(ground.map((c) => c.v0));
    for (const c of up) expect(sills.has(c.v0)).toBe(true);
    expect(Math.min(...ground.map((c) => c.v0))).toBeLessThan(4);
  });

  it('plant rooms get a range no window fits in', () => {
    const r = wallRunRanges([make([podium, { ...tower, blank: true }])], chunkOf(front));
    expect([...r.slice(0, 2)]).toEqual([-2, -1]);
    expect(r[4 * 3 + 1]).toBe(30); // the podium keeps its own
  });

  it('parapets are told apart by mass', () => {
    const w = extractWalls([b], chunkOf([{ a: [10, 0], b: [30, 0], u: 10, lo: [8, 8], hi: [8.6, 8.6], zone: 0, part: PART.trim }]));
    expect(w.parapetTop.get(zoneKey(0, 0))).toBeCloseTo(18.6);
    expect(w.parapetTop.has(zoneKey(0, 1))).toBe(false);
  });
});

describe('walking on a building of several masses', () => {
  it('one solid per mass: the podium roof is a floor, the tower a wall', () => {
    const s = buildingSolids(b);
    expect(s.map((q) => q.yMax)).toEqual([18, 30]);
    const ph = createPhysics({ heightAt: () => 10, ponds: [], creeks: [] } as never);
    for (const q of s) ph.addCollider({ kind: 'prism', ...q });
    expect(ph.groundAt(20, 10, 40)).toBeCloseTo(18);
    expect(ph.groundAt(5, 10, 40)).toBeCloseTo(30);
    expect(ph.groundAt(40, 10, 40)).toBeCloseTo(10);
  });

  it('courtyards are open ground, and parts over a passage leave it free', () => {
    const court = make([zone(rect(0, 0, 30, 20), 8, { holes: [rect(10, 5, 20, 15).reverse()] })], { holes: [rect(10, 5, 20, 15).reverse()] });
    const over = make([zone(rect(0, 0, 10, 20), 8), zone(rect(10, 0, 30, 20), 8, { lo: 14 })]);
    const world = (q: Building) => {
      const ph = createPhysics({ heightAt: () => 10, ponds: [], creeks: [] } as never);
      for (const k of buildingSolids(q)) ph.addCollider({ kind: 'prism', ...k });
      return ph;
    };
    expect(world(court).groundAt(15, 10, 40)).toBeCloseTo(10);
    expect(world(court).groundAt(5, 10, 40)).toBeCloseTo(18);
    expect(world(over).capsuleFree(20, 10, 10)).toBe(true);
    expect(world(over).capsuleFree(5, 10, 10)).toBe(false);
    expect(world(over).groundAt(20, 10, 40)).toBeCloseTo(18);
  });

  it('every building of the shipped world gives solids with a floor and a top', () => {
    const w = makeStubWorld();
    w.buildings[0].zones = [zone(rect(0, 0, 10, 20), 8), zone(rect(10, 0, 30, 20), 12, { roof: ROOF.hipped, top: 26 })];
    const { list, counts } = worldColliders(w);
    expect(list.filter((c) => c.kind === 'prism').length).toBe(counts.buildings + 1);
  });

  it('a gable end over a lower roof is a wall up to its slope', () => {
    // The tower has a gabled roof (eave 8 m up, as high as the podium's roof, ridge 14 m): its east end is all gable.
    const q = make([podium, { ...tower, roof: ROOF.gabled, eave: 18, top: 24 }]);
    const c = chunkOf([{ a: [10, 0], b: [10, 10], u: 0, lo: [8, 8], hi: [8, 14], zone: 1 }, { a: [10, 10], b: [10, 20], u: 10, lo: [8, 8], hi: [14, 8], zone: 1 }]);
    const ph = createPhysics({ heightAt: () => 10, ponds: [], creeks: [] } as never);
    for (const k of gableColliders({ buildings: [q], shells: [c] })) ph.addCollider(k);
    expect(ph.capsuleFree(9.8, 18.1, 10)).toBe(false);
    expect(ph.capsuleFree(11, 18.1, 10)).toBe(true);
    expect(ph.capsuleFree(9.8, 24.5, 10)).toBe(true);
    const flat = make([podium, tower]);
    expect(gableColliders({ buildings: [flat], shells: [c] })).toEqual([]);
  });

  it('walkable roof meshes are the pitched masses only', () => {
    const q = make([podium, { ...tower, roof: ROOF.hipped }]);
    const c = chunkOf([{ a: [0, 0], b: [10, 0], u: 0, lo: [20, 20], hi: [22, 22], zone: 1, part: PART.roof }, { a: [10, 0], b: [30, 0], u: 0, lo: [8, 8], hi: [9, 9], zone: 0, part: PART.roof }]);
    expect(splitShell([q], c).roofs.length).toBe(6);
  });
});

describe('zone helpers', () => {
  it('a keyhole ring covers the ring less its holes', () => {
    const ring = rect(0, 0, 30, 20), holes = [rect(3, 3, 8, 8).reverse(), rect(18, 5, 26, 15)];
    const k = keyhole(ring, holes);
    let a = 0;
    for (let i = 0, j = k.length - 1; i < k.length; j = i++) a += k[j][0] * k[i][1] - k[i][0] * k[j][1];
    expect(Math.abs(a / 2)).toBeCloseTo(600 - 25 - 80);
    expect(zoneArea({ ring, holes })).toBeCloseTo(600 - 25 - 80);
  });

  it('finds the mass at a point, behind a front and round the eye', () => {
    expect(zonesAt(b, 5, 5)).toEqual([1]);
    expect(zonesAt(b, 25, 5)).toEqual([0]);
    expect(zonesAt(b, 50, 5)).toEqual([]);
    expect(zoneBehind(b, 5, 0, 0, -1)).toBe(1);
    expect(zoneBehind(b, 25, 0, 0, -1)).toBe(0);
    expect(insideBuilding(b, 5, 25, 5)).toBe(true);
    expect(insideBuilding(b, 25, 25, 5)).toBe(false); // above the podium's roof
  });

  it('a view is the building with the mass in place of the whole', () => {
    const [p, t] = zoneViews(b);
    expect([p.eave, t.eave, t.levels, p.levels]).toEqual([18, 30, 5, 2]);
    expect(t.footprint).toBe(tower.ring);
    const one = make([podium], { zones: undefined });
    expect(zoneViews(one)).toEqual([one]);
  });
});
