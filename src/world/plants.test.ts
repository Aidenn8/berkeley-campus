import { describe, expect, it } from 'vitest';
import type * as THREE from 'three';
import { makeStubWorld } from '../data/stub';
import type { Building, World, XZ } from '../data/types';
import { loneOnPaving,
  classifyTexel, createPlantPlanner, flowerGeometry, hedgeGeometry, hedgePieces, ITEM, LANDMARK_GROUND, PLANT_CELL,
  shrubGeometry, siteIndex, underAt, type GroundClass, type PlantCell, type PlantEnv,
} from './plants';
import { pointInPolygon } from './grove';
import { WORLD_TIERS } from './settings';

const hex = (h: number): [number, number, number] => [(h >> 16) & 255, (h >> 8) & 255, h & 255];

/** Every plant item of a planned cell as [x, z, sx]. */
function itemsOf(c: PlantCell, kind: 'hedge' | 'shrub' | 'flower'): [number, number, number][] {
  const a = c[kind], out: [number, number, number][] = [];
  for (let o = 0; o < a.length; o += ITEM) out.push([a[o], a[o + 2], a[o + 4]]);
  return out;
}

/** Plans every cell over the middle of the stub world (±170 m: buildings, paths, the data hedge and bed). */
function planAll(world: World, env: PlantEnv, extra: Partial<Parameters<typeof createPlantPlanner>[0]> = {}): PlantCell[] {
  const planner = createPlantPlanner({ buildings: world.buildings, paths: world.paths, trees: world.trees, details: world.details, ...extra });
  const out: PlantCell[] = [];
  for (let i = Math.floor(-170 / PLANT_CELL); i <= Math.floor(170 / PLANT_CELL); i++) {
    for (let j = Math.floor(-170 / PLANT_CELL); j <= Math.floor(170 / PLANT_CELL); j++) {
      const c = planner.cell(i, j, env);
      if (c) out.push(c);
    }
  }
  return out;
}

const insideAny = (x: number, z: number, bs: readonly Building[]) => bs.some((b) => pointInPolygon(x, z, b.footprint));

function distToSegment(x: number, z: number, [ax, az]: XZ, [bx, bz]: XZ): number {
  const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
  return Math.hypot(x - ax - dx * t, z - az - dz * t);
}

describe('ground classes', () => {
  it('maps the baked palette back to its classes', () => {
    expect(classifyTexel(...hex(0x86b552))).toBe('lawn');
    expect(classifyTexel(...hex(0x5f8a3f))).toBe('planting');
    expect(classifyTexel(...hex(0xe6dccb))).toBe('footway');
    expect(classifyTexel(...hex(0x5a5d63))).toBe('road');
    expect(classifyTexel(...hex(0xa9b17f))).toBe('yard');
    expect(classifyTexel(...hex(0x8e8f55))).toBe('scrub');
    // WebP noise: a few units off still classifies.
    expect(classifyTexel(0x86 + 4, 0xb5 - 3, 0x52 + 5)).toBe('lawn');
    expect(classifyTexel(255, 0, 255)).toBe('other');
  });
});

describe('hedge pieces', () => {
  it('cuts a polyline into pieces of at most 2 m that add up to its length, with a block at each bend', () => {
    const pts: XZ[] = [[0, 0], [7, 0], [7, 5]];
    const ps = hedgePieces(pts);
    const straight = ps.filter((p) => !p.corner);
    expect(straight.every((p) => p.len <= 2 + 1e-9)).toBe(true);
    expect(straight.reduce((s, p) => s + p.len, 0)).toBeCloseTo(12, 6);
    expect(ps.filter((p) => p.corner)).toHaveLength(1);
  });
});

describe('plant models', () => {
  it('carry the attributes the plant shader reads, and stay small', () => {
    for (const g of [hedgeGeometry(), shrubGeometry(), shrubGeometry(true), flowerGeometry()]) {
      for (const a of ['position', 'normal', 'color', 'aPaint', 'aSway', 'aLeaf']) expect(g.getAttribute(a)).toBeTruthy();
      expect(g.getAttribute('position').count / 3).toBeLessThan(200);
      g.computeBoundingBox();
      expect(g.boundingBox!.min.y).toBeGreaterThanOrEqual(-1e-6);
      expect(g.boundingBox!.max.y).toBeLessThanOrEqual(1.0001);
    }
    for (const g of [hedgeGeometry(), shrubGeometry(), shrubGeometry(true), flowerGeometry()]) {
      const n = g.getAttribute('normal');
      let bad = 0;
      for (let i = 0; i < n.count; i++) { const l = Math.hypot(n.getX(i), n.getY(i), n.getZ(i)); if (!(l > 0.9 && l < 1.1)) bad++; }
      expect(bad).toBe(0);
    }
    // The far shrub is much lighter than the near one.
    expect(shrubGeometry(true).getAttribute('position').count).toBeLessThan(shrubGeometry().getAttribute('position').count / 4);
    // Shrubs carry camera-facing leaf cards (aLeaf 2, corner offsets in aCard); far ones a few big ones.
    const leafCodes = (g: THREE.BufferGeometry) => Array.from(g.getAttribute('aLeaf').array as Float32Array);
    expect(leafCodes(shrubGeometry()).filter((v) => v === 2).length).toBeGreaterThanOrEqual(6 * 20);
    const farCards = leafCodes(shrubGeometry(true)).filter((v) => v === 2).length;
    expect(farCards).toBeGreaterThanOrEqual(6 * 6);
    expect(farCards).toBeLessThan(leafCodes(shrubGeometry()).filter((v) => v === 2).length / 3);
    for (const g of [hedgeGeometry(), shrubGeometry(), flowerGeometry()]) expect(g.getAttribute('aCard').itemSize).toBe(4);
  });
});

