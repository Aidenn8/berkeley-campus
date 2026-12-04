/**
 * Where people's feet are: on what is really walked on (bridge decks, terraces, stairs, plazas raised by the
 * landmark modules), not on the bare ground under it. A walker's feet follow the surface from step to step, as the
 * player's do. Somebody who appears in the middle of things stands on the level the walking network reaches there:
 * from the nearest stretch that has only one level, along the network, to the spot.
 */
import type { WalkGraph } from './graph';

/** Nobody stands where less than this is free above the ground: they stand on what is over it (m). */
export const HEADROOM = 1.75;
/** Surfaces looked for above the bare ground: decks, terraces, storeys over a passage (m). */
const REACH = 14;
/** Highest step people take standing about (the player's), m. */
const STEP_UP = 0.45;
/** Step along a walking line, m. */
const STRIDE = 0.4;
/** Nodes searched for one with a single level. */
const SEARCH = 400;

/** Highest walked surface at or below yFrom (the engine's physics). */
export type GroundAt = (x: number, z: number, yFrom: number) => number;

export class Footing {
  /** Walked height per node of the network (NaN until asked for). */
  private readonly node: Float32Array;
  private readonly from: Int32Array;
  private readonly stamp: Int32Array;
  private run = 0;

  constructor(private readonly graph: WalkGraph, private readonly heightAt: (x: number, z: number) => number, private readonly ground: GroundAt) {
    this.node = new Float32Array(graph.n).fill(Number.NaN);
    this.from = new Int32Array(graph.n);
    this.stamp = new Int32Array(graph.n);
  }

  /**
   * Feet after a step to (x, z) from height y: up stairs, onto a deck that leaves no room under it, down again. The top
   * of a wall or a railing is no floor: feet stay below it.
   */
  step(x: number, z: number, y: number): number {
    const up = this.ground(x, z, y + HEADROOM);
    return up <= y + STEP_UP || this.floor(x, z, up) ? up : this.ground(x, z, y + STEP_UP);
  }

  /** Whether a surface goes on to at least three sides (a wall only has two). */
  private floor(x: number, z: number, y: number): boolean {
    let n = 0;
    for (let k = 0; k < 4; k++) {
      const dx = k === 0 ? 0.5 : k === 1 ? -0.5 : 0, dz = k === 2 ? 0.5 : k === 3 ? -0.5 : 0;
      if (Math.abs(this.ground(x + dx, z + dz, y + STEP_UP) - y) < 0.3) n++;
    }
    return n > 2;
  }

  /** The only level one can stand on here, or NaN where there are several (under and on a bridge, a passage). */
  private single(x: number, z: number): number {
    const h = this.heightAt(x, z);
    const top = this.ground(x, z, h + REACH);
    // Room for a person under the highest surface: another level below it.
    return top - h < HEADROOM ? top : Number.NaN;
  }

  private along(ax: number, az: number, bx: number, bz: number, y: number): number {
    const dx = bx - ax, dz = bz - az, n = Math.max(1, Math.ceil(Math.sqrt(dx * dx + dz * dz) / STRIDE));
    for (let k = 1; k <= n; k++) y = this.step(ax + (dx * k) / n, az + (dz * k) / n, y);
    return y;
  }

  /** Walked height at a node of the network. */
  nodeHeight(v: number): number {
    if (!Number.isNaN(this.node[v])) return this.node[v];
    const g = this.graph, queue = [v], run = ++this.run;
    this.stamp[v] = run; this.from[v] = -1;
    for (let q = 0; q < queue.length && q < SEARCH; q++) {
      const a = queue[q];
      let y = this.node[a];
      if (Number.isNaN(y)) y = this.single(g.x[a], g.z[a]);
      if (!Number.isNaN(y)) {
        this.node[a] = y;
        // Back along the way the search came, feet on the ground.
        for (let p = a, b = this.from[a]; b >= 0; p = b, b = this.from[b]) this.node[b] = this.along(g.x[p], g.z[p], g.x[b], g.z[b], this.node[p]);
        return this.node[v];
      }
      for (let k = g.adjStart[a]; k < g.adjStart[a + 1]; k++) {
        const b = g.other(g.adjEdge[k], a);
        if (this.stamp[b] !== run) { this.stamp[b] = run; this.from[b] = a; queue.push(b); }
      }
    }
    return (this.node[v] = this.ground(g.x[v], g.z[v], this.heightAt(g.x[v], g.z[v]) + HEADROOM));
  }

  /** Walked height at a spot: on or beside the network, where somebody appears. */
  at(x: number, z: number): number {
    const y = this.single(x, z);
    if (!Number.isNaN(y)) return y;
    // The nearest walking line: along it from its nearer end, then across.
    const g = this.graph;
    let best = Infinity, from = -1, px = 0, pz = 0;
    g.within(x, z, 40, (v) => {
      for (let k = g.adjStart[v]; k < g.adjStart[v + 1]; k++) {
        const e = g.adjEdge[k], w = g.other(e, v), dx = g.x[w] - g.x[v], dz = g.z[w] - g.z[v], L = g.elen[e];
        const t = Math.min(1, Math.max(0, ((x - g.x[v]) * dx + (z - g.z[v]) * dz) / (L * L)));
        const qx = g.x[v] + dx * t, qz = g.z[v] + dz * t, d = (qx - x) ** 2 + (qz - z) ** 2;
        if (d < best) { best = d; px = qx; pz = qz; from = t < 0.5 ? v : w; }
      }
    });
    if (from < 0) return this.ground(x, z, this.heightAt(x, z) + HEADROOM);
    return this.along(px, pz, x, z, this.along(g.x[from], g.z[from], px, pz, this.nodeHeight(from)));
  }

  /**
   * Height to stand at on a spot, or NaN when it is no floor: the top of a wall, a bench or a planter, or a ledge the
   * network does not lead up to.
   */
  stand(x: number, z: number): number {
    const h = this.heightAt(x, z), y = this.at(x, z);
    if (Math.abs(y - h) < 0.1) return y;
    return this.floor(x, z, y) ? y : Number.NaN;
  }
}
