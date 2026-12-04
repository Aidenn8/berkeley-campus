/**
 * Pimentel Hall (Anshen & Allen, 1964): an oval lecture hall with a revolving stage, dug into the slope under the chemistry
 * plaza, its windowless wall faced with terracotta tiles that each carry a cross in relief.
 *
 * Evidence
 * - Plan: OSM w24024504, an ellipse of 32.9 by 24.4 m. Heights: lidar 2021 over 106.52 m: court 0, rim 6.3, roof 6.0, road on the
 *   north 4 to 5. Dark planted trough behind the rim, pale roof inside it: aerial 2022.
 * - Tiles, both west doors and the ivy: campus access guide, campus photos, Flickr photos from the court and the steps.
 * Approximate: the exact places of the two doors; the east side shows none in the one photo of it, so it has none here.
 */
import type { Landmark, LandmarkCtx } from '../types';
import { Frame, HallKit, Solids, buildLevels, hash, lettering, wallAB, type UV, type V3, type WallRef } from '../halls/kit';
import { facade } from '../north/flat';
import { tint } from '../north/parts';
import { patterned } from '../north/pattern';

const BASE = 106.52, F = new Frame(156.71, -152.004, (-14.571 * Math.PI) / 180, BASE);
const at3 = (u: number, h: number, v: number): [number, number, number] => [F.x(u, v), BASE + h, F.z(u, v)];
const A = 16.45, B = 12.2, RIM = 6.3, ROOF = 6.02, CLAY = 0xab604f, PLAIN = 0x97523f, IVY = 0x47652f;
/** Tiles 43 cm square run round the oval (208 of them); `d` is the distance to the outline of the cross on each. */
const TILES = /* glsl */ `
  if (abs(vLmNormal.y) < 0.5) {
    float t = atan(pl.y / 12.2, pl.x / 16.45), q = 14.3 * t - 1.06 * sin(2.0 * t);
    vec2 c = vec2(q, py) / 0.432, f = fract(c) - 0.5, a = abs(f), id = floor(c);
    float fine = 1.0 - smoothstep(0.06, 0.24, px / 0.43), far = 1.0 - smoothstep(0.25, 0.9, px / 0.43);
    float d = min(max(a.x, a.y * 1.75), max(a.y, a.x * 1.75)), line = 1.0 - smoothstep(0.02, 0.055, abs(d - 0.36));
    float inside = step(d, 0.36), joint = smoothstep(0.455, 0.49, max(a.x, a.y));
    float lit = 1.0 + (f.y > 0.06 ? 0.4 : -0.42) * line + 0.09 * inside;
    diffuseColor.rgb *= mix(1.0, (0.9 + 0.2 * wHash12(id + 3.0)), far) * mix(1.0, lit * (1.0 - 0.42 * joint), fine) * mix(1.0, 0.94, far - fine * far);
  }
`;
const on = (t: number, d = 0): UV => { const c = Math.cos(t), s = Math.sin(t), n = Math.hypot(B * c, A * s); return [A * c - (d * B * c) / n, B * s - (d * A * s) / n]; };
/** Doors in the west court, as angles round the oval (the frame's v points south). */
const DOORS = [(147 * Math.PI) / 180, (203 * Math.PI) / 180], HALF = 0.118;

/** Outline as angles, running south, east, north, west (decreasing), with a straight piece at each door. */
function angles(n: number): number[] {
  const out: number[] = [], cut = DOORS.flatMap((d) => [d + HALF, d - HALF]);
  for (let i = 0; i < n; i++) { const t = (2 * Math.PI * (n - i)) / n; if (!DOORS.some((d) => Math.abs(t - d) < HALF + Math.PI / n * 0.8)) out.push(t); }
  return [...out, ...cut].sort((a, b) => b - a);
}

