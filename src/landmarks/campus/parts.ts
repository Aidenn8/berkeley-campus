/**
 * Parts shared by the smaller halls inside campus, on top of the halls kit and the roofs and elevations of north/parts.
 * No index.ts here: the registry must not take this folder for a landmark.
 */
import { hash, lettering, letteringWidth, type HallKit, type MatKey, type UV, type V3, type WallRef } from '../halls/kit';
import { crown, crownWall, Face, plane, roofAt, type Band, type FaceOpts, type GroupOpts, type Joints, type Plane, type Wing } from '../north/parts';
import { sideOf, type Box, type Side } from '../town/parts';

export interface Block {
  /** Foot of the walls; their top is the roof over them, or y1. */
  y0: number; y1?: number; color: number; mat?: MatKey;
  bands?: (top: number) => Band[]; joints?: Joints; face?: FaceOpts; skip?: string; drop?: number;
  /** Height of the ground at (u, v): no window opens below it. */
  ground?: (u: number, v: number) => number;
  on?: Partial<Record<Side, (f: Face, len: number) => void>>;
}

/** The four walls of a box up to the roofs over it, gables included, each with what `on` puts on it (s runs from the left as seen from outside). */
export function block(k: HallKit, b: Box, wings: Wing[], o: Block): void {
  for (const s of ['S', 'E', 'N', 'W'] as Side[]) {
    if (o.skip?.includes(s)) continue;
    const { w, len } = sideOf(b, s), e: UV = [w.p0[0] + w.dir[0] * len, w.p0[1] + w.dir[1] * len];
    const c = o.y1 === undefined ? crown(wings, w.p0, e, o.drop ?? 0.2) : null, top = c ? c.top : o.y1!, g = o.ground;
    const f = new Face(k, w, len, o.bands?.(top) ?? [{ y0: o.y0, y1: top, color: o.color, mat: o.mat, joints: o.joints }], { ...o.face, ground: g ? (t) => g(w.p0[0] + w.dir[0] * t, w.p0[1] + w.dir[1] * t) : undefined });
    o.on?.[s]?.(f, len);
    f.done();
    if (c) crownWall(k, w, c, o.color, undefined, o.mat ?? 'stone');
  }
}

/** Wooden shingles in courses 0.19 m high, drawn in the shader (see north/pattern.ts): the 'stucco' slot. */
export const SHINGLES = /* glsl */ `
  float row = floor(py / 0.19), fy = fract(py / 0.19), sx = ps / 0.17 + fract(sin(row * 12.9898) * 43758.5);
  float one = fract(sin(dot(vec2(floor(sx), row), vec2(127.1, 311.7))) * 43758.5453), fx = fract(sx);
  float near = 1.0 - smoothstep(0.02, 0.09, px);
  float drift = 0.5 + 0.25 * sin(ps * 0.71 + sin(py * 1.1) * 1.3) + 0.25 * sin(ps * 2.3 - py * 1.7);
  float lay = (0.74 + 0.46 * one) * (1.0 - 0.5 * smoothstep(0.8, 0.92, fy)) * (1.0 - 0.28 * step(fx, 0.07));
  diffuseColor.rgb *= mix(0.93, lay, near) * (0.88 + 0.24 * drift);
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.1, 0.99, 0.88), near * one * one);
`;

/** Common brick in courses 75 mm high with light joints and the odd burnt brick, for the same slot. */
export const BRICKS = /* glsl */ `
  float row = floor(py / 0.075), fy = fract(py / 0.075), bx = ps / 0.225 + 0.5 * mod(row, 2.0);
  float one = fract(sin(dot(vec2(floor(bx), row), vec2(127.1, 311.7))) * 43758.5453), fx = fract(bx);
  float near = 1.0 - smoothstep(0.006, 0.035, px);
  float joint = max(step(fy, 0.14), step(fx, 0.05));
  float drift = 0.5 + 0.25 * sin(ps * 0.63 + sin(py * 0.9) * 1.7) + 0.25 * sin(ps * 1.9 - py * 1.3);
  vec3 lay = diffuseColor.rgb * (0.78 + 0.36 * one) * mix(vec3(1.0), vec3(0.62, 0.6, 0.66), step(0.93, one));
  diffuseColor.rgb = mix(diffuseColor.rgb, mix(lay, diffuseColor.rgb * vec3(1.12, 1.3, 1.36), joint), near) * (0.91 + 0.18 * drift);
`;

