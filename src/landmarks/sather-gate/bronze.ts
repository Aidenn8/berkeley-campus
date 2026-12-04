/**
 * The bronze of Sather Gate: open scrollwork jambs, the segmental arch with its lettered panel, the gallery of
 * rings, the laurel crown with the star, the flat side gates and the lanterns on the piers.
 *
 * Sizes come from a camera solved on a photo from the bridge (globes 9.6 m apart, residuals of a few pixels) and
 * agree with the 0.5 m lidar surface: gallery top 6.2 m, medallion top 7.5 m, side galleries 4.6 m, piers 5.2 m.
 */
import * as THREE from 'three';
import { GLYPHS } from '../south/parts';
import { Kit, trs, extrude, arc, soup, type XY } from './kit';

/** Local metres: x along the gate, y above the walk, z to the south. */
export const GATE = {
  CX: 4.8, OX: 9.0, PIER: 1.08, PIER_TOP: 5.2,
  /** Central jambs (from the pier face inward), the foot of the bronze and the springing. */
  JAMB_OUT: 4.25, JAMB_IN: 3.67, FOOT: 0.3, SPRING: 4.25,
  /** Circle of the arch soffit through (3.67, 4.25) and (0, 5.29). */
  RI: 7.0, YC: -1.71,
  SIDE_IN: 5.36, SIDE_OUT: 8.44, SIDE_W: 0.5, LINTEL: 3.52,
  GLOBE_Y: 6.22, GLOBE_R: 0.46,
};

const LIGHT = new THREE.Color(1.18, 1.24, 1.18), MID = new THREE.Color(0.84, 0.9, 0.88), DEEP = new THREE.Color(0.62, 0.68, 0.67);
const P = 'patina';
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
type Map2 = (u: number, v: number) => XY;