function make(k: HallKit, g: (u: number, v: number) => number): void {
  const T = angles(k.detail === 0 ? 72 : k.detail === 1 ? 40 : 24), n = T.length;
  T.forEach((t, i) => {
    const t1 = i + 1 < n ? T[i + 1] : T[0] - 2 * Math.PI, a = on(t), b = on(t1), e = wallAB(a, b), m = on((t + t1) / 2, -1), low = Math.min(g(a[0], a[1]), g(b[0], b[1]), 0) - 0.8, door = DOORS.find((d) => Math.abs(d - (t + t1) / 2) < 0.01);
    if (door === undefined) { const V = (p: UV, y: number): V3 => [p[0], y, p[1]]; k.quad('stucco', V(a, low), V(b, low), V(b, RIM), V(a, RIM), CLAY); }
    else doorway(k, e.w, e.len, low, g(m[0], m[1]));
    // rim, trough, roof
    const R = [0, 0.32, 0.34, 2.15, 2.4].map((d) => [on(t, d), on(t1, d)]), Y = [RIM, RIM, 5.55, 5.55, ROOF + 0.12], C = [tint(CLAY, 1.02), 0, 0x3f4130, 0, 0];
    for (const j of [0, 2]) k.upPoly('stone', [[R[j][0][0], Y[j], R[j][0][1]], [R[j][1][0], Y[j], R[j][1][1]], [R[j + 1][1][0], Y[j + 1], R[j + 1][1][1]], [R[j + 1][0][0], Y[j + 1], R[j + 1][0][1]]], C[j]);
    if (k.detail < 2) { k.quad('stone', [R[2][1][0], 5.55, R[2][1][1]], [R[2][0][0], 5.55, R[2][0][1]], [R[2][0][0], RIM, R[2][0][1]], [R[2][1][0], RIM, R[2][1][1]], PLAIN); k.quad('stone', [R[3][0][0], 5.55, R[3][0][1]], [R[3][1][0], 5.55, R[3][1][1]], [R[3][1][0], Y[4], R[3][1][1]], [R[3][0][0], Y[4], R[3][0][1]], PLAIN); }
    k.upPoly('stone', [[R[3][0][0], Y[4], R[3][0][1]], [R[3][1][0], Y[4], R[3][1][1]], [R[4][1][0], Y[4], R[4][1][1]], [R[4][0][0], Y[4], R[4][0][1]]], PLAIN);
    k.upPoly('stone', [[R[4][0][0], ROOF, R[4][0][1]], [R[4][1][0], ROOF, R[4][1][1]], [0, ROOF + 0.1, 0]], 0xbdc0c0);
    // planting, and ivy over the edge towards Latimer Hall
    if (k.detail === 2) return;
    const mt = (t + t1) / 2, f = (((mt * 180) / Math.PI) % 360 + 360) % 360, p = on(mt, 1.2), h = hash(i, 4);
    if (f > 60 && f < 250 && (k.detail === 0 || i % 2)) k.bush(p[0], p[1], 5.85 + h * 0.2, 0.75 + h * 0.45, [0x5a7038, 0x6f7a44, 0x4f6a34][i % 3], 0.62);
    if (f > 78 && f < 138) for (let j = 0; j < (k.detail ? 5 : 16); j++) { const a = mt + (hash(i, j) - 0.5) * 0.1, q = on(a, -0.05), o = on(a, -1.05), y = 6.42 - hash(j, i, 2) ** 1.5 * (0.5 + 2.1 * Math.max(0, 1 - Math.abs(f - 104) / 26)); k.sprig([q[0], y, q[1]], [o[0] - q[0], 0.1, o[1] - q[1]], k.detail ? 0.75 : 0.42, [IVY, 0x55753a, 0x3c5728][j % 3], i * 31 + j); }
  });
}

