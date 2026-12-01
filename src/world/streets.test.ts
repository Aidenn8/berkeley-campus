import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { Traffic } from '../data/types';
import { decodeWorld, gunzip, type WorldFile } from '../data/load';
import { buildLaneGraph } from '../traffic/lanes';
import { planSignals, Signals } from '../traffic/signals';
import type { LightState, SignalState } from '../traffic/types';
import { crossTraffic, dividedTraffic } from '../traffic/vehicles/testNets';
import { makeRenderHeights } from './heights';
import {
  BLADE_H, buildGround, crosswalkStyle, dashes, faceDir, fastHeights, hasCentreLine, junctionShapes, KERB_H, kerbTopAt,
  planStreets, pointInPoly, ROAD_LIFT, runStations, SegGrid, signalApproaches, straightExit, streetNames, walkHeight, yawFacing,
  type StreetPlan,
} from './streetsPlan';
import { buildProps, createSignAtlas, headLamp, LAMP, lampFor, pedLamp, plateShape } from './streets';

const flat = () => 0;
const plan = (t: Traffic, signs: Parameters<typeof planStreets>[2]['signs'] = []): StreetPlan => planStreets(t, buildLaneGraph(t), { heightAt: flat, signs });

/** Distance from (x, z) to an edge's centre line. */
function centreDist(t: Traffic, edge: number, x: number, z: number): number {
  const p = t.edges[edge].points;
  let best = Infinity;
  for (let i = 1; i < p.length; i++) {
    const [ax, az] = p[i - 1], vx = p[i][0] - ax, vz = p[i][1] - az, l2 = vx * vx + vz * vz;
    const u = l2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / l2)) : 0;
    best = Math.min(best, Math.hypot(x - ax - vx * u, z - az - vz * u));
  }
  return best;
}

describe('street plan: junctions and kerbs', () => {
  it('rounds each corner of a plus junction and the asphalt outline contains the node', () => {
    const t = crossTraffic();
    const { junctions, ends } = junctionShapes(t);
    const j = junctions[0];
    expect(j.corners).toHaveLength(4);
    expect(j.corners.every((c) => c.kind === 'fillet')).toBe(true);
    expect(pointInPoly(0, 0, j.ring)).toBe(true);
    // Mouths clear the crossing roads' kerbs (half width 5.5 m) plus the corner.
    for (const id of j.ends) expect(ends[id].mouth).toBeGreaterThan(5.5);
    // Fillet ends lie on the kerbs of the two roads they join.
    for (const c of j.corners) {
      const [x0, z0] = c.pts[0], [x1, z1] = c.pts[c.pts.length - 1];
      expect(centreDist(t, ends[c.left].edge, x0, z0)).toBeCloseTo(t.edges[ends[c.left].edge].width / 2, 3);
      expect(centreDist(t, ends[c.right].edge, x1, z1)).toBeCloseTo(t.edges[ends[c.right].edge].width / 2, 3);
    }
  });

  it('runs kerbs with the sidewalk on the right of travel, outside the carriageway', () => {
    const t = crossTraffic();
    const p = plan(t);
    expect(p.runs.length).toBeGreaterThan(8);
    for (const r of p.runs) {
      for (let i = 0; i + 1 < r.pts.length; i++) {
        const [x0, z0] = r.pts[i], [x1, z1] = r.pts[i + 1];
        const l = Math.hypot(x1 - x0, z1 - z0);
        if (l < 1e-3) continue;
        const mx = (x0 + x1) / 2 - ((z1 - z0) / l) * 1.0, mz = (z0 + z1) / 2 + ((x1 - x0) / l) * 1.0;
        // One metre out on the right: off every carriageway.
        for (let e = 0; e < t.edges.length; e++) expect(centreDist(t, e, mx, mz)).toBeGreaterThan(t.edges[e].width / 2 - 0.05);
      }
    }
  });

  it('cuts a curb ramp where each crosswalk meets a kerb', () => {
    const p = plan(crossTraffic());
    const ramps = p.runs.reduce((a, r) => a + r.ramps.length, 0);
    expect(ramps).toBe(2 * p.traffic.crossings.length);
  });

  it('keeps the kerb KERB_H above the gutter and lowers it on ramps; sidewalks never dip under the ground', () => {
    const H = (x: number, z: number) => 0.05 * x + 0.02 * z;
    const s = { x: 3, z: 4, dx: 1, dz: 0, ramp: 0 };
    expect(kerbTopAt(H, s) - H(3, 4)).toBeCloseTo(KERB_H, 6);
    expect(kerbTopAt(H, { ...s, ramp: 1 }) - H(3, 4)).toBeCloseTo(ROAD_LIFT, 6);
    for (const u of [0, 0.5, 1, 2, 3]) expect(walkHeight(H, s, u)).toBeGreaterThanOrEqual(H(3 - 0, 4 + u) + 0.02);
  });

  it('builds ground meshes without NaNs, in cells, with every index in range', () => {
    const p = plan(crossTraffic());
    const meshes = buildGround(p, flat, 128);
    expect(meshes.length).toBeGreaterThan(0);
    for (const m of meshes) {
      for (const v of m.pos) expect(Number.isFinite(v)).toBe(true);
      const n = m.pos.length / 3;
      for (const i of m.index) expect(i).toBeLessThan(n);
      expect(m.index.length % 3).toBe(0);
    }
  });

  it('stations break exactly at ramp edges', () => {
    const p = plan(crossTraffic());
    const run = p.runs.find((r) => r.ramps.length > 0)!;
    const st = runStations(run);
    const r = run.ramps[0];
    expect(st.some((s) => Math.abs(s.s - (r.s - r.half)) < 0.02 && s.ramp === 1)).toBe(true);
    expect(st.some((s) => s.ramp === 0)).toBe(true);
  });
});

