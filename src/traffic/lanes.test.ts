import { describe, expect, it } from 'vitest';
import { makeStubWorld } from '../data/stub';
import {
  buildLaneGraph, crossLines, cutLine, edgeLayout, lanePoint, lineLength, offsetLine, parkingRuns, projectOnLine, roadMarkings,
  STOP_BEFORE_CROSSING,
} from './lanes';
import { crossTraffic, forkTraffic } from './vehicles/testNets';

describe('polyline helpers', () => {
  it('offsets to the right of the direction of travel (x east, z south)', () => {
    // Heading east: right is south (+z).
    expect(offsetLine([[0, 0], [10, 0]], 2)).toEqual([[0, 2], [10, 2]]);
    // Heading north (-z): right is east (+x).
    const n = offsetLine([[0, 0], [0, -10]], 2);
    expect(n[0][0]).toBeCloseTo(2);
    expect(n[1][0]).toBeCloseTo(2);
  });
  it('cuts a polyline by arc length', () => {
    const c = cutLine([[0, 0], [10, 0], [10, 10]], 5, 15);
    expect(c[0]).toEqual([5, 0]);
    expect(c[c.length - 1]).toEqual([10, 5]);
    expect(lineLength(c)).toBeCloseTo(10);
  });
  it('mitres corners so the offset keeps its distance', () => {
    const o = offsetLine([[0, 0], [10, 0], [10, 10]], 1);
    // Corner of a right-hand bend (east then south) pulls in towards the inside: (9, 1).
    expect(o[1][0]).toBeCloseTo(9);
    expect(o[1][1]).toBeCloseTo(1);
  });
});

describe('edge layout', () => {
  it('puts each direction on its own right-hand side', () => {
    const l = edgeLayout({ width: 11, lanesAB: 1, lanesBA: 1, parkingAB: true, parkingBA: true });
    expect(l.ab[0]).toBeGreaterThan(0);
    expect(l.ba[0]).toBeLessThan(0);
    expect(l.divider).toBeCloseTo(0);
    expect(l.parkRight! - l.ab[0]).toBeGreaterThan(1.5);
    expect(l.ba[0] - l.parkLeft!).toBeGreaterThan(1.5);
  });
  it('one-way edges get lanes in one direction only', () => {
    const l = edgeLayout({ width: 10, lanesAB: 2, lanesBA: 0, parkingAB: false, parkingBA: false });
    expect(l.ba).toHaveLength(0);
    expect(l.divider).toBeNull();
    expect(l.ab).toHaveLength(2);
    expect(l.ab[0]).toBeGreaterThan(l.ab[1]); // lane 0 is the rightmost
  });
  it('lane widths stay within 2.8–3.6 m when there is room', () => {
    for (const w of [12, 14, 16, 22]) {
      const l = edgeLayout({ width: w, lanesAB: 2, lanesBA: 2, parkingAB: false, parkingBA: false });
      expect(l.laneWidth).toBeGreaterThanOrEqual(2.8);
      expect(l.laneWidth).toBeLessThanOrEqual(3.6);
      expect(l.bandLeft).toBeGreaterThanOrEqual(-w / 2 - 1e-6);
      expect(l.bandRight).toBeLessThanOrEqual(w / 2 + 1e-6);
    }
  });
});

describe('crosswalks', () => {
  /** A street along x, 12 m wide, crossed at x = 40 from (40 - slant, -8) to (40 + slant, 8). */
  const street = (slant: number, more: object[] = []) => ({
    nodes: [{ x: 0, z: 0, control: 'none' }, { x: 100, z: 0, control: 'none' }],
    edges: [{ a: 0, b: 1, points: [[0, 0], [100, 0]], width: 12, lanesAB: 1, lanesBA: 1, kind: 'road' }],
    crossings: [{ x: 40, z: 0, edge: 0, t: 0.4, signal: false, width: 3 }, ...more],
    ped: { nodes: new Float32Array([40 - slant, 0, -8, 40, 0, 0, 40 + slant, 0, 8]), edges: new Uint32Array([0, 1, 1, 2]), kind: new Uint8Array([4, 4]) },
  }) as never;
  it('run along the walking line, also where it slants', () => {
    const [c] = crossLines(street(4));
    expect(c.skew).toBeCloseTo(0.5);
    expect(c.half).toBeCloseTo(1.5 * Math.hypot(1, 0.5)); // 3 m wide for those who walk
    expect(crossLines(street(0))[0].skew).toBeCloseTo(0);
  });
  it('count once when the map has them twice, as the one with lights', () => {
    const twice = crossLines(street(0, [{ x: 40.5, z: 0, edge: 0, t: 0.405, signal: true, width: 3 }, { x: 60, z: 0, edge: 0, t: 0.6, signal: false, width: 3 }]));
    expect(twice.map((c) => c.same)).toEqual([1, -1, -1]);
  });
});