/** Brick frieze of small round arches standing out of a wall: the brick between their tops and y1, `rise` raising each arch after the last. */
export function scallops(k: HallKit, w: WallRef, s0: number, s1: number, y: number, y1: (s: number) => number, n: number, out: number, color: number, m: MatKey = 'stone', rise = 0): void {
  const d = (s1 - s0) / n, r = d * 0.33, [dx, dz] = w.dir, P = (s: number, h: number, o: number): V3 => [w.p0[0] + dx * s - dz * o, h, w.p0[1] + dz * s + dx * o];
  if (k.detail === 2) return;
  for (let i = 0; i < n; i++) {
    const c = s0 + (i + 0.5) * d, b = y + rise * i, A = r > 0.5 ? Array.from({ length: k.detail ? 7 : 15 }, (_, j) => 180 - (180 * j) / (k.detail ? 6 : 14)) : k.detail === 0 ? [180, 144, 108, 72, 36, 0] : [180, 90, 0], a = A.map((t): [number, number] => [c + r * Math.cos((t * Math.PI) / 180), b + r * Math.sin((t * Math.PI) / 180)]);
    for (const [p, q] of [[c - d / 2, c - r], [c + r, c + d / 2]]) { k.poly(m, [P(p, b - r * 1.1, out), P(q, b - r * 1.1, out), P(q, y1(q), out), P(p, y1(p), out)], color); k.poly(m, [P(p, b - r * 1.1, 0), P(q, b - r * 1.1, 0), P(q, b - r * 1.1, out), P(p, b - r * 1.1, out)], color, 0.6); }
    for (let j = 0; j + 1 < a.length; j++) { const [p, q] = [a[j], a[j + 1]]; k.poly(m, [P(p[0], p[1], out), P(q[0], q[1], out), P(q[0], y1(q[0]), out), P(p[0], y1(p[0]), out)], color); k.poly(m, [P(p[0], p[1], 0), P(q[0], q[1], 0), P(q[0], q[1], out), P(p[0], p[1], out)], color, 0.6); }
    if (k.detail === 0) for (const [x, e] of [[c - r, 1], [c + r, -1]]) k.poly(m, (e > 0 ? [P(x, b - r * 1.1, out), P(x, b - r * 1.1, 0), P(x, b, 0), P(x, b, out)] : [P(x, b - r * 1.1, 0), P(x, b - r * 1.1, out), P(x, b, out), P(x, b, 0)]), color, 0.7);
  }
}

/** Row of low shrubs from a to b, the ground going from y to y1. */
export function shrubs(k: HallKit, a: UV, b: UV, y: number, y1: number, r: number, color: number, squash = 0.75): void {
  const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (r * (k.detail === 2 ? 3 : 1.35))));
  for (let i = 0; i <= n; i++) {
    const t = i / n, q = hash(i, a[1], r);
    k.bush(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t + (q - 0.5) * r * 0.6, y + (y1 - y) * t + (q - 0.5) * r * 0.5, r * (0.8 + 0.4 * q) * (k.detail === 2 ? 1.5 : 1), color, squash, k.detail ? 2 : 1);
  }
}

/** Band round a box (cornice, string course, plinth) with blocks or brackets under it every `pitch` metres (near only). */
export function ring(k: HallKit, b: Box, y0: number, y1: number, out: number, color: number, o: { pitch?: number; block?: [w: number, h: number, out: number]; blockColor?: number; sides?: string; flush?: number } = {}): void {
  for (const s of ['S', 'E', 'N', 'W'] as Side[]) {
    if (o.sides && !o.sides.includes(s)) continue;
    const { w, len } = sideOf(b, s);
    k.wbox('stone', w, -out, len + out, y0, y1, o.flush ?? 0, out, color, 'k');
    if (!o.pitch || !o.block || k.detail > 0) continue;
    const [bw, bh, bo] = o.block, n = Math.round(len / o.pitch);
    for (let i = 0; i <= n; i++) { const t = (len * i) / n; k.wbox('stone', w, t - bw / 2, t + bw / 2, y0 - bh, y0, 0, bo, o.blockColor ?? color, 'kt'); }
  }
}

