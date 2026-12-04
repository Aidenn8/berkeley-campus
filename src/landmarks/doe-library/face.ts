/**
 * Facade helpers: a Face maps facade coordinates (s along the wall, y up, d into the building) onto a
 * building's local frame, so one routine can dress any of the four walls of a rectilinear building.
 */
import * as THREE from 'three';
import { Bucket, M, lathe, type V2, type V3 } from './kit';

export class Face {
  /** Facade origin in local (u, v) and turn: theta = 0 is a wall facing -v (north), d grows toward +v. */
  constructor(public ou: number, public ov: number, public theta: number) {}

  /** Local (u, v) of facade (s, d). */
  uv(s: number, d: number): V2 {
    const c = Math.cos(this.theta), sn = Math.sin(this.theta);
    return [this.ou + s * c + d * sn, this.ov - s * sn + d * c];
  }

  p(s: number, y: number, d: number): V3 {
    const [u, v] = this.uv(s, d);
    return [u, y, v];
  }

  /** Axis-aligned box from facade min/max corners. */
  box(b: Bucket, s0: number, y0: number, d0: number, s1: number, y1: number, d1: number, color: number, skip = '') {
    const [ua, va] = this.uv(s0, d0), [ub, vb] = this.uv(s1, d1);
    b.boxMM(Math.min(ua, ub), y0, Math.min(va, vb), Math.max(ua, ub), y1, Math.max(va, vb), color, this.mapSkip(skip));
  }

  /** Facade quad, given counter-clockwise as seen from outside (from -d). */
  quad(b: Bucket, a: V3, c1: V3, c2: V3, c3: V3, color: number) {
    b.quad(this.p(...a), this.p(...c1), this.p(...c2), this.p(...c3), color);
  }

  tri(b: Bucket, a: V3, c1: V3, c2: V3, color: number) {
    b.tri(this.p(...a), this.p(...c1), this.p(...c2), color);
  }

  /** Matrix placing facade-space geometry (x = s, y, z = d) into local space. */
  matrix(s: number, y: number, d: number): THREE.Matrix4 {
    const [u, v] = this.uv(s, d);
    return M.at(u, y, v, this.theta);
  }

  /** Face-skip letters are given in facade terms (o = outside face, i = inside, l/r = s ends). */
  private mapSkip(skip: string): string {
    if (!skip) return '';
    let out = '';
    for (const ch of skip) {
      if (ch === 't' || ch === 'b') { out += ch; continue; }
      // facade outward normal is -d; find which local face that is
      const dir: V2 = ch === 'o' ? [0, -1] : ch === 'i' ? [0, 1] : ch === 'l' ? [-1, 0] : [1, 0];
      const c = Math.cos(this.theta), sn = Math.sin(this.theta);
      const du = dir[0] * c + dir[1] * sn, dv = -dir[0] * sn + dir[1] * c;
      if (Math.abs(du) > Math.abs(dv)) out += du > 0 ? 'e' : 'w';
      else out += dv > 0 ? 's' : 'n';
    }
    return out;
  }
}

/** Lathe baluster of height h, footprint w. */
export function baluster(b: Bucket, m: THREE.Matrix4, h: number, w: number, color: number, seg = 5) {
  const r = w / 2;
  b.geom(lathe([[r * 0.85, 0], [r * 0.55, h * 0.2], [r * 1.0, h * 0.42], [r * 0.42, h * 0.8], [r * 0.85, h]], seg), m, color, true);
}

/** A balustrade run between two local points (u, v) at base height y: plinth, balusters, rail. */
export function balustrade(b: Bucket, a: V2, c: V2, y: number, color: number, opts: { h?: number; spacing?: number; simple?: boolean } = {}) {
  const h = opts.h ?? 1.0, sp = opts.spacing ?? 0.32;
  const dx = c[0] - a[0], dz = c[1] - a[1], len = Math.hypot(dx, dz);
  if (!(len >= 0.3 && len < 400)) return;
  const yaw = -Math.atan2(dz, dx); // local +x along the run
  const mid = (t: number, yy: number) => M.at(a[0] + dx * t, yy, a[1] + dz * t, yaw);
  const cx = (a[0] + c[0]) / 2, cz = (a[1] + c[1]) / 2;
  const plinth = 0.16, rail = 0.16, w = 0.38;
  b.box(cx, y + plinth / 2, cz, len, plinth, w, color, yaw);
  b.box(cx, y + h - rail / 2, cz, len + 0.04, rail, w + 0.08, color, yaw);
  const n = Math.max(1, Math.floor(len / sp));
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n;
    if (opts.simple) b.geom(new THREE.BoxGeometry(0.14, h - plinth - rail, 0.14), mid(t, y + plinth + (h - plinth - rail) / 2), color, true);
    else baluster(b, mid(t, y + plinth), h - plinth - rail, 0.22, color);
  }
}