describe('street plan: markings from the lane geometry', () => {
  it('puts a stop bar just upstream of every signalised approach, across its lanes to the kerb', () => {
    const t = crossTraffic({ lanes: 2 });
    const p = plan(t);
    const bars = p.polys.filter((q) => q.kind === 'white' && q.half > 0.2 && q.pts.length === 4);
    for (const a of p.graph.approaches.filter((x) => x.control === 'signal')) {
      const bar = bars.find((b) => {
        const cx = b.pts.reduce((s, q) => s + q[0], 0) / 4, cz = b.pts.reduce((s, q) => s + q[1], 0) / 4;
        const along = (cx - a.x) * a.dx + (cz - a.z) * a.dz;
        return along < -0.1 && along > -0.6 && Math.abs((cx - a.x) * -a.dz + (cz - a.z) * a.dx) < t.edges[a.edge].width / 2;
      });
      expect(bar, `approach ${a.id}`).toBeDefined();
      // Spans the approach's lanes: both lane-band ends lie within the bar's across extent.
      const across = bar!.pts.map(([x, z]) => (x - a.x) * -a.dz + (z - a.z) * a.dx);
      const lo = Math.min(...across), hi = Math.max(...across);
      for (const [x, z] of [a.left, a.right]) {
        const u = (x - a.x) * -a.dz + (z - a.z) * a.dx;
        expect(u).toBeGreaterThanOrEqual(lo - 0.3);
        expect(u).toBeLessThanOrEqual(hi + 0.3);
      }
    }
  });

  it('dashes lane lines 3 m on, 9 m off, and gives two-way arterials a double yellow line', () => {
    const d = dashes([[0, 0], [60, 0]], 3, 9, 0);
    expect(d).toHaveLength(5);
    expect(d[1][0][0]).toBeCloseTo(12);
    const p = plan(crossTraffic({ lanes: 2, major: [true, true, true, true] }));
    expect(p.lines.filter((l) => l.kind === 'yellow').length).toBe(8);
    expect(p.lines.filter((l) => l.kind === 'white').length).toBeGreaterThan(8);
    expect(hasCentreLine({ kind: 'road', lanesAB: 1, lanesBA: 1, width: 11 } as never, false)).toBe(false);
    expect(hasCentreLine({ kind: 'road', lanesAB: 1, lanesBA: 1, width: 11 } as never, true)).toBe(true);
    expect(hasCentreLine({ kind: 'major', lanesAB: 2, lanesBA: 0, width: 8 } as never, false)).toBe(false);
  });

  it('paints continental crosswalks at signals and parallel lines at quiet corners', () => {
    expect(crosswalkStyle(true, 'road', true)).toBe('continental');
    expect(crosswalkStyle(false, 'major', true)).toBe('continental');
    expect(crosswalkStyle(false, 'road', false)).toBe('continental');
    expect(crosswalkStyle(false, 'road', true)).toBe('lines');
    const p = plan(crossTraffic());
    expect(p.crosswalks).toHaveLength(4);
    expect(p.crosswalks.every((c) => c.style === 'continental')).toBe(true);
  });
});

