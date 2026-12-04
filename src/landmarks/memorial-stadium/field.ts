/** The field: yard lines and numbers, gold end zones, navy border and panels with the words that stood there in 2024, goalposts. No logos. */
import { HallKit, lettering, Solids, type UV, type V3, type WallRef } from '../halls/kit';
import { AISLES, WALK_W } from './plan';

const F = { turf: 0x3f7f3a, turf2: 0x478a40, apron: 0x3a7a3a, line: 0xf0f0ea, gold: 0xf0b323, navy: 0x1c2f55, post: 0xf0cf3a };
const HL = 54.864, HW = 24.384, GOAL = 45.72, YARD = 0.9144;

/** Figures as strokes in a box 1 high and 0.6 wide, like the capitals of halls/kit.ts. */
const DIGITS: Record<string, number[][]> = {
  0: [[0.14, 0, 0.46, 0, 0.6, 0.16, 0.6, 0.84, 0.46, 1, 0.14, 1, 0, 0.84, 0, 0.16, 0.14, 0]],
  1: [[0.1, 0.8, 0.32, 1, 0.32, 0], [0.1, 0, 0.54, 0]],
  2: [[0, 0.8, 0.14, 1, 0.46, 1, 0.6, 0.84, 0.6, 0.6, 0, 0, 0.6, 0]],
  3: [[0, 0.86, 0.14, 1, 0.46, 1, 0.6, 0.84, 0.6, 0.66, 0.44, 0.53, 0.2, 0.53], [0.44, 0.53, 0.6, 0.38, 0.6, 0.16, 0.46, 0, 0.14, 0, 0, 0.14]],
  4: [[0.44, 0, 0.44, 1, 0, 0.3, 0.6, 0.3]],
  5: [[0.56, 1, 0.04, 1, 0.04, 0.56, 0.42, 0.6, 0.6, 0.44, 0.6, 0.16, 0.46, 0, 0.14, 0, 0, 0.14]],
};

