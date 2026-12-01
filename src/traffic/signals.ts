/**
 * Traffic signals. Each signalised junction runs a fixed-time cycle: its approaches are grouped into phases by
 * direction (opposite approaches share a phase, so two crossing streams are never green together), each phase
 * gets green by road class, then yellow and a short all-red. Pedestrians walk with the parallel green (their
 * crossing's own traffic is red) and stop starting in the last seconds; a junction where no vehicle phase leaves
 * a crossing clear gets a pedestrian-only phase. Neighbouring junctions are offset so they don't change together.
 *
 * Pure (no three.js): the vehicle simulation advances it; walkers and the street renderer read it through
 * SignalState.
 */
import type { Traffic } from '../data/types';
import type { LaneGraph } from './lanes';
import { hash01, lineLength } from './lanes';
import type { LightState, SignalState } from './types';

/** All-green placeholder until the vehicle simulation installs real signals. */
export const NO_SIGNALS: SignalState = {
  nodes: [],
  vehicleLight: () => 'green',
  walk: () => true,
};

export const YELLOW = 3.5;
export const ALL_RED = 1.0;
/** Walkers don't start crossing in the last seconds of a green. */
export const PED_CLEARANCE = 7;
export const PED_PHASE = 14;

export interface SignalPhase {
  /** Approach ids (LaneGraph.approaches) green in this phase; empty for a pedestrian-only phase. */
  approaches: number[];
  green: number;
}

export interface NodeSignal {
  /** First node of the controller (lowest index). */
  node: number;
  /** All nodes this controller runs (a divided road crossing a street gives two nodes a few metres apart). */
  nodes: number[];
  phases: SignalPhase[];
  /** Seconds for the whole cycle (greens + yellows + all-reds). */
  cycle: number;
  /** Seconds added to the clock before taking the cycle position. */
  offset: number;
}

export interface SignalPlan {
  signals: NodeSignal[];
  /** Node → index into signals, or -1. */
  byNode: Int32Array;
  /** Approach id → phase index at its junction (-1 if it has no light). */
  approachPhase: Int16Array;
  /** Edge end (edge * 2 + (arriving at b ? 1 : 0)) → approach id, or -1. */
  approachOfEnd: Int32Array;
  /** Crossing → signal index whose walk it follows (-1: unsignalised), and a bit mask of phases that allow walking. */
  crossingSignal: Int32Array;
  crossingWalkMask: Uint16Array;
}

/** Base green (s) by road class rank (service, road, major). */
const GREEN_BY_RANK = [16, 24, 32];

/**
 * Signalised nodes that run as one junction: joined by a link shorter than SIGNAL_CLUSTER (m). Returns the
 * clusters (node lists, sorted).
 */
export function signalClusters(t: Traffic, g: LaneGraph): number[][] {
  const parent = t.nodes.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  t.edges.forEach((e, ei) => {
    if (isSignalLink(t, g, ei)) parent[find(e.a)] = find(e.b);
  });
  const groups = new Map<number, number[]>();
  t.nodes.forEach((n, i) => {
    if (n.control !== 'signal') return;
    const r = find(i);
    let l = groups.get(r);
    if (!l) groups.set(r, (l = []));
    l.push(i);
  });
  return [...groups.values()].map((l) => l.sort((a, b) => a - b)).sort((a, b) => a[0] - b[0]);
}

/** A short link between two signalised nodes (the median of a divided road): part of one junction. */
export function isSignalLink(t: Traffic, g: LaneGraph, edge: number): boolean {
  const e = t.edges[edge];
  if (e.a === e.b || t.nodes[e.a].control !== 'signal' || t.nodes[e.b].control !== 'signal') return false;
  return g.edgeLanes[edge] !== undefined && lineLength(e.points) < SIGNAL_CLUSTER;
}

export const SIGNAL_CLUSTER = 40;

/**
 * Groups each signalised junction's approaches into phases and times them. Signal nodes a short link apart
 * share one controller; the approaches on that link have no light of their own. Deterministic for a seed.
 */