describe('street plan: signal heads', () => {
  it('hangs one head per approach lane over the far side, facing the approach, plus a pole head', () => {
    const t = crossTraffic({ lanes: 2 });
    const g = buildLaneGraph(t);
    const sp = planSignals(t, g);
    const p = planStreets(t, g, { heightAt: flat, signalPlan: sp });
    for (const id of signalApproaches(g, sp)) {
      const a = g.approaches[id];
      const hs = p.heads.filter((h) => h.approach === id);
      expect(hs.length).toBe(a.lanes.length + 1);
      for (const h of hs) {
        const [fx, fz] = faceDir(h.yaw);
        expect(fx * a.dx + fz * a.dz).toBeLessThan(-0.99);
        // Beyond the stop line, across the junction.
        expect((h.x - a.x) * a.dx + (h.z - a.z) * a.dz).toBeGreaterThan(5);
      }
      expect(hs.filter((h) => h.y > 5).length).toBe(a.lanes.length);
    }
    // Every mast arm reaches its farthest head.
    for (const pole of p.poles.filter((q) => q.arm)) expect(pole.arm!.length).toBeGreaterThan(2);
  });

  it('gives the median link of a divided road no heads, and the far carriageway the through lanes', () => {
    const t = dividedTraffic();
    const g = buildLaneGraph(t);
    const sp = planSignals(t, g);
    const p = planStreets(t, g, { heightAt: flat, signalPlan: sp });
    const median = g.approaches.filter((a) => a.edge === 5);
    expect(median.length).toBeGreaterThan(0);
    for (const a of median) expect(p.heads.some((h) => h.approach === a.id)).toBe(false);
    // Eastbound from the west arm: straight on crosses the median to the east arm.
    const west = g.approaches.find((a) => a.edge === 4 && a.node === 0)!;
    const exit = straightExit(g, west.id)!;
    expect(g.lanes[exit[0]].edge).toBe(6);
  });

  it('puts walk heads at both ends of each walk-controlled crossing, facing across', () => {
    const t = crossTraffic();
    const g = buildLaneGraph(t);
    const sp = planSignals(t, g);
    const p = planStreets(t, g, { heightAt: flat, signalPlan: sp });
    t.crossings.forEach((c, ci) => {
      const hs = p.heads.filter((h) => h.kind === 'ped' && h.crossing === ci);
      expect(hs).toHaveLength(sp.crossingSignal[ci] >= 0 ? 2 : 0);
      if (hs.length === 2) {
        const [a, b] = hs;
        const [fx, fz] = faceDir(a.yaw);
        // Head a looks toward head b's side of the road.
        expect(fx * (b.x - a.x) + fz * (b.z - a.z)).toBeGreaterThan(0);
        expect(Math.hypot(b.x - a.x, b.z - a.z)).toBeGreaterThan(t.edges[c.edge].width);
      }
    });
  });

  it('lights the lamp the live signals say', () => {
    expect(lampFor('red')).toBe(LAMP.red);
    expect(lampFor('yellow')).toBe(LAMP.yellow);
    expect(lampFor('green')).toBe(LAMP.green);
    expect(pedLamp(true)).toBe(LAMP.walk);
    expect(pedLamp(false)).toBe(LAMP.hand);
    const veh = { kind: 'vehicle' as const, node: 0, approach: 3, edge: 1, crossing: -1 };
    const sig: SignalState = { nodes: [0], vehicleLight: () => 'yellow', walk: () => false };
    expect(headLamp(veh, sig)).toBe(LAMP.yellow);
    // The vehicles' Signals answer by approach (preferred when present).
    const calls: number[] = [];
    const byApproach = { ...sig, approachLight: (id: number): LightState => { calls.push(id); return 'red'; } };
    expect(headLamp(veh, byApproach)).toBe(LAMP.red);
    expect(calls).toEqual([3]);
    expect(headLamp({ ...veh, kind: 'ped', crossing: 2 }, { ...sig, walk: (c) => c === 2 })).toBe(LAMP.walk);
    expect(headLamp(veh, null)).toBe(0);
  });

  it('follows a real signal cycle: each approach head shows its own phase', () => {
    const t = crossTraffic();
    const g = buildLaneGraph(t);
    const sp = planSignals(t, g);
    const p = planStreets(t, g, { heightAt: flat, signalPlan: sp });
    const s = new Signals(t, sp);
    const seen = new Set<string>();
    for (let time = 0; time < sp.signals[0].cycle; time += 0.5) {
      s.update(time);
      const lit = p.heads.filter((h) => h.kind === 'vehicle').map((h) => headLamp(h, s));
      // Never green for two crossing directions at once.
      const greenDirs = new Set(p.heads.filter((h, i) => h.kind === 'vehicle' && lit[i] === LAMP.green).map((h) => Math.round(Math.abs(Math.cos(h.yaw)))));
      expect(greenDirs.size).toBeLessThanOrEqual(1);
      seen.add(lit.join(','));
    }
    expect(seen.size).toBeGreaterThanOrEqual(3);
  });
});

