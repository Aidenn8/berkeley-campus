/** The ways down: the four small steel and glass entrances, the big canopy on the plaza and the brick stair at Center Street. */
import type { LandmarkCtx } from '../types';
import { Frame, HallKit, Solids, type UV, type V3 } from '../halls/kit';
import { eastWall, northWall, southWall, westWall } from '../gothic/parts';
import { C, bar, floorAt, grille, handrail, mix, shaft, stationName, type Shaft, type Sheets } from './parts';

export interface Site { ctx: LandmarkCtx; glass: Sheets; light: Sheets }
/** Stairwell as the world sees it: its outline, its floor, and the frame both are given in. */
export interface Way { id: string; frame: Frame; s: Shaft; gate: number; cut: UV[]; draw: (k: HallKit, site: Site) => void; size: number }

const rad = (d: number) => (d * Math.PI) / 180;
const box = (hw: number, v0: number, v1: number): UV[] => [[-hw, v0], [hw, v0], [hw, v1], [-hw, v1]];

/** Arch of the small entrances: [v, height], v from the front edge of the glass roof (0.5 m lidar; the same curve at all four). */
const ARCH: UV[] = [[0.3, 4.12], [1.7, 4.0], [3.1, 3.8], [3.9, 3.56], [4.7, 3.2], [5.5, 2.8], [6.3, 2.26], [7.1, 1.68], [7.75, 1.26]];
const RIM = 1.3, IN = 1.82, OUT = 2.2, ARCH_END = 7.75;

const onArch = (line: UV[], v: number): number => floorAt(line, v);
/** Where a bar leaning back by `lean` per metre from (v, h) meets an arch. */
function meet(line: UV[], v: number, h: number, lean: number): UV {
  let y = h;
  for (let i = 0; i < 40; i++) { const t = onArch(line, v + (y - h) * lean) - y; y += t * 0.6; }
  return [v + (y - h) * lean, y];
}

interface Small { id: string; x: number; z: number; deg: number; base: number; land: [number, number, number]; end: [number, number]; len: number; name?: boolean; wedge?: boolean }
/** Places and depths from the lidar (2021): z0 = front edge of the roof, land = landing from, to, level; end = foot of the second flight. */
const SMALL: Small[] = [
  { id: 'A1', x: -905.55, z: 121.5, deg: -3.4, base: 57.75, land: [5.7, 6.9, -1.75], end: [10.75, -3.45], len: 14.5, wedge: true },
  { id: 'B1', x: -926.85, z: 123.8, deg: -5.7, base: 57.0, land: [6.1, 8.0, -2.0], end: [11.45, -4.1], len: 14.8 },
  { id: 'B4', x: -908.46, z: 294.9, deg: 174.2, base: 56.55, land: [6.4, 8.4, -2.35], end: [12.15, -4.55], len: 13.4, name: true },
  { id: 'Allston', x: -872.45, z: 267.5, deg: 3, base: 57.1, land: [6.7, 8.3, -2.4], end: [10.5, -3.7], len: 11.9 },
];

function small(e: Small): Way {
  const v1 = e.len - 0.32, line: UV[] = [[3, 0.1], [e.land[0], e.land[2]], [e.land[1], e.land[2]], e.end, [v1 + 0.01, e.end[1]]];
  const s: Shaft = { hw: IN, line, end: v1, rim: (v) => (v > ARCH_END ? RIM : 0.24), cap: (v) => (v > ARCH_END ? -0.55 : -0.15), wall: C.brick };
  return { id: e.id, frame: new Frame(e.x, e.z, rad(e.deg), e.base), s, gate: e.land[1] - 0.12, cut: box(IN + 0.1, 3, v1 + 0.1), size: 8, draw: (k, site) => drawSmall(k, e, s, site) };
}

