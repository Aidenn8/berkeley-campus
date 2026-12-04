/** Paving and low walls that follow the terrain, in the Sproul plan frame. */
import * as THREE from 'three';
import type { LandmarkCtx } from '../types';
import { wx, wz } from '../sproul-hall/frame';
import type { Model, P3, Solids, Tint, UV } from './model';

export class Ground {
  private cache = new Map<string, number>();
  constructor(private ctx: LandmarkCtx) {}
  /** Terrain height at a plan point. */
  at(u: number, v: number): number {
    const k = `${u.toFixed(2)},${v.toFixed(2)}`;
    let h = this.cache.get(k);
    if (h === undefined) { h = this.ctx.heightAt(wx(u, v), wz(u, v)); this.cache.set(k, h); }
    return h;
  }
  lowest(u0: number, u1: number, v0: number, v1: number, n = 6): number {
    let m = Infinity;
    for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) m = Math.min(m, this.at(u0 + ((u1 - u0) * i) / n, v0 + ((v1 - v0) * j) / n));
    return m;
  }
  highest(u0: number, u1: number, v0: number, v1: number, n = 6): number {
    let m = -Infinity;
    for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) m = Math.max(m, this.at(u0 + ((u1 - u0) * i) / n, v0 + ((v1 - v0) * j) / n));
    return m;
  }

  private flat(m: Model, key: string, a: UV, b: UV, c: UV, d: UV, off: number, t: Tint): void {
    const p = (q: UV): P3 => [q[0], this.at(q[0], q[1]) + off, q[1]];
    const P = [p(a), p(b), p(c), p(d)];
    const up = (P[1][2] - P[0][2]) * (P[2][0] - P[0][0]) - (P[1][0] - P[0][0]) * (P[2][2] - P[0][2]) > 0;
    if (up) m.quad(key, P[0], P[1], P[2], P[3], t); else m.quad(key, P[3], P[2], P[1], P[0], t);
  }

  /** Paved rectangle on a grid of about cell metres. */
  rect(m: Model, key: string, u0: number, u1: number, v0: number, v1: number, off: number, t: Tint, cell = 1.2): void {
    const nu = Math.max(1, Math.round((u1 - u0) / cell)), nv = Math.max(1, Math.round((v1 - v0) / cell));
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
      const a = u0 + ((u1 - u0) * i) / nu, b = u0 + ((u1 - u0) * (i + 1)) / nu, c = v0 + ((v1 - v0) * j) / nv, d = v0 + ((v1 - v0) * (j + 1)) / nv;
      this.flat(m, key, [a, c], [a, d], [b, d], [b, c], off, t);
    }
  }

  /** Paved band of width w between two points. */
  strip(m: Model, key: string, a: UV, b: UV, w: number, off: number, t: Tint, cell = 1.2): void {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(L / cell)), du = (b[0] - a[0]) / L, dv = (b[1] - a[1]) / L, pu = (-dv * w) / 2, pv = (du * w) / 2;
    for (let i = 0; i < n; i++) {
      const s = (L * i) / n, e = (L * (i + 1)) / n, S: UV = [a[0] + du * s, a[1] + dv * s], E: UV = [a[0] + du * e, a[1] + dv * e];
      this.flat(m, key, [S[0] - pu, S[1] - pv], [E[0] - pu, E[1] - pv], [E[0] + pu, E[1] + pv], [S[0] + pu, S[1] + pv], off, t);
    }
  }

  /** Paved quadrilateral split into nu x nv cells (corners in order round the edge). */
  patch(m: Model, key: string, c: [UV, UV, UV, UV], off: number, t: Tint, nu = 1, nv = 1): void {
    const at = (s: number, r: number): UV => [0, 1].map((k) => (1 - s) * (1 - r) * c[0][k] + s * (1 - r) * c[1][k] + s * r * c[2][k] + (1 - s) * r * c[3][k]) as UV;
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) this.flat(m, key, at(i / nu, j / nv), at((i + 1) / nu, j / nv), at((i + 1) / nu, (j + 1) / nv), at(i / nu, (j + 1) / nv), off, t);
  }

  /** Ring or disc; keep, if given, drops the cells whose corners are not all inside it. */
  ring(m: Model, key: string, u: number, v: number, r0: number, r1: number, off: number, t: Tint | ((i: number) => Tint), n = 40, rings = 1, keep?: (u: number, v: number) => boolean): void {
    for (let i = 0; i < n; i++) for (let k = 0; k < rings; k++) {
      const a = (i / n) * Math.PI * 2, b = ((i + 1) / n) * Math.PI * 2, p = r0 + ((r1 - r0) * k) / rings, q = r0 + ((r1 - r0) * (k + 1)) / rings;
      const at = (an: number, r: number): UV => [u + Math.cos(an) * r, v + Math.sin(an) * r];
      if (keep && ![at(a, p), at(a, q), at(b, q), at(b, p)].every((c) => keep(c[0], c[1]))) continue;
      this.flat(m, key, at(a, p), at(a, q), at(b, q), at(b, p), off, typeof t === 'function' ? t(i) : t);
    }
  }

  /** Low wall along v (or u) standing on the terrain, its top level per bay and at least h above the ground on the low side. */
  wall(m: Model, sol: Solids, key: string, a: UV, b: UV, w: number, h: number, t: Tint, cap: Tint, side: UV = [0, 0], bay = 3.6): void {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(L / bay)), alongV = Math.abs(b[1] - a[1]) > Math.abs(b[0] - a[0]);
    for (let i = 0; i < n; i++) {
      const p = [a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n], q = [a[0] + ((b[0] - a[0]) * (i + 1)) / n, a[1] + ((b[1] - a[1]) * (i + 1)) / n];
      const g = [p, q, [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]].map(([u, v]) => this.at(u, v)), back = [p, q].map(([u, v]) => this.at(u + side[0], v + side[1]));
      const top = Math.max(Math.max(...g) + h * 0.6, Math.min(...g) + h, Math.max(...back) + 0.06), lo = Math.min(...g) - 0.4;
      const [u0, u1, v0, v1] = alongV ? [p[0] - w / 2, p[0] + w / 2, Math.min(p[1], q[1]), Math.max(p[1], q[1])] : [Math.min(p[0], q[0]), Math.max(p[0], q[0]), p[1] - w / 2, p[1] + w / 2];
      m.block(key, u0, lo, v0, u1, top, v1, t);
      m.block(key, u0 - 0.015, top - 0.07, v0, u1 + 0.015, top + 0.012, v1, cap);
      sol.box(u0, u1, lo, top, v0, v1);
    }
  }
}

/** Slightly varied copies of a colour. */
export const shade = (c: number, k: number): THREE.Color => new THREE.Color(c).multiplyScalar(k);