describe('street plan: signs', () => {
  it('keeps the data yaw for plates, moves signs out of the carriageway and stacks them on one post', () => {
    const t = crossTraffic();
    const signs = [
      { x: 2, z: 40, yaw: 0.3, kind: 'stop' as const },
      { x: 8, z: 40.4, yaw: 0.3, kind: 'one-way' as const, text: 'left' },
      { x: 8.3, z: 40, yaw: 0.3, kind: 'speed' as const, text: '25' },
    ];
    const p = plan(t, signs);
    for (const post of p.posts) expect(centreDist(t, 2, post.x, post.z)).toBeGreaterThan(t.edges[2].width / 2 + 0.3);
    const stacked = p.posts.find((q) => q.plates.length === 2)!;
    expect(stacked).toBeDefined();
    expect(stacked.plates.map((q) => q.kind)).toEqual(['speed', 'one-way']);
    expect(stacked.plates[1].y).toBeGreaterThan(stacked.plates[0].y);
    expect(p.posts.flatMap((q) => q.plates).every((q) => q.yaw === 0.3)).toBe(true);
  });

  it('runs street-name blades along their streets, above the post, names from "A / B"', () => {
    const t = crossTraffic();
    t.edges[0].name = 'Telegraph Avenue'; // north arm, runs north–south
    t.edges[1].name = 'Bancroft Way'; // east arm, runs east–west
    expect(streetNames('Telegraph Avenue / Bancroft Way')).toEqual(['Telegraph Avenue', 'Bancroft Way']);
    const p = plan(t, [{ x: 9, z: -9, yaw: 0, kind: 'street-name', text: 'Telegraph Avenue / Bancroft Way' }]);
    const post = p.posts[0];
    const [tele, banc] = post.plates;
    // Blade long axis (local x) under yaw: (cos yaw, -sin yaw).
    expect(Math.abs(Math.cos(tele.yaw) * 0 + -Math.sin(tele.yaw) * 1)).toBeCloseTo(1, 3);
    expect(Math.abs(Math.cos(banc.yaw))).toBeCloseTo(1, 3);
    expect(tele.y - BLADE_H / 2).toBeGreaterThan(post.height);
    expect(banc.y).toBeGreaterThan(tele.y);
  });

  it('yaw helpers agree with the data convention (face looks along (-sin yaw, -cos yaw))', () => {
    for (const [fx, fz] of [[1, 0], [0, 1], [-0.6, 0.8]]) {
      const [gx, gz] = faceDir(yawFacing(fx, fz));
      expect(gx).toBeCloseTo(fx, 6);
      expect(gz).toBeCloseTo(fz, 6);
    }
  });

  it('builds plate shapes and atlas uvs inside the texture (no canvas needed)', () => {
    expect(plateShape('stop')).toHaveLength(8);
    expect(plateShape('yield')).toHaveLength(3);
    const atlas = createSignAtlas(['Bancroft Way', 'Telegraph Avenue'], ['Morse Block']);
    for (const k of ['stop', 'yield', 'no-entry', 'speed:25', 'one-way:left', 'hand', 'walk', 'name:Bancroft Way', 'info:Morse Block']) {
      const r = atlas.rect(k);
      for (const [fx, fy] of [[0, 0], [1, 1]]) {
        const [u, v] = atlas.uv(r, fx, fy);
        expect(u).toBeGreaterThanOrEqual(0);
        expect(u).toBeLessThanOrEqual(1);
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(1);
      }
    }
    expect(atlas.bladeLength('Telegraph Avenue')).toBeGreaterThan(atlas.bladeLength('Bancroft Way'));
    const t = crossTraffic();
    const p = plan(t, [{ x: 9, z: -9, yaw: 0, kind: 'stop' }]);
    const cells = buildProps(p, atlas);
    let n = 0;
    for (const c of cells.values()) n += c.small.n + c.big.n;
    expect(n).toBeGreaterThan(0);
  });
});

