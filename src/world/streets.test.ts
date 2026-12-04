import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { Traffic } from '../data/types';
import { decodeWorld, gunzip, type WorldFile } from '../data/load';
import { makeStubWorld } from '../data/stub';
import { buildLaneGraph, crossLines } from '../traffic/lanes';
import { planSignals, Signals } from '../traffic/signals';
import type { LightState, SignalState } from '../traffic/types';
import { crossTraffic, dividedTraffic } from '../traffic/vehicles/testNets';
import { makeRenderHeights } from './heights';
import {
  BLADE_H, buildGround, crosswalkStyle, dashes, faceDir, fastHeights, hasCentreLine, JOINT, junctionShapes, KERB_H, kerbTopAt,
  overGround, planStreets, pointInPoly, POST_OUT, roadDepth, ROAD_LIFT, runStations, sampleLine, SegGrid, signalApproaches, straightExit, streetNames, walkHeight, yawFacing,
  SURF, type StreetPlan,
} from './streetsPlan';
import { bladeKey, buildProps, createSignAtlas, headLamp, LAMP, lampFor, pedLamp, plateShape } from './streets';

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

  it('makes a sidewalk give way to the marked bays of a car park', () => {
    const t = makeStubWorld().traffic!;
    const g = buildLaneGraph(t);
    const wide = planStreets(t, g, { heightAt: flat }).runs.find((r) => r.edge >= 0 && r.walk.some((w) => w > 2))!;
    const k = wide.walk.findIndex((w) => w > 2), q = wide.pts[k], to = wide.pts[k + 1], l = Math.hypot(to[0] - q[0], to[1] - q[1]);
    const nx = -(to[1] - q[1]) / l, nz = (to[0] - q[0]) / l; // the bay lies square to the street, its front 1.8 m from the kerb
    const bay = [(q[0] + to[0]) / 2 + nx * (1.8 + 2.4), (q[1] + to[1]) / 2 + nz * (1.8 + 2.4), Math.atan2(-nx, -nz)];
    const p = planStreets(t, g, { heightAt: flat, bays: bay });
    const run = p.runs.find((r) => r.edge === wide.edge && r.side === wide.side)!;
    expect(Math.max(run.walk[k], run.walk[k + 1])).toBeCloseTo(1.4);
    expect(Math.max(...run.walk)).toBeCloseTo(Math.max(...wide.walk)); // as wide as before elsewhere
  });
  it('keeps the kerb KERB_H above the gutter and lowers it on ramps; sidewalks never dip under the ground', () => {
    const H = (x: number, z: number) => 0.05 * x + 0.02 * z;
    const s = { x: 3, z: 4, dx: 1, dz: 0, ramp: 0 };
    expect(kerbTopAt(H, s) - H(3, 4)).toBeCloseTo(KERB_H, 6);
    expect(kerbTopAt(H, { ...s, ramp: 1 }) - H(3, 4)).toBeCloseTo(ROAD_LIFT, 6);
    for (const u of [0, 0.5, 1, 2, 3]) expect(walkHeight(H, s, u)).toBeGreaterThanOrEqual(H(3 - 0, 4 + u) + 0.02);
  });

  it('lifts a sidewalk over ground that bulges between its points', () => {
    const bump = (x: number, z: number) => 0.06 * Math.exp(-((x - 1) ** 2 + (z - 0.7) ** 2) / 0.2);
    const rows = [0, 1, 2, 3].map((i) => [0, 1, 2].map((j) => [i * 2, 0.025, j * 1.4] as [number, number, number]));
    overGround(bump, rows);
    const [a, b, c, d] = [rows[0][0], rows[0][1], rows[1][0], rows[1][1]];
    expect((a[1] + b[1] + c[1] + d[1]) / 4).toBeGreaterThan(bump(1, 0.7));
    expect(rows[3].map((p) => p[1])).toEqual([0.025, 0.025, 0.025]); // and only there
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
    // ... where nobody knows: what the map says comes first
    expect(crosswalkStyle(false, 'road', true, 0, 0, 'bars')).toBe('continental');
    expect(crosswalkStyle(true, 'major', true, 0, 0, 'none')).toBe('none');
    const p = plan(crossTraffic());
    expect(p.crosswalks).toHaveLength(4);
    expect(p.crosswalks.every((c) => c.style === 'continental')).toBe(true);
    const t = crossTraffic();
    for (const c of t.crossings) c.paint = 'none';
    const bare = plan(t);
    expect(bare.crosswalks).toHaveLength(4);
    expect(bare.polys.filter((q) => q.kind === 'white').length).toBeLessThan(p.polys.filter((q) => q.kind === 'white').length - 20);
  });
});