describe('plant placement', { timeout: 30_000 }, () => {
  const world = makeStubWorld();
  // Everything is planting except a road band; nothing blocked.
  const env: PlantEnv = {
    classify: (_x, z) => (Math.abs(z - 200) < 5 ? 'road' : 'planting') as GroundClass,
    heightAt: (x, z) => world.heightAt(x, z),
  };
  const cells = planAll(world, env);
  const shrubs = cells.flatMap((c) => itemsOf(c, 'shrub'));
  const flowers = cells.flatMap((c) => itemsOf(c, 'flower'));

  it('fills planting ground with shrubs and flower patches', () => {
    expect(shrubs.length).toBeGreaterThan(1000);
    expect(flowers.length).toBeGreaterThan(500);
  });

  it('keeps plants out of footprints', () => {
    expect([...shrubs, ...flowers].filter(([x, z]) => insideAny(x, z, world.buildings))).toEqual([]);
  });

  it('keeps plants off paths and roads', () => {
    const segs: { a: XZ; b: XZ; hw: number }[] = [];
    for (const p of world.paths) for (let i = 0; i + 1 < p.points.length; i++) segs.push({ a: p.points[i], b: p.points[i + 1], hw: p.width / 2 });
    const onPath = shrubs.filter(([x, z, r]) => segs.some((s) => distToSegment(x, z, s.a, s.b) <= s.hw + r * 0.5));
    expect(onPath).toEqual([]);
  });

  it('waits for the ground map', () => {
    const planner = createPlantPlanner({ buildings: world.buildings, paths: world.paths, trees: world.trees });
    expect(planner.cell(0, 0, { classify: () => null, heightAt: () => 0 })).toBeNull();
  });

  it('is deterministic', () => {
    const again = planAll(world, env).flatMap((c) => itemsOf(c, 'shrub'));
    expect(again).toEqual(shrubs);
  });

  it('respects blocked spots (colliders already there)', () => {
    const blockedEnv: PlantEnv = { ...env, blocked: (x, z) => x > 0 && x < 100 && z > 0 && z < 100 };
    const got = planAll(world, blockedEnv).flatMap((c) => [...itemsOf(c, 'shrub'), ...itemsOf(c, 'flower')]);
    expect(got.some(([x, z]) => x > 1 && x < 99 && z > 1 && z < 99)).toBe(false);
  });

  it('keeps clear of landmark buildings and the ground landmarks pave themselves', () => {
    const w = makeStubWorld();
    const lm = w.buildings[3];
    lm.landmark = 'test';
    const got = planAll(w, env).flatMap((c) => [...itemsOf(c, 'shrub'), ...itemsOf(c, 'flower'), ...itemsOf(c, 'hedge')]);
    const sites = siteIndex(w.buildings);
    expect(got.some(([x, z]) => sites.nearLandmark(x, z))).toBe(false);
    expect(got.filter(([x, z]) => LANDMARK_GROUND.some((g) => pointInPolygon(x, z, g)))).toEqual([]);
  });

  it('keeps clear of racks and bins', () => {
    const keepClear = [{ x: 20, z: 20, r: 3 }, { x: -60, z: 130, r: 2 }];
    const got = planAll(world, env, { keepClear }).flatMap((c) => itemsOf(c, 'shrub'));
    for (const k of keepClear) expect(got.some(([x, z]) => Math.hypot(x - k.x, z - k.z) < k.r)).toBe(false);
  });

  it('plants foundation shrubs along walls that face a lawn', () => {
    const lawn: PlantEnv = { classify: () => 'lawn', heightAt: () => 0 };
    const got = planAll(world, lawn).flatMap((c) => itemsOf(c, 'shrub'));
    // Some shrub sits within 2.5 m outside most buildings.
    const near = world.buildings.filter((b) => got.some(([x, z]) => {
      let best = Infinity;
      for (let i = 0; i < b.footprint.length; i++) best = Math.min(best, distToSegment(x, z, b.footprint[i], b.footprint[(i + 1) % b.footprint.length]));
      return best < 2.5 && !pointInPolygon(x, z, b.footprint);
    }));
    expect(near.length).toBeGreaterThan(world.buildings.length * 0.6);
  });

  it('turns data hedges into solid, jumpable pieces and fills data beds', () => {
    const cellsD = planAll(world, { classify: () => 'other', heightAt: () => 0 });
    const hedges = cellsD.flatMap((c) => itemsOf(c, 'hedge'));
    expect(hedges.length).toBeGreaterThan(20);
    const cols = cellsD.flatMap((c) => c.colliders);
    expect(cols.length).toBe(hedges.length);
    for (const c of cols) {
      expect(c.kind).toBe('box');
      if (c.kind === 'box') { expect(c.half[1] * 2).toBeLessThan(1.4); expect(c.walkableTop).toBe(true); }
    }
    // The stub's flower bed spans x -10…10, z -10…-4.
    const fl = cellsD.flatMap((c) => itemsOf(c, 'flower')).filter(([x, z]) => x > -10 && x < 10 && z > -10 && z < -4);
    expect(fl.length).toBeGreaterThan(200);
  });
});

