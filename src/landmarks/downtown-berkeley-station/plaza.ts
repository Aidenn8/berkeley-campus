/** The plaza between Center Street and Allston Way as rebuilt in 2018: plank pavers, planters, shelters, lamp masts, shade sails. */
import { Frame, HallKit, Solids, hash, type UV, type V3 } from '../halls/kit';
import { eastWall, northWall, southWall, westWall } from '../gothic/parts';
import { C, bar, type Sheets } from './parts';
import type { Site, Way } from './entrances';

/** u across the sidewalk (east), v along Shattuck Avenue (south). */
export const PLAZA = new Frame(-903, 250, (-5.45 * Math.PI) / 180, 56);
const line = (p: UV[], v: number): number => { for (let i = 1; i < p.length; i++) if (v <= p[i][0] || i === p.length - 1) { const [a, b] = [p[i - 1], p[i]]; return a[1] + (b[1] - a[1]) * Math.max(0, Math.min(1, (v - a[0]) / (b[0] - a[0]))); } return 0; };
/** Kerb of the avenue [v, u] and level of the paving [v, height], both from the 0.5 m lidar (the kerb is a 12 cm step in it). */
const KERB: UV[] = [[-42.5, 5.2], [-39, 7.2], [-35, 8.2], [-26, 8.1], [-20, 7.7], [-17, 7.2], [-14, 6.5], [-11, 5.9], [-8, 5.1], [-2, 4.5], [4, 3.5], [10, 2.7], [16, 1.6], [22, 0.9], [28, 0], [34, -0.8], [40, -1.9], [44.5, -2.6]];
const LEVEL: UV[] = [[-44, 0.83], [-38, 0.98], [-35, 1.06], [-29, 1.16], [-20, 1.2], [-14, 1.0], [-8, 0.88], [1, 0.76], [13, 0.67], [28, 0.6], [43, 0.45]];
const WALLS: UV[] = [[-42.5, -20.6], [-7.8, -20.6], [-7.6, -17.3], [44.5, -17.3]];

/** A planter's corner points: [u0, u1, v0, v1]; low steel railing round strap-leaved plants. */
const BEDS = [[-0.9, 2.4, -11.2, -3.8], [-0.9, 2.2, -0.4, 4.3], [-5.4, -2.1, 20.8, 27], [-5.4, -2.2, 29.8, 34.6], [-6, 3, -43.4, -40.6]];
const MASTS: UV[] = [-16, -6.5, 3.2, 12.9].flatMap((v) => [[-13.4, v], [-3.4, v]] as UV[]).filter(([u, v]) => !(u < -10 && v < -10));
/** Shelters [west edge, east edge, from, to]; their roofs rise to the street (lidar 2.45 to 3.15 m). */
const SHELTERS = [[-1.6, 1.95, 5.1, 11.6], [-6, -2.45, 35.4, 41.4]];
const PALE = 0xb6b4ad, MID = 0x9f9d96, DARK = 0x807e7a, SLAB = 0.3;