function drawSmall(k: HallKit, e: Small, s: Shaft, site: Site): void {
  const far = k.detail === 2, L = e.len, st = C.steel, U = 2.08;
  // low walls: a kerb under the glass, the parapet behind it with its steel cap
  for (const g of [-1, 1]) {
    k.box('stone', g * IN, g * OUT, -0.6, 0.24, 1.0, ARCH_END, C.concrete); k.box('stone', g * IN, g * OUT, -0.6, RIM - 0.06, ARCH_END, L, C.concrete);
    k.box('metal', g * (IN - 0.05), g * (OUT + 0.05), RIM - 0.06, RIM, ARCH_END, L + 0.05, st);
  }
  k.box('stone', -IN, IN, -0.6, RIM - 0.06, L - 0.32, L, C.concrete); k.box('metal', -IN, IN, RIM - 0.06, RIM, L - 0.37, L + 0.05, st);
  // ribbed steel plates on the threshold
  k.upPoly('stone', [[-IN, 0.03, 0.75], [IN, 0.03, 0.75], [IN, 0.1, 1.1], [-IN, 0.1, 1.1]], C.plate); k.upPoly('stone', [[-IN, 0.1, 1.1], [IN, 0.1, 1.1], [IN, 0.1, 3.02], [-IN, 0.1, 3.02]], C.plate);
  if (!k.detail) for (let v = 1.25; v < 3; v += 0.14) k.upPoly('stone', [[-IN + 0.05, 0.104, v], [IN - 0.05, 0.104, v], [IN - 0.05, 0.104, v + 0.035], [-IN + 0.05, 0.104, v + 0.035]], C.nose);
  if (!far) shaft(k, s);
  // steel: leaning front, upright portal with the sign box, the arches with their slanting bars
  const front = (u: number, t: number): V3 => mix([u, 0, 1.15], [u, 4.0, 0.36], t), w = far ? 0.24 : 0.17, arch = far ? ARCH.filter((_, i) => i % 2 === 0) : ARCH;
  for (const g of [-1, 1]) {
    const u = g * U;
    bar(k, front(u, 0), front(u, 1), w, 0.24, st);
    for (let i = 1; i < arch.length; i++) bar(k, [u, arch[i - 1][1] - 0.1, arch[i - 1][0]], [u, arch[i][1] - 0.1, arch[i][0]], w, 0.2, st);
    bar(k, [u, RIM, ARCH_END], [u, 0.2, ARCH_END - 0.42], 0.15, 0.16, st);
    k.box('metal', u - 0.22 * g, u + 0.08 * g, 0.02, 3.95, 1.55, 1.9, st);
    if (far) continue;
    bar(k, [u, 0.3, 1.1], [u, 0.3, ARCH_END - 0.42], 0.15, 0.14, st);
    const bars: [UV, UV][] = [2.1, 3.2, 4.3, 5.4, 6.5].map((v) => [[v, 0.3], meet(ARCH, v, 0.3, 0.52)] as [UV, UV]);
    bars.push([[0.62, 2.7], meet(ARCH, 0.62, 2.7, 0.52)]);
    for (const [a, b] of bars) bar(k, [u, a[1], a[0]], [u, b[1] - 0.1, b[0]], 0.1, 0.07, st);
    if (k.detail) continue;
    const p: V3[] = [[u, 0.35, 1.1], ...ARCH.map(([v, h]) => [u, h - 0.12, v] as V3), [u, 0.35, ARCH_END - 0.42]];
    site.glass.add(k, p, 0xffffff);
    k.alwaysLit = true;
    for (let i = 2; i < ARCH.length; i++) { const [a, b] = [ARCH[i - 1], ARCH[i]], q = u - g * 0.095; k.quad('glass', ...(g < 0 ? [[q, a[1] - 0.2, a[0]], [q, b[1] - 0.2, b[0]], [q, b[1] - 0.14, b[0]], [q, a[1] - 0.14, a[0]]].reverse() : [[q, a[1] - 0.2, a[0]], [q, b[1] - 0.2, b[0]], [q, b[1] - 0.14, b[0]], [q, a[1] - 0.14, a[0]]]) as [V3, V3, V3, V3], 0xffffff); }
    k.alwaysLit = false;
  }
  bar(k, [-U, 4.0, 0.36], [U, 4.0, 0.36], 0.2, 0.24, st); bar(k, [-U, 3.9, 1.72], [U, 3.9, 1.72], 0.2, 0.22, st); if (!far) bar(k, [-U, 3.74, 3.0], [U, 3.74, 3.0], 0.12, 0.14, st);
  k.box('metal', -U + 0.2, U - 0.2, 2.62, 3.8, 1.6, 2.15, C.sign, '');
  const face = northWall(U, 1.6);
  if (!far) { k.panel('metal', face, U - 0.012, U + 0.012, 2.66, 3.78, 0.006, C.nose); k.panel('metal', face, 0.22, 2 * U - 0.22, 2.62, 2.68, 0.008, C.nose); k.box('metal', -U + 0.22, U - 0.22, 2.5, 2.62, 1.7, 1.95, C.rail, ''); }
  if (e.name) stationName(k, face, U + 0.14, 3.1, 0.255, 0.04);
  // glass roof with its pale edge
  const r: V3[] = [[-2.45, 4.3, 0], [2.45, 4.3, 0], [2.45, 3.96, 3.25], [-2.45, 3.96, 3.25]];
  r.forEach((p, i) => bar(k, p, r[(i + 1) % 4], 0.05, 0.05, 0xd5dbda));
  if (k.detail) { if (far) k.upPoly('metal', r, 0xc9cfce); } else site.glass.add(k, r, 0xffffff);
  if (far) return;
  if (e.wedge) { k.upPoly('stone', [[-1.75, -0.95, 10.9], [0.6, -0.95, 10.9], [0.6, -0.1, 13.6], [-1.75, -0.1, 13.6]], 0x33353a); k.quad('stone', [0.6, -1.2, 10.9], [-1.75, -1.2, 10.9], [-1.75, -0.95, 10.9], [0.6, -0.95, 10.9], C.bronze); }
  grille(k, -IN, IN, e.land[1] - 0.12, e.land[2], 2.2);
  const fl = (v: number) => floorAt(s.line, v), q = (u: number, v: number, up: number): V3 => [u, fl(v) + up, v];
  for (const g of [-1, 1]) handrail(k, [q(g * 1.66, 2.35, 0.15), q(g * 1.66, 2.35, 0.92), q(g * 1.66, 3, 0.92), q(g * 1.66, e.land[0], 0.92), q(g * 1.66, e.land[0] + 0.35, 0.92)], fl, C.rail, [1, 3]);
  for (const g of [-1, 1]) handrail(k, [q(g * 0.14, 2.45, 0.96), q(g * 0.14, 3, 0.96), q(g * 0.14, e.land[0], 0.96), q(g * 0.14, e.land[0] + 0.3, 0.96)], fl, C.bronze, [0, 2, 3]);
  if (k.detail) return;
  for (const g of [-1, 1]) { const [x, z] = k.W(g * 0.9, 1.82); site.ctx.addLamp(x, k.frame.base + 2.46, z, { intensity: 0.4 }); }
  const c = new Solids(site.ctx, k), f = -5.4;
  for (const g of [-1, 1]) { c.box(g * IN, g * OUT, 1, ARCH_END, f, 3.4, { walkableTop: false }); c.box(g * IN, g * OUT, ARCH_END, L, f, RIM); }
  c.box(-IN, IN, L - 0.32, L, f, RIM); c.box(-IN, IN, 0.9, 3.02, -0.6, 0.1);
  c.box(-U, U, 1.6, 2.15, 2.5, 3.9); c.box(-2.45, 2.45, 0, 3.25, 3.96, 4.25); c.box(-IN, IN, e.land[1] - 0.2, e.land[1] + 0.05, f, RIM, { walkableTop: false });
}