/** Letters cut one by one on a round wall: middle (u, v), radius, bearing of the middle of the text from +v towards +u (degrees). */
export function roundLettering(k: HallKit, u: number, v: number, r: number, deg: number, y: number, text: string, h: number, color: number, out = 0.02): void {
  if (k.detail > 0) return;
  const W = letteringWidth(text) * h;
  let x = -W / 2;
  for (const ch of text) {
    const cw = letteringWidth(ch) * h;
    if (ch !== ' ') { const a = (deg * Math.PI) / 180 + (x + cw / 2) / r, n: UV = [Math.sin(a), Math.cos(a)], d: UV = [Math.cos(a), -Math.sin(a)]; lettering(k, { p0: [u + n[0] * r, v + n[1] * r], dir: d }, 0, y, ch, h, color, out, 0.1, 30); }
    x += cw + 0.24 * h;
  }
}
/** Flat wall touching a round one: `deg` from +v towards +u, `w` wide. */
export const facet = (u: number, v: number, r: number, deg: number, w: number): WallRef => { const a = (deg * Math.PI) / 180, n: UV = [Math.sin(a), Math.cos(a)], d: UV = [Math.cos(a), -Math.sin(a)]; return { p0: [u + n[0] * r - (d[0] * w) / 2, v + n[1] * r - (d[1] * w) / 2], dir: d }; };

/** Roof plane whose eave runs from a to b (building on the left as seen from outside, as for walls), moved out by `over`, at height y and rising s per metre inwards. */
export function eave(a: UV, b: UV, y: number, s: number, over = 0): Plane {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]), n: UV = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
  return plane(a[0] + n[0] * over, a[1] + n[1] * over, y, -n[0], -n[1], s);
}

/** Small panes or hatches lying on a roof at the given places, `up` over it. */
export function hatches(k: HallKit, wings: Wing[], at: UV[], half: number, color: number, up = 0.07): void {
  if (k.detail === 2) return;
  for (const [u, v] of at) {
    const h = (a: number, b: number): V3 => [u + a, (roofAt(wings, u + a, v + b) ?? 0) + up, v + b];
    k.upPoly('stone', [h(-half, -half), h(half, -half), h(half, half), h(-half, half)], color);
  }
}

/** Pier or pilaster on a wall: shaft with a foot and a head, and a coloured panel on it. */
export function pilaster(k: HallKit, w: WallRef, s: number, width: number, y0: number, y1: number, out: number, color: number, panel?: number): void {
  const a = s - width / 2, b = s + width / 2;
  k.wbox('stone', w, a, b, y0, y1, 0, out, color, 'kb');
  if (k.detail < 2) { k.wbox('stone', w, a - 0.08, b + 0.08, y0, y0 + 0.3, 0, out + 0.09, color, 'kb'); k.wbox('stone', w, a - 0.06, b + 0.06, y1 - 0.28, y1, 0, out + 0.08, color, 'k'); }
  if (panel !== undefined) k.panel('stone', w, a + width * 0.17, b - width * 0.17, y0 + 0.5, y1 - 0.45, out + 0.012, panel);
}

/** Windows at the given centres in every row (bottom, top), each with a sill and, if wanted, a thin sunshade across it. */
export function rows(f: Face, at: number[], ys: [number, number][], width: number, o: GroupOpts & { shade?: number; shadeOut?: number; lintel?: number } = {}): void {
  for (const [y0, y1] of ys) for (const s of at) {
    f.group(s, 1, width, 0, y0, y1, { t: 0, ...o });
    if (f.k.detail < 2) f.then(() => {
      const k = f.k, a = s - width / 2, b = s + width / 2;
      if (o.sill !== undefined) k.wbox('stone', f.w, a - 0.12, b + 0.12, y0 - 0.16, y0, 0, 0.09, o.sill, 'k');
      if (o.lintel !== undefined) k.wbox('stone', f.w, a - 0.12, b + 0.12, y1, y1 + 0.2, 0, 0.06, o.lintel, 'k');
      if (o.shade !== undefined) k.wbox('stone', f.w, a - 0.1, b + 0.1, y1 - 0.5, y1 - 0.44, 0, o.shadeOut ?? 0.6, o.shade, 'k');
    });
  }
}