export function drawPlaza(k: HallKit, site: Site, ways: Way[], sails: Sheets): void {
  const { ctx } = site, F = k.frame, far = k.detail === 2;
  // the model must not follow the pits that the survey has at the stairs
  const g = (u: number, v: number): number => { const [x, z] = F.xz(u, v); return Math.max(ctx.heightAt(x, z) - F.base, line(LEVEL, v) + 0.009 * (u + 5) - 0.1); };
  const holes = ways.map((w) => { const c = w.cut.map(([a, b]) => F.uv(...w.frame.xz(a, b))); return { c, u0: Math.min(...c.map((p) => p[0])), u1: Math.max(...c.map((p) => p[0])), v0: Math.min(...c.map((p) => p[1])), v1: Math.max(...c.map((p) => p[1])), w }; });
  const inside = (u: number, v: number) => holes.some((h) => { const [a, b] = h.w.frame.uv(...F.xz(u, v)), q = h.w.cut; return a > q[0][0] && a < q[2][0] && b > q[0][1] && b < q[2][1]; });
  const edge = (v: number) => line(KERB, v) - 0.2;
  // paving: big sheets, cut finer round the stairs
  const cell = (u0: number, u1: number, v0: number, v1: number): void => {
    const near = holes.some((h) => h.u0 < u1 && h.u1 > u0 && h.v0 < v1 && h.v1 > v0);
    if (near && u1 - u0 > 0.3) { const a = (u0 + u1) / 2, b = (v0 + v1) / 2; cell(u0, a, v0, b); cell(a, u1, v0, b); cell(u0, a, b, v1); cell(a, u1, b, v1); return; }
    if (near && inside((u0 + u1) / 2, (v0 + v1) / 2)) return;
    const p = (u: number, v: number): V3 => [Math.min(u, edge(v)), g(Math.min(u, edge(v)), v) + 0.035, v], a = p(u0, v0), b = p(u1, v0), c = p(u1, v1), d = p(u0, v1);
    if (a[0] >= b[0] - 1e-6 && d[0] >= c[0] - 1e-6) return;
    k.upPoly('paving', [a, b, c], k.detail ? 0xa5a39c : PALE); k.upPoly('paving', [a, c, d], k.detail ? 0xa5a39c : PALE);
  };
  const S = far ? 4.8 : 2.4;
  for (let v = -42.5; v < 44.5 - 0.01; v += S) for (let u = line(WALLS, v + S / 2); u < Math.max(edge(v), edge(v + S)); u += S) cell(u, u + S, v, Math.min(44.5, v + S));
  if (!k.detail) {
    // darker planks, two joints long, on the shader's grid of joints
    const o = F.cx * F.c + F.cz * F.s, q = -F.cx * F.s + F.cz * F.c, u0 = (n: number) => n * SLAB - o, v0 = (n: number) => n * SLAB - q;
    for (let j = Math.ceil((-42 + q) / SLAB); v0(j) < 44; j++) for (let i = Math.ceil((-20 + o) / SLAB) + (((j % 2) + 2) % 2); u0(i) < 9; i += 2) {
      const r = hash(i * 0.37, j * 0.71), a = u0(i), b = v0(j);
      if (r > 0.42 || a < line(WALLS, b) || a + 2 * SLAB > edge(b) || a + 2 * SLAB > edge(b + SLAB) || inside(a, b) || inside(a + 2 * SLAB, b) || inside(a, b + SLAB) || inside(a + 2 * SLAB, b + SLAB)) continue;
      const e = 0.006, y = (u: number, v: number) => g(u, v) + 0.043;
      k.upPoly('paving', [[a + e, y(a, b), b + e], [a + 2 * SLAB - e, y(a + 2 * SLAB, b), b + e], [a + 2 * SLAB - e, y(a + 2 * SLAB, b + SLAB), b + SLAB - e], [a + e, y(a, b + SLAB), b + SLAB - e]], r < 0.13 ? DARK : MID);
    }
    glassFloor(k, site, ways.find((w) => w.id === 'B3')!, g);
  }
  beds(k, g);
  for (const s of SHELTERS) shelter(k, site, s, g);
  // masts with lamps on two arms and floodlights on top, and the sails hung from them
  for (const [u, v] of MASTS) {
    const y = g(u, v); bar(k, [u, y, v], [u, y + 6.3, v], 0.2, 0.2, C.steel); if (far) continue;
    for (const a of [-1, 1]) { bar(k, [u, y + 4.1, v], [u + a * 1.15, y + 4.35, v], 0.07, 0.07, C.steel); k.column('metal', u + a * 1.15, v, y + 4.2, y + 4.3, 0.26, 0.16, 0xdedcd4, 10); k.box('metal', u + a * 0.32 - 0.12, u + a * 0.32 + 0.12, y + 6.1, y + 6.35, v - 0.16, v + 0.16, C.bronze, ''); if (!k.detail) { const [x, z] = k.W(u + a * 1.15, v); ctx.addLamp(x, F.base + y + 4.17, z, { intensity: 0.5 }); } }
    k.box('metal', u - 0.2, u + 0.2, y + 2.7, y + 3.1, v + 0.1, v + 0.28, 0xc9c8c4, '');
  }
  for (const [a, b] of [[3.2, 12.9], [-6.5, 3.2]]) {
    const P: V3[] = [[-13.1, g(-13.4, a) + 4.7, a + 0.3], [-3.7, g(-3.4, a) + 6.0, a + 0.3], [-3.7, g(-3.4, b) + 4.8, b - 0.3], [-13.1, g(-13.4, b) + 6.0, b - 0.3]], n = k.detail ? 3 : 8;
    const at = (s: number, t: number): V3 => { const e = 1.1 * (s * (1 - s) + t * (1 - t)), w = [(1 - s) * (1 - t), s * (1 - t), s * t, (1 - s) * t], q = [0, 1, 2].map((i) => P.reduce((x, p, j) => x + p[i] * w[j], 0)) as V3, m = [-8.4, 0, (a + b) / 2], f = 4 * (s * (1 - s) * (Math.abs(t - 0.5) * 2) ** 3 + t * (1 - t) * (Math.abs(s - 0.5) * 2) ** 3) * 0.11; return [q[0] + (m[0] - q[0]) * f, q[1] - e * 0.25, q[2] + (m[2] - q[2]) * f]; };
    if (far) { k.upPoly('stone', P, 0x2fb9c2); continue; }
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) sails.add(k, [at(i / n, j / n), at((i + 1) / n, j / n), at((i + 1) / n, (j + 1) / n), at(i / n, (j + 1) / n)], 0x2cc0c8);
    if (!k.detail) P.forEach((p, i) => { const m = [[-13.4, a], [-3.4, a], [-3.4, b], [-13.4, b]][i]; bar(k, p, [m[0], p[1] + 0.12, m[1]], 0.02, 0.02, C.rail); });
  }
  furniture(k, site, g);
}

