import { describe, expect, it } from 'vitest';
import { makeStubWorld } from '../data/stub';
import { buildLaneGraph } from './lanes';
import { crossTraffic, dividedTraffic } from './vehicles/testNets';
import { ALL_RED, phaseAt, planSignals, signalClusters, Signals, YELLOW } from './signals';

describe('signal plans', () => {
  const t = makeStubWorld().traffic!;
  const g = buildLaneGraph(t);
  const plan = planSignals(t, g);

  it('signalises the stub junctions with 2 phases each (opposite approaches together)', () => {
    expect(plan.signals).toHaveLength(4);
    for (const s of plan.signals) {
      expect(s.phases).toHaveLength(2);
      for (const p of s.phases) {
        expect(p.approaches).toHaveLength(2);
        const [a, b] = p.approaches.map((id) => g.approaches[id]);
        expect(a.dx * b.dx + a.dz * b.dz).toBeLessThan(-0.9);
      }
    }
  });

  it('never shows green or yellow to conflicting approaches at once', () => {
    const sig = new Signals(t, plan);
    for (let time = 0; time < 400; time += 0.25) {
      sig.update(time);
      for (const s of plan.signals) {
        const j = g.junctions[s.node];
        const moving = j.approaches.filter((id) => sig.approachLight(id, s.node) !== 'red');
        // Straight movements of approaches moving together never cross.
        const m = j.turns.length;
        for (const a of moving) for (const b of moving) {
          if (a === b) continue;
          for (const ta of g.approaches[a].turns) for (const tb of g.approaches[b].turns) {
            if (g.lanes[ta].turn !== 'straight' || g.lanes[tb].turn !== 'straight') continue;
            expect(j.conflicts[g.turnLocal[ta] * m + g.turnLocal[tb]]).toBe(0);
          }
        }
        // And vehicleLight agrees with the approach query.
        for (const id of j.approaches) expect(sig.vehicleLight(s.node, g.approaches[id].edge)).toBe(sig.approachLight(id, s.node));
      }
    }
  });

  it('runs green, then 3.5 s yellow, then 1 s all-red for every phase, once per cycle', () => {
    const s = plan.signals[0];
    const st = { phase: 0, light: 'green' as const, remaining: 0, greenLeft: 0 } as Parameters<typeof phaseAt>[2];
    const dt = 0.05;
    const seen: { phase: number; light: string; dur: number }[] = [];
    let cur = '';
    for (let time = 0; time < s.cycle * 3; time += dt) {
      phaseAt(s, time - s.offset, st);
      const key = `${st.phase}:${st.light}`;
      if (key !== cur) { seen.push({ phase: st.phase, light: st.light, dur: 0 }); cur = key; }
      seen[seen.length - 1].dur += dt;
    }
    const inner = seen.slice(1, -1);
    for (const x of inner) {
      if (x.light === 'yellow') expect(x.dur).toBeCloseTo(YELLOW, 0);
      if (x.light === 'red') expect(x.dur).toBeCloseTo(ALL_RED, 0);
      if (x.light === 'green') { expect(x.dur).toBeGreaterThanOrEqual(17.9); expect(x.dur).toBeLessThanOrEqual(40.1); }
    }
    expect(s.cycle).toBeCloseTo(s.phases.reduce((a, p) => a + p.green + YELLOW + ALL_RED, 0));
    // Each phase gets exactly one green per cycle.
    const greens = inner.filter((x) => x.light === 'green').map((x) => x.phase);
    expect(greens.slice(0, s.phases.length).sort()).toEqual(s.phases.map((_, k) => k));
  });

  it('major roads get longer greens than minor ones', () => {
    let n = 0;
    for (const s of plan.signals) {
      const major = s.phases.find((p) => p.approaches.some((id) => g.approaches[id].rank === 2));
      const minor = s.phases.find((p) => p.approaches.every((id) => g.approaches[id].rank === 1));
      if (!major || !minor) continue;
      expect(major.green).toBeGreaterThan(minor.green);
      n++;
    }
    expect(n).toBe(2);
  });

  it('neighbouring signals are not in step', () => {
    const offsets = plan.signals.map((s) => (s.offset / s.cycle).toFixed(2));
    expect(new Set(offsets).size).toBe(offsets.length);
  });

  it('walk only while the crossing’s own traffic is red', () => {
    const sig = new Signals(t, plan);
    let walks = 0;
    for (let time = 0; time < 300; time += 0.5) {
      sig.update(time);
      t.crossings.forEach((c, ci) => {
        if (!sig.walk(ci)) return;
        walks++;
        const e = t.edges[c.edge];
        for (const node of [e.a, e.b]) {
          if (plan.byNode[node] < 0) continue;
          if (Math.hypot(c.x - t.nodes[node].x, c.z - t.nodes[node].z) > 45) continue;
          expect(sig.vehicleLight(node, c.edge)).toBe('red');
        }
      });
    }
    expect(walks).toBeGreaterThan(100);
  });

  it('a lone pair of approaches (mid-block signal) gets a pedestrian phase', () => {
    const tr = crossTraffic();
    // Drop the east and west arms: a straight road with a signal in the middle.
    tr.edges = [tr.edges[0], tr.edges[2]];
    tr.crossings = tr.crossings.filter((c) => c.edge === 0).map((c) => ({ ...c }));
    const gg = buildLaneGraph(tr);
    const p = planSignals(tr, gg);
    expect(p.signals[0].phases).toHaveLength(2);
    expect(p.signals[0].phases[1].approaches).toHaveLength(0);
    const sig = new Signals(tr, p);
    let walked = false;
    for (let time = 0; time < p.signals[0].cycle; time += 0.5) {
      sig.update(time);
      if (sig.walk(0)) { walked = true; expect(sig.vehicleLight(0, 0)).toBe('red'); }
    }
    expect(walked).toBe(true);
  });

  it('a divided road crossing a street runs as one junction, the median link has no light', () => {
    const tr = dividedTraffic();
    const gg = buildLaneGraph(tr);
    expect(signalClusters(tr, gg)).toEqual([[0, 1]]);
    const p = planSignals(tr, gg);
    expect(p.signals).toHaveLength(1);
    expect(p.signals[0].phases).toHaveLength(2);
    const median = gg.approaches.filter((a) => a.edge === 5);
    expect(median.map((a) => a.control)).toEqual(['none', 'none']);
    const sig = new Signals(tr, p);
    expect([...sig.nodes]).toEqual([0, 1]);
    for (let time = 0; time < 200; time += 0.5) {
      sig.update(time);
      for (const a of median) expect(sig.approachLight(a.id, a.node)).toBe('green');
      // The divided road and the street never move together.
      const road = gg.approaches.filter((a) => a.edge <= 3 && a.control === 'signal').some((a) => sig.approachLight(a.id, a.node) !== 'red');
      const street = gg.approaches.filter((a) => (a.edge === 4 || a.edge === 6) && a.control === 'signal').some((a) => sig.approachLight(a.id, a.node) !== 'red');
      expect(road && street).toBe(false);
    }
  });

  it('is deterministic for a seed', () => {
    const a = planSignals(t, g, 5), b = planSignals(t, g, 5), c = planSignals(t, g, 6);
    expect(a.signals.map((s) => s.offset)).toEqual(b.signals.map((s) => s.offset));
    expect(a.signals.map((s) => s.offset)).not.toEqual(c.signals.map((s) => s.offset));
  });
});