export function planSignals(t: Traffic, g: LaneGraph, seed = 1): SignalPlan {
  const signals: NodeSignal[] = [];
  const byNode = new Int32Array(t.nodes.length).fill(-1);
  const approachPhase = new Int16Array(g.approaches.length).fill(-1);
  const approachOfEnd = new Int32Array(t.edges.length * 2).fill(-1);
  for (const a of g.approaches) {
    approachOfEnd[a.edge * 2 + (a.dir === 1 ? 1 : 0)] = a.id;
  }

  // Which approaches feed each edge straight on at a node (for pedestrian walk masks).
  const straightInto = (node: number, edge: number): number[] => {
    const out: number[] = [];
    for (const id of g.junctions[node].turns) {
      const l = g.lanes[id];
      if (l.turn === 'straight' && g.lanes[l.to].edge === edge && !out.includes(l.approach)) out.push(l.approach);
    }
    return out;
  };

  // Crossing → the nearest signal it follows, with the phases that allow walking.
  const walkInfo = new Map<number, { si: number; mask: number; d: number }>();
  const crossingsAt = (node: number) => t.crossings
    .map((c, i) => ({ c, i }))
    .filter(({ c }) => {
      const e = t.edges[c.edge];
      if (e.a !== node && e.b !== node) return false;
      const n = t.nodes[node];
      return c.signal && Math.hypot(c.x - n.x, c.z - n.z) < 45;
    });

  for (const nodes of signalClusters(t, g)) {
    // Outer approaches of the cluster (the median links carry no light).
    const apps = nodes.flatMap((ni) => g.junctions[ni].approaches.map((id) => g.approaches[id])).filter((a) => a.control === 'signal');
    if (apps.length === 0) continue;
    const ni = nodes[0];
    // Pair opposite approaches, strongest roads first.
    const order = [...apps].sort((p, q) => q.rank - p.rank || q.lanes.length - p.lanes.length || p.id - q.id);
    const used = new Set<number>();
    const groups: number[][] = [];
    for (const a of order) {
      if (used.has(a.id)) continue;
      used.add(a.id);
      let best = -1, bestDot = -0.7;
      for (const b of order) {
        if (used.has(b.id)) continue;
        const dot = a.dx * b.dx + a.dz * b.dz;
        if (dot < bestDot) { bestDot = dot; best = b.id; }
      }
      if (best >= 0) { used.add(best); groups.push([a.id, best]); } else groups.push([a.id]);
    }
    const phases: SignalPhase[] = groups.map((ids) => {
      const rank = Math.max(...ids.map((id) => g.approaches[id].rank));
      const lanes = Math.max(...ids.map((id) => g.approaches[id].lanes.length));
      const green = Math.min(40, Math.max(18, GREEN_BY_RANK[rank] + 4 * (lanes - 1) + Math.round(hash01(ni, seed, 7) * 4)));
      return { approaches: ids, green };
    });
    // Walk masks: a crossing may be used in phases that neither serve its edge's approach nor send traffic
    // straight across it.
    const xs = nodes.flatMap((n) => crossingsAt(n).map((x) => ({ ...x, node: n })));
    const masks = xs.map(({ c, node }) => {
      const forbidden = new Set<number>();
      for (const a of apps) if (a.edge === c.edge) forbidden.add(a.id);
      for (const id of straightInto(node, c.edge)) forbidden.add(id);
      let mask = 0;
      phases.forEach((p, k) => { if (!p.approaches.some((id) => forbidden.has(id))) mask |= 1 << k; });
      return mask;
    });
    if (phases.length === 1 || masks.some((m) => m === 0)) {
      phases.push({ approaches: [], green: PED_PHASE });
      const k = phases.length - 1;
      for (let i = 0; i < masks.length; i++) masks[i] |= 1 << k;
    }
    const cycle = phases.reduce((acc, p) => acc + p.green + YELLOW + ALL_RED, 0);
    const si = signals.length;
    signals.push({ node: ni, nodes, phases, cycle, offset: hash01(ni, seed, 3) * cycle });
    for (const n of nodes) byNode[n] = si;
    phases.forEach((p, k) => { for (const id of p.approaches) approachPhase[id] = k; });
    xs.forEach(({ c, i, node }, k) => {
      const d = Math.hypot(c.x - t.nodes[node].x, c.z - t.nodes[node].z);
      const had = walkInfo.get(i);
      if (!had || d < had.d) walkInfo.set(i, { si, mask: masks[k], d });
    });
  }

  const crossingSignal = new Int32Array(t.crossings.length).fill(-1);
  const crossingWalkMask = new Uint16Array(t.crossings.length);
  for (const [i, w] of walkInfo) { crossingSignal[i] = w.si; crossingWalkMask[i] = w.mask; }
  return { signals, byNode, approachPhase, approachOfEnd, crossingSignal, crossingWalkMask };
}