/** Glass pavers round the canopy (OpenStreetMap way 633246345), left out where the canopy stands. */
function glassFloor(k: HallKit, site: Site, big: Way, g: (u: number, v: number) => number): void {
  const ring = [[-902.9, 227.6], [-903.6, 220.9], [-911.3, 221.2], [-909.2, 218.9], [-906.6, 217.8], [-903.8, 217.9], [-901.2, 219.3], [-899.3, 221.9], [-898.9, 223.2], [-898.7, 224.8], [-899.7, 227.8], [-901.4, 229.7], [-904.2, 230.9], [-907.6, 230.7], [-910.4, 228.8]].map(([x, z]) => k.frame.uv(x, z));
  const inRing = (u: number, v: number) => { let on = false; ring.forEach(([a, b], i) => { const [c, d] = ring[(i + ring.length - 1) % ring.length]; if (b > v !== d > v && u < ((c - a) * (v - b)) / (d - b) + a) on = !on; }); return on; };
  const under = (u: number, v: number) => { const [a, b] = big.frame.uv(...k.frame.xz(u, v)); return b > 0 && b < 12.9 && Math.abs(a) < 5.35 - 0.122 * b; };
  const s = 0.45;
  for (let u = -9.5; u < 6; u += s) for (let v = -33; v < -17; v += s) {
    if (!inRing(u + s / 2, v + s / 2) || under(u + s / 2, v + s / 2)) continue;
    const e = 0.025, y = (a: number, b: number) => g(a, b) + 0.05;
    site.light.add(k, [[u + e, y(u, v), v + e], [u + e, y(u, v + s), v + s - e], [u + s - e, y(u + s, v + s), v + s - e], [u + s - e, y(u + s, v), v + e]], hash(u, v) < 0.5 ? 0xa9bcbd : 0xb4c5c5);
  }
  for (const v of [-31, -29.5, -28, -26.5, -25, -23.5, -22, -20.5]) { const u = 6.9; bar(k, [u, g(u, v), v], [u + 0.1, g(u, v) + 0.95, v], 0.16, 0.16, 0xc7c6c1); new Solids(site.ctx, k).post(u, v, 0.1, 0.9, 2.3); }
}