describe('lane graph', () => {
  it('right-hand lanes on the stub grid', () => {
    const t = makeStubWorld().traffic!;
    const g = buildLaneGraph(t);
    const p = { x: 0, z: 0, dx: 0, dz: 0 };
    for (let i = 0; i < g.edgeLaneCount; i++) {
      const l = g.lanes[i];
      const e = t.edges[l.edge];
      lanePoint(l, l.length / 2, p);
      // Offset from the centre line, measured to the right of this lane's direction of travel.
      const A = t.nodes[e.a], B = t.nodes[e.b];
      const ex = (B.x - A.x) * l.dir, ez = (B.z - A.z) * l.dir;
      const len = Math.hypot(ex, ez);
      const right = ((p.x - A.x) * -ez + (p.z - A.z) * ex) / len;
      expect(right).toBeGreaterThan(0.5);
      expect(right).toBeLessThan(e.width / 2);
      // Lane heading matches its direction.
      expect(p.dx * ex / len + p.dz * ez / len).toBeGreaterThan(0.99);
    }
  });

  it('one-way edges only get lanes their way, and nothing turns into them against the flow', () => {
    const t = crossTraffic({ oneWayEast: true });
    const g = buildLaneGraph(t);
    expect(g.edgeLanes[1].ab.length).toBe(1);
    expect(g.edgeLanes[1].ba.length).toBe(0);
    // No approach comes in from the east (it would be driving against the one-way).
    expect(g.approaches.filter((a) => a.node === 0).map((a) => a.edge).sort()).toEqual([0, 2, 3]);
  });

  it('stop lines sit before the crosswalks near a junction', () => {
    const t = makeStubWorld().traffic!;
    const g = buildLaneGraph(t);
    let checked = 0;
    for (const a of g.approaches) {
      const node = t.nodes[a.node];
      if (node.control !== 'signal') continue;
      for (const c of t.crossings) {
        if (c.edge !== a.edge) continue;
        const dc = Math.hypot(c.x - node.x, c.z - node.z);
        if (dc > 30) continue;
        const ds = Math.hypot(a.x - node.x, a.z - node.z);
        // Stop line centre is further from the junction than the near edge of the crosswalk.
        expect(ds).toBeGreaterThanOrEqual(dc + c.width / 2 + STOP_BEFORE_CROSSING - 0.6);
        checked++;
      }
    }
    expect(checked).toBeGreaterThanOrEqual(8);
  });

  it('every path over a crosswalk knows about it (on the lane, or on the turns through the junction)', () => {
    const t = makeStubWorld().traffic!;
    const g = buildLaneGraph(t);
    const has = (id: number, ci: number) => g.laneCrossings[id].some((x) => x.crossing === ci && x.s >= 0 && x.s <= g.lanes[id].length);
    t.crossings.forEach((c, ci) => {
      for (const id of [...g.edgeLanes[c.edge].ab, ...g.edgeLanes[c.edge].ba]) {
        const l = g.lanes[id];
        const onLane = has(id, ci);
        const onNext = l.next.length > 0 && l.next.every((n) => has(n, ci));
        const onPrev = l.prev.length > 0 && l.prev.every((n) => has(n, ci));
        expect(onLane || onNext || onPrev).toBe(true);
      }
    });
  });

  it('turn connectors join lane ends smoothly, right turns from the rightmost lane', () => {
    const t = crossTraffic({ lanes: 2 });
    const g = buildLaneGraph(t);
    const j = g.junctions[0];
    expect(j.turns.length).toBeGreaterThan(0);
    for (const id of j.turns) {
      const c = g.lanes[id], a = g.lanes[c.from], b = g.lanes[c.to];
      expect(Math.hypot(c.pts[0] - a.pts[a.pts.length - 2], c.pts[1] - a.pts[a.pts.length - 1])).toBeLessThan(1e-3);
      expect(Math.hypot(c.pts[c.pts.length - 2] - b.pts[0], c.pts[c.pts.length - 1] - b.pts[1])).toBeLessThan(1e-3);
      if (c.turn === 'right') expect(a.index).toBe(0);
      if (c.turn === 'left') expect(a.index).toBe(1);
      expect(c.turn).not.toBe('uturn');
    }
    const kinds = new Set(j.turns.map((id) => g.lanes[id].turn));
    expect(kinds).toEqual(new Set(['left', 'right', 'straight']));
  });

  it('classifies turns: from the south heading north, east is a right turn', () => {
    const t = crossTraffic();
    const g = buildLaneGraph(t);
    const fromSouth = g.approaches.find((a) => a.node === 0 && a.edge === 2)!;
    const toEast = fromSouth.turns.map((id) => g.lanes[id]).find((l) => g.lanes[l.to].edge === 1)!;
    expect(toEast.turn).toBe('right');
    const toWest = fromSouth.turns.map((id) => g.lanes[id]).find((l) => g.lanes[l.to].edge === 3)!;
    expect(toWest.turn).toBe('left');
  });

  it('crossing paths conflict, opposite straights do not', () => {
    const t = crossTraffic();
    const g = buildLaneGraph(t);
    const j = g.junctions[0];
    const m = j.turns.length;
    const find = (fromEdge: number, toEdge: number) => j.turns.findIndex((id) => {
      const l = g.lanes[id];
      return g.lanes[l.from].edge === fromEdge && g.lanes[l.to].edge === toEdge;
    });
    const sn = find(2, 0), ns = find(0, 2), we = find(3, 1);
    expect(j.conflicts[sn * m + ns]).toBe(0);
    expect(j.conflicts[sn * m + we]).toBe(1);
    // A left turn crosses the oncoming straight.
    const sLeft = find(2, 3);
    expect(j.conflicts[sLeft * m + ns]).toBe(1);
    // Two turns into the same lane merge.
    const eRight = find(1, 0), wLeft = find(3, 0);
    expect(j.conflicts[eRight * m + wLeft]).toBe(1);
  });

  it('two-way stops: the major road keeps right of way', () => {
    const t = crossTraffic({ control: 'stop', major: [false, true, false, true] });
    const g = buildLaneGraph(t);
    for (const a of g.approaches.filter((x) => x.node === 0)) expect(a.control).toBe(a.rank === 2 ? 'none' : 'stop');
    expect(g.junctions[0].allWay).toBe(false);
    const all = buildLaneGraph(crossTraffic({ control: 'stop' }));
    expect(all.junctions[0].allWay).toBe(true);
  });

  it('signed approaches from the data decide who stops (two-way and all-way)', () => {
    // A junction of four equal roads where only the north and south approaches carry stop signs.
    const t = crossTraffic({ control: 'stop' });
    t.approaches = [{ node: 0, edge: 0, control: 'stop' }, { node: 0, edge: 2, control: 'stop' }];
    const g = buildLaneGraph(t);
    const ctl = (edge: number) => g.approaches.find((a) => a.node === 0 && a.edge === edge)!.control;
    expect([ctl(0), ctl(1), ctl(2), ctl(3)]).toEqual(['stop', 'none', 'stop', 'none']);
    expect(g.junctions[0].allWay).toBe(false);
    // Every approach signed: all-way, even across road classes.
    const t2 = crossTraffic({ control: 'stop', major: [false, true, false, true] });
    t2.approaches = [0, 1, 2, 3].map((edge) => ({ node: 0, edge, control: 'stop' as const }));
    const g2 = buildLaneGraph(t2);
    expect(g2.junctions[0].allWay).toBe(true);
    // A yield sign on one approach.
    const t3 = crossTraffic({ control: 'yield' });
    t3.approaches = [{ node: 0, edge: 3, control: 'yield' }];
    expect(buildLaneGraph(t3).approaches.find((a) => a.node === 0 && a.edge === 3)!.control).toBe('yield');
  });

  it('at a fork the right lane goes right and the others left, without crossing', () => {
    const g = buildLaneGraph(forkTraffic());
    const ways = g.lanes.filter((l) => l.turn).map((l) => `${g.lanes[l.from].index} to ${g.lanes[l.to].edge === 2 ? 'right' : 'left'} ${g.lanes[l.to].index}`);
    expect(ways.sort()).toEqual(['0 to right 0', '1 to left 0', '2 to left 1']);
  });

  it('every incoming lane has a way out', () => {
    for (const t of [makeStubWorld().traffic!, crossTraffic({ lanes: 2 }), crossTraffic({ lanes: 2, oneWayEast: true })]) {
      const g = buildLaneGraph(t);
      for (let i = 0; i < g.edgeLaneCount; i++) {
        const l = g.lanes[i];
        if (g.junctions[l.toNode].boundary) continue;
        expect(l.next.length).toBeGreaterThan(0);
      }
    }
  });

  it('dead ends inside the map get a U-turn; edges of the map do not', () => {
    const t = crossTraffic();
    // Extend the map so the east arm's end is not at the network boundary.
    t.nodes.push({ x: 400, z: 400, y: 0, control: 'none' }, { x: -400, z: -400, y: 0, control: 'none' });
    t.edges.push({ a: 5, b: 6, points: [[400, 400], [-400, -400]], lanesAB: 1, lanesBA: 1, speed: 9, kind: 'road', width: 9, parkingAB: false, parkingBA: false });
    const g = buildLaneGraph(t);
    expect(g.junctions[2].boundary).toBe(false);
    expect(g.junctions[2].turns.some((id) => g.lanes[id].turn === 'uturn')).toBe(true);
    expect(g.junctions[5].boundary).toBe(true);
    expect(g.junctions[5].turns).toHaveLength(0);
  });
});

