/**
 * Connie & Kevin Chou Hall (Perkins+Will, 2017), the north building of the Haas School: three storeys of tan panels over a
 * concrete and glass base, louvred towards the courtyard, with a glazed top floor set back behind a terrace and a trellis.
 *
 * Evidence
 * - Plan: OSM w431329214, turned 24.4 degrees. Heights: lidar 2021 over 104.09 m: terrace 22.9, trellis 27.0, roof 28.0.
 * - Elevations: the architects' project photos (view down on the south-west, street entrance, west front), the school's and
 *   the campus access guide's entrance photos, Flickr photos of the street front by night.
 * Approximate: the two eastern backs among the trees are in no photo and carry the slot windows of the west front.
 */
import type { Landmark, LandmarkCtx } from '../types';
import { Frame, HallKit, Solids, buildLevels, hallMaterials, lettering, type UV, type V3 } from '../halls/kit';
import type { Face, Joints } from '../north/parts';
import { curtain, edges, facade, fin, louvres, offset, plant, rail, roofDeck, sheet, type Edge } from '../north/flat';

const BASE = 104.09, F = new Frame(306.3435, -40.8681, (-24.408 * Math.PI) / 180, BASE);
const at3 = (u: number, h: number, v: number): [number, number, number] => [F.x(u, v), BASE + h, F.z(u, v)];
/** Upper storeys: south side of the west block, south side of the east block, east end, then round the back to the street. */
const RING: UV[] = [[-16, 18.1], [-6.7, 16], [17.4, 24.1], [23.9, 4.7], [-1.1, -3.8], [-5.2, -21.7], [-7.1, -21.3], [-7.7, -24.1], [-21.2, -21.1], [-20.4, -17.6], [-23.9, -16.8]];
const FLOOR = 9.2, TERRACE = 22.75, TOP = 27.0, ROOF = 28.0, STOREY = (TERRACE - FLOOR) / 3;
const PANEL = 0xc9b7a5, CONC = 0xa9a69e, DARK = 0x494b4c, METAL = 0xcdd0cf, FRAME = 0x3c3f41, FASCIA = 0x8f9294;
const PJ: Joints = { pitch: 0.76, dark: 0.88, w: 0.02 }, CJ: Joints = { pitch: 0.36, dark: 0.93, w: 0.02 };
/** Set back of the glazed top floor, edge by edge. */
const PENT = offset(RING, [3.1, 3.4, 1.4, 0.5, 0.5, 0.5, 0.5, 0.5, 1.6, 2.6, 3.5]);
const LOW = offset(RING, [0.9, 0.9, 0.3, 0.2, 0.2, 0.2, 0.2, 0.3, 0.2, 0.3, 0.9]);

/** Slot windows three storeys high, each with a blade on one side and a shelf at every floor. */
function slots(f: Face, at: number[], k: HallKit): void {
  for (const [j, s] of at.entries()) for (let i = 0; i < 3; i++) {
    const y = FLOOR + i * STOREY;
    if (!f.open({ s0: s - 0.55, s1: s + 0.55, y0: y + (i ? 0.25 : 0.9), y1: y + STOREY - (i === 2 ? 0.75 : 0.25), panes: [1, 3], depth: 0.3 })) continue;
    f.then((w) => { fin(k, w, s + (j % 2 ? 0.62 : 0.62), y + (i ? 0.1 : 0.8), y + STOREY - (i === 2 ? 0.6 : 0.1), 0.55, METAL); if (k.detail === 0) k.wbox('stone', w, s - 0.55, s + 0.6, y + STOREY - (i === 2 ? 0.72 : 0.22), y + STOREY - (i === 2 ? 0.66 : 0.16), 0, 0.5, METAL, 'k'); });
  }
}