function beds(k: HallKit, g: (u: number, v: number) => number): void {
  for (const [u0, u1, v0, v1] of BEDS) {
    const y = g((u0 + u1) / 2, (v0 + v1) / 2);
    k.box('stone', u0, u1, y - 0.3, y + 0.1, v0, v1, 0x8f8c85); k.upPoly('stone', [[u0 + 0.15, y + 0.11, v0 + 0.15], [u1 - 0.15, y + 0.11, v0 + 0.15], [u1 - 0.15, y + 0.11, v1 - 0.15], [u0 + 0.15, y + 0.11, v1 - 0.15]], 0x54483a);
    const n = k.detail === 2 ? 2 : k.detail ? 6 : 26;
    for (let i = 0; i < n; i++) {
      const u = u0 + 0.4 + (u1 - u0 - 0.8) * hash(i, u0, 1), v = v0 + 0.4 + (v1 - v0 - 0.8) * hash(i, v0, 2), r = (k.detail ? 0.65 : 0.4) * (0.8 + 0.4 * hash(i, 3));
      k.bush(u, v, y + 0.1 + r * 0.6, r, [0x5f7a45, 0x6f8650, 0x4f6a3c][i % 3], 0.9, Math.max(1, k.detail));
      if (!k.detail) for (let j = 0; j < 5; j++) k.sprig([u + (hash(i, j) - 0.5) * 0.5, y + 0.5 * r + 0.25, v + (hash(j, i) - 0.5) * 0.5], [Math.cos(i + j * 1.3) * 0.7, 0.6, Math.sin(i + j * 1.3) * 0.7], 0.5, 0x718a4c, i * 9 + j);
    }
    if (k.detail === 2) continue;
    const c: UV[] = [[u0 + 0.06, v0 + 0.06], [u1 - 0.06, v0 + 0.06], [u1 - 0.06, v1 - 0.06], [u0 + 0.06, v1 - 0.06]];
    c.forEach((a, i) => { const b = c[(i + 1) % 4], m = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / (k.detail ? 3 : 1.2))); for (const h of k.detail ? [0.6] : [0.28, 0.44, 0.6]) bar(k, [a[0], y + h, a[1]], [b[0], y + h, b[1]], 0.035, 0.035, 0xb9b8b3); for (let j = 0; j < m; j++) { const u = a[0] + ((b[0] - a[0]) * j) / m, v = a[1] + ((b[1] - a[1]) * j) / m; bar(k, [u, y + 0.08, v], [u, y + 0.64, v], 0.05, 0.05, 0xb9b8b3); } });
  }
}

