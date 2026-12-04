/**
 * What stands on the plaza before the north gate: the concrete block over a stair to the rooms below, its wall, and the steel fence with
 * gates 1 and 2, shown open.
 * Sources: OpenStreetMap (ways 1013176539 to 1013176542, gate nodes 52980321 and 9347384579), heights from the 2021 lidar, photograph
 * of the north side on Wikimedia Commons. The block's lower half behind the fence is from the lidar alone. Numbers as plain figures.
 */
import { HallKit, lettering, Solids, wallAB, type UV, type V3, type WallRef } from '../halls/kit';
import { facing } from './outside';

const C = { board: 0xa6a399, seam: 0x89867c, slat: 0xb4b1a8, dark: 0x202327, steel: 0x26292d, plate: 0xd9d9d4 };
type XZ = [number, number];
/** Corners of the block (the side to the plaza is the first edge), the wall on from it, and the fences with the middle of their gates. */
const BLOCK: XZ[] = [[515.5, 41.8], [519.06, 36.01], [522.93, 38.35], [519.38, 44.16]], WALL: XZ[] = [[515.5, 41.8], [509.6, 53.6]];
const FENCES: { line: XZ[]; gate: XZ; no: string }[] = [
  { line: [[519.1, 36.0], [523.1, 30.9], [534.0, 18.0], [538.4, 13.8], [540.1, 13.7], [542.6, 16.1]], gate: [534.0, 18.0], no: '1' },
  { line: [[494.7, 55.7], [502.2, 54.6], [509.6, 53.6]], gate: [502.2, 54.6], no: '2' },
];
const HEIGHT = 2.15, GATE = 3.6;
const mix = (a: UV, b: UV, t: number): UV => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const dist = (a: UV, b: UV): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
/** The strip of width t to the left of a-b (seen from above, v down: towards the stadium for the lines here). */
function strip(a: UV, b: UV, t: number): UV[] { const l = dist(a, b), n: UV = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]; return [a, b, [b[0] + n[0] * t, b[1] + n[1] * t], [a[0] + n[0] * t, a[1] + n[1] * t]]; }

/** Upright block on any convex outline, its top flat or given per corner. */
function block(k: HallKit, p: UV[], y0: number, top: number | number[], color: number, skip: number[] = []): void {
  const c: UV = [p.reduce((s, q) => s + q[0], 0) / p.length, p.reduce((s, q) => s + q[1], 0) / p.length], y = (i: number) => (typeof top === 'number' ? top : top[i % p.length]);
  p.forEach((a, i) => {
    if (skip.includes(i)) return;
    const b = p[(i + 1) % p.length], same = facing(a, b, c, false).p0 === a, [s, e, ys, ye] = same ? [a, b, y(i), y(i + 1)] : [b, a, y(i + 1), y(i)];
    k.quad('stone', [s[0], y0, s[1]], [e[0], y0, e[1]], [e[0], ye, e[1]], [s[0], ys, s[1]], color);
  });
  k.upPoly('stone', p.map(([u, v], i): V3 => [u, y(i), v]), color, 1.05);
}
/** Marks of the formwork boards. */
function boards(k: HallKit, w: WallRef, s0: number, s1: number, y0: number, y1: number): void {
  if (!k.detail) for (let y = y0 + 0.3; y < y1 - 0.05; y += 0.3) k.panel('stone', w, s0, s1, y, y + 0.025, 0.006, C.seam);
}