/** Louvred bay from s0 to s1: slats over the upper half of each storey, a window below. */
function bays(k: HallKit, e: Edge, s0: number, s1: number, n: number): void {
  const p = (s1 - s0) / n;
  facade(k, { w: { p0: [e.a[0] + e.w.dir[0] * s0, e.a[1] + e.w.dir[1] * s0], dir: e.w.dir }, len: s1 - s0 }, [{ y0: FLOOR, y1: TERRACE, color: PANEL }], { frame: FRAME, blinds: 0 }, (f) => {
    for (let j = 0; j < n; j++) for (let i = 0; i < 3; i++) f.open({ s0: j * p + 0.3, s1: (j + 1) * p - 0.3, y0: FLOOR + i * STOREY + 0.2, y1: FLOOR + (i + 1) * STOREY - 0.12, panes: [2, 2], depth: 0.45 });
    f.then((w) => { for (let j = 0; j < n; j++) for (let i = 0; i < 3; i++) { const y = FLOOR + i * STOREY; louvres(k, w, j * p + 0.3, (j + 1) * p - 0.3, y + STOREY * 0.46, y + STOREY - 0.1, 7, 0.02, 0.3, METAL, 0.07); if (i) louvres(k, w, j * p + 0.3, (j + 1) * p - 0.3, y + 0.15, y + 0.8, 2, 0.02, 0.3, METAL, 0.07); } });
  });
}

/** Recessed joint between two louvred fronts: balconies before a glass wall. */
function joint(k: HallKit, e: Edge, s0: number, s1: number): void {
  const d = 2.0, { w } = e, q = { p0: [w.p0[0] + w.dir[1] * d, w.p0[1] - w.dir[0] * d] as UV, dir: w.dir };
  curtain(k, q, s0, s1, FLOOR, TERRACE, 1.3, STOREY / 2, FRAME, { lit: true });
  for (const s of [s0, s1]) k.wbox('stone', w, s - 0.02, s + 0.02, FLOOR, TERRACE, -d, 0, PANEL, 'bt');
  for (let i = 0; i <= 3; i++) { k.wbox('stone', w, s0, s1, FLOOR + i * STOREY - 0.3, FLOOR + i * STOREY, -d, 0, METAL, ''); if (i < 3) rail(k, w, s0, s1, FLOOR + i * STOREY, 1.05, -0.06, DARK); }
}