function shelter(k: HallKit, site: Site, [u0, u1, v0, v1]: number[], g: (u: number, v: number) => number): void {
  const y = g(u0, (v0 + v1) / 2), st = C.steel, n = 4, V = (i: number) => v0 + 0.25 + ((v1 - v0 - 0.5) * i) / (n - 1), roof = (u: number) => y + 2.42 + ((u - u0) / (u1 - u0)) * 0.72;
  for (let i = 0; i < n; i++) {
    const v = V(i); bar(k, [u0 + 0.05, roof(u0) - 0.06, v], [u1, roof(u1) - 0.06, v], 0.09, 0.16, st);
    bar(k, [u0 + 0.75, y, v], [u0 + 0.4, roof(u0 + 0.4) - 0.1, v], 0.12, 0.16, st); if (i % 3 === 0) bar(k, [u1 - 0.95, y, v], [u1 - 0.75, roof(u1 - 0.75) - 0.1, v], 0.12, 0.14, st);
  }
  const R: V3[] = [[u0, roof(u0), v0], [u1, roof(u1), v0], [u1, roof(u1), v1], [u0, roof(u0), v1]];
  if (k.detail === 2) { k.upPoly('metal', R, 0xbfc3c1); return; }
  for (let i = 0; i < 5; i++) { const u = u0 + 0.06 + ((u1 - u0 - 0.12) * i) / 4; bar(k, [u, roof(u) + 0.02, v0], [u, roof(u) + 0.02, v1], 0.06, 0.05, 0xc8c9c5); }
  k.box('stone', u0 + 1.1, u0 + 1.5, y + 0.42, y + 0.48, v0 + 1, v1 - 1.4, 0x57595a, ''); for (const v of [v0 + 1.4, v1 - 1.8]) k.box('metal', u0 + 1.2, u0 + 1.4, y, y + 0.42, v - 0.05, v + 0.05, 0x57595a);
  k.box('metal', u0 + 1.0, u0 + 1.06, y + 2.2, y + 2.45, v0 + 0.6, v0 + 1.5, C.dark, '');
  if (k.detail) { k.upPoly('metal', R, 0xbfc3c1); return; }
  site.glass.add(k, R, 0xf2f6f4); site.glass.add(k, R, 0xf2f6f4);
  for (let i = 0; i + 1 < n; i++) site.glass.add(k, [[u0 + 0.66, y + 0.25, V(i) + 0.12], [u0 + 0.66, y + 0.25, V(i + 1) - 0.12], [u0 + 0.36, y + 2.2, V(i + 1) - 0.12], [u0 + 0.36, y + 2.2, V(i) + 0.12]], 0xffffff);
  for (const v of [V(0), V(n - 1)]) site.glass.add(k, [[u0 + 0.7, y + 0.25, v], [u0 + 1.75, y + 0.25, v], [u0 + 1.9, y + 2.2, v], [u0 + 0.4, y + 2.2, v]], 0xffffff);
  const c = new Solids(site.ctx, k); c.box(u0 + 0.35, u0 + 0.8, v0 + 0.2, v1 - 0.2, y - 0.2, y + 2.3, { walkableTop: false }); c.box(u0 + 1.1, u0 + 1.5, v0 + 1, v1 - 1.4, y, y + 0.48); c.box(u0, u1, v0, v1, y + 2.4, y + 2.95);
}

