/** Ornament of the campus's 1930s classical halls, cheap enough to repeat along a whole front. */
import * as THREE from 'three';
import { freeSpans } from '../wheeler-hall/kit';
import { HallKit, hash, type HallOpening, type V3, type WallRef } from './kit';

const point = (w: WallRef, out: number) => {
  const [px, pz] = w.p0, [dx, dz] = w.dir, nx = -dz * out, nz = dx * out;
  return (s: number, y: number): V3 => [px + dx * s + nx, y, pz + dz * s + nz];
};
const onWall = (w: WallRef, s: number, y: number, out: number): THREE.Matrix4 => {
  const [dx, dz] = w.dir, p = point(w, out)(s, y);
  const m = new THREE.Matrix4().makeBasis(new THREE.Vector3(dx, 0, dz), new THREE.Vector3(0, 1, 0), new THREE.Vector3(-dz, 0, dx));
  return m.setPosition(p[0], p[1], p[2]);
};

/** Dark gaps at an even pitch: dentils under a cornice, flutes of a pilaster, a reeded band. */
export function gaps(k: HallKit, w: WallRef, s0: number, s1: number, pitch: number, share: number, y0: number, y1: number, out: number, color: number): void {
  const n = Math.max(1, Math.round((s1 - s0) / pitch)), p = (s1 - s0) / n, g = p * share;
  for (let i = 0; i < n; i++) k.panel('stone', w, s0 + (i + 0.5) * p - g / 2, s0 + (i + 0.5) * p + g / 2, y0, y1, out, color);
}

/** Diamond grille of flat bars filling a rectangle of a wall plane. */
export function diamonds(k: HallKit, w: WallRef, s0: number, s1: number, y0: number, y1: number, out: number, pitch: number, bar: number, color: number): void {
  const P = point(w, out), W = s1 - s0, H = y1 - y0, slope = 1.35, n = Math.max(1, Math.round(W / pitch)), p = W / n, hb = (bar / 2) * Math.hypot(1, slope) / 1;
  for (const d of [1, -1]) {
    const rise = W * slope;
    for (let y = -rise; y < H; y += p * slope) {
      // the bar y = y + slope*s (or mirrored), clipped to the rectangle
      const a = Math.max(0, -y / slope), b = Math.min(W, (H - y) / slope);
      if (b - a < 0.05) continue;
      const S = (t: number) => (d > 0 ? s0 + t : s1 - t), Y = (t: number) => y0 + y + slope * t;
      const q: V3[] = [P(S(a), Y(a) - hb), P(S(b), Y(b) - hb), P(S(b), Y(b) + hb), P(S(a), Y(a) + hb)];
      k.poly('metal', d > 0 ? q : q.reverse(), color);
    }
  }
}

/** Round relief: a ring and a boss on a wall. */
export function medallion(k: HallKit, w: WallRef, s: number, y: number, r: number, color: number, dark: number, out = 0.02): void {
  const seg = r > 0.35 ? 16 : 8;
  for (const [a, b, c, o] of [[r * 0.82, r, dark, out], [0, r * 0.45, dark, out], [0, r * 0.3, color, out + 0.01]]) {
    const g = a ? new THREE.RingGeometry(a, b, seg) : new THREE.CircleGeometry(b, seg / 2);
    k.geom('stone', g, onWall(w, s, y, o), c);
    g.dispose();
  }
}

/** Upright shell ornament on a parapet. */
export function shell(k: HallKit, w: WallRef, s: number, y: number, out: number, h: number, color: number): void {
  const r = h * 0.52, sh = new THREE.Shape();
  sh.moveTo(-r * 0.6, 0); sh.lineTo(r * 0.6, 0); sh.lineTo(r, h * 0.45); sh.lineTo(r * 0.62, h * 0.85); sh.lineTo(0, h); sh.lineTo(-r * 0.62, h * 0.85); sh.lineTo(-r, h * 0.45);
  const g = new THREE.ExtrudeGeometry(sh, { depth: 0.24, bevelEnabled: false });
  k.geom('stone', g, onWall(w, s, y, out - 0.2), color, (yy) => 0.85 + (0.2 * yy) / h);
  g.dispose();
}