describe('parking and markings', () => {
  it('parking slots line the kerbs, clear of crosswalks and junctions', () => {
    const t = makeStubWorld().traffic!;
    const g = buildLaneGraph(t);
    const runs = parkingRuns(t, g);
    const slots = runs.flatMap((r) => r.slots);
    expect(slots.length).toBeGreaterThan(20);
    for (const s of slots) {
      for (const c of t.crossings) expect(Math.hypot(s.x - c.x, s.z - c.z)).toBeGreaterThan(c.width / 2 + 4);
      for (const n of t.nodes) expect(Math.hypot(s.x - n.x, s.z - n.z)).toBeGreaterThan(5);
      // Next to the kerb, not in a travel lane.
      const e = t.edges[s.edge];
      const lay = g.layouts[s.edge];
      const off = s.side === 1 ? lay.parkRight! : lay.parkLeft!;
      expect(Math.abs(off)).toBeGreaterThan(e.width / 2 - 1.5);
      // Faces with the traffic on its side.
      const fx = -Math.sin(s.yaw), fz = -Math.cos(s.yaw);
      const A = t.nodes[e.a], B = t.nodes[e.b];
      const ab = (fx * (B.x - A.x) + fz * (B.z - A.z)) > 0;
      expect(ab).toBe(s.side === 1 || e.lanesBA === 0);
    }
  });

  it('markings follow the lane layout', () => {
    const t = makeStubWorld().traffic!;
    const g = buildLaneGraph(t);
    const m = roadMarkings(t, g);
    expect(m.filter((x) => x.kind === 'centre').length).toBe(t.edges.length);
    expect(m.filter((x) => x.kind === 'stop').length).toBeGreaterThan(16);
    // A lane line on a 2+2 major edge sits between its two lanes.
    const lane = m.find((x) => x.kind === 'lane')!;
    const l0 = g.lanes[g.edgeLanes[lane.edge].ab[0]];
    const p = projectOnLine(l0.pts, l0.cum, lane.points[1][0], lane.points[1][1]);
    expect(Math.abs(p.d)).toBeCloseTo(g.layouts[lane.edge].laneWidth / 2, 1);
  });
});