describe('plant tiers', () => {
  it('reduce plants and small props on lower tiers', () => {
    const { low, medium, high } = WORLD_TIERS;
    expect(low.plantFar).toBeLessThan(medium.plantFar);
    expect(medium.plantFar).toBeLessThan(high.plantFar);
    expect(low.plantDensity).toBeLessThan(medium.plantDensity);
    expect(medium.plantDensity).toBeLessThanOrEqual(high.plantDensity);
    expect(low.smallPropFar).toBeLessThanOrEqual(40);
    expect(low.smallPropFar).toBeLessThan(high.smallPropFar);
  });
});

describe('understorey map', () => {
  const world = makeStubWorld();
  const flat = (c: GroundClass): PlantEnv => ({ classify: () => c, heightAt: () => 0 });
  /** A map over the middle of the stub world: shrubs 1.5 m tall east of x = 0, nothing west of it. */
  const under = () => {
    const nx = 200, nz = 200, height = new Uint8Array(nx * nz);
    const u = { x0: -199, z0: -199, cell: 2, nx, nz, height };
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) if (u.x0 + i * 2 > 0) height[j * nx + i] = 15;
    return u;
  };
  const trees = { ...world.trees, under: under() };

  it('reads heights by nearest cell, 0 outside its box', () => {
    const u = trees.under;
    expect(underAt(u, 5.2, 8.9)).toBe(1.5);
    expect(underAt(u, -4, 8.9)).toBe(0);
    expect(underAt(u, 5000, 0)).toBe(0);
  });

  it('decides where shrubs stand and how tall: none where the lidar saw none, none invented along walls', () => {
    const cells = planAll(world, flat('lawn'), { trees, details: undefined });
    let n = 0;
    for (const c of cells) {
      for (let o = 0; o < c.shrub.length; o += ITEM) {
        n++;
        expect(c.shrub[o]).toBeGreaterThan(-1.5);
        expect(c.shrub[o + 5]).toBeGreaterThan(1.1);
        expect(c.shrub[o + 5]).toBeLessThan(1.9);
      }
    }
    expect(n).toBeGreaterThan(500);
  });

  it('keeps paving, streets, paths, footprints and doors clear', () => {
    for (const c of ['plaza', 'footway', 'road', 'parking', 'water', 'sport'] as const) {
      expect(planAll(world, flat(c), { trees, details: undefined }).every((p) => p.shrub.length === 0)).toBe(true);
    }
    const door = { x: 60, z: 60 };
    for (const c of planAll(world, flat('lawn'), { trees, details: undefined, entrances: [door] })) {
      for (const [x, z] of itemsOf(c, 'shrub')) {
        expect(insideAny(x, z, world.buildings)).toBe(false);
        expect(Math.hypot(x - door.x, z - door.z)).toBeGreaterThan(2.5);
        for (const p of world.paths) {
          for (let i = 0; i + 1 < p.points.length; i++) expect(distToSegment(x, z, p.points[i] as XZ, p.points[i + 1] as XZ)).toBeGreaterThan(p.width / 2);
        }
      }
    }
  });

  it('is the same every time', () => {
    expect(planAll(world, flat('lawn'), { trees })).toEqual(planAll(world, flat('lawn'), { trees }));
  });
});

describe('low growth on paving', () => {
  const under = (cells: [number, number][]) => {
    const height = new Uint8Array(25);
    for (const [i, j] of cells) height[j * 5 + i] = 15;
    return { x0: 0, z0: 0, cell: 2, nx: 5, nz: 5, height };
  };
  it('drops a single cell in the middle of a sidewalk', () => {
    expect(loneOnPaving(under([[2, 2]]), 2, 2, () => 'footway')).toBe(true);
  });
  it('keeps a single bush on a lawn and a mass of them beside paving', () => {
    expect(loneOnPaving(under([[2, 2]]), 2, 2, () => 'grass' as never)).toBe(false);
    expect(loneOnPaving(under([[2, 2], [3, 2]]), 2, 2, () => 'footway')).toBe(false);
  });
});