// ---- The canopy on the plaza. Roof corners and heights from the lidar, steelwork from photographs of 2018 and 2026.
/** Roof line along the axis from the front edge [w, height]. */
const BIG: UV[] = [[0, 5.5], [0.6, 5.6], [2.2, 5.66], [3.6, 5.58], [4.6, 5.38], [5.6, 5.08], [6.6, 4.74], [7.6, 4.3], [8.6, 3.76], [9.6, 3.14], [10.6, 2.36], [11.6, 1.34], [12.6, 0.2]];
/** Half width of the roof; it narrows towards the street. The front edge is a little askew: v = w - 0.08 u. */
const half = (w: number) => 5.25 - 0.122 * w, SK = 0.08;
const W0 = 5.7, W1 = 12.05, BHW = 2.95, SLOPE = 0.575;
const bigLine: UV[] = [[W0, 0.02], [W1, 0.02 - (W1 - W0) * SLOPE], [W1 + 0.01, 0.02 - (W1 - W0) * SLOPE]];
const bigShaft: Shaft = { hw: BHW, line: bigLine, end: W1, rim: () => 0.04, cap: () => -0.3, wall: C.paleBrick, door: 2.4 };

/** Upright slab: outline [v, h] (convex, anticlockwise seen from -u), from u0 to u1. */
function slab(k: HallKit, p: UV[], u0: number, u1: number, color: number): void {
  k.poly('metal', p.map(([v, h]) => [u0, h, v] as V3), color); k.poly('metal', p.map(([v, h]) => [u1, h, v] as V3).reverse(), color);
  p.forEach((a, i) => { const b = p[(i + 1) % p.length]; k.quad('metal', [u0, b[1], b[0]], [u0, a[1], a[0]], [u1, a[1], a[0]], [u1, b[1], b[0]], color); });
}