/** Flat bar of width w and depth d along a curve, centred on z = 0; edges closes the sides. */
function ribbon(path: XY[], w: number, d: number, edges = false): THREE.BufferGeometry {
  const n = path.length, L: XY[] = [], R: XY[] = [];
  for (let i = 0; i < n; i++) {
    const a = path[Math.max(0, i - 1)], b = path[Math.min(n - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = (-(b[1] - a[1]) / l) * (w / 2), ny = ((b[0] - a[0]) / l) * (w / 2);
    L.push([path[i][0] + nx, path[i][1] + ny]); R.push([path[i][0] - nx, path[i][1] - ny]);
  }
  const t: THREE.Vector3[][] = [], h = d / 2, q = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, e: THREE.Vector3) => t.push([a, b, c], [a, c, e]);
  for (let i = 0; i + 1 < n; i++) {
    const [a, b, c, e] = [R[i], R[i + 1], L[i + 1], L[i]];
    q(V(a[0], a[1], h), V(b[0], b[1], h), V(c[0], c[1], h), V(e[0], e[1], h));
    q(V(b[0], b[1], -h), V(a[0], a[1], -h), V(e[0], e[1], -h), V(c[0], c[1], -h));
    if (edges) { q(V(a[0], a[1], -h), V(b[0], b[1], -h), V(b[0], b[1], h), V(a[0], a[1], h)); q(V(c[0], c[1], -h), V(e[0], e[1], -h), V(e[0], e[1], h), V(c[0], c[1], h)); }
  }
  return soup(t);
}

/** Pointed leaf along +x, 1 long and 1 wide, with a raised midrib. */
const LEAF = (() => {
  const b = V(0, 0, 0), l = V(0.42, 0.5, 0), tip = V(1, 0, 0), r = V(0.42, -0.5, 0), f = V(0.42, 0, 1), k = V(0.42, 0, -1);
  return soup([[b, r, f], [r, tip, f], [tip, l, f], [l, b, f], [r, b, k], [tip, r, k], [l, tip, k], [b, l, k]]);
})();

export function buildBronze(k: Kit): void {
  const G = GATE;
  const leaf = (x: number, y: number, a: number, len: number, wid: number, z = 0, t = LIGHT) => k.add(P, LEAF, trs(x, y, z, 0, 0, a, len, wid, 0.045), t);
  const rod = (a: XY, b: XY, w: number, d: number, t = LIGHT) => k.bar(P, V(a[0], a[1], 0), V(b[0], b[1], 0), d, w, t, V(0, 0, 1));

  // ---- ornaments in panel coordinates: u along the panel, v across it -------------------------------------------------
  /** A pair of volutes back to back with a bud between them: the repeat of every pierced panel. */
  const volutes = (m: Map2, u: number, len: number, a: number) => {
    const r = Math.min(a * 0.5, len * 0.46);
    for (const s of [-1, 1]) {
      const pts: XY[] = [];
      for (let i = 0; i <= 11; i++) { const t = i / 11, an = -2.75 + t * 7.2, q = r * (1 - 0.66 * t); pts.push(m(u + len * 0.5 + Math.sin(an) * q, s * (a * 0.52 + Math.cos(an) * q))); }
      k.add(P, ribbon(pts, 0.04, 0.05), undefined, LIGHT);
    }
    const p = m(u + len * 0.62, 0), q = m(u + len * 1.12, 0);
    leaf(p[0], p[1], Math.atan2(q[1] - p[1], q[0] - p[0]), len * 0.5, 0.07);
  };
  /** Rosette in a square panel of half width a. */
  const rosette = (m: Map2, u: number, v: number, a: number) => {
    const c = m(u, v), e = m(u + 0.1, v), a0 = Math.atan2(e[1] - c[1], e[0] - c[0]);
    for (let i = 0; i < 8; i++) leaf(c[0], c[1], a0 + (i * Math.PI) / 4, a * 0.74, a * 0.42, 0, i % 2 ? MID : LIGHT);
    k.add(P, new THREE.CylinderGeometry(a * 0.2, a * 0.2, 0.13, 8), trs(c[0], c[1], 0, Math.PI / 2, 0, 0), LIGHT);
    k.add(P, ribbon(arc(c[0], c[1], a * 0.82, 0, Math.PI * 2, 14), 0.03, 0.06), undefined, LIGHT);
    for (let i = 0; i < 4; i++) { const b = a0 + Math.PI / 4 + (i * Math.PI) / 2; leaf(c[0] + Math.cos(b) * a * 0.84, c[1] + Math.sin(b) * a * 0.84, b, a * 0.48, a * 0.3); }
  };

  // ---- jambs ------------------------------------------------------------------------------------------------------------
  /** Two stiles, cross rails, a shell at the foot and a stack of volutes. */
  const jamb = (x0: number, x1: number, y0: number, y1: number) => {
    const xc = (x0 + x1) / 2, w = x1 - x0, a = w / 2 - 0.05;
    k.boxMM(P, x0, y0, -0.11, x0 + 0.05, y1, 0.11, LIGHT); k.boxMM(P, x1 - 0.05, y0, -0.11, x1, y1, 0.11, LIGHT);
    k.boxMM(P, x0, y0, -0.13, x1, y0 + 0.07, 0.13, LIGHT); k.boxMM(P, x0, y1 - 0.05, -0.12, x1, y1, 0.12, LIGHT);
    k.add(P, ribbon(arc(xc, y0 + 0.09, a * 0.9, 0, Math.PI, 8), 0.035, 0.08), undefined, LIGHT);
    for (let i = 0; i < 7; i++) leaf(xc, y0 + 0.09, (i / 6) * Math.PI, a * 0.86, 0.1, 0, i % 2 ? MID : LIGHT);
    const b0 = y0 + 0.12 + a, b1 = y1 - 0.06, n = Math.round((b1 - b0) / 0.27), h = (b1 - b0) / n, m: Map2 = (u, v) => [xc + v, b0 + u];
    for (let i = 0; i < n; i++) volutes(m, i * h, h, a);
  };
  const Y1 = 3.41, Y2 = 3.93;
  for (const s of [-1, 1]) {
    const [x0, x1] = [s * G.JAMB_IN, s * G.JAMB_OUT].sort((p, q) => p - q), xc = (x0 + x1) / 2, a = (x1 - x0) / 2;
    jamb(x0, x1, G.FOOT, Y1);
    // square rosette, then the corner under the arch
    const top = G.YC + Math.sqrt((G.RI + 0.46) ** 2 - G.JAMB_OUT ** 2);
    k.boxMM(P, s * G.JAMB_IN - (s > 0 ? 0 : 0.05), Y1, -0.11, s * G.JAMB_IN + (s > 0 ? 0.05 : 0), G.SPRING + 0.03, 0.11, LIGHT);
    k.boxMM(P, s * G.JAMB_OUT - (s > 0 ? 0.05 : 0), Y1, -0.11, s * G.JAMB_OUT + (s > 0 ? 0 : 0.05), top, 0.11, LIGHT);
    for (const y of [Y1 + 0.02, Y2]) k.boxMM(P, x0, y, -0.12, x1, y + 0.045, 0.12, LIGHT);
    rosette((u, v) => [xc + v, (Y1 + Y2) / 2 + 0.03 + u], 0, 0, a - 0.05);
    volutes((u, v) => [xc + v, Y2 + 0.05 + u], 0, 0.3, a - 0.05);
    for (const y of [3.5, 3.97]) k.boxMM(P, s * 4.22, y - 0.05, -0.05, s * 4.36, y + 0.05, 0.05, MID);
    for (let i = 0; i < 4; i++) leaf(xc - s * 0.04, Y2 + 0.34, Math.PI / 2 + (i - 1.5) * 0.65, 0.26, 0.1, 0, i % 2 ? MID : LIGHT);
  }

  // ---- arch ----------------------------------------------------------------------------------------------------------------
  /** Point s metres along the soffit from the crown and h metres out from it. */
  const onArc = (s: number, h: number): XY => { const a = Math.PI / 2 - s / G.RI; return [Math.cos(a) * (G.RI + h), G.YC + Math.sin(a) * (G.RI + h)]; };
  const band = (h0: number, h1: number, s0: number, s1: number, d: number, t: THREE.Color, n = 30) => {
    const pts: XY[] = [];
    for (let i = 0; i <= n; i++) pts.push(onArc(s0 + ((s1 - s0) * i) / n, h1));
    for (let i = n; i >= 0; i--) pts.push(onArc(s0 + ((s1 - s0) * i) / n, h0));
    k.add(P, extrude(pts, d, [], 1), trs(0, 0, -d / 2), t);
  };
  const SI = G.RI * Math.asin(G.JAMB_IN / G.RI), SO = G.RI * Math.asin(G.JAMB_OUT / (G.RI + 0.46));
  band(0, 0.055, -SI, SI, 0.26, LIGHT); band(0.055, 0.08, -SI, SI, 0.12, MID);
  band(0.4, 0.43, -SO, SO, 0.12, MID); band(0.43, 0.48, -SO, SO, 0.3, LIGHT);
  const PANEL = 2.12, GAL = 2.32;
  const across = (s: number, h0: number, h1: number, w = 0.045, d = 0.2) => rod(onArc(s, h0), onArc(s, h1), w, d);
  band(0.1, 0.38, -PANEL + 0.03, PANEL - 0.03, 0.1, DEEP);
  for (const h of [0.1, 0.36]) band(h, h + 0.02, -PANEL + 0.03, PANEL - 0.03, 0.14, MID);
  for (const s of [-1, 1]) {
    for (const at of [PANEL, PANEL + 0.06, PANEL + 0.5, PANEL + 0.56]) across(s * at, 0.02, 0.45, 0.035);
    rosette((u, v) => onArc(s * (PANEL + 0.28) + u, 0.24 + v), 0, 0, 0.19);
    const m: Map2 = (u, v) => onArc(s * (PANEL + 0.6 + u), 0.24 + v), n = 4, len = (SI - PANEL - 0.66) / n;
    for (let i = 0; i < n; i++) volutes(m, i * len, len, 0.19);
  }
  // raised letters on both faces, with sprigs at the ends of the panel
  {
    const text = 'SATHER GATE', pitch = 0.235, u = 0.2 / 6;
    for (const face of [1, -1]) {
      for (let i = 0; i < text.length; i++) for (const st of GLYPHS[text[i]] ?? []) for (let j = 0; j + 3 < st.length; j += 2) {
        const at = (x: number, y: number) => { const p = onArc(face * ((i - (text.length - 1) / 2) * pitch + (x - 2) * u), 0.24 + (y - 3) * u); return V(p[0], p[1], face * 0.06); };
        k.bar(P, at(st[j], st[j + 1]), at(st[j + 2], st[j + 3]), 0.034, 0.03, LIGHT, V(0, 0, 1));
      }
      for (const s of [-1, 1]) for (let j = 0; j < 8; j++) { const p = onArc(s * (1.42 + j * 0.07), 0.24 + (j % 2 ? 0.035 : -0.035)); leaf(p[0], p[1], -s * p[0] * 0.14 + (s > 0 ? Math.PI : 0) + (j % 2 ? -0.6 : 0.6), 0.1, 0.05, face * 0.055); }
    }
  }
  // open gallery of rings over the middle of the arch, sprays where it ends
  band(0.5, 0.53, -GAL, GAL, 0.2, LIGHT); band(0.85, 0.9, -GAL - 0.02, GAL + 0.02, 0.24, LIGHT); band(0.9, 0.95, -GAL - 0.07, GAL + 0.07, 0.34, LIGHT);
  for (const s of [-1, 1]) {
    for (const at of [GAL, GAL - 0.07]) across(s * at, 0.46, 0.9, 0.04, 0.22);
    for (let i = 0; i < 6; i++) {
      const c = onArc(s * (0.66 + i * 0.29), 0.69);
      k.add(P, ribbon(arc(c[0], c[1], 0.122, 0, Math.PI * 2, 12), 0.036, 0.08), undefined, LIGHT);
      across(s * (0.805 + i * 0.29), 0.53, 0.85, 0.016, 0.05);
    }
    const c = onArc(s * (GAL + 0.15), 0.62), pts: XY[] = [];
    for (let i = 0; i <= 12; i++) { const t = i / 12, a = Math.PI / 2 - s * (t * 6.2 - 2.2), q = 0.14 * (1 - 0.6 * t); pts.push([c[0] + Math.cos(a) * q, c[1] + Math.sin(a) * q]); }
    k.add(P, ribbon(pts, 0.04, 0.12, true), undefined, LIGHT);
    for (let j = 0; j < 7; j++) { const p = onArc(s * (GAL + 0.16 + j * 0.06), 0.49 + (j % 2) * 0.05); leaf(p[0], p[1], (s > 0 ? 0 : Math.PI) + s * (0.75 - j * 0.16 - (j % 2) * 0.5), 0.26 - j * 0.015, 0.09, 0, j % 2 ? MID : LIGHT); }
  }

  // ---- crown: an open oval with a star and its rays, in a wreath of laurel ----------------------------------------------------
  {
    const my = 6.72, A = 0.4, B = 0.76, oval = (a: number, q = 1): XY => [Math.cos(a) * A * q, my + Math.sin(a) * B * q], sy = my + 0.2;
    const hoop = (q: number, w: number, d: number) => k.add(P, ribbon(Array.from({ length: 33 }, (_, i) => oval((i / 32) * Math.PI * 2, q)), w, d, true), undefined, LIGHT);
    hoop(1, 0.065, 0.16); hoop(0.88, 0.02, 0.06);
    const star: XY[] = Array.from({ length: 10 }, (_, i) => { const a = Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 0.075 : 0.2; return [Math.cos(a) * r, sy + Math.sin(a) * r]; });
    k.add(P, extrude(star, 0.1), trs(0, 0, -0.05), LIGHT);
    for (let i = 0; i < 22; i++) {
      const a = (i / 22) * Math.PI * 2 + 0.07, dx = Math.cos(a), dy = Math.sin(a), oy = sy - my;
      // distance from the star to the oval along the ray
      const qa = (dx / A) ** 2 + (dy / B) ** 2, qb = (dy * oy) / (B * B), qc = (oy / B) ** 2 - 1, len = ((-qb + Math.sqrt(qb * qb - qa * qc)) / qa) * (i % 2 ? 0.94 : 0.74);
      leaf(0, sy, a, len, 0.075, 0, i % 2 ? LIGHT : MID);
    }
    const rnd = (i: number) => { const x = Math.sin(i * 127.1 + 3.7) * 43758.5453; return x - Math.floor(x); };
    for (const s of [-1, 1]) {
      // laurel climbing round the oval, thick at the sides and thin at the top
      for (let i = 0; i < 64; i++) {
        const t = i / 63, a = -1.5 + t * 2.85, fat = 0.08 + 0.27 * Math.sin(Math.PI * Math.min(1, 0.25 + t * 0.72)), p = oval(a, 1.05), o = rnd(i + 50) * fat;
        leaf(s * (p[0] + Math.cos(a) * o), p[1] + Math.sin(a) * o * 0.45, (s > 0 ? 0 : Math.PI) + s * (a * 0.8 + 0.7 + (rnd(i) - 0.5) * 1.8), 0.19 + rnd(i + 9) * 0.08, 0.125, (rnd(i + 20) - 0.5) * 0.18, i % 3 ? LIGHT : MID);
      }
      // wings of laurel lying along the gallery
      for (let i = 0; i < 44; i++) {
        const t = i / 43, x = 0.4 + t * 0.98, lo = onArc(x, 0.94)[1], hi = 0.62 * (1 - t) ** 1.25 + 0.06;
        leaf(s * x, lo + rnd(i + 70) * hi, (s > 0 ? 0 : Math.PI) + s * (0.55 - t * 0.35 + (rnd(i + 31) - 0.5) * 1.5), 0.2 + rnd(i + 4) * 0.07, 0.12, (rnd(i + 90) - 0.5) * 0.16, i % 3 ? LIGHT : MID);
      }
      // sprays tied under the oval, over the gallery
      for (let i = 0; i < 11; i++) leaf(s * 0.05, 6.02, -Math.PI / 2 + s * (0.15 + i * 0.17), 0.3 + rnd(i) * 0.22, 0.13, (i % 2 ? 1 : -1) * 0.07, i % 2 ? LIGHT : MID);
    }
    for (let i = 0; i < 5; i++) leaf(0, my + B - 0.03, Math.PI / 2 + (i - 2) * 0.55, 0.12, 0.07);
  }

  // ---- side gates ----------------------------------------------------------------------------------------------------------------
  for (const s of [-1, 1]) {
    const x0 = s < 0 ? -G.SIDE_OUT : G.SIDE_IN, x1 = s < 0 ? -G.SIDE_IN : G.SIDE_OUT, xm = (x0 + x1) / 2, w = G.SIDE_W, y = G.LINTEL;
    jamb(x0, x0 + w, G.FOOT, y); jamb(x1 - w, x1, G.FOOT, y);
    const rail = (a: number, b: number, y0: number, y1: number, d: number, t = LIGHT) => k.boxMM(P, a, y0, -d / 2, b, y1, d / 2, t);
    rail(x0, x1, y, y + 0.05, 0.24); rail(x0, x1, y + 0.46, y + 0.51, 0.24);
    for (const x of [x0 + 0.025, x0 + w, x1 - w, x1 - 0.025]) rail(x - 0.025, x + 0.025, y, y + 0.5, 0.2);
    for (const x of [x0 + w / 2, x1 - w / 2]) rosette((u, v) => [x + v, y + 0.255 + u], 0, 0, 0.19);
    const a = x0 + w + 0.03, L = x1 - x0 - 2 * w - 0.06, n = 7;
    for (let i = 0; i < n; i++) volutes((u, v) => [a + u, y + 0.255 + v], (i * L) / n, L / n, 0.19);
    // gallery of rings with a scroll at each end
    const g0 = xm - 1, g1 = xm + 1;
    rail(g0, g1, y + 0.54, y + 0.57, 0.2); rail(g0, g1, y + 0.9, y + 0.95, 0.24); rail(g0 - 0.05, g1 + 0.05, y + 0.95, y + 1.0, 0.34); rail(g0 - 0.08, g1 + 0.08, y + 1.0, y + 1.04, 0.38);
    for (const x of [g0 + 0.02, g1 - 0.02]) rail(x - 0.02, x + 0.02, y + 0.5, y + 0.92, 0.22);
    for (let i = 0; i < 7; i++) k.add(P, ribbon(arc(g0 + 0.145 + i * 0.285, y + 0.735, 0.12, 0, Math.PI * 2, 12), 0.036, 0.08), undefined, LIGHT);
    for (let i = 1; i < 7; i++) rail(g0 + 0.0025 + i * 0.285 - 0.008, g0 + 0.0025 + i * 0.285 + 0.008, y + 0.56, y + 0.91, 0.05);
    for (const e of [-1, 1]) {
      const cx = xm + e * 1.17, cy = y + 0.66, pts: XY[] = [];
      for (let i = 0; i <= 12; i++) { const t = i / 12, an = Math.PI / 2 - e * (t * 6.2 - 2.0), q = 0.14 * (1 - 0.6 * t); pts.push([cx + Math.cos(an) * q, cy + Math.sin(an) * q]); }
      k.add(P, ribbon(pts, 0.04, 0.12, true), undefined, LIGHT);
      for (let j = 0; j < 4; j++) leaf(xm + e * (1.12 + j * 0.08), y + 0.52, (e > 0 ? 0 : Math.PI) + e * (1.1 - j * 0.3), 0.22 - j * 0.02, 0.08, 0, j % 2 ? MID : LIGHT);
    }
  }

  // ---- lanterns: a clear globe in a pierced belt and two hoops, on four scrolled feet -------------------------------------------------
  const R = G.GLOBE_R, globe = new THREE.SphereGeometry(R, 18, 12), hoop = new THREE.TorusGeometry(R + 0.012, 0.02, 3, 22);
  const foot = ribbon([[0.06, 0.52], [0.1, 0.4], [0.1, 0.28], [0.15, 0.17], [0.26, 0.12], [0.4, 0.11], [0.5, 0.06], [0.5, 0.0]], 0.07, 0.12, true);
  const finial = new THREE.LatheGeometry([[0.2, 0], [0.13, 0.08], [0.05, 0.12], [0.075, 0.17], [0.05, 0.23], [0.025, 0.26], [0.035, 0.31], [0, 0.42]].map(([r, y]) => new THREE.Vector2(r, y)), 10);
  for (const x of [-G.OX, -G.CX, G.CX, G.OX]) {
    const y0 = G.PIER_TOP, y = G.GLOBE_Y;
    for (let i = 0; i < 4; i++) k.add(P, foot, trs(x, y0, 0, 0, Math.PI / 4 + (i * Math.PI) / 2, 0), LIGHT);
    k.cyl(P, x, 0, y0, y0 + 0.5, 0.15, 0.085, 10, MID); k.cyl(P, x, 0, y0 + 0.46, y0 + 0.62, 0.1, 0.27, 14, LIGHT);
    k.add('globe', globe, trs(x, y, 0));
    k.cyl('stone', x, 0, y - 0.26, y + 0.2, 0.13, 0.16, 10, new THREE.Color(1.3, 1.3, 1.26));
    k.add(P, hoop, trs(x, y, 0, 0, Math.PI / 4, 0), LIGHT); k.add(P, hoop, trs(x, y, 0, 0, -Math.PI / 4, 0), LIGHT);
    for (const dy of [-0.055, 0.055]) k.add(P, new THREE.TorusGeometry(R + 0.016, 0.02, 3, 22), trs(x, y + dy, 0, Math.PI / 2, 0, 0), LIGHT);
    for (let i = 0; i < 14; i++) { const a = (i / 14) * Math.PI * 2; k.box(P, x + Math.cos(a) * (R + 0.012), y, Math.sin(a) * (R + 0.012), 0.016, 0.1, 0.05, MID, -a); }
    k.add(P, finial, trs(x, y + R - 0.05, 0), LIGHT);
  }
}