/** Pieces of a fence between its gate and its ends: straight runs with the gate left out. */
function runs(k: HallKit, f: (typeof FENCES)[number]): [UV, UV][] {
  const g = k.frame.uv(...f.gate), p = f.line.map((q) => k.frame.uv(...q)), out: [UV, UV][] = [];
  for (let i = 0; i + 1 < p.length; i++) {
    let [a, b] = [p[i], p[i + 1]];
    if (dist(a, g) < 0.1) a = mix(a, b, GATE / 2 / dist(a, b));
    if (dist(b, g) < 0.1) b = mix(b, a, GATE / 2 / dist(a, b));
    out.push([a, b]);
  }
  return out;
}
function fence(k: HallKit, a: UV, b: UV, ground: (p: UV) => number): void {
  const L = dist(a, b), n = Math.max(1, Math.round(L / 2.6)), { w } = wallAB(a, b), back = wallAB(b, a).w;
  for (let i = 0; i < n; i++) {
    const s0 = (L * i) / n, s1 = (L * (i + 1)) / n, y = Math.min(ground(mix(a, b, i / n)), ground(mix(a, b, (i + 1) / n)));
    if (k.detail === 2) { for (const r of [w, back]) k.panel('metal', r, r === w ? s0 : L - s1, r === w ? s1 : L - s0, y + 0.1, y + HEIGHT, 0, C.steel, 1.6); continue; }
    for (const q of [y + 0.15, y + HEIGHT - 0.15]) k.wbox('metal', w, s0, s1, q, q + 0.05, -0.02, 0.02, C.steel, '');
    const pitch = k.detail ? 0.45 : 0.15, m = Math.round((s1 - s0) / pitch), h = k.detail ? 0.04 : 0.015;
    for (let j = 1; j < m; j++) { const s = s0 + ((s1 - s0) * j) / m; k.panel('metal', w, s - h, s + h, y + 0.1, y + HEIGHT, 0, C.steel); k.panel('metal', back, L - s - h, L - s + h, y + 0.1, y + HEIGHT, 0, C.steel); }
  }
  for (let i = 0; i <= n; i++) { const p = mix(a, b, i / n), y = ground(p); k.box('metal', p[0] - 0.05, p[0] + 0.05, y - 0.2, y + HEIGHT + 0.05, p[1] - 0.05, p[1] + 0.05, C.steel, 'b'); }
}