describe('spatial helpers', () => {
  it('finds segments near a point once each', () => {
    const g = new SegGrid(10);
    g.add(0, 0, 50, 0, 7);
    g.add(0, 5, 0, 30, 8);
    const hits: number[] = [];
    g.near(20, 1, 3, (id) => hits.push(g.tag[id]));
    expect(hits).toEqual([7]);
    expect(g.dist(0, 20, 1).d).toBeCloseTo(1);
  });
});

const real = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'public', 'data');
let hasReal = false;
try { readFileSync(join(real, 'world.json')); hasReal = true; } catch { /* not built yet */ }
const ab = (b: Buffer) => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;

describe.skipIf(!hasReal)('streets on the shipped data', async () => {
  const rj = JSON.parse(readFileSync(join(real, 'world.json')).toString()) as WorldFile;
  const packs: Record<string, ArrayBuffer> = {};
  for (const [name, p] of Object.entries(rj.packs)) packs[name] = await gunzip(ab(readFileSync(join(real, p.file))));
  const w = decodeWorld(rj, packs, 'https://example.org/data/');
  const t = w.traffic!;
  const H = fastHeights(w.terrain, makeRenderHeights(w).at);
  const g = buildLaneGraph(t);
  const sp = planSignals(t, g);
  const p = planStreets(t, g, { heightAt: H, signs: w.details?.signs, signalPlan: sp });

  it('lights every signalised approach and every walk-controlled crossing', () => {
    for (const id of signalApproaches(g, sp)) expect(p.heads.some((h) => h.approach === id), `approach ${id}`).toBe(true);
    t.crossings.forEach((_, ci) => {
      if (sp.crossingSignal[ci] >= 0) expect(p.heads.filter((h) => h.crossing === ci)).toHaveLength(2);
    });
  });

  it('keeps sign posts out of the travel lanes, and nearly all of them out of the carriageways', () => {
    let inside = 0;
    const grid = new SegGrid(16);
    g.lanes.forEach((l) => { for (let i = 0; i + 3 < l.pts.length; i += 2) grid.add(l.pts[i], l.pts[i + 1], l.pts[i + 2], l.pts[i + 3], l.id); });
    let inLane = 0;
    for (const post of p.posts) {
      let hit = false;
      grid.near(post.x, post.z, 4, (id) => { if (grid.dist(id, post.x, post.z).d < g.lanes[grid.tag[id]].width / 2 + 0.25) hit = true; });
      if (hit) inLane++;
      for (let e = 0; e < t.edges.length; e++) if (centreDist(t, e, post.x, post.z) < t.edges[e].width / 2 - 0.2) { inside++; break; }
    }
    expect(inLane).toBe(0);
    // The rest stand on medians between divided carriageways whose mapped widths overlap.
    expect(inside / p.posts.length).toBeLessThan(0.07);
    expect(p.posts.length).toBeGreaterThan(900);
  });

  it('fast heights match the render heights', () => {
    const R = makeRenderHeights(w).at;
    for (const [x, z] of [[0, 0], [-116.2, 373.2], [500.5, -300.25], [-1000, 900]]) expect(H(x, z)).toBeCloseTo(R(x, z), 4);
  });

  it('stays within a sane size for the whole map', () => {
    const meshes = buildGround(p, H, 128);
    const tris = meshes.reduce((a, m) => a + m.index.length / 3, 0);
    expect(tris).toBeLessThan(1_000_000);
    // The densest cell is small enough that a street-level view stays far under budget.
    expect(Math.max(...meshes.map((m) => m.index.length / 3))).toBeLessThan(16_000);
  });
});
