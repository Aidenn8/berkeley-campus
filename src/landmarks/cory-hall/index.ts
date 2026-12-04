/**
 * Cory Hall (1950; fifth floor of 1985), electrical engineering: tall steel windows in a concrete frame, and the added floor
 * under a deep slab carried on box brackets, with round gables that bear a computer chip in green and copper.
 *
 * Evidence
 * - Plan: OSM r18935 (the slab's edge). Heights: lidar 2021 over 103.94 m: roof 31.4, parapet 32.35, keystones 36.6, the four
 *   gables (two north, one west, one south, none east), rooftop plant, courtyard floor 11.
 * - West side: the engineering college's photo of 1985, from which the bays are solved (5.5 m, wider under the gable).
 *   North-east corner: Commons and campus photos. South side and roof: two Flickr photos from Evans Hall.
 *   The chip and the date: campus access guide.
 * Approximate: the lower storeys of the south side, the doors' exact bays and the courtyard walls are in no photo.
 */
import type { Landmark, LandmarkCtx } from '../types';
import { Frame, HallKit, Solids, buildLevels, hallMaterials, wallAB, type UV, type V3, type WallRef } from '../halls/kit';
import { edges, facade, offset, plant } from '../north/flat';
import { archBand, gable, tint, type Band } from '../north/parts';

const BASE = 103.94, F = new Frame(20.0088, -334.2323, (-14.498 * Math.PI) / 180, BASE);
const at3 = (u: number, h: number, v: number): [number, number, number] => [F.x(u, v), BASE + h, F.z(u, v)];
/** Edge of the roof slab: south, east, north, west. */
const RING: UV[] = [[-33.9, 29], [36.1, 25.7], [35.3, -24.2], [-35.4, -29.8]];
const COURT: UV[] = [[-9.7, 9.9], [9.9, 9], [9.9, -5.1], [-9.7, -4.3]];
const ROOF = 31.35, TOP = 32.35, SLAB = 29.5, LEDGE = 22.4, COURSE = 12.7;
/** Set back of the frame, of the corner bays, of the wall between the piers; half width of a pier. */
const D0 = 2.1, DC = 2.6, DR = 3.3, HP = 0.85;
const WALL = 0xbcb9ae, PALE = 0xc6c4ba, CREAM = 0xc8c1b1, FRAME = 0x4b453d, COPPER = 0x7fae98, TRACE = 0xb9764a, BLIND = 0xc9c6ad;

interface Side { br: number[]; gables: number[]; doors?: number[] }
const run = (a: number, b: number, n: number) => Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);
const SIDES: Side[] = [
  { br: [9.4, ...run(16.8, 61.4, 8)], gables: [13.1], doors: [5] },
  { br: run(8.6, 41.3, 6), gables: [] },
  { br: [10.8, ...run(16.5, 23.9, 1), ...run(23.9, 47.4, 4).slice(1), 54.8, 60.4], gables: [20.2, 51.1], doors: [9] },
  { br: [...run(8.64, 41.5, 6), 48.9], gables: [45.2], doors: [5] },
];

const inset = (w: WallRef, d: number, s = 0): WallRef => ({ p0: [w.p0[0] + w.dir[1] * d + w.dir[0] * s, w.p0[1] - w.dir[0] * d + w.dir[1] * s], dir: w.dir });

/** Steel windows of one column: the small one of the fourth floor, the tall one through two floors, then single ones down to the ground. */
function column(f: Parameters<NonNullable<Parameters<typeof facade>[4]>>[0], sc: number, door: boolean, upper: boolean): void {
  const h = 1.25, near = f.k.detail === 0;
  if (upper) f.open({ s0: sc - h, s1: sc + h, y0: 23.3, y1: 25.75, panes: [4, 3], depth: 0.35 });
  if (f.open({ s0: sc - h, s1: sc + h, y0: 13, y1: 21.4, panes: [4, 10], depth: 0.35 })) f.then((w) => { if (f.k.detail < 2) f.k.panel('stone', w, sc - h, sc + h, 16.7, 18.3, near ? -0.31 : -0.32, 0x24282b); });
  const g = f.o.ground?.(sc) ?? 0;
  if (door) { f.open({ s0: sc - 1.1, s1: sc + 1.1, y0: g, y1: g + 5.2, panes: [2, 3], depth: 0.5, lit: true }); if (near) f.then((w) => { for (const [a, b, y0, y1] of [[sc - 1.4, sc - 1.1, g - 0.4, g + 5.5], [sc + 1.1, sc + 1.4, g - 0.4, g + 5.5], [sc - 1.4, sc + 1.4, g + 5.2, g + 5.5]]) f.k.wbox('stone', w, a, b, y0, y1, 0, 0.12, PALE, 'k'); }); return; }
  for (const y of [8.9, 4.7, 0.6]) if (y > g - 1) f.open({ s0: sc - h, s1: sc + h, y0: y, y1: y + 2.5, panes: [4, 3], depth: 0.3 });
}