/** Seated winged beast in silhouette, facing +s (or -s with `flip`), feet at y. */
export function griffin(k: HallKit, w: WallRef, s: number, y: number, h: number, out: number, color: number, flip: boolean): void {
  const p = [[0.1, 0], [0.62, 0], [0.62, 0.1], [0.5, 0.14], [0.52, 0.5], [0.62, 0.62], [0.86, 0.68], [0.84, 0.78], [0.66, 0.9], [0.46, 0.84], [0.36, 0.68], [0.22, 0.98], [-0.18, 1.0], [-0.34, 0.84], [-0.2, 0.8], [-0.34, 0.66], [-0.16, 0.62], [-0.26, 0.48], [-0.04, 0.44], [-0.1, 0.2]];
  const sh = new THREE.Shape(p.map(([a, b]) => new THREE.Vector2(a * h, b * h)));
  const g = new THREE.ExtrudeGeometry(sh, { depth: 0.22, bevelEnabled: false });
  const m = onWall(w, s, y, out);
  if (flip) { const f = new THREE.Matrix4().makeRotationY(Math.PI); f.setPosition(0, 0, 0.22); m.multiply(f); }
  k.geom('stone', g, m, color, (yy) => 0.8 + (0.2 * yy) / h);
  g.dispose();
}

/** Spread wings on a disc, the relief over the auditorium's portal. */
export function wings(k: HallKit, w: WallRef, s: number, y: number, half: number, h: number, out: number, color: number, dark: number): void {
  const P = point(w, out);
  k.poly('stone', [P(s - half * 0.7, y - h * 0.5), P(s + half * 0.7, y - h * 0.5), P(s + half, y + h * 0.42), P(s + half * 0.5, y + h * 0.5), P(s, y + h * 0.28), P(s - half * 0.5, y + h * 0.5), P(s - half, y + h * 0.42)], color);
  const Q = point(w, out + 0.012);
  for (const d of [-1, 1]) for (let i = 0; i < 12; i++) {
    const t = i / 12, a = half * (0.1 + 0.58 * t), b = half * (0.14 + 0.84 * t), e = 0.022;
    const q: V3[] = [Q(s + d * a - e, y - h * 0.5), Q(s + d * a + e, y - h * 0.5), Q(s + d * b + e, y + h * 0.18), Q(s + d * b - e, y + h * 0.18)];
    k.poly('stone', q, dark);
  }
  k.panel('stone', w, s - half * 0.9, s - 0.12, y + h * 0.18, y + h * 0.22, out + 0.015, dark);
  k.panel('stone', w, s + 0.12, s + half * 0.9, y + h * 0.18, y + h * 0.22, out + 0.015, dark);
  medallion(k, w, s, y + h * 0.1, h * 0.28, color, dark, out + 0.03);
}

/** Joints of squared stone on a wall face: fine lines between the courses and staggered ones within them (near only). */
export function ashlar(k: HallKit, w: WallRef, s0: number, s1: number, y0: number, y1: number, course: number, block: number, openings: HallOpening[], color: number, out = 0.006): void {
  if (k.detail > 0) return;
  const n = Math.max(1, Math.round((y1 - y0) / course)), h = (y1 - y0) / n, t = 0.011;
  for (let i = 0; i < n; i++) {
    const y = y0 + i * h;
    if (i) for (const [a, b] of freeSpans(s0, s1, y - t, y + t, openings)) k.panel('stone', w, a, b, y - t, y + t, out, color);
    const spans = freeSpans(s0, s1, y, y + h, openings);
    for (let s = s0 + block * (i % 2 ? 0.5 : 1); s < s1 - 0.2; s += block) {
      const c = s + (hash(i, s) - 0.5) * 0.3;
      if (spans.some(([a, b]) => c > a + 0.15 && c < b - 0.15)) k.panel('stone', w, c - t, c + t, y, y + h, out, color);
    }
  }
}

/** Scroll bracket under a shelf: a tapering block with a rounded foot, hanging `h` below y. */
export function console(k: HallKit, w: WallRef, s: number, y: number, h: number, width: number, out: number, color: number): void {
  if (k.detail === 2) return;
  k.wbox('stone', w, s - width / 2, s + width / 2, y - h * 0.45, y, 0, out, color, 'k');
  k.wbox('stone', w, s - width / 2 + 0.02, s + width / 2 - 0.02, y - h * 0.8, y - h * 0.45, 0, out * 0.62, color, 'k');
  if (k.detail === 0) k.wbox('stone', w, s - width / 2, s + width / 2, y - h, y - h * 0.8, 0, out * 0.4, color, 'k');
}