function furniture(k: HallKit, site: Site, g: (u: number, v: number) => number): void {
  // electrical cabinets on their concrete base
  const y = g(-10, 23), [u0, u1, v0, v1] = [-12.1, -8.0, 21.6, 25.9];
  k.box('stone', u0, u1, y - 0.2, y + 0.45, v0, v1, C.concrete); k.box('metal', u0 + 0.1, u1 - 0.1, y + 0.45, y + 3.0, v0 + 0.1, v1 - 0.1, 0xb9bab7);
  k.box('stone', u0 + 0.1, u1 + 0.2, y - 0.2, y + 0.78, v0 - 3.1, v0 - 0.3, 0x9b6a58);
  if (k.detail === 2) return;
  for (const [w, l] of [[southWall(u0 + 0.1, v1 - 0.1), 3.9], [northWall(u1 - 0.1, v0 + 0.1), 3.9], [westWall(u0 + 0.1, v0 + 0.1), 4.1], [eastWall(u1 - 0.1, v1 - 0.1), 4.1]] as const) for (let i = 0; i < 3; i++) { const a = (l * i) / 3 + 0.06, b = (l * (i + 1)) / 3 - 0.06; k.panel('metal', w, a, b, y + 0.6, y + 2.1, 0.012, 0xaeb0ad); k.panel('metal', w, a, b, y + 2.2, y + 2.9, 0.012, 0xa2a4a2); if (!k.detail) k.panel('metal', w, b - 0.15, b - 0.09, y + 1.2, y + 1.45, 0.03, C.bronze); }
  if (k.detail) return;
  const c = new Solids(site.ctx, k);
  c.box(u0, u1, v0, v1, y - 0.2, y + 3); c.box(u0 + 0.1, u1 + 0.2, v0 - 3.1, v0 - 0.3, y - 0.2, y + 0.78);
  for (const [a, b, p, q] of BEDS) { const h = g((a + b) / 2, (p + q) / 2); c.box(a, b, p, q, h - 0.3, h + 0.64, { walkableTop: false }); }
  for (const [u, v] of MASTS) c.post(u, v, 0.13, 0, 7.5);
  // steel globe at the south side of the canopy (OpenStreetMap: 14 feet high), as plain rings
  {
    const [u, v] = F_GLOBE, h = g(u, v), R = 2.05, m = h + 2.2, P = (a: number, b: number): V3 => [u + R * Math.cos(a) * Math.cos(b), m + R * Math.sin(b), v + R * Math.sin(a) * Math.cos(b)], T = Math.PI * 2, n = 16;
    for (let i = 0; i < 6; i++) for (let j = 0; j < n; j++) { const a = (i * Math.PI) / 6; bar(k, P(a, (j * T) / n), P(a, ((j + 1) * T) / n), 0.1, 0.1, 0x7c756c); }
    for (const b of [-0.95, -0.45, 0, 0.45, 0.95]) for (let j = 0; j < n; j++) bar(k, P((j * T) / n, b), P(((j + 1) * T) / n, b), 0.1, 0.1, 0x7c756c);
    k.column('stone', u, v, h, h + 0.3, 0.9, 0.8, C.concrete, 12); c.post(u, v, 1.7, h, m + R);
  }
  // café tables under the sails
  const chair = (u: number, v: number, f: number, col: number) => k.sub(u, v, f, () => { const h = g(0, 0) * 0 + site.ctx.heightAt(...k.W(0, 0)) - k.frame.base; k.box('metal', -0.2, 0.2, h + 0.42, h + 0.46, -0.2, 0.2, col, ''); k.box('metal', -0.2, 0.2, h + 0.5, h + 0.84, 0.17, 0.21, col, ''); for (const a of [-0.17, 0.17]) for (const b of [-0.17, 0.17]) bar(k, [a * 1.15, h, b * 1.15], [a, h + 0.44, b], 0.025, 0.025, col); });
  const hue = [0xc8402f, 0xd9752b, 0x2f7fb5, 0xc23a46];
  for (const [i, [u, v]] of ([[-8.6, -3.4], [-8.4, 4.7], [-8, 8.7], [-12.6, 7.2], [-12.8, 10.2], [-12.2, -2.4]] as UV[]).entries()) {
    const h = g(u, v); k.column('metal', u, v, h, h + 0.72, 0.04, 0.04, C.rail, 6); k.column('metal', u, v, h, h + 0.04, 0.26, 0.2, C.rail, 8); k.lathe('metal', u, h + 0.7, v, [[0.4, 0], [0.4, 0.03], [0, 0.031]], 0xd8d6cf, 12); c.post(u, v, 0.4, h - 0.1, h + 0.74);
    for (let j = 0; j < 3; j++) { const a = i + (j * 2 * Math.PI) / 3; chair(u + Math.cos(a) * 0.72, v + Math.sin(a) * 0.72, (a * 180) / Math.PI - 90, hue[(i + j) % 4]); }
  }
}

/** Place of the steel globe, "Home". */
const F_GLOBE = PLAZA.uv(-908.74, 235.67);

/** Where the survey took umbrellas, masts and the globe for trees. */
export const NOT_TREES = [[-8.5, -3.5], [-4, -1.5], [-8.5, 4.8], [-8, 8.5], [-13, 7], [-13, 10], ...MASTS, [-5.3, -13.2], [-9.8, 23.6]].map(([u, v]) => { const [x, z] = PLAZA.xz(u, v); return { x, z, r: u === 0 ? 1 : 1.5 }; });