function side(k: HallKit, i: number, g: (u: number, v: number) => number): void {
  const { w, len } = wallAB(RING[i], RING[(i + 1) % 4]), { br, gables, doors } = SIDES[i];
  const ground = (w0: WallRef) => (s: number) => g(w0.p0[0] + w0.dir[0] * s - w0.dir[1] * 1.5, w0.p0[1] + w0.dir[1] * s + w0.dir[0] * 1.5);
  const a = br[0] - HP, b = br[br.length - 1] + HP, o = { frame: FRAME, blinds: 0.3, blindColor: BLIND }, J = { pitch: 1.42, dark: 0.88, w: 0.025 };
  const low = Math.min(...[0, len / 2, len].map((s) => ground(inset(w, D0))(s))) - 1.5;
  // ---- frame: plain below, piers with recessed windows above
  const m = inset(w, D0, a), mids = br.slice(1).map((x, j) => (x + br[j]) / 2);
  facade(k, { w: m, len: b - a }, [{ y0: low, y1: LEDGE, color: PALE, joints: J }], { ...o, ground: ground(m) }, (f) => mids.forEach((x, j) => column(f, x - a, doors?.includes(j) ?? false, false)));
  if (k.detail < 2) k.wbox('stone', m, 0, b - a, COURSE - 0.12, COURSE + 0.12, 0, 0.12, PALE, 'k');
  const r = inset(w, DR, a);
  facade(k, { w: r, len: b - a }, [{ y0: LEDGE, y1: SLAB, color: WALL, joints: J }], { ...o, blinds: 0.15 }, (f) => {
    for (const x of mids) f.open({ s0: x - a - 1.25, s1: x - a + 1.25, y0: 23.3, y1: 25.75, panes: [4, 3], depth: 0.3 });
    br.slice(1).forEach((x, j) => f.open({ s0: br[j] - a + HP + 0.05, s1: x - a - HP - 0.05, y0: 27.85, y1: SLAB - 0.05, panes: [3, 1], depth: 0.15 }));
  });
  const P = (d: number, s: number, y: number): V3 => { const q = inset(w, d, s).p0; return [q[0], y, q[1]]; };
  k.upPoly('stone', [P(D0, a, LEDGE), P(D0, b, LEDGE), P(DR, b, LEDGE), P(DR, a, LEDGE)], PALE, 1.04);
  for (const x of br) {
    const e = inset(w, D0, x);
    k.wbox('stone', e, -HP, HP, LEDGE, 26.6, D0 - DR, 0, PALE, 'bt');
    k.wbox('stone', e, -1.02, 1.02, 26.3, 30.1, D0 - DR, D0 + 0.28, PALE, k.detail === 2 ? 'tk' : 'k');
    if (k.detail < 2) { k.panel('stone', e, -0.3, 0.3, 27.4, 29.3, D0 + 0.29, tint(PALE, 0.42)); k.panel('stone', e, 0.04, 0.3, 27.4, 29.3, D0 + 0.295, tint(PALE, 0.72)); }
  }
  for (const [s, n] of [[a, -1], [b, 1]]) { const q = [P(D0, s, low), P(DC, s, low), P(DC, s, SLAB), P(D0, s, SLAB)]; k.poly('stone', n < 0 ? q.reverse() : q, PALE, 0.92); }
  // ---- corner bays, with the beam under their corner windows
  const inner = edges(offset(RING, DC))[i], t0 = (inner.a[0] - w.p0[0]) * w.dir[0] + (inner.a[1] - w.p0[1]) * w.dir[1], t1 = t0 + inner.len;
  const bands: Band[] = [{ y0: low, y1: SLAB, color: WALL, joints: J }];
  for (const [p, q, first] of [[t0, a, true], [b, t1, false]] as const) {
    const c = inset(w, DC, p), L = q - p;
    facade(k, { w: c, len: L }, bands, { ...o, ground: ground(c) }, (f) => {
      column(f, L / 2 + (first ? -0.2 : 0.2), false, true);
      f.open({ s0: first ? 0.1 : 0.06, s1: L - (first ? 0.06 : 0.1), y0: 27.85, y1: SLAB - 0.05, panes: [4, 1], depth: 0.12, lit: true });
    });
    k.wbox('stone', c, first ? -0.3 : 0, first ? L : L + 0.3, 25.95, 27.75, 0, 0.3, WALL, 'k');
    if (k.detail < 2) k.wbox('stone', c, first ? -0.36 : 0, first ? L : L + 0.36, 27.5, 27.75, 0.3, 0.38, WALL, 'k');
    if (k.detail < 2) k.wbox('stone', c, 0, L, COURSE - 0.12, COURSE + 0.12, 0, 0.1, WALL, 'k');
  }
  // ---- slab
  k.wbox('stone', w, 0, len, 31.0, TOP, -0.3, 0.05, CREAM, 'b');
  k.panel('stone', w, 0, len, SLAB, 31.0, 0, CREAM, 0.98);
  if (k.detail === 0) { const n = Math.round(len / 2.75); for (let j = 1; j < n; j++) k.panel('stone', w, (j * len) / n - 0.012, (j * len) / n + 0.012, SLAB, TOP, 0.056, tint(CREAM, 0.84)); }
  if (k.detail < 2) { k.wbox('stone', w, 0, len, TOP + 0.28, TOP + 0.38, -0.2, -0.1, COPPER, 'k'); if (k.detail === 0) for (let s = 1; s < len; s += 2.75) k.wbox('stone', w, s - 0.03, s + 0.03, TOP, TOP + 0.3, -0.18, -0.12, COPPER, 'bt'); }
  for (const s of gables) roundel(k, w, s);
}