/** Draws the yard, or with `solids` gives its colliders. Heights over the turf; `ground` in the stadium's frame. */
export function yard(k: HallKit, ground: (p: UV) => number, solids?: Solids): void {
  const B = BLOCK.map((q) => k.frame.uv(...q)), g = ground(mix(B[0], B[2], -0.35)), top = g + 4.9, far = k.detail === 2;
  const t = 4.7 / 6.8, m0 = mix(B[0], B[1], t), m1 = mix(B[3], B[2], t), main = [B[0], m0, m1, B[3]], low = [mix(m0, m1, 0.07), mix(B[1], B[2], 0.07), B[2], m1];
  const W = WALL.map((q) => k.frame.uv(...q)), L = dist(W[0], W[1]), start = mix(W[0], W[1], 1.15 / L), side = strip(start, W[1], -0.3), inner = strip(mix(W[0], W[1], 1.4 / L), mix(W[0], W[1], 1 - 0.8 / L), -3.2);
  const wall = side[2][0] > side[0][0] ? side : strip(start, W[1], 0.3), far2 = inner[2][0] > inner[0][0] ? inner : strip(inner[0], inner[1], 3.2), rail = strip(far2[3], far2[2], 0.2), end = strip(far2[1], far2[2], 0.2);
  const FT = FENCES.map((f) => ({ f, r: runs(k, f) }));
  if (solids) {
    solids.prism(main, g - 1, top); solids.prism(low, g - 1, g + 3.9); solids.prism(wall, g - 1, g + 2.45); solids.prism(rail, g - 1, g + 1.1); solids.prism(end, g - 1, g + 1.5);
    solids.prism(strip(W[0], start, 0.12), g - 1, g + HEIGHT);
    for (const { r } of FT) for (const [a, b] of r) { const y = ground(mix(a, b, 0.5)); solids.prism(strip(a, b, 0.12), y - 1, y + HEIGHT); }
    return;
  }
  block(k, main, g - 0.3, top, C.board); block(k, low, g - 0.3, [g + 4.9, g + 3.6, g + 3.6, g + 4.9], C.board);
  block(k, wall, g - 0.3, g + 2.45, C.board); block(k, rail, g - 0.5, g + 1.1, C.board); block(k, end, g - 0.5, g + 1.5, C.board);
  const c: UV = [(main[0][0] + main[2][0]) / 2, (main[0][1] + main[2][1]) / 2], front = facing(main[0], main[1], c, false), flank = facing(main[3], main[0], c, false), lf = dist(main[0], main[1]), ls = dist(main[3], main[0]);
  // louvres under the terrace, round the corner of the block
  const corner = dist(front.p0, main[0]) < 0.01, cut = corner ? [0, lf - 0.75] : [0.75, lf], cut2 = dist(flank.p0, main[0]) < 0.01 ? [0, 2.6] : [ls - 2.6, ls];
  for (const [w, a, b] of [[front, cut[0], cut[1]], [flank, cut2[0], cut2[1]]] as [WallRef, number, number][]) {
    k.panel('stone', w, a, b, g + 3.25, g + 4.65, 0.02, C.dark); if (far) continue;
    for (let i = 0; i < 5; i++) k.wbox('stone', w, a, b, g + 3.35 + i * 0.28, g + 3.45 + i * 0.28, 0, 0.09, C.slat, 'k');
  }
  boards(k, front, 0, lf, g, g + 3.25); boards(k, flank, 0, ls, g, g + 3.25);
  { const w = facing(wall[0], wall[1], wall[2], false), l = dist(wall[0], wall[1]); boards(k, w, 0, l, g, g + 2.45); if (!far) k.panel('stone', w, l / 2 - 0.03, l / 2 + 0.03, g, g + 2.45, 0.012, C.seam, 0.7); }
  if (!far) { // rail round the terrace, the small gate beside the block
    for (let i = 0; i < 4; i++) { const { w, len } = wallAB(main[i], main[(i + 1) % 4]); for (const y of [0.1, 1]) k.wbox('metal', w, 0, len, top + y, top + y + 0.05, -0.02, 0.02, C.steel, ''); if (!k.detail) for (let s = 0.15; s < len; s += 0.2) k.wbox('metal', w, s, s + 0.018, top + 0.1, top + 1, -0.01, 0.01, C.steel, 'tb'); else for (let s = 0.6; s < len; s += 0.6) k.wbox('metal', w, s, s + 0.04, top, top + 1, -0.02, 0.02, C.steel, 'tb'); }
    fence(k, W[0], start, ground);
  }
  for (const { f, r } of FT) {
    for (const [a, b] of r) fence(k, a, b, ground);
    if (far) continue;
    const gate = k.frame.uv(...f.gate), ends = r.flatMap((q) => q).filter((q) => Math.abs(dist(q, gate) - GATE / 2) < 0.05);
    for (const q of ends) {
      const y = ground(q), d: UV = [(gate[0] - q[0]) / (GATE / 2), (gate[1] - q[1]) / (GATE / 2)], n: UV = -d[1] * (c[0] - gate[0]) + d[0] * (c[1] - gate[1]) > 0 ? [d[1], -d[0]] : [-d[1], d[0]];
      k.box('metal', q[0] - 0.09, q[0] + 0.09, y - 0.2, y + 2.95, q[1] - 0.09, q[1] + 0.09, C.steel, 'b');
      fence(k, q, [q[0] + n[0] * (GATE / 2 - 0.1), q[1] + n[1] * (GATE / 2 - 0.1)], ground); // leaf, swung open
    }
    const q = ends[0]; if (!q || k.detail) continue;
    for (const { w } of [wallAB(q, gate), wallAB(gate, q)]) { const s = dist(w.p0, q) < 0.01 ? 0 : GATE / 2; k.panel('stone', w, s - 0.28, s + 0.28, ground(q) + 2.35, ground(q) + 2.9, 0.11, C.steel); lettering(k, w, s, ground(q) + 2.45, f.no, 0.35, C.plate, 0.12, 0.06); }
  }
}