function drawBig(k: HallKit, site: Site): void {
  const far = k.detail === 2, st = C.steel, P = (g: number, w: number, h: number, inset = 0): V3 => { const u = g * (half(w) - inset); return [u, h, w - SK * u]; };
  const line = far ? BIG.filter((_, i) => i % 3 === 0) : BIG, H = (w: number) => onArch(BIG, w);
  for (const g of [-1, 1]) {
    for (let i = 1; i < line.length; i++) bar(k, P(g, line[i - 1][0], line[i - 1][1] - 0.16), P(g, line[i][0], line[i][1] - 0.16), 0.26, 0.34, st);
    bar(k, P(g, 2.0, 0), P(g, 0.1, 5.4), 0.3, 0.42, st); bar(k, P(g, 2.6, 0, 0.32), P(g, 2.6, 5.4, 0.32), 0.5, 0.44, st);
    bar(k, P(g, 2.0, 0.14), P(g, 12.6, 0.14), 0.3, 0.28, st);
    if (far) continue;
    const bars: [UV, UV][] = [3.0, 4.0, 5.0, 6.0, 7.0, 8.0, 9.0, 10.0, 11.0].map((w) => [[w, 0.25], meet(BIG, w, 0.25, 0.5)] as [UV, UV]);
    bars.push([[1.35, 1.9], meet(BIG, 1.35, 1.9, 0.5)]); bars.push([[0.75, 3.6], meet(BIG, 0.75, 3.6, 0.5)]);
    for (const [a, b] of bars) bar(k, P(g, a[0], a[1]), P(g, b[0], b[1] - 0.2), 0.14, 0.12, st);
    if (k.detail) continue;
    site.glass.add(k, [P(g, 2.0, 0.28), ...BIG.map(([w, h]) => P(g, w, h - 0.2))], 0xffffff);
    for (let i = 2; i < BIG.length; i++) { const [a, b] = [BIG[i - 1], BIG[i]]; site.light.add(k, [P(g, a[0], a[1] - 0.36, 0.16), P(g, b[0], b[1] - 0.36, 0.16), P(g, b[0], b[1] - 0.28, 0.16), P(g, a[0], a[1] - 0.28, 0.16)], 0xf4f6ff); }
  }
  bar(k, P(-1, 0.1, 5.4), P(1, 0.1, 5.4), 0.34, 0.36, st);
  for (const w of far ? [4.8, 8.6] : [1.15, 2.15, 3.95, 4.95, 5.95, 6.9, 7.85, 8.75, 9.65, 10.5, 11.3]) {
    const h = H(w) - 0.3; bar(k, P(-1, w, h), P(1, w, h), 0.09, 0.24, st);
    if (!k.detail && w > 3) for (const g of [-1, 1]) for (const d of [-0.055, 0.055]) { const a = P(g, w, h - 0.1, 0.2), b = P(g, w, h - 0.1, 1.5); site.light.add(k, [[a[0], a[1], a[2] + d], [b[0], b[1], b[2] + d], [b[0], b[1] + 0.12, b[2] + d], [a[0], a[1] + 0.12, a[2] + d]], 0xd2d4dc); }
    if (!k.detail) for (const t of [-0.75, -0.25, 0.25, 0.75]) { const q = P(t, w, h + 0.12); bar(k, q, [q[0], h + 0.26, q[2]], 0.07, 0.07, C.bronze); }
  }
  // sign box with the rolled-up shutter under it
  k.sub(0, 0, (-Math.atan(SK) * 180) / Math.PI, () => {
    const u = half(2.6) - 0.5, v = 2.35, f = northWall(u, v);
    k.box('metal', -u, u, 3.75, 4.98, v, v + 0.75, C.sign, ''); k.box('metal', -u, u, 4.98, 5.3, v + 0.1, v + 0.5, st, ''); k.box('metal', -u, u, 3.4, 3.75, v + 0.14, v + 0.62, C.bronze, '');
    if (far) return;
    for (const s of [0.28, 0.72]) k.panel('metal', f, 2 * u * s - 0.01, 2 * u * s + 0.01, 3.78, 4.95, 0.005, C.nose);
    if (!k.detail) for (let i = 1; i < 34; i++) k.panel('metal', { p0: [u, v + 0.14], dir: [-1, 0] }, (2 * u * i) / 34 - 0.02, (2 * u * i) / 34 + 0.02, 3.44, 3.72, 0.004, C.rail);
    stationName(k, f, u, 4.12, 0.56, 0.05);
  });
  const roof = line.slice(1).map((b, i) => [P(-1, line[i][0], line[i][1]), P(1, line[i][0], line[i][1]), P(1, b[0], b[1]), P(-1, b[0], b[1])]);
  if (far) for (const q of roof) k.upPoly('metal', q, 0xb9c4c6);
  if (!k.detail) for (const q of roof) site.glass.add(k, q, 0xffffff);
  if (far) return;
  // stair between two escalators
  shaft(k, bigShaft);
  const fl = (v: number) => floorAt(bigLine, v), gate = 8.3;
  k.box('stone', -BHW - 0.28, -BHW, -0.2, 0.2, W0, W1 + 0.2, C.concrete); k.box('stone', BHW, BHW + 0.28, -0.2, 0.2, W0, W1 + 0.2, C.concrete); k.box('stone', -BHW, BHW, -0.2, 0.2, W1, W1 + 0.25, C.concrete);
  for (const u of [-2.6, -0.98, 0.98, 2.6]) {
    const up = 0.96, a = 4.45, z = W1 - 0.3;
    slab(k, [[a + 0.12, 0.1], [W0, 0.05], [W0, up], [a + 0.12, up]], u - 0.13, u + 0.13, 0x6d6f70); slab(k, [[W0, 0.05], [z, fl(z) + 0.05], [z, fl(z) + up], [W0, up]], u - 0.13, u + 0.13, 0x6d6f70);
    const rail: V3[] = [[u, 0.14, a + 0.1], [u, 0.35, a - 0.05], [u, 0.75, a - 0.05], [u, up + 0.02, a + 0.18], [u, up + 0.02, W0], [u, fl(z) + up + 0.02, z]];
    for (let i = 1; i < rail.length; i++) bar(k, rail[i - 1], rail[i], 0.16, 0.1, 0x1c1d1f);
  }
  for (const g of [-1, 1]) { // comb plates and the dark steps of the escalators
    k.upPoly('metal', [[g * 1.12, 0.05, 4.5], [g * 2.46, 0.05, 4.5], [g * 2.46, 0.05, W0 + 0.02], [g * 1.12, 0.05, W0 + 0.02]], 0x7d7f80);
    k.upPoly('metal', [[g * 1.12, 0.1, W0], [g * 2.46, 0.1, W0], [g * 2.46, fl(W1) + 0.12, W1], [g * 1.12, fl(W1) + 0.12, W1]], 0x2c2d2f);
    if (!k.detail) for (let v = W0 + 0.3; v < W1 - 0.1; v += 0.4) k.upPoly('metal', [[g * 1.14, fl(v) + 0.13, v], [g * 2.44, fl(v) + 0.13, v], [g * 2.44, fl(v + 0.06) + 0.13, v + 0.06], [g * 1.14, fl(v + 0.06) + 0.13, v + 0.06]], 0xa98f2c);
  }
  grille(k, -BHW, BHW, gate, fl(gate) + 0.1, 1.75);
  for (const g of [-1, 1]) handrail(k, [[g * 0.78, 0.9, W0 - 0.4], [g * 0.78, 0.9, W0], [g * 0.78, fl(gate) + 0.9, gate - 0.1]], fl, C.rail, [0, 2]);
  if (k.detail) return;
  for (const [u, w] of [[-3.4, 3.4], [3.4, 3.4], [0, 6.9]]) { const [x, z] = k.W(u, w); site.ctx.addLamp(x, k.frame.base + H(w) - 0.5, z, { intensity: 0.5, color: 0xf0f3ff }); }
  const c = new Solids(site.ctx, k), f = -5;
  for (const g of [-1, 1]) {
    for (const [a, b, h] of [[2, 5, 5.2], [5, 8, 4], [8, 10, 2.8], [10, 12.6, 1.4]]) c.prism([a, b].flatMap((w, i) => [-0.15, 0.2].map((t) => P(g, w, 0, i ? -t + 0.05 : t))).map((p) => [p[0], p[2]] as UV), -0.3, h, { walkableTop: false });
    c.box(g * BHW, g * (BHW + 0.28), W0, W1 + 0.25, f, 0.2);
    for (const u of [0.98, 2.6]) { c.box(g * u - 0.14, g * u + 0.14, 4.4, W0, -0.2, 0.98); for (let v = W0; v < gate; v += 0.65) c.box(g * u - 0.14, g * u + 0.14, v, v + 0.65, f, fl(v + 0.3) + 0.98); }
  }
  c.box(-BHW, BHW, W1, W1 + 0.25, f, 0.2); c.box(-BHW, BHW, gate - 0.1, gate + 0.15, f, 0.75, { walkableTop: false }); c.box(-4.4, 4.4, 2.3, 3.1, 3.4, 5.2);
}