/** Round gable over a wide bay: white arch on its brackets, keystone, cream field with the chip, and the cone of roof behind. */
function roundel(k: HallKit, w: WallRef, sc: number): void {
  const yc = 31.7, r = 2.65, R = 3.85, n = k.detail === 0 ? 20 : k.detail === 1 ? 12 : 8;
  const o = inset(w, -0.3);
  archBand(k, o, sc, 30.0, yc, r, R, 0.7, PALE);
  const arcs = Array.from({ length: n + 1 }, (_, i) => (i / n) * Math.PI);
  gable(k, w, [[sc - r, SLAB], [sc + r, SLAB], ...arcs.map((a) => [sc + Math.cos(a) * r, yc + Math.sin(a) * r] as [number, number])], CREAM, 0.07);
  const P = (s: number, y: number, d: number): V3 => { const q = inset(w, d, s).p0; return [q[0], y, q[1]]; };
  for (let i = 0; i < n; i++) { const a = arcs[i], b = arcs[i + 1], q = 3.5; k.upPoly('stone', [P(sc + Math.cos(a) * q, yc + Math.sin(a) * q, 0.2), P(sc + Math.cos(b) * q, yc + Math.sin(b) * q, 0.2), P(sc, ROOF, 5)], 0xb9bab5); }
  // keystone
  const f = (d: number): V3[] => [P(sc - 0.55, 34.1, d), P(sc + 0.55, 34.1, d), P(sc + 1.02, 36.65, d), P(sc - 1.02, 36.65, d)], A = f(-0.5), B = f(0.55);
  k.poly('stone', A, PALE); k.poly('stone', [B[1], B[0], B[3], B[2]], PALE, 0.9);
  k.quad('stone', A[1], B[1], B[2], A[2], PALE, 0.95); k.quad('stone', B[0], A[0], A[3], B[3], PALE, 0.95); k.upPoly('stone', [A[3], A[2], B[2], B[3]], PALE, 1.05);
  for (const e of [-1, 1]) { const x = [sc + e * R, sc + e * 4.95]; k.wbox('stone', w, Math.min(...x), Math.max(...x), 30.7, 31.75, 0, 0.3, PALE, 'k'); const y = [sc + e * (r + 0.02), sc + e * 4.5]; k.wbox('stone', w, Math.min(...y), Math.max(...y), 30.0, 30.72, 0, 0.3, PALE, 'k'); }
  // the copper pipe over the arch
  if (k.detail === 0) for (let i = 0; i < n; i++) { const a = arcs[i], b = arcs[i + 1], q = (t: number, e: number, d: number) => P(sc + Math.cos(t) * e, yc + Math.sin(t) * e, d); if (Math.abs((a + b) / 2 - Math.PI / 2) < 0.28) continue; k.quad('stone', q(a, 4.0, 0.12), q(a, 4.12, 0.12), q(b, 4.12, 0.12), q(b, 4.0, 0.12), COPPER); k.quad('stone', q(a, 4.12, 0.24), q(a, 4.0, 0.24), q(b, 4.0, 0.24), q(b, 4.12, 0.24), COPPER); k.upPoly('stone', [q(a, 4.12, 0.12), q(b, 4.12, 0.12), q(b, 4.12, 0.24), q(a, 4.12, 0.24)], COPPER); }
  if (k.detail === 2) return;
  // chip: green ring, square die with its bond pads, copper traces out to the ring
  const m = k.detail === 0 ? 28 : 14, t = (i: number) => (i / m) * 2 * Math.PI, Y = 31.95, Q = (a: number, q: number, d: number): V3 => P(sc + Math.cos(a) * q, Y + Math.sin(a) * q, -d);
  for (let i = 0; i < m; i++) k.quad('stone', Q(t(i), 1.16, 0.1), Q(t(i), 1.42, 0.1), Q(t(i + 1), 1.42, 0.1), Q(t(i + 1), 1.16, 0.1), COPPER);
  const box = (s0: number, s1: number, y0: number, y1: number, c: number, d: number) => k.panel('stone', w, sc + s0, sc + s1, Y + y0, Y + y1, d, c);
  box(-0.5, 0.5, -0.5, 0.5, COPPER, 0.11);
  if (k.detail > 0) return;
  box(-0.38, 0.38, -0.38, 0.38, CREAM, 0.12); box(-0.3, 0.3, -0.3, 0.3, COPPER, 0.13); box(-0.02, 0.02, -0.3, 0.3, CREAM, 0.14); box(-0.3, 0.3, -0.02, 0.02, CREAM, 0.14);
  for (const x of [-0.24, 0, 0.24]) for (const e of [-1, 1]) {
    const l = x ? 0.86 : 1.16, s = (p: number, q: number) => [Math.min(e * p, e * q), Math.max(e * p, e * q)] as const;
    box(x - 0.025, x + 0.025, ...s(0.5, l), TRACE, 0.115); box(...s(0.5, l), x - 0.025, x + 0.025, TRACE, 0.115);
    if (x) { const y = Math.sign(x); box(Math.min(x, x + y * 0.28), Math.max(x, x + y * 0.28), ...s(l - 0.05, l), TRACE, 0.115); box(...s(l - 0.05, l), Math.min(x, x + y * 0.28), Math.max(x, x + y * 0.28), TRACE, 0.115); }
  }
}