function make(k: HallKit, g: (u: number, v: number) => number): void {
  const E = edges(RING), gr = (e: Edge, out = 1) => (s: number) => g(e.a[0] + e.w.dir[0] * s - e.w.dir[1] * out, e.a[1] + e.w.dir[1] * s + e.w.dir[0] * out);
  const panel = [{ y0: FLOOR, y1: TERRACE, color: PANEL, joints: PJ }];
  // ---- upper storeys
  for (const e of E) {
    if (e.i === 0) bays(k, e, 0, e.len, 3);
    else if (e.i === 1) {
      joint(k, e, 0, 3.9);
      bays(k, e, 3.9, 21.3, 5);
      facade(k, { w: { p0: [e.a[0] + e.w.dir[0] * 21.3, e.a[1] + e.w.dir[1] * 21.3], dir: e.w.dir }, len: e.len - 21.3 }, panel, { frame: FRAME }, (f) => { for (let i = 0; i < 3; i++) f.open({ s0: 0.2, s1: 2.0, y0: FLOOR + i * STOREY + 0.3, y1: FLOOR + (i + 1) * STOREY - 0.3, panes: [2, 3], depth: 0.4 }); f.then((w) => { for (let i = 0; i < 3; i++) louvres(k, w, 0.2, f.len - 0.4, FLOOR + i * STOREY + 2.1, FLOOR + (i + 1) * STOREY - 0.1, 7, 0.02, 0.3, METAL, 0.07); }); });
    } else {
      const at: Record<number, number[]> = { 2: [4.2, 8.6, 12, 16.4], 3: [3, 7, 11.4, 15, 19.4, 23.6], 4: [3, 6.8, 10.6, 14.6], 7: [3.2, 6.2], 10: [2.6, 6.0, 9.7, 15.2, 18.6, 22.2, 25.6, 31.6] };
      facade(k, e, panel, { frame: FRAME, blinds: 0.1 }, (f) => slots(f, at[e.i] ?? [], k));
      if (e.i === 10) for (const s of [13.2, 29]) fin(k, e.w, s, FLOOR + STOREY, TERRACE - 0.7, 0.55, METAL);
      if (e.i === 8 || e.i === 9) louvres(k, e.w, 0.05, e.len - 0.05, FLOOR - 0.4, TERRACE - 1.4, 34, 0.12, 0.22, 0x6f7274, 0.08);
    }
  }
  // underside of the overhang, slab edge over the base
  k.hpoly('stone', RING, [], FLOOR, 0x9b9c9b, true);
  for (const e of E) k.wbox('stone', e.w, 0, e.len, FLOOR - 0.12, FLOOR + 0.12, 0, 0.12, METAL, 'k');
  // ---- concrete and glass base
  for (const e of edges(LOW)) {
    const gnd = gr(e), low = Math.min(gnd(0), gnd(e.len / 2), gnd(e.len)) - 0.6;
    const base = (fn?: (f: Face) => void, s1 = e.len, s0 = 0) => facade(k, { w: { p0: [e.a[0] + e.w.dir[0] * s0, e.a[1] + e.w.dir[1] * s0], dir: e.w.dir }, len: s1 - s0 }, [{ y0: low, y1: FLOOR, color: CONC, joints: CJ }], { frame: FRAME, ground: (s) => gnd(s0 + s), depth: 0.3 }, fn);
    if (e.i === 10) { // street: board-marked concrete with tall windows, then the entrance and the glass corner
      base((f) => { for (const s of [2.4, 6.6, 10.8, 14.2]) for (const [y0, y1] of [[1.0, 3.9], [5.2, 8.6]]) f.open({ s0: s - 0.65, s1: s + 0.65, y0, y1, panes: [2, 3] }); }, 16.5);
      const L = e.len, pier = (s: number, t = 0.45) => k.wbox('stone', e.w, s - t, s + t, low, FLOOR, -0.9, 0.1, CONC, 'bt');
      const q = { p0: [e.w.p0[0] + e.w.dir[1] * 1.6, e.w.p0[1] - e.w.dir[0] * 1.6] as UV, dir: e.w.dir };
      curtain(k, q, 16.5, L - 1.4, low, FLOOR, 1.5, 2.3, FRAME, { lit: true });
      for (const s of [16.9, 21.6, 26.6, L - 0.6]) pier(s);
      k.wbox('stone', e.w, 16.5, 26.6, 4.35, 4.75, -1.6, 0.9, 0xc2c3bf, '');
      rail(k, e.w, 16.6, 26.5, 4.75, 1.05, 0.8, DARK);
      louvres(k, e.w, 17.4, L - 1.1, 7.6, FLOOR - 0.1, 6, 0, 0.25, METAL, 0.07);
      if (k.detail === 0) lettering(k, q, 24.1, 3.3, 'CHOU HALL', 0.34, METAL, 0.12);
    } else if (e.i < 2) { // courtyard: piers with louvres over glass doors
      const n = e.i ? 6 : 2, p = e.len / n, q = { p0: [e.w.p0[0] + e.w.dir[1] * 0.9, e.w.p0[1] - e.w.dir[0] * 0.9] as UV, dir: e.w.dir };
      curtain(k, q, e.i ? 0 : 1.0, e.len, low, FLOOR, 1.5, 2.2, FRAME, { lit: true });
      for (let i = 0; i <= n; i++) { const s = Math.min(e.len - 0.35, Math.max(0.35, i * p)); k.wbox('stone', e.w, s - 0.35, s + 0.35, low, FLOOR, -0.9, 0.05, CONC, 'bt'); }
      louvres(k, e.w, 0.7, e.len - 0.7, 7.9, FLOOR - 0.1, 5, 0, 0.22, METAL, 0.07);
    } else if (e.i === 8 || e.i === 9) curtain(k, e.w, 0, e.len, low, FLOOR, 1.2, 2.3, 0x35383a, { lit: true });
    else base((f) => { const n = Math.floor(e.len / 4.2); for (let i = 0; i < n; i++) f.open({ s0: ((i + 0.5) * e.len) / n - 0.6, s1: ((i + 0.5) * e.len) / n + 0.6, y0: 5.4, y1: 8.5, panes: [2, 3] }); });
  }
  // ---- terrace, glazed top floor, trellis
  const hole = k.detail === 2 ? [] : [offset(PENT, 0.4).slice().reverse()];
  k.hpoly('stone', offset(RING, 0.02), hole, TERRACE, 0xb9a391);
  for (const e of E) { k.wbox('stone', e.w, -0.02, e.len + 0.02, TERRACE - 0.15, TERRACE + 0.22, -0.3, 0.05, 0xdad6cc, 'b'); if (e.i < 3 || e.i > 7) rail(k, e.w, 0, e.len, TERRACE + 0.2, 0.95, -0.12, DARK); }
  const P = edges(PENT), out = [true, true, false, false, false, false, false, false, true, true, true];
  for (const e of P) {
    curtain(k, e.w, 0, e.len, TERRACE, 26.2, 1.6, 2.6, FRAME, { lit: out[e.i], t: 0.1 });
    k.wbox('stone', e.w, -0.45, e.len + 0.45, 26.2, 28.5, -0.3, 0.45, FASCIA, 't');
  }
  roofDeck(k, offset(PENT, -0.45), ROOF, 28.5, 0xc8c8c4, FASCIA, 0.3);
  plant(k, 8.2, 14.6, 4.6, 8.4, ROOF, 29.0, 0xa6a8a8); plant(k, 14.6, 20.2, 8.4, 13.6, ROOF, 29.1, 0xa6a8a8); plant(k, 1.4, 5.4, 4, 9.8, ROOF, 29.1, 0xb0b2b2);
  // photovoltaic field on the west roof
  k.upPoly('stone', [[-14.6, ROOF + 0.35, -15], [-6, ROOF + 0.35, -17], [-1.2, ROOF + 0.35, 10], [-10.4, ROOF + 0.35, 12]], 0x3a4350, 1);
  for (const i of [0, 1, 8, 9, 10]) {
    const a = E[i], b = P[i], n = Math.max(1, Math.round(a.len / 2.4));
    k.wbox('stone', a.w, -0.1, a.len + 0.1, TOP - 0.12, TOP + 0.08, -0.12, 0.02, DARK, '');
    const A = (t: number): UV => [a.a[0] + (a.b[0] - a.a[0]) * t, a.a[1] + (a.b[1] - a.a[1]) * t], B = (t: number): UV => [b.a[0] + (b.b[0] - b.a[0]) * t, b.a[1] + (b.b[1] - b.a[1]) * t];
    if (k.detail < 2) for (let j = 0; j <= n; j++) {
      const [p, q] = [A(j / n), B(j / n)], l = Math.hypot(q[0] - p[0], q[1] - p[1]), m: UV = [(-(q[1] - p[1]) / l) * 0.05, ((q[0] - p[0]) / l) * 0.05];
      const y = TOP + 0.05;
      sheet(k, [[p[0] - m[0], y, p[1] - m[1]], [p[0] + m[0], y, p[1] + m[1]], [q[0] + m[0], y, q[1] + m[1]], [q[0] - m[0], y, q[1] - m[1]]], DARK, 0.15);
      if (j % 2 === 0) k.wbox('stone', a.w, (j / n) * a.len - 0.05, (j / n) * a.len + 0.05, TERRACE + 0.1, TOP, -0.2, -0.1, DARK, 'bt');
    }
    for (const t of k.detail === 0 ? [0.14, 0.28, 0.42, 0.56, 0.7, 0.84] : [0.25, 0.65]) {
      const w = k.detail === 0 ? 0.24 : 0.5, r = (x: UV, y: UV, f: number): V3 => [x[0] + (y[0] - x[0]) * f, TOP + 0.1, x[1] + (y[1] - x[1]) * f], L = Math.hypot(B(0)[0] - A(0)[0], B(0)[1] - A(0)[1]);
      sheet(k, [r(A(0), B(0), t), r(A(1), B(1), t), r(A(1), B(1), t + w / L), r(A(0), B(0), t + w / L)], METAL, 0.03);
    }
  }
}

const chou: Landmark = {
  id: 'chou-hall',
  name: 'Chou Hall',
  replaces: ['w431329214'],
  views: [
    { name: 'From Haas’s west steps', pos: at3(-38, 2.6, 33), target: at3(-8, 14, 4) },
    { name: 'From the courtyard', pos: at3(6, 7.2, 46), target: at3(5, 15, 18) },
  ],
  build(ctx: LandmarkCtx) {
    const g = (u: number, v: number) => ctx.heightAt(F.x(u, v), F.z(u, v)) - BASE;
    const lod = buildLevels('chou-hall', F, 34, hallMaterials(ctx), (k) => make(k, g), 60, 170);
    const s = new Solids(ctx, new HallKit(F));
    s.prism(offset(LOW, 1.2), -1, FLOOR); s.prism(RING, FLOOR - 0.1, TERRACE); s.prism(offset(PENT, -0.45), TERRACE, ROOF);
    return lod;
  },
};
export default chou;