/** Deep doorway with a stepped frame of plain terracotta; black doors under a light with the name. */
function doorway(k: HallKit, w: WallRef, len: number, low: number, gy: number): void {
  const c = len / 2, y = Math.max(gy, 0) + 0.03, top = y + 2.95, D = 1.15;
  facade(k, { w, len }, [{ y0: low, y1: RIM, color: CLAY, mat: 'stucco' }], {}, (f) => f.open({ s0: c - 1.15, s1: c + 1.15, y0: y, y1: top, fill: 'none', depth: D }));
  for (const [a, o, t] of [[1.15, 0.05, 0.14], [1.29, 0.02, 0.16]]) { // two steps of the frame
    for (const d of [-1, 1]) k.wbox('stone', w, c + d * (a + t / 2) - t / 2, c + d * (a + t / 2) + t / 2, y - 0.1, top + (a - 1.15) + t, -0.1, o, PLAIN, 'b');
    k.wbox('stone', w, c - a, c + a, top + (a - 1.15), top + (a - 1.15) + t, -0.1, o, PLAIN, 'k');
  }
  const back: WallRef = { p0: [w.p0[0] + w.dir[1] * D + w.dir[0] * (c - 1.15), w.p0[1] - w.dir[0] * D + w.dir[1] * (c - 1.15)], dir: w.dir };
  k.wall(back, 2.3, y, top, [
    { s0: 0.06, s1: 1.13, y0: y + 0.05, y1: y + 2.15, depth: 0.04, panes: [1, 1], lit: true }, { s0: 1.17, s1: 2.24, y0: y + 0.05, y1: y + 2.15, depth: 0.04, panes: [1, 1], lit: true }, { s0: 0.06, s1: 2.24, y0: y + 2.24, y1: top - 0.05, depth: 0.04, panes: [1, 1] },
  ], { color: 0x2a2b2d, depth: 0.04, groundShade: 1 });
  if (k.detail < 2) for (const s of [0.06, 1.17]) k.panel('stone', back, s, s + 1.07, y + 0.05, y + 0.95, 0.01, 0x2a2b2d);
  if (k.detail === 0) lettering(k, back, 1.15, y + 2.48, 'GEORGE C. PIMENTEL HALL', 0.092, 0xc9a65c, 0.02, 0.13);
  k.upPoly('stone', ([[-0.02, y], [2.32, y]] as [number, number][]).flatMap(([s, h], i) => { const P = (o: number): V3 => [back.p0[0] + w.dir[0] * s - w.dir[1] * o, h, back.p0[1] + w.dir[1] * s + w.dir[0] * o]; return i ? [P(D + 0.6), P(0)] : [P(0), P(D + 0.6)]; }), 0xa9a69d);
}

const pimentel: Landmark = {
  id: 'pimentel-hall',
  name: 'Pimentel Hall',
  replaces: ['w24024504'],
  views: [{ name: 'From the west court', pos: at3(-34, 2.2, 8), target: at3(-8, 3.4, 1) }, { name: 'From above', pos: at3(-34, 24, 30), target: at3(0, 4, 0) }],
  clearProps: DOORS.map((d) => { const [u, v] = on(d, -1.5); return { x: F.x(u, v), z: F.z(u, v), r: 2 }; }),
  build(ctx: LandmarkCtx) {
    const g = (u: number, v: number) => ctx.heightAt(F.x(u, v), F.z(u, v)) - BASE;
    const lod = buildLevels('pimentel-hall', F, 18, patterned(ctx, F, 'terracotta crosses', TILES), (k) => make(k, g), 60, 160);
    const s = new Solids(ctx, new HallKit(F)), T = angles(36), ring = (d: number) => T.map((t) => on(t, d));
    s.prism(ring(2.15), -2, ROOF + 0.1); s.prism(ring(0.3), -2, 5.6);
    T.forEach((t, i) => { const t1 = i + 1 < T.length ? T[i + 1] : T[0] - 2 * Math.PI; s.prism([on(t), on(t1), on(t1, 0.32), on(t, 0.32)], 5, RIM); });
    return lod;
  },
};
export default pimentel;