// ---- Brick stair and lift at Center Street (trees hide it from the lidar: from photographs 1148 of 2026 and "elevator" of 2022, and the aerial)
const S_HW = 1.35, sLine: UV[] = [[0, 0.02], [3.3, -2.05], [3.5, -2.05]];
const brickShaft: Shaft = { hw: S_HW, line: sLine, end: 3.45, rim: () => 1.1, cap: () => 1.1, wall: C.brick, door: 0.01 };
const CAPB = 0xa86250;

function drawBrick(k: HallKit, site: Site): void {
  const B = 0x9c5544, far = k.detail === 2, wall = (u0: number, u1: number, v0: number, v1: number, h = 1.1) => { k.box('stone', u0, u1, -0.3, h - 0.08, v0, v1, B); k.box('stone', Math.min(u0, u1) - 0.03, Math.max(u0, u1) + 0.03, h - 0.08, h, v0 - 0.03, v1 + 0.03, CAPB); };
  // v runs north from the head of the steps, u to the west
  wall(S_HW, S_HW + 0.35, -0.2, 3.45); wall(S_HW + 0.35, 2.75, -0.2, 0.15); wall(2.4, 2.75, -1.95, -0.2); wall(-S_HW - 0.35, -S_HW, -1.95, 6.4); wall(-S_HW - 0.35, -0.2, 6.05, 6.4);
  wall(S_HW + 0.35, 2.75, 0.15, 3.45, 0.85);
  if (!far) {
    shaft(k, brickShaft);
    k.upPoly('stone', [[S_HW + 1.05, 0.03, -1.95], [0.1, 0.03, -1.95], [0.1, 0.03, 0.02], [S_HW + 1.05, 0.03, 0.02]], 0xc9b48a); k.upPoly('stone', [[0.1, 0.035, -1.95], [-S_HW, 0.035, -1.95], [-S_HW, 0.035, 0.02], [0.1, 0.035, 0.02]], 0x77736c);
    if (!k.detail) for (let v = -1.85; v < 0; v += 0.13) k.upPoly('stone', [[0.08, 0.039, v], [-S_HW + 0.02, 0.039, v], [-S_HW + 0.02, 0.039, v + 0.03], [0.08, 0.039, v + 0.03]], C.nose);
    k.drape((u, v) => { const [x, z] = k.W(u, v); return Math.max(site.ctx.heightAt(x, z), k.frame.base - 0.15) - k.frame.base; }, -2.6, 3.4, -3.5, -1.95, 0.03, 0x9c5a48, 1.5);
    grille(k, -S_HW, S_HW, 3.05, -2.05, 2.0);
    for (const g of [-1, 1]) handrail(k, [[g * 1.2, 0.95, -0.5], [g * 1.2, 0.95, 0], [g * 1.2, -1.1, 3.0]], (v) => floorAt(sLine, v), C.bronze, [0, 2]);
  }
  // lift tower with its concrete canopy over the door on the north side
  const t = { u0: 0.3, u1: 2.75, v0: 3.45, v1: 6.0, h: 4.1 };
  wall(-S_HW, t.u0, 3.45, 3.8);
  k.box('stone', t.u0, t.u1, -0.3, t.h, t.v0, t.v1, B); k.box('stone', t.u0 - 0.02, t.u1 + 0.02, t.h - 0.14, t.h, t.v0 - 0.02, t.v1 + 0.02, CAPB);
  k.box('stone', t.u0 - 0.25, t.u1 + 0.1, 2.75, 3.12, t.v1, t.v1 + 1.6, 0x8d877c, '');
  const d = southWall(t.u0, t.v1);
  if (!k.detail) { // courses
    const rows = (w: ReturnType<typeof southWall>, len: number, h: number) => { for (let y = 0.15; y < h - 0.15; y += 0.2) k.panel('stone', w, 0, len, y, y + 0.022, 0.004, 0xb9897a); };
    const side: [number, number, number, number, number][] = [[t.u0, t.u1, t.v0, t.v1, t.h], [-S_HW - 0.35, -S_HW, -1.95, 6.4, 1.1], [2.4, 2.75, -1.95, -0.2, 1.1], [S_HW + 0.35, 2.75, 0.15, 3.45, 0.85], [-0.2, -S_HW - 0.35, 6.05, 6.4, 1.1]];
    for (const [a, b, p, q, h] of side) { const [l, r] = [Math.min(a, b), Math.max(a, b)]; rows(southWall(l, q), r - l, h); rows(northWall(r, p), r - l, h); rows(westWall(l, p), q - p, h); rows(eastWall(r, q), q - p, h); }
  }
  if (!far) {
    k.panel('metal', d, 0.5, 1.75, 0, 2.2, 0.01, 0x8f8d88); k.panel('metal', d, 0.62, 1.63, 0, 2.1, 0.02, 0xa6a39c); k.panel('metal', d, 1.11, 1.14, 0, 2.1, 0.03, C.nose); k.panel('metal', d, 0.45, 1.9, 2.3, 2.6, 0.02, 0x2d5f9a);
    for (const w of [northWall(t.u1, t.v0), eastWall(t.u1, t.v1)]) k.panel('metal', w, 0.45, 1.65, 2.15, 2.45, 0.02, 0x2d5f9a);
    for (const [u, v, s] of [[1.5, 2.3, 1], [1.5, 0.1, 1], [-1.5, 0.6, -1]]) { bar(k, [u, 1.05, v], [u, 3.2, v], 0.09, 0.09, 0xb9b7b2); bar(k, [u, 3.2, v], [u - s * 0.55, 3.2, v], 0.1, 0.12, 0xb9b7b2); k.box('metal', u - s * 0.4, u - s * 0.75, 2.95, 3.4, v - 0.17, v + 0.17, 0xb0aea9, ''); if (!k.detail) { k.alwaysLit = true; k.panel('glass', westWall(Math.min(u - s * 0.4, u - s * 0.75), v - 0.17), 0.04, 0.3, 2.98, 3.37, 0.01, 0xffffff); k.panel('glass', eastWall(Math.max(u - s * 0.4, u - s * 0.75), v + 0.17), 0.04, 0.3, 2.98, 3.37, 0.01, 0xffffff); k.alwaysLit = false; } }
    // the station's sign on its post: a plain yellow lozenge
    bar(k, [-2.2, 0, 1.2], [-2.2, 4.2, 1.2], 0.11, 0.11, 0xb9b7b2); k.box('metal', -2.75, -1.65, 4.2, 5.1, 1.08, 1.32, 0xd8c98a, ''); for (const w of [northWall(-1.65, 1.08), southWall(-2.75, 1.32)]) k.panel('metal', w, 0.08, 1.02, 4.28, 5.02, 0.01, 0xe8dca6);
  }
  if (k.detail) return;
  const [lx, lz] = k.W(1.1, 2.3); site.ctx.addLamp(lx, k.frame.base + 3.05, lz, { intensity: 0.5 });
  const c = new Solids(site.ctx, k), f = -3;
  c.box(S_HW, S_HW + 0.35, -0.2, 3.45, f, 1.1); c.box(S_HW + 0.35, 2.75, -0.2, 3.45, -0.3, 0.95); c.box(2.4, 2.75, -1.95, -0.2, -0.3, 1.1); c.box(-S_HW - 0.35, -S_HW, -1.95, 6.4, f, 1.1); c.box(-S_HW, -0.2, 6.05, 6.4, -0.3, 1.1);
  c.box(t.u0, t.u1, t.v0, t.v1, f, t.h); c.box(-S_HW, t.u0, t.v0, t.v0 + 0.35, f, 1.1); c.box(-S_HW, S_HW, 2.95, 3.2, f, 1.1, { walkableTop: false }); c.post(-2.2, 1.2, 0.08, -0.2, 5);
}

const at = (x: number, z: number, deg: number, base: number) => new Frame(x, z, rad(deg), base);
export const WAYS: Way[] = [
  ...SMALL.map(small),
  { id: 'B3', frame: at(-914.2, 225.75, -94.3, 57.17), s: bigShaft, gate: 8.3, cut: box(BHW + 0.1, W0, W1 + 0.1), size: 11, draw: drawBig },
  { id: 'B2', frame: at(-917.96, 189.46, 174.55, 56.9), s: brickShaft, gate: 3.05, cut: box(S_HW + 0.1, 0.01, 3.45), size: 6, draw: drawBrick },
];