/** Where a signal is in its cycle: phase index, its light, and seconds left in that light. */
export interface SignalPhaseState {
  phase: number;
  light: LightState;
  /** Seconds until this light changes. */
  remaining: number;
  /** Seconds left in the current phase's green (0 when not green). */
  greenLeft: number;
}

export function phaseAt(s: NodeSignal, time: number, out: SignalPhaseState): SignalPhaseState {
  let local = (time + s.offset) % s.cycle;
  if (local < 0) local += s.cycle;
  for (let k = 0; k < s.phases.length; k++) {
    const p = s.phases[k];
    if (local < p.green) { out.phase = k; out.light = 'green'; out.remaining = p.green - local; out.greenLeft = out.remaining; return out; }
    local -= p.green;
    if (local < YELLOW) { out.phase = k; out.light = 'yellow'; out.remaining = YELLOW - local; out.greenLeft = 0; return out; }
    local -= YELLOW;
    if (local < ALL_RED) { out.phase = k; out.light = 'red'; out.remaining = ALL_RED - local; out.greenLeft = 0; return out; }
    local -= ALL_RED;
  }
  out.phase = 0; out.light = 'green'; out.remaining = s.phases[0].green; out.greenLeft = out.remaining;
  return out;
}

/**
 * Live signal state for a plan: update(time) once per simulation step, then O(1) queries. Implements the
 * SignalState contract (vehicleLight by node + arriving edge, walk by crossing) plus the queries the vehicle
 * simulation needs (light by approach and time left).
 */
export class Signals implements SignalState {
  readonly nodes: readonly number[];
  private readonly states: SignalPhaseState[];
  private time = 0;

  constructor(readonly traffic: Traffic, readonly plan: SignalPlan) {
    this.nodes = plan.signals.flatMap((s) => s.nodes);
    this.states = plan.signals.map(() => ({ phase: 0, light: 'green' as LightState, remaining: 0, greenLeft: 0 }));
    this.update(0);
  }

  update(time: number): void {
    this.time = time;
    const sg = this.plan.signals;
    for (let i = 0; i < sg.length; i++) phaseAt(sg[i], time, this.states[i]);
  }

  /** Clock the lights run on (s). */
  get clock(): number { return this.time; }

  /** Phase state of a signalised node (null if unsignalised). */
  nodeState(node: number): SignalPhaseState | null {
    const si = this.plan.byNode[node];
    return si < 0 ? null : this.states[si];
  }

  /** Light for an approach (LaneGraph approach id) and seconds until it changes (Infinity if unsignalised). */
  approachLight(approach: number, node: number): LightState {
    const si = this.plan.byNode[node];
    if (si < 0) return 'green';
    const ph = this.plan.approachPhase[approach];
    // The median link of a divided road has no light of its own.
    if (ph < 0) return 'green';
    const st = this.states[si];
    if (st.phase !== ph) return 'red';
    return st.light;
  }

  remaining(node: number): number {
    const si = this.plan.byNode[node];
    return si < 0 ? Infinity : this.states[si].remaining;
  }

  vehicleLight(node: number, fromEdge: number): LightState {
    const si = this.plan.byNode[node];
    if (si < 0) return 'green';
    const e = this.traffic.edges[fromEdge];
    if (!e) return 'green';
    // Arriving at b means driving a → b (approach end key 1); arriving at a means b → a (key 0).
    const app = this.plan.approachOfEnd[fromEdge * 2 + (node === e.b ? 1 : 0)];
    if (app < 0) return 'green';
    return this.approachLight(app, node);
  }

  walk(crossing: number): boolean {
    const si = this.plan.crossingSignal[crossing];
    if (si === undefined || si < 0) return true;
    const st = this.states[si];
    const p = this.plan.signals[si].phases[st.phase];
    if (st.light !== 'green' || !((this.plan.crossingWalkMask[crossing] >> st.phase) & 1)) return false;
    return p.approaches.length === 0 || st.greenLeft > PED_CLEARANCE;
  }
}