describe('paint off the streets', () => {
  it('knows what it lies on, to fade into that from afar', () => {
    const p = plan(crossTraffic());
    p.lines = [{ kind: 'white', width: 0.1, pts: [[60, 60], [80, 60]], on: 14 }, { kind: 'white', width: 0.1, pts: [[60, 70], [80, 70]] }];
    const seen = new Set(buildGround(p, () => 0, 128).flatMap((m) => [...m.surf]));
    expect(seen).toContain(SURF.paintOn + 14);
    expect(seen).toContain(SURF.paint);
  });
});

describe('street plan: signal heads', () => {
  it('puts a head on the far right and the far left corner, facing the approach', () => {
    const t = crossTraffic({ lanes: 2 });
    const g = buildLaneGraph(t);
    const sp = planSignals(t, g);
    const p = planStreets(t, g, { heightAt: flat, signalPlan: sp });
    const depth = roadDepth(t, p.junctions);
    for (const id of signalApproaches(g, sp)) {
      const a = g.approaches[id];
      const hs = p.heads.filter((h) => h.approach === id);
      expect(hs).toHaveLength(2);
      const side = hs.map((h) => (h.x - a.x) * -a.dz + (h.z - a.z) * a.dx);
      expect(Math.min(...side)).toBeLessThan(0);
      expect(Math.max(...side)).toBeGreaterThan(0);
      for (const h of hs) {
        const [fx, fz] = faceDir(h.yaw);
        expect(fx * a.dx + fz * a.dz).toBeLessThan(-0.99);
        // Beyond the stop line, across the junction.
        expect((h.x - a.x) * a.dx + (h.z - a.z) * a.dz).toBeGreaterThan(5);
        // Every head is held by a bracket that ends at it.
        expect(p.poles.some((q) => q.arms.some((m) => Math.hypot(q.x + m.dx * m.length - h.x, q.z + m.dz * m.length - h.z) < 0.05))).toBe(true);
      }
    }
    for (const q of p.poles) expect(depth(q.x, q.z)).toBeLessThanOrEqual(-POST_OUT + 1e-6);
  });

  it('reaches over the road only where the survey shows a long arm', () => {
    const t = crossTraffic({ lanes: 2 });
    const g = buildLaneGraph(t);
    const sp = planSignals(t, g);
    expect(planStreets(t, g, { heightAt: flat, signalPlan: sp }).poles.some((q) => q.arms.some((m) => m.mast))).toBe(false);
    // An arm from the corner right of the eastbound exit, out over its lanes. The survey lost its first 2 m.
    const id = signalApproaches(g, sp).find((k) => g.approaches[k].dx > 0.9)!;
    const exit = g.lanes[straightExit(g, id)![0]];
    const [x, z] = [exit.pts[0] + 1.5, exit.pts[1]];
    const p = planStreets(t, g, { heightAt: flat, signalPlan: sp, details: { arms: [[x, z + 1, x, z - 2]] } });
    const masts = p.poles.filter((q) => q.arms.some((m) => m.mast));
    expect(masts).toHaveLength(1);
    const m = masts[0].arms.find((q) => q.mast)!;
    expect(Math.hypot(masts[0].x + m.dx * m.length - x, masts[0].z + m.dz * m.length - (z - 2))).toBeLessThan(0.01);
    expect(roadDepth(t, p.junctions)(masts[0].x, masts[0].z)).toBeLessThan(-0.5);
    expect(p.heads.filter((h) => h.approach === id && h.y > 5).length).toBeGreaterThan(0);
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
    const atlas = createSignAtlas(['brown:Bancroft Way', 'blue:Telegraph Avenue'], ['Morse Block']);
    for (const k of ['stop', 'yield', 'no-entry', 'speed:25', 'one-way:left', 'hand', 'walk', 'name:brown:Bancroft Way', 'info:Morse Block']) {
      const r = atlas.rect(k);
      for (const [fx, fy] of [[0, 0], [1, 1]]) {
        const [u, v] = atlas.uv(r, fx, fy);
        expect(u).toBeGreaterThanOrEqual(0);
        expect(u).toBeLessThanOrEqual(1);
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(1);
      }
    }
    expect(atlas.bladeLength('blue:Telegraph Avenue')).toBeGreaterThan(atlas.bladeLength('brown:Bancroft Way'));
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
  const p = planStreets(t, g, { heightAt: H, signs: w.details?.signs, details: w.details, signalPlan: sp });

  it('lights every signalised approach and every walk-controlled crossing', () => {
    for (const id of signalApproaches(g, sp)) expect(p.heads.some((h) => h.approach === id), `approach ${id}`).toBe(true);
    const cross = crossLines(t);
    t.crossings.forEach((_, ci) => {
      if (sp.crossingSignal[ci] >= 0 && cross[ci].same < 0) expect(p.heads.filter((h) => h.crossing === ci)).toHaveLength(2);
    });
  });

  // Bakes with `medians` have the kerbs measured by lidar; older ones guess the widths, so carriageways overlap here and there.
  const kerbsMeasured = !!w.details?.medians;
  const depth = roadDepth(t, p.junctions);

  it('stands every signal post on a sidewalk or a median', () => {
    const inside = p.poles.filter((q) => depth(q.x, q.z) > 0).map((q) => `${q.x.toFixed(1)}, ${q.z.toFixed(1)}`);
    expect(p.poles.length).toBeGreaterThan(300);
    if (kerbsMeasured) expect(inside).toEqual([]);
    else expect(inside.length / p.poles.length).toBeLessThan(0.06);
  });

  it.runIf(kerbsMeasured)('has no tree, street lamp or wooden pole in the roadway', () => {
    const deep = (xz: readonly (readonly number[])[]) => xz.filter(([x, z]) => depth(x, z) > 0.3).map(([x, z]) => `${x.toFixed(1)}, ${z.toFixed(1)}`);
    expect(deep(Array.from({ length: w.trees.x.length }, (_, i) => [w.trees.x[i], w.trees.z[i]]))).toEqual([]);
    expect(deep(w.points.lamps.map((l) => [l[0], l[1]]))).toEqual([]);
    expect(deep(p.utility.map((u) => [u.x, u.z]))).toEqual([]);
  });

  it('has whole bus lines (in pieces each would get its own buses, and they fill the streets)', () => {
    const lines = new Set(t.busRoutes.map((r) => r.ref)).size;
    expect(t.busRoutes.length).toBeLessThan(lines * 2.5); // one each way, and a few that leave the map and come back
  });

  it('draws no kerb inside the roadway, and no scraps of one', () => {
    const isles = (w.details?.medians ?? []).filter((m) => m.isle);
    const depth = roadDepth(t, p.junctions), street = p.runs.filter((r) => r.edge >= 0 || r.node >= 0);
    // (Where a street goes on at another width its kerb jogs across, and `depth` takes the ends of streets for round.)
    const joints = p.junctions.filter((j) => j.ends.length === 2).map((j) => t.nodes[j.node]);
    let length = 0;
    for (const r of street) for (let i = 1; i < r.pts.length; i++) {
      if (!r.kerb[i] || !r.kerb[i - 1]) continue;
      length += r.cum[i] - r.cum[i - 1];
      if ((i === r.pts.length - 1 || r.edge < 0) && joints.some((n) => Math.hypot(n.x - r.pts[i][0], n.z - r.pts[i][1]) < 13)) continue;
      const q = sampleLine(r.pts, r.cum, r.cum[i]);
      expect(depth(r.pts[i][0] - q.dz * 0.8, r.pts[i][1] + q.dx * 0.8), `${r.pts[i]}`).toBeLessThan(0.06);
    }
    expect(length).toBeGreaterThan(70_000);
    expect(p.runs.filter((r) => r.isle).length).toBe(isles.length);
  });

  it('paints no crosswalk bar over a median or a corner', () => {
    const bars = p.polys.filter((q) => q.kind === 'white' && q.half === 0.3);
    expect(bars.length).toBeGreaterThan(1000);
    const off = bars.filter((q) => q.pts.some(([x, z]) => depth(x, z) < -0.25));
    expect(off.length / bars.length).toBeLessThan(0.002);
  });

  it('has room on the sign atlas for every street name and board', () => {
    const plates = p.posts.flatMap((q) => q.plates).filter((q) => q.text);
    const names = [...new Set(plates.filter((q) => q.kind === 'street-name').map((q) => bladeKey(q.text, q.tone)))];
    const infos = [...new Set(plates.filter((q) => q.kind === 'info').map((q) => q.text!))];
    const atlas = createSignAtlas(names, infos);
    const rects = [...names.map((n) => atlas.rect(`name:${n}`)), ...infos.map((n) => atlas.rect(`info:${n}`)), atlas.rect('white'), atlas.rect('hand'), atlas.rect('info:')];
    expect(new Set(rects).size).toBe(rects.length);
    rects.forEach((a, i) => rects.slice(i + 1).forEach((b) => {
      expect(a.x + a.w + 12 <= b.x || b.x + b.w + 12 <= a.x || a.y + a.h + 8 <= b.y || b.y + b.h + 8 <= a.y, JSON.stringify([a, b])).toBe(true);
    }));
  });

  it('keeps sign posts out of the travel lanes, and nearly all of them out of the carriageways', () => {
    let inside = 0;
    const grid = new SegGrid(16);
    g.lanes.forEach((l) => { for (let i = 0; i + 3 < l.pts.length; i += 2) grid.add(l.pts[i], l.pts[i + 1], l.pts[i + 2], l.pts[i + 3], l.id); });
    let inLane = 0;
    for (const post of p.posts) {
      if (!post.height) continue; // a name sign that hangs from a signal arm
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

  it('spaces the joints of the sidewalks evenly round bends', () => {
    // panels per metre along the edges of the sidewalk's triangles: the count of joints never runs ahead of the metres
    let bent = 0, n = 0;
    for (const m of buildGround(p, H, 128)) for (let t = 0; t < m.index.length; t += 3) for (let k = 0; k < 3; k++) {
      const a = m.index[t + k], b = m.index[t + ((k + 1) % 3)];
      if (m.surf[a] !== 1 || m.surf[b] !== 1 || !(m.thin[a * 4 + 2] > 0 && m.thin[a * 4 + 2] < 63) || !(m.thin[b * 4 + 2] > 0 && m.thin[b * 4 + 2] < 63)) continue;
      const along = (i: number) => (m.thin[i * 4 + 2] + m.thin[i * 4 + 3] / 127) * JOINT;
      const far = Math.hypot(m.pos[a * 3] - m.pos[b * 3], m.pos[a * 3 + 2] - m.pos[b * 3 + 2]);
      n++;
      if (Math.abs(along(a) - along(b)) > far * 1.6 + 0.8) bent++;
    }
    expect(n).toBeGreaterThan(20_000);
    expect(bent / n).toBeLessThan(0.002);
  });

  it('stays within a sane size for the whole map', () => {
    const meshes = buildGround(p, H, 128);
    const tris = meshes.reduce((a, m) => a + m.index.length / 3, 0);
    expect(tris).toBeLessThan(1_000_000);
    // The densest cell is small enough that a street-level view stays far under budget.
    expect(Math.max(...meshes.map((m) => m.index.length / 3))).toBeLessThan(16_000);
  });
});