/**
 * Tiled slope with dormers cut into it (Doe, Haviland, ...): each is a notch open to the gutter, with pale cheeks and a
 * window at its back whose head meets the tiles. `p0`/`dir` is the eave line, (dir.v, -dir.u) points up the slope; the
 * ends are mitred by `sA`, `sB` (1 = hip, -1 = valley, 0 = square).
 */
export function dormerSlope(k: HallKit, p0: [number, number], dir: [number, number], len: number, yE: number, slope: number, depth: number, cuts: number[],
  o: { sA?: number; sB?: number; run?: number; half?: number; floor?: number; tile: number; cheek?: number; frame?: number; pitch?: number }): void {
  const RD = o.run ?? 2.6, HW = o.half ?? 0.85, fl = yE - (o.floor ?? 0), sA = o.sA ?? 0, sB = o.sB ?? 0, cheek = o.cheek ?? 0xe3dcc4;
  const t0 = (r: number) => sA * r, t1 = (r: number) => len - sB * r, at = k.detail === 2 ? [] : cuts;
  const face = (poly: [number, number][]) => k.tileFace(p0, dir, yE, slope, poly, o.tile, o.pitch);
  if (!at.length) face([[0, 0], [len, 0], [t1(depth), depth], [t0(depth), depth]]);
  else {
    face([[t0(RD), RD], [t1(RD), RD], [t1(depth), depth], [t0(depth), depth]]);
    let a = 0;
    at.forEach((s, j) => { face([[a, 0], [s - HW, 0], [s - HW, RD], [j ? a : t0(RD), RD]]); a = s + HW; });
    face([[a, 0], [len, 0], [t1(RD), RD], [a, RD]]);
  }
  const [px, pz] = p0, [dx, dz] = dir, P = (t: number, r: number, y: number): V3 => [px + dx * t + dz * r, y, pz + dz * t - dx * r];
  const yT = yE + RD * slope, back: WallRef = { p0: [px + dz * RD, pz - dx * RD], dir };
  for (const s of at) {
    k.upPoly('copper', [P(s - HW, 0, fl), P(s + HW, 0, fl), P(s + HW, RD, fl), P(s - HW, RD, fl)], 0xc9cfc4);
    k.poly('stone', [P(s - HW, 0, fl), P(s - HW, RD, fl), P(s - HW, RD, yT), P(s - HW, 0, yE)], cheek);
    k.poly('stone', [P(s + HW, RD, fl), P(s + HW, 0, fl), P(s + HW, 0, yE), P(s + HW, RD, yT)], cheek);
    k.panel('stone', back, s - HW, s + HW, fl, yT, 0, cheek);
    k.panel('glass', back, s - HW + 0.2, s + HW - 0.2, fl + 0.25, yT - 0.1, 0.02, 0xffffff);
    if (k.detail) continue;
    const w = 2 * HW - 0.4, h = yT - 0.1 - (fl + 0.25), c = o.frame ?? 0xd9d6cb;
    for (let q = 0; q <= 3; q++) k.panel('frame', back, s - w / 2 + (q * w) / 3 - 0.025, s - w / 2 + (q * w) / 3 + 0.025, fl + 0.25, yT - 0.1, 0.035, c);
    for (let q = 0; q <= 2; q++) k.panel('frame', back, s - w / 2, s + w / 2, fl + 0.23 + (q * h) / 2, fl + 0.27 + (q * h) / 2, 0.035, c);
  }
}