export function drawField(k: HallKit, walls: UV[]): void {
  const far = k.detail === 2, flat = (u0: number, u1: number, v0: number, v1: number, y: number, c: number) => k.upPoly('stone', [[u0, y, v0], [u0, y, v1], [u1, y, v1], [u1, y, v0]], c);
  const LW = far ? 0.45 : k.detail ? 0.32 : 0.2;
  // Bands that meet without overlapping: end zone, goal line, five yards at a time, goal line, end zone.
  flat(-HL, -GOAL - LW / 2, -HW, HW, 0, F.gold); flat(GOAL + LW / 2, HL, -HW, HW, 0, F.gold);
  for (let i = 0; i <= 20; i++) {
    const u = -GOAL + i * 5 * YARD;
    flat(u - LW / 2, u + LW / 2, -HW, HW, 0, F.line);
    if (i < 20) flat(u + LW / 2, u + 5 * YARD - LW / 2, -HW, HW, 0, i % 2 ? F.turf2 : F.turf);
  }
  // White edge, navy border; beside the middle of the field a white strip and a navy panel (aerial photograph of August 2024).
  const ring = (a: number, b: number, w: number, d: number, c: number) => { flat(-a - w, a + w, b, b + d, 0, c); flat(-a - w, a + w, -b - d, -b, 0, c); flat(a, a + w, -b, b, 0, c); flat(-a - w, -a, -b, b, 0, c); };
  ring(HL, HW, 1, 1, F.line); ring(HL + 1, HW + 1, 3.4, 2.2, F.navy);
  for (const s of [-1, 1]) {
    const lo = (a: number, b: number) => (s > 0 ? [a, b] : [-b, -a]);
    const [a0, a1] = lo(HW + 1, HW + 2.1), [b0, b1] = lo(HW + 2.1, HW + 6.8);
    flat(-23, 23, a0, a1, 0.02, F.line); flat(-23, 23, b0, b1, 0.02, F.navy);
  }
  // The rest of the turf, out to the wall: a fan from the edge of the border.
  const E = HL + 4.4, D = HW + 3.2, edge = (p: UV): UV => { const t = Math.min(E / Math.abs(p[0] || 1e-6), D / Math.abs(p[1] || 1e-6)); return [p[0] * t, p[1] * t]; };
  const out = [...walls, ...[[E, D], [-E, D], [-E, -D], [E, -D]].map(([u, v]): UV => hit(walls, [u, v]))].sort((a, b) => Math.atan2(a[1], a[0]) - Math.atan2(b[1], b[0]));
  out.forEach((p, i) => { const q = out[(i + 1) % out.length], a = edge(p), b = edge(q); k.upPoly('stone', [[a[0], 0, a[1]], [b[0], 0, b[1]], [q[0], 0, q[1]], [p[0], 0, p[1]]], F.apron); });
  if (far) return;
  // Words and figures lie on the ground: the kit's strokes, laid down with their feet at `o` and running along `a`.
  const lay = (o: UV, a: UV, text: string, h: number, color: number, weight: number) => {
    const m = ([s, y]: V3): V3 => [o[0] + a[0] * s + a[1] * y, 0.045, o[1] + a[1] * s - a[0] * y];
    const pen = { detail: 0, quad: (_m: string, ...p: unknown[]) => k.quad('stone', ...(p.slice(0, 4) as V3[]).map(m) as [V3, V3, V3, V3], color) } as unknown as HallKit;
    const w: WallRef = { p0: [0, 0], dir: [1, 0] };
    if (!DIGITS[text[0]]) { lettering(pen, w, 0, 0, text, h, color, 0, weight, 22); return; }
    const t = (h * weight) / 2;
    for (const st of DIGITS[text[0]]) for (let i = 0; i + 3 < st.length; i += 2) {
      const [x0, y0, x1, y1] = [(st[i] - 0.3) * h, st[i + 1] * h, (st[i + 2] - 0.3) * h, st[i + 3] * h], L = Math.hypot(x1 - x0, y1 - y0), ax = ((x1 - x0) / L) * t, ay = ((y1 - y0) / L) * t;
      k.quad('stone', m([x0 - ax + ay, y0 - ay - ax, 0]), m([x1 + ax + ay, y1 + ay - ax, 0]), m([x1 + ax - ay, y1 + ay + ax, 0]), m([x0 - ax - ay, y0 - ay + ax, 0]), color);
    }
  };
  lay([-GOAL - 2.57, 0], [0, -1], 'CALIFORNIA', 4, F.navy, 0.19); lay([GOAL + 2.57, 0], [0, 1], 'CALIFORNIA', 4, F.navy, 0.19);
  lay([0, HW + 5.4], [1, 0], 'THIS IS BEAR TERRITORY', 1.9, F.gold, 0.16); lay([0, -HW - 3.5], [1, 0], 'THE UNIVERSITY OF CALIFORNIA', 1.7, F.gold, 0.16);
  if (k.detail) return;
  // Figures two yards high, their tops nine yards from the side line (NCAA rule 1), readable from the nearer side.
  for (let n = -4; n <= 4; n++) for (const s of [-1, 1]) {
    const u = n * 10 * YARD, t = String(50 - Math.abs(n) * 10), v = s * (HW - 7 * YARD);
    lay([u - s * 1.05, v], [s, 0], t[0], 2 * YARD, F.line, 0.2); lay([u + s * 1.05, v], [s, 0], t[1], 2 * YARD, F.line, 0.2);
  }
  // Hash marks every yard, 60 feet in from each side line.
  for (let y = -49; y <= 49; y++) if (y % 5) for (const s of [-1, 1]) flat(y * YARD - 0.05, y * YARD + 0.05, s * 6.1 - 0.3, s * 6.1 + 0.3, 0.04, F.line);
}

const hit = (ring: UV[], p: UV): UV => {
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length], d = p[0] * (b[1] - a[1]) - p[1] * (b[0] - a[0]), t = (a[0] * (b[1] - a[1]) - a[1] * (b[0] - a[0])) / d, s = (a[0] * p[1] - a[1] * p[0]) / d;
    if (t > 0 && s >= 0 && s <= 1) return [p[0] * t, p[1] * t];
  }
  return p;
};

/** Where the turf ends, just under the field wall, clockwise seen from above. */
export const wallLine = (): UV[] => AISLES.map(({ i, o }) => { const L = Math.hypot(o[0] - i[0], o[1] - i[1]); return [i[0] - ((o[0] - i[0]) / L) * (WALK_W - 0.12), i[1] - ((o[1] - i[1]) / L) * (WALK_W - 0.12)]; });

/** Posts on one foot behind the end line: crossbar 10 feet up, uprights 18 feet 6 inches apart (NCAA), tops 12.3 m up in the lidar. */
export function goalposts(k: HallKit, solids: Solids | null): void {
  for (const s of [-1, 1]) {
    const u = s * HL, f = s * (HL + 2);
    k.column('metal', f, 0, 0, 3, 0.13, 0.13, F.post, 8);
    k.box('metal', Math.min(u, f), Math.max(u, f), 2.9, 3.1, -0.1, 0.1, F.post, '');
    k.box('metal', u - 0.08, u + 0.08, 2.97, 3.13, -2.82, 2.82, F.post, '');
    for (const v of [-2.82, 2.82]) k.column('metal', u, v, 3.05, 12.3, 0.06, 0.06, F.post, 5);
    solids?.post(f, 0, 0.2, 0, 3.1);
  }
}