const PLANT: [number, number, number, number, number][] = [[-19.5, -8.6, -19.2, -16.2, 35], [-15, -10.4, -13.5, -6.4, 34.4], [-23.6, -20.2, -4.4, 13, 33.8], [-26, -19.4, 15.6, 23, 35.3], [-4.4, 5, 11.8, 15.4, 32.9], [13.4, 16.4, 9.6, 15.4, 35.6], [10.2, 14.4, -1.8, 4.8, 34.6], [20.2, 23.6, -6, 9, 35.4]];

function make(k: HallKit, g: (u: number, v: number) => number): void {
  for (let i = 0; i < 4; i++) side(k, i, g);
  k.hpoly('stone', RING, [offset(RING, DR + 0.05).slice().reverse()], SLAB, 0xb3b0a6, true);
  k.hpoly('stone', offset(RING, 0.28), [COURT.slice().reverse()], ROOF, 0xc4c5c3);
  if (k.detail < 2) for (const { w, len } of edges(offset(RING, 0.3))) k.wbox('stone', w, 0, len, ROOF, TOP - 0.02, -0.01, 0, tint(CREAM, 0.9), 'ebt');
  // ---- courtyard
  for (const { w, len } of edges(COURT.slice().reverse())) facade(k, { w, len }, [{ y0: 10.9, y1: ROOF + 0.4, color: WALL }], { frame: FRAME, blinds: 0.3, blindColor: BLIND }, (f) => {
    if (k.detail < 2) for (const y of [13.8, 18.1, 23.3, 27.4]) for (let j = 0; j < Math.floor(len / 3.6); j++) { const c = ((j + 0.5) * len) / Math.floor(len / 3.6); f.open({ s0: c - 1.1, s1: c + 1.1, y0: y, y1: y + 2.2, panes: [3, 2] }); }
  });
  k.hpoly('stone', COURT, [], 11, 0x9c9a94);
  k.box('stone', 0.8, 9.8, 11, 13.9, -1.8, 6, 0xcdbb9f);
  for (const [a, b, c, d, y] of PLANT) plant(k, a, b, c, d, ROOF, y, 0xc2c3c0, 0.6);
  if (k.detail === 0) for (let i = 0; i < 4; i++) k.lathe('stone', 21.9, 35.4, -4 + i * 3.6, [[1.2, 0], [1.2, 0.5], [0.9, 0.55]], 0x9a9c9a, 12);
}