/** Tall post with a tapering glass lantern on a swelling foot, the campus's older lamp standard. */
export function lampStandard(k: HallKit, u: number, v: number, y: number, h: number, color: number): void {
  const n = k.detail === 0 ? 10 : 6, s = h / 4.1;
  if (k.detail === 2) { k.column('metal', u, v, y, y + h - 0.7 * s, 0.09, 0.06, color, 4); k.lathe('frame', u, y + h - 0.7 * s, v, [[0.13, 0], [0.23, 0.45 * s], [0, 0.6 * s]], 0xf0dfae, 4); return; }
  k.lathe('metal', u, y, v, [[0.36 * s, 0], [0.36 * s, 0.1 * s], [0.28 * s, 0.16 * s], [0.25 * s, 0.34 * s], [0.17 * s, 0.5 * s], [0.18 * s, 0.6 * s], [0.12 * s, 0.68 * s], [0.1 * s, 1.0 * s], [0.085 * s, 1.04 * s]], color, n);
  k.column('metal', u, v, y + 1.04 * s, y + 3.12 * s, 0.085 * s, 0.06 * s, color, n, k.detail === 0 ? 0.1 : 0);
  k.lathe('metal', u, y + 3.1 * s, v, [[0.07 * s, 0], [0.12 * s, 0.06 * s], [0.07 * s, 0.12 * s], [0.16 * s, 0.26 * s], [0, 0.27 * s]], color, n);
  k.lathe('frame', u, y + 3.36 * s, v, [[0.14 * s, 0], [0.23 * s, 0.38 * s], [0, 0.39 * s]], 0xf0dfae, 8);
  k.lathe('metal', u, y + 3.72 * s, v, [[0.27 * s, 0], [0.27 * s, 0.05 * s], [0.2 * s, 0.13 * s], [0.08 * s, 0.22 * s], [0.05 * s, 0.3 * s], [0.02 * s, 0.4 * s], [0, 0.42 * s]], color, n);
  if (k.detail === 0) for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + 0.4, x = Math.cos(a), z = Math.sin(a), t = 0.012;
    k.quad('metal', [u + x * 0.145 * s + z * t, y + 3.36 * s, v + z * 0.145 * s - x * t], [u + x * 0.145 * s - z * t, y + 3.36 * s, v + z * 0.145 * s + x * t], [u + x * 0.24 * s - z * t, y + 3.74 * s, v + z * 0.24 * s + x * t], [u + x * 0.24 * s + z * t, y + 3.74 * s, v + z * 0.24 * s - x * t], color);
  }
}

/** Corinthian column (round, or a flat pilaster on a wall): attic base, fluted shaft, two rows of leaves, abacus. */
export function corinthian(k: HallKit, u: number, v: number, y0: number, y1: number, r: number, color: number, light = color): void {
  if (k.detail === 2) { k.column('stone', u, v, y0, y1, r, r * 0.88, color, 5); return; }
  const cap = r * 2.1, yc = y1 - cap, e = r * 1.28;
  k.box('stone', u - e, u + e, y0, y0 + r * 0.4, v - e, v + e, color);
  k.lathe('stone', u, y0 + r * 0.4, v, [[r * 1.22, 0], [r * 1.25, r * 0.2], [r * 1.1, r * 0.4], [r * 1.16, r * 0.55], [r * 1.02, r * 0.75]], color, k.detail ? 8 : 14);
  k.column('stone', u, v, y0 + r * 1.1, yc, r, r * 0.86, color, k.detail ? 10 : 40, k.detail ? 0 : 0.07);
  k.lathe('stone', u, yc, v, [[r * 0.9, 0], [r * 0.95, cap * 0.35], [r * 1.12, cap * 0.7], [r * 1.3, cap * 0.84]], light, k.detail ? 6 : 10);
  const a = r * 1.35;
  k.box('stone', u - a, u + a, y1 - cap * 0.15, y1, v - a, v + a, light, '');
  if (k.detail) return;
  for (let i = 0; i < 16; i++) {
    const t = (i / 16) * Math.PI * 2, row = i % 2, h = cap * (row ? 0.6 : 0.36), q = r * (row ? 1.02 : 1.0), c = Math.cos(t), s = Math.sin(t), w = r * 0.19, o = r * 0.3;
    const P = (d: number, side: number, y: number): V3 => [u + c * (q + d) - s * side * w, y, v + s * (q + d) + c * side * w];
    k.poly('stone', [P(0, 1, yc + (row ? cap * 0.2 : 0)), P(0, -1, yc + (row ? cap * 0.2 : 0)), P(o * 0.35, -1, yc + h), P(o, 0, yc + h + 0.02), P(o * 0.35, 1, yc + h)], light, 0.88);
    k.poly('stone', [P(o * 0.35, 1, yc + h), P(o, 0, yc + h + 0.02), P(o * 0.35, -1, yc + h), P(0, 0, yc + h + 0.06)], light, 1.04);
  }
  for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { const d = r * 1.02; k.box('stone', u + x * d - r * 0.17, u + x * d + r * 0.17, yc + cap * 0.6, yc + cap * 0.86, v + z * d - r * 0.17, v + z * d + r * 0.17, light, ''); }
}

