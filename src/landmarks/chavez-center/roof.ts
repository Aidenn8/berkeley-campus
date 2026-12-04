/**
 * The folded roof of the Chavez Center: twelve strips of square shells 7.3 m across, each shell standing on one column
 * and folded down to it, neighbouring strips shifted by half a shell. Sizes and heights from the 2021 lidar surface.
 */
import type { Model, P3, Solids } from '../south/model';

export const PITCH = 7.35;
const LOW = 87.68, EDGE = 88.14, RIDGE = 88.98, THICK = 0.26;

export interface Strip { c: number; a: number; b: number; v0: number; n: number }
const raw: [number, number, number][] = [[-141.5, -59.2, 5], [-134.3, -55.5, 5], [-127, -51.9, 5], [-119.6, -55.5, 4], [-112.3, -51.9, 4], [-105, -55.5, 4], [-97.6, -51.9, 4], [-90.2, -55.5, 4], [-82.9, -44.5, 3], [-75.6, -48.2, 3], [-68.2, -44.5, 2], [-61, -48.2, 3]];
/** Strips from west to east: middle, west and east edge, north end, number of shells. */
export const STRIPS: Strip[] = raw.map(([c, v0, n], i) => ({ c, v0, n, a: i ? (raw[i - 1][0] + c) / 2 : c - 3.65, b: i < raw.length - 1 ? (raw[i + 1][0] + c) / 2 : c + 3.7 }));
export const end = (s: Strip): number => s.v0 + s.n * PITCH;

/** Top of the roof of one strip at a plan point. */
export function roofTop(s: Strip, u: number, v: number): number {
  const half = u < s.c ? s.c - s.a : s.b - s.c, valley = LOW + ((EDGE - LOW) * Math.min(1, Math.abs(u - s.c) / half));
  const t = (v - s.v0) / PITCH, w = Math.abs(t - Math.floor(t) - 0.5) * 2;
  return valley + (RIDGE - valley) * (t <= 0 || t >= s.n ? 1 : w);
}
export const roofUnder = (s: Strip, u: number, v: number): number => roofTop(s, u, v) - THICK;

const CLAY = [0x9b7064, 0xa0776a, 0x956a5f], WHITE = 0xeceae4, EDGE_WHITE = 0xf3f1ec, GAP = 0x37332f;

export function buildRoof(k: Model, f: Model, sol: Solids): void {
  STRIPS.forEach((s, i) => {
    const H = PITCH / 2, P = (u: number, v: number, d = 0): P3 => [u, roofTop(s, u, v) + d, v];
    for (let j = 0; j < s.n * 2; j++) {
      const v0 = s.v0 + j * H, v1 = v0 + H;
      for (const [a, b] of [[s.a, s.c], [s.c, s.b]]) {
        k.quad('paint', P(a, v1), P(b, v1), P(b, v0), P(a, v0), CLAY[(i + j) % 3]);
        k.quad('paint', P(a, v0, -THICK), P(b, v0, -THICK), P(b, v1, -THICK), P(a, v1, -THICK), WHITE);
      }
      // seams of the roofing, running down to the valleys
      for (const u of [s.a + 0.04, s.c]) f.quad('paint', P(u - 0.05, v1, 0.02), P(u + 0.05, v1, 0.02), P(u + 0.05, v0, 0.02), P(u - 0.05, v0, 0.02), 0xae8578);
      // edges: open ones get the white fascia, ones beside another strip a dark glazed gap
      for (const side of [-1, 1]) {
        const nb = STRIPS[i + side], u = side < 0 ? s.a : s.b, m = (v0 + v1) / 2, open = !nb || m < nb.v0 || m > end(nb);
        const q = open ? [P(u, v0, -THICK - 0.04), P(u, v1, -THICK - 0.04), P(u, v1, 0.05), P(u, v0, 0.05)] : side > 0 ? [P(u, v0, -0.5), P(u, v1, -0.5), P(u, v1), P(u, v0)] : null;
        if (!q) continue;
        const t = open ? EDGE_WHITE : GAP;
        if (open && side > 0) k.quad('paint', q[1], q[0], q[3], q[2], t); else if (open) k.quad('paint', q[0], q[1], q[2], q[3], t); else k.sheet('paint', q[0], q[1], q[2], q[3], t);
      }
    }
    for (const [v, n] of [[s.v0, -1], [end(s), 1]]) { // ridge ends
      const a = P(s.a, v, -THICK - 0.04), b = P(s.b, v, -THICK - 0.04), c = P(s.b, v, 0.05), d = P(s.a, v, 0.05);
      if (n > 0) k.quad('paint', a, b, c, d, EDGE_WHITE); else k.quad('paint', b, a, d, c, EDGE_WHITE);
    }
    sol.field((u, v) => roofTop(s, u, v), s.a, s.b, s.v0, end(s), 2, s.n * 2, `chavez-roof-${i}`);
  });
}