const cory: Landmark = {
  id: 'cory-hall',
  name: 'Cory Hall',
  replaces: ['r18935'],
  views: [
    { name: 'Corner of Hearst Avenue', pos: at3(54, 17.6, -46), target: at3(20, 24, -8) },
    { name: 'West side from above', pos: at3(-66, 30, 44), target: at3(-20, 24, 2) },
  ],
  build(ctx: LandmarkCtx) {
    const g = (u: number, v: number) => ctx.heightAt(F.x(u, v), F.z(u, v)) - BASE;
    const lod = buildLevels('cory-hall', F, 46, hallMaterials(ctx), (k) => make(k, g), 60, 170);
    const s = new Solids(ctx, new HallKit(F));
    const cut = (ring: UV[], y0: number, y1: number) => ring.forEach((p, i) => { const j = (i + 1) % 4; s.prism([p, ring[j], COURT[j], COURT[i]], y0, y1); });
    cut(offset(RING, D0), -2, LEDGE); cut(offset(RING, DR), LEDGE, SLAB); cut(RING, SLAB, ROOF);
    s.prism(COURT, 5, 11);
    for (const { a, b, w } of edges(RING)) { const i = [w.dir[1] * 0.35, -w.dir[0] * 0.35]; s.prism([a, b, [b[0] + i[0], b[1] + i[1]], [a[0] + i[0], a[1] + i[1]]], SLAB, TOP); }
    RING.forEach((p, i) => { const { w } = wallAB(p, RING[(i + 1) % 4]); for (const x of SIDES[i].br) { const q = [[-1, D0], [1, D0], [1, -0.28], [-1, -0.28]].map(([e, d]) => inset(w, d, x + e * 1.02).p0); s.prism(q as UV[], 26.3, 30.1); } for (const x of SIDES[i].gables) for (const [h, y] of [[3.8, 33.2], [2.9, 34.4], [1.9, 35.2], [1, 36.65]]) s.prism([[-h, 0.4], [h, 0.4], [h, -0.3], [-h, -0.3]].map(([e, d]) => inset(w, d, x + e).p0) as UV[], TOP, y); });
    for (const [a, b, c, d, y] of PLANT) s.prism([[a, d], [b, d], [b, c], [a, c]], ROOF, y);
    s.prism([[0.8, 6], [9.8, 6], [9.8, -1.8], [0.8, -1.8]], 11, 13.9);
    return lod;
  },
};
export default cory;