export function corinthianPilaster(k: HallKit, w: WallRef, s: number, width: number, y0: number, y1: number, out: number, color: number, light = color): void {
  if (k.detail === 2) { k.wbox('stone', w, s - width / 2, s + width / 2, y0, y1, 0, out, color, 'kb'); return; }
  const cap = width * 1.1, yc = y1 - cap;
  k.wbox('stone', w, s - width * 0.64, s + width * 0.64, y0, y0 + 0.22, 0, out + 0.1, color, 'kb');
  k.wbox('stone', w, s - width * 0.57, s + width * 0.57, y0 + 0.22, y0 + 0.55, 0, out + 0.05, color, 'kb');
  k.wbox('stone', w, s - width / 2, s + width / 2, y0 + 0.55, yc, 0, out, color, 'kb');
  if (k.detail === 0) for (let i = 0; i < 7; i++) { const c = s + ((i - 3) * width) / 7.6; k.panel('stone', w, c - width * 0.035, c + width * 0.035, y0 + 0.75, yc - 0.1, out + 0.005, color, 0.68); }
  k.wbox('stone', w, s - width * 0.5, s + width * 0.5, yc, yc + cap * 0.3, 0, out + 0.05, light, 'kb');
  k.wbox('stone', w, s - width * 0.55, s + width * 0.55, yc + cap * 0.3, yc + cap * 0.62, 0, out + 0.1, light, 'k');
  k.wbox('stone', w, s - width * 0.63, s + width * 0.63, yc + cap * 0.62, yc + cap * 0.86, 0, out + 0.16, light, 'k');
  k.wbox('stone', w, s - width * 0.7, s + width * 0.7, yc + cap * 0.86, y1, 0, out + 0.2, light, 'k');
  if (k.detail) return;
  for (let i = 0; i < 9; i++) { const c = s + ((i - 4) * width) / 8.4, row = i % 2; k.panel('stone', w, c - 0.03, c + 0.03, yc + (row ? cap * 0.3 : 0.02), yc + cap * (row ? 0.6 : 0.28), out + (row ? 0.107 : 0.057), light, 0.62); }
}

/** Upright fan of leaves (copper or stone) standing on a cornice. */
export function palmette(k: HallKit, w: WallRef, s: number, y: number, h: number, out: number, m: 'stone' | 'copper', color: number): void {
  const p = k.detail === 2 ? [[-0.2, 0], [0.2, 0], [0, 1]] : [[-0.22, 0], [0.22, 0], [0.3, 0.3], [0.52, 0.34], [0.38, 0.56], [0.42, 0.78], [0.2, 0.78], [0, 1], [-0.2, 0.78], [-0.42, 0.78], [-0.38, 0.56], [-0.52, 0.34], [-0.3, 0.3]];
  const g = new THREE.ExtrudeGeometry(new THREE.Shape(p.map(([a, b]) => new THREE.Vector2(a * h, b * h))), { depth: h * 0.16, bevelEnabled: false });
  k.geom(m, g, onWall(w, s, y, out - h * 0.08), color, (yy) => 0.78 + (0.3 * yy) / h);
  g.dispose();
}

/** A beam along a sloping line in a wall's plane (raking cornice): the line is its upper edge, between `out0` and `out1`. */
export function rake(k: HallKit, w: WallRef, s0: number, y0: number, s1: number, y1: number, below: number, out0: number, out1: number, m: 'stone' | 'copper', color: number): void {
  const A = point(w, out0), B = point(w, out1);
  if (s1 < s0) [s0, y0, s1, y1] = [s1, y1, s0, y0];
  k.quad(m, B(s0, y0 - below), B(s1, y1 - below), B(s1, y1), B(s0, y0), color);
  k.upPoly(m, [B(s0, y0), B(s1, y1), A(s1, y1), A(s0, y0)], color, 1.04);
  k.poly(m, [A(s0, y0 - below), A(s1, y1 - below), B(s1, y1 - below), B(s0, y0 - below)], color, 0.75);
}
