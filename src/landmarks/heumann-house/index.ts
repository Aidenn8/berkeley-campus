/**
 * Judith E. Heumann House on People's Park as it stands in late 2026: outside finished, inside still at work, opening in 2027.
 * Twelve floors along Haste Street in pale boards with strips of windows, deep glass slots with red shades between the groups
 * of rooms, a grey concrete frame in front; a glass lift tower with a deck of solar panels; a six-floor wing in red boards
 * towards Dwight Way that stands on pillars over an open passage, with glass ends and a long roof of solar panels.
 *
 * Evidence
 * - Plan, bays and room layout: drawings for the Regents (2021, attachment 4: level 1, typical upper plan, elevations), laid on
 *   the outline in pipeline/changes.json.
 * - Heights of the frame, floors (3.2 m), parapets, windows, fins, tower and panels: Berkeleyside's photo from Dwight and
 *   Bowditch (September 2026), camera solved on 31 points of the plan (4.3 px of 2560).
 * - West side, passage and roofs: the air photos in Berkeleyside's story of 16 October 2026, the first solved on 15 points.
 * Approximate: the ground floor behind the container wall, roof machines, the Haste Street side below the trees.
 */
import type { Landmark, LandmarkCtx } from '../types';
import { Frame, HallKit, Solids, buildLevels, hash, wallAB, type V3, type WallRef } from '../halls/kit';
import { patterned } from '../north/pattern';
import { rect } from '../north/parts';
import { along, shift, tube } from '../newer/parts';

const BASE = 80.2, F = new Frame(80.63, 667.51, (-9.606 * Math.PI) / 180, BASE), LOW = -4.2;
/** North wing: half length, half width, frame levels from the roof down, floor, parapet. South wing: edges, levels, floor, parapet. */
const A = 50.25, B = 9.5, NB = [39.4, 36.2, 26.6, 17, 7.4], NF = 3.2, NP = 41.2;
const SU0 = -0.1, SU1 = 19, SV0 = 14.1, SV1 = 69.5, SB = [27.15, 17.45, 7.75], SF = 9.7 / 3, SP = 28.5;
/** Lift tower on the plan, its top. */
const TU0 = 3.4, TU1 = 13.3, TV0 = -10.2, TV1 = 9.7, TT = 45.4;
const PALE = 0xc8c6c4, RED = 0x8b4236, FRAME = 0x878581, INFILL = 0x4c565b, CAP = 0x5d6c73, SHADE = 0x8e2f27, FIN = 0xc2bfc3, MULL = 0x2b3136, WHITE = 0xc9cbca, CONC = 0x9c9890, ROOF = 0xb3b4b1, PV = 0x7f868c;

/** Boards 20 cm high in changing tones, a joint at every floor and between the panels. */
const BOARDS = `
  float south = step(12.0, pl.y), fh = mix(3.2, 3.2333, south), fy = py - mix(1.0, 1.283, south);
  float b = py / 0.2, h1 = fract(sin(dot(vec2(floor(b), floor(ps / 1.62)), vec2(12.9898, 78.233))) * 43758.5453);
  float tone = mix(1.0, 0.86 + 0.26 * h1, clamp(1.25 - px / 0.35, 0.0, 1.0));
  tone *= 1.0 - 0.2 * step(fract(b), 0.12) * clamp(1.0 - px / 0.12, 0.0, 1.0);
  float seam = abs(fract(fy / fh + 0.5) - 0.5) * fh;
  tone *= 1.0 - 0.62 * clamp(1.2 - px / 0.3, 0.0, 1.0) * (1.0 - smoothstep(0.03, 0.04 + px, seam));
  diffuseColor.rgb *= tone;`;

type Kind = 'bay' | 'slot' | 'glass';
interface Item { a: number; b: number; kind: Kind; win?: number[] }
interface Side { w: WallRef; len: number; items: Item[]; mid: number[]; beams: number[]; floor: number; cap: number; red?: boolean; /** Side of the window the fin stands on. */ fin?: 1 | -1 }
const flip = (it: Item[], len: number): Item[] => it.map((i) => ({ ...i, a: len - i.b, b: len - i.a, win: i.win?.map((c) => len - c) })).reverse();

const bay = (a: number, b: number, ...win: number[]): Item => ({ a, b, kind: 'bay', win }), slot = (a: number, b: number): Item => ({ a, b, kind: 'slot' }), glass = (a: number, b: number): Item => ({ a, b, kind: 'glass' });
/** South front of the north wing from the west, metres from the corner; the tower stands between the two parts. */
const N_WEST = [glass(0, 4.6), bay(4.6, 11.5, 6.3, 9.5), slot(11.5, 14.2), bay(14.2, 28.2, 16.1, 19.3, 22.9, 26.1), slot(28.2, 30.9), bay(30.9, 44.9, 32.7, 36, 39.5, 42.8), slot(44.9, 47.5), bay(47.5, 53.65, 49.3, 52.5)];
const N_EAST = [bay(65.4, 73, 67.5, 70.8), slot(73, 75.7), bay(75.7, 89.6, 77.6, 80.8, 84.6, 87.9), slot(89.6, 92.3), bay(92.3, 2 * A, 94.45, 97.65)];
const N_MID = [21.2, 37.9, 82.65];
/** East side of the south wing from Dwight Way. */
const S_EAST = [glass(0, 4.3), bay(4.3, 10.9, 6.1, 9.25), slot(10.9, 13.9), bay(13.9, 27.5, 15.75, 19, 22.4, 25.6), slot(27.5, 30.3), bay(30.3, 43.9, 32.15, 35.4, 38.8, 42), slot(43.9, 47.3), bay(47.3, SV1 - SV0, 49.2, 52.4)];
const S_MID = [20.7, 37.1];

const SLEN = SV1 - SV0, sN = wallAB([-A, B], [A, B]).w, nN = wallAB([A, -B], [-A, -B]).w;
const SIDES: Side[] = [
  { w: sN, len: 2 * A, items: [...N_WEST, ...N_EAST], mid: N_MID, beams: NB, floor: NF, cap: NP },
  { w: nN, len: 2 * A, items: flip([...N_WEST, ...N_EAST], 2 * A), mid: N_MID.map((m) => 2 * A - m), beams: NB, floor: NF, cap: NP },
  { w: wallAB([SU1, SV1], [SU1, SV0]).w, len: SLEN, items: S_EAST, mid: S_MID, beams: SB, floor: SF, cap: SP, red: true, fin: -1 },
  { w: wallAB([SU0, SV0], [SU0, SV1]).w, len: SLEN, items: flip(S_EAST, SLEN), mid: S_MID.map((m) => SLEN - m), beams: SB, floor: SF, cap: SP, red: true, fin: 1 },
];

/** A pane; the house is not lived in yet, so few rooms have a light on at night. */
function pane(k: HallKit, w: WallRef, s0: number, s1: number, y0: number, y1: number, out: number, color = 0xffffff): void {
  const [x, z] = along(w, (s0 + s1) / 2); k.panel(hash(Math.round(x * 2), Math.round(y0), Math.round(z * 2)) < 0.2 ? 'glass' : 'glassDark', w, s0, s1, y0, y1, out, color);
}

/** Glass wall from floor to floor: dark bars, a band at each floor. */
function curtain(k: HallKit, w: WallRef, a: number, b: number, y0: number, y1: number, fl: number, out: number, bar = 0.92, fin = 0.12, color = MULL): void {
  const n = Math.max(1, Math.round((b - a) / bar)), d = (b - a) / n;
  for (let y = y1, i = 0; y > y0 + 0.4; y -= fl, i++) {
    const lo = Math.max(y0, y - fl);
    if (k.detail === 2) { if (!i) k.panel('glassDark', w, a, b, y0, y1, out, 0xffffff); break; }
    if (k.detail) pane(k, w, a, b, lo, y, out); else for (let j = 0; j < n; j += 2) pane(k, w, a + j * d, Math.min(b, a + (j + 2) * d), lo, y, out);
    k.panel('stone', w, a, b, y - 0.42, y - (i ? 0 : 0.1), out + 0.02, MULL);
  }
  if (!k.detail) for (let j = 0; j <= n; j++) k.wbox('stone', w, a + j * d - 0.035, a + j * d + 0.035, y0, y1, out, out + fin, color, 'bkt');
}

function side(k: HallKit, o: Side): void {
  const { w, items, beams, floor: fl, red } = o, near = k.detail === 0, far = k.detail === 2, top = beams[0], bot = beams[beams.length - 1], skin = red ? RED : PALE, ww = red ? 0.66 : 1.06, G = far ? 0.12 : 0.025;
  for (const it of items) {
    const { a, b } = it;
    if (it.kind === 'bay') {
      k.panel('stucco', w, a, b, bot, top, 0, skin);
      for (const c of it.win!) {
        k.panel('stone', w, c - ww / 2, c + ww / 2, bot, top, G, far ? 0x39434a : INFILL);
        if (red && !far) { const s = c + o.fin! * (ww / 2 + 0.08); if (near) k.wbox('stone', w, s - 0.04, s + 0.04, bot, top, 0, 0.5, FIN, 'bk'); else k.wbox('stone', w, s - 0.04, s + 0.04, bot, top, 0, 0.5, FIN, 'bkte'); }
        if (far) continue;
        for (let y = top; y > bot + 1; y -= fl) {
          const y0 = red ? y - 2.95 : y - 2.9, y1 = red ? y - 0.56 : y - 1.2;
          pane(k, w, c - ww / 2 + 0.07, c + ww / 2 - 0.07, y0, y1, G + 0.02);
          if (!near) continue;
          k.panel('stone', w, c - ww / 2 + 0.07, c + ww / 2 - 0.07, y0 + (red ? 0.62 : 0.36), y0 + (red ? 0.67 : 0.41), G + 0.03, MULL);
          if (!red) { k.wbox('stone', w, c - 0.72, c + 0.6, y - 1.1, y - 1.03, 0, 0.45, MULL, 'k'); k.panel('stone', w, c - ww / 2, c + ww / 2, y - 0.5, y - 0.45, G + 0.01, MULL); }
        }
      }
    } else if (it.kind === 'slot') {
      const d = 0.9; if (far) { k.panel('stone', w, a, b, bot, top, 0.1, red ? 0x2c3439 : 0x4a3b3b); continue; }
      curtain(k, shift(w, 0, -d), a, b, bot, top, fl, 0, (b - a) / 3, 0.06);
      for (let y = top; y > bot + 1; y -= fl) if (!red) { if (near) k.wbox('stone', w, a, b, y - 1.2, y - 1.1, -d, -0.3, SHADE, 'ke'); else k.panel('stone', w, a, b, y - 1.28, y - 1.05, -d + 0.05, SHADE); }
      if (red) k.wbox('stone', w, (a + b) / 2 - 0.05, (a + b) / 2 + 0.05, bot, top, -0.4, 0.12, FIN, near ? 'bk' : 'bkte');
    } else curtain(k, w, a, b, bot, top, fl, 0);
    if (it.kind !== 'slot') { // parapet of dark panels over the rooms, open over the slots
      const c = it.kind === 'glass' ? 0x4d6678 : CAP; if (far) { k.panel('stone', w, a, b, top, o.cap, 0.1, c); k.panel('stone', backOf(w, o.len), o.len - b, o.len - a, top - 0.3, o.cap, 0.1, c); continue; }
      k.wbox('stone', w, a, b, top, o.cap, -0.35, -0.06, c, 'be'); if (near) for (let s = a + 1.06; s < b - 0.5; s += 1.06) k.panel('stone', w, s - 0.02, s + 0.02, top, o.cap, -0.05, c, 0.55);
    }
  }
  // frame: beams at four floors, posts at the slots and between the rooms
  for (const y of beams) if (far) k.panel('stone', w, 0, o.len, y - 0.36, y, 0.3, FRAME); else k.wbox('stone', w, 0, o.len, y - 0.36, y, -0.05, 0.24, FRAME, 'ke');
  if (far) return;
  for (const it of items) for (const [s, e] of [[it.a, 1], [it.b, -1]] as const) {
    if (it.kind === 'glass' && s < 0.1) continue; if (it.kind === 'glass' && s > o.len - 0.1) continue;
    const inner = it.kind === 'slot'; if (!inner && items.some((q) => q.kind === 'slot' && (q.a === s || q.b === s))) continue;
    const c = inner ? s - e * 0.02 : s; k.wbox('stone', w, c - 0.19, c + 0.19, bot, o.cap - (inner ? 0 : 0.0), inner ? -0.9 : -0.05, 0.28, FRAME, 'bk');
  }
  for (const s of o.mid) k.wbox('stone', w, s - 0.17, s + 0.17, bot, o.cap, -0.05, 0.28, FRAME, 'bk');
}
/** The same wall seen from inside the roof. */
const backOf = (w: WallRef, len: number): WallRef => ({ p0: [w.p0[0] + w.dir[0] * len, w.p0[1] + w.dir[1] * len], dir: [-w.dir[0], -w.dir[1]] });

/** Short ends of both wings. */
function ends(k: HallKit): void {
  const near = k.detail === 0, far = k.detail === 2, O = far ? 0.12 : 0, t = NB[0], l = NB[4], beams = (w: WallRef, a: number, b: number, ys: number[], out = 0.24): void => { for (const y of ys) if (far) k.panel('stone', w, a, b, y - 0.36, y, out + 0.06, FRAME); else k.wbox('stone', w, a, b, y - 0.36, y, -0.05, out, FRAME, 'k'); };
  const post = (w: WallRef, s: number, y0: number, y1: number, out = 0.28): void => { if (!far) k.wbox('stone', w, s - 0.18, s + 0.18, y0, y1, -0.05, out, FRAME, 'bk'); };
  // east end on Bowditch Street: corner window, pale boards, slot, then a bay of red boards that stands out under two glass floors
  const e = wallAB([A, B], [A, -B]).w; k.panel('stucco', e, 1.6, 8.3, l, t, 0, PALE); k.panel('stucco', e, 0, 1.6, l, t, 0, INFILL);
  for (let y = t; y > l + 1 && !far; y -= NF) { pane(k, e, 0.08, 1.5, y - 2.95, y - 0.5, 0.03); pane(k, sN, 2 * A - 0.85, 2 * A - 0.06, y - 2.95, y - 0.5, 0.03); k.panel('stone', e, 4.6, 5.1, y - 3.0, y, 0.02, INFILL); pane(k, e, 4.65, 5.05, y - 2.9, y - 0.7, 0.04); }
  curtain(k, shift(e, 0, far ? 0.05 : -0.8), 8.3, 10.8, l, t, NF, 0, 0.9); curtain(k, e, 10.8, 2 * B, 33, t, NF, O); beams(e, 0, 2 * B, NB); for (const s of [8.3, 10.8]) post(e, s, l, NP);
  const p = shift(e, 0, 0.95), x = wallAB(along(e, 10.8, 0), along(e, 10.8, 0.95)).w, y2 = wallAB(along(e, 2 * B, 0.95), along(e, 2 * B, 0)).w;
  k.panel('stucco', p, 10.8, 2 * B, l, 33, 0, RED); k.panel('stone', x, 0, 0.95, l, 33, 0, MULL); k.panel('stone', y2, 0, 0.95, l, 33, 0, MULL);
  const cap = [along(e, 10.8), along(e, 10.8, 0.95), along(e, 2 * B, 0.95), along(e, 2 * B)]; k.hpoly('stone', cap, [], 33, CAP); k.hpoly('stone', cap, [], l, WHITE, true); beams(p, 10.8, 2 * B, [33, 26.6, 17, 7.76], 0.1);
  if (!far) for (let s = 11.6; s < 2 * B; s += 1.5) k.wbox('stone', p, s - 0.04, s + 0.04, l, 33, 0, 0.4, FIN, near ? 'bk' : 'bkte');
  // west end: red boards in two fields under a glass floor
  const w = wallAB([-A, -B], [-A, B]).w; k.panel('stucco', w, 0, 2 * B, l, NB[1], 0, RED); curtain(k, w, 0, 2 * B, NB[1], t, NF, O); beams(w, 0, 2 * B, NB);
  if (far) k.panel('stone', w, 8.9, 10.2, l, t, 0.2, 0x3f4649); else { k.wbox('stone', w, 8.9, 10.2, l, NP, -0.05, 0.3, 0x50585c, 'bk'); for (const s of [0.1, 8.8, 10.3, 2 * B - 0.1]) post(w, s, l, NP, 0.4); }
  if (near) for (let s = 1.1; s < 2 * B; s += 1.1) if (s < 8.6 || s > 10.5) k.panel('stone', w, s - 0.02, s + 0.02, l, NB[1], 0.015, 0x4a1e19);
  for (const q of [e, w]) { if (far) { k.panel('stone', q, 0, 2 * B, t, NP, 0.1, CAP); k.panel('stone', backOf(q, 2 * B), 0, 2 * B, t - 0.3, NP, 0.1, CAP); } else k.wbox('stone', q, 0, 2 * B, t, NP, -0.35, -0.06, CAP, 'b'); }
  // south end of the red wing on Dwight Way: glass, a dark slot, glass with deep fins
  const s = wallAB([SU0, SV1], [SU1, SV1]).w, sl = SU1 - SU0; curtain(k, s, 0, 8.8, SB[2], SB[0], SF, O); curtain(k, s, 10.6, sl, SB[2], SB[0], SF, O, 0.85, 0.38, 0x6f8490);
  if (far) k.panel('stone', s, 8.8, 10.6, SB[2], SB[0], 0.1, 0x2c3439); else { curtain(k, shift(s, 0, -0.9), 8.8, 10.6, SB[2], SB[0], SF, 0, 0.9); for (const q of [8.8, 10.6]) k.wbox('stone', s, q - 0.18, q + 0.18, SB[2], SP, -0.9, 0.3, FRAME, 'bk'); for (const q of [0.12, sl - 0.12]) post(s, q, SB[2], SB[0]); }
  beams(s, 0, sl, SB); if (far) { k.panel('stone', s, 0, sl, SB[0], SP, 0.1, 0x4d6678); k.panel('stone', backOf(s, sl), 0, sl, SB[0] - 0.3, SP, 0.1, CAP); } else k.wbox('stone', s, 0, sl, SB[0], SP, -0.35, -0.06, 0x4d6678, 'b');
  const n = wallAB([SU1, SV0], [SU0, SV0]).w; k.panel('stucco', n, 0, sl, SB[2], SB[0], 0, RED); if (!far) k.wbox('stone', n, 0, sl, SB[0], SP, -0.35, -0.06, CAP, 'b');
}

/** Deck of solar panels on a white steel frame: rows across, tipped to the south. */
function solar(k: HallKit, u0: number, u1: number, v0: number, v1: number, foot: number, top: number, pitch: number): void {
  const far = k.detail === 2, n = Math.round((v1 - v0) / pitch), d = (v1 - v0) / n, w = d * 0.74, both = (p: V3[], a: number, b: number): void => { k.upPoly('stone', p, a); if (!far) k.poly('stone', p.map((q): V3 => [q[0], q[1] - 0.06, q[2]]), b); };
  for (let i = 0; i < n; i++) { const v = v0 + i * d; both([[u0, top + 0.08, v], [u1, top + 0.08, v], [u1, top - 0.1, v + w], [u0, top - 0.1, v + w]], PV, 0x3d444b); if (!k.detail) { k.quad('stone', [u0, top - 0.16, v + w], [u1, top - 0.16, v + w], [u1, top - 0.1, v + w], [u0, top - 0.1, v + w], 0xa9afb3); for (let u = u0 + 1.1; u < u1 - 0.4; u += 1.1) k.upPoly('stone', [[u, top + 0.09, v], [u + 0.04, top + 0.09, v], [u + 0.04, top - 0.09, v + w], [u, top - 0.09, v + w]], 0x9aa2a8); } }
  if (far) return;
  for (const u of [u0 + 0.3, (u0 + u1) / 2, u1 - 0.3]) k.box('stone', u - 0.11, u + 0.11, top - 0.6, top - 0.28, v0 - 0.2, v1 + 0.2, WHITE);
  const m = Math.max(2, Math.round((v1 - v0) / 6.9)); for (let i = 0; i <= m; i++) { const v = v0 + ((v1 - v0) * i) / m; k.box('stone', u0, u1, top - 0.85, top - 0.6, v - 0.1, v + 0.1, WHITE, ''); for (const u of [u0 + 0.3, u1 - 0.3]) k.box('stone', u - 0.1, u + 0.1, foot, top - 0.6, v - 0.1, v + 0.1, WHITE, 'b'); }
}

function core(k: HallKit): void {
  const near = k.detail === 0, far = k.detail === 2, c = rect(TU0, TU1, TV0, TV1).reverse(), faces = c.map((p, i) => wallAB(p, c[(i + 1) % 4]));
  for (const { w, len } of faces) { const ns = Math.abs(w.dir[0]) > 0.5; curtain(k, w, 0, len, ns ? 0.2 : NB[0] - 0.4, TT, NF, 0, 1.65); if (near) k.wbox('stone', w, 0, len, TT - 0.12, TT, -0.1, 0.14, 0x68767d, 'b'); }
  k.hpoly('stone', rect(TU0, TU1, TV0, TV1), [], TT - 0.6, ROOF);
  // glass next to the tower, set back between it and the rooms
  for (const [w, a, b] of [[sN, A + TU1, 65.4], [nN, 2 * A - 65.4, A - TU1]] as const) { curtain(k, shift(w, 0, far ? 0.02 : -0.9), a, b, 0.2, NB[0], NF, 0, 0.9); if (!far) k.wbox('stone', w, Math.abs(b - 65.4) < 0.1 ? b - 0.2 : a - 0.18, Math.abs(b - 65.4) < 0.1 ? b + 0.18 : a + 0.2, LOW, NP, -0.9, 0.28, FRAME, 'bk'); }
  for (const [w, s] of [[sN, 53.65], [nN, 2 * A - 53.65]] as const) if (!far) k.wbox('stone', w, s - 0.2, s + 0.15, LOW, NP, -0.9, 0.28, FRAME, 'bk');
  if (near) for (const y of [36.2, 26.6, 17, 7.4]) k.wbox('stone', nN, A - TU1 - 0.1, A - TU0 + 0.1, y - 0.25, y, 0.6, 1.0, 0x7f8c92);
  // machines and the solar deck on top
  k.box('stone', 5.4, 12.3, TT - 0.6, TT + 2.7, -6.2, 3.8, 0x6f777b, 'b'); solar(k, 4.8, TU1, -8.4, TV1, TT - 0.6, TT + 3.7, 1.6);
  // passage between the wings
  const link = rect(5.8, 13.9, TV1, SV0).reverse().map((p, i, r) => wallAB(p, r[(i + 1) % 4])); for (const i of [1, 3]) curtain(k, link[i].w, 0, link[i].len, 0.2, SB[0], SF, 0, 1.1); k.hpoly('stone', rect(5.8, 13.9, TV1, SV0), [], SB[0], ROOF);
}

/** Two glass floors under the north wing, the lower one set back behind the posts, on a concrete plinth. */
function base(k: HallKit): void {
  const near = k.detail === 0, far = k.detail === 2, L = NB[4], M = 4.1, I = 1.25, E = 45.3;
  for (const o of SIDES.slice(0, 2)) {
    const south = o.w === sN, gaps: [number, number][] = south ? [[0, 53.65], [65.4, 2 * A]] : [[0, 2 * A - 65.4], [2 * A - 53.65, 2 * A]];
    for (const [a, b] of gaps) {
      k.panel('stone', o.w, a, b, M, L - 0.36, far ? 0 : -0.1, 0x55605c); k.panel('stone', o.w, a, b, M - 0.35, M, 0, 0x6c706c);
      const lo = south ? Math.max(a, 0) : Math.max(a, A - E), hi = south ? Math.min(b, A + E) : b, g = shift(o.w, 0, far ? -0.1 : -I);
      if (far) { k.panel('glassDark', g, lo, hi, 0.2, M, 0, 0xffffff); k.panel('stone', g, lo, hi, LOW, 0.2, 0, CONC); continue; }
      curtain(k, g, lo, hi, 0.2, M, M, 0, 1.4, 0.08); k.wbox('stone', g, lo, hi, LOW, 0.2, -0.1, 0.12, CONC, 'b');
      for (const it of o.items) if (it.a >= a - 0.1 && it.b <= b + 0.1) { const n = Math.max(1, Math.round((it.b - it.a) / 1.7)), d = (it.b - it.a) / n; for (let i = 0; i < n; i++) if (it.kind !== 'bay' || i % 2 || n < 3) pane(k, o.w, it.a + i * d + 0.1, it.a + (i + 1) * d - 0.1, M + 0.35, L - 0.6, -0.07); }
    }
    if (!far) for (const s of [...new Set(o.items.flatMap((i) => [i.a, i.b])), ...o.mid]) if (s > 0.5 && s < 2 * A - 0.5) k.wbox('stone', o.w, s - 0.2, s + 0.2, LOW, L, -I, 0.28, FRAME, 'b');
  }
  if (!far) k.hpoly('stone', rect(-A, A, -B, B), [], M - 0.35, WHITE, true);
  const w = wallAB([-A, -B], [-A, B]).w, e = wallAB([A, B], [A, -B]).w, e1 = wallAB([E, B - I], [E, -B + I]);
  curtain(k, w, 0, 2 * B, 0.6, L, 3.4, far ? 0.02 : -0.05, 1.1); k.panel('stone', w, 0, 2 * B, LOW, 0.6, 0.02, CONC); k.panel('stone', e, 0, 2 * B, M - 0.35, L, 0, 0x55605c); if (!far) for (let i = 0; i < 10; i++) pane(k, e, 0.15 + i * 1.88, 1.8 + i * 1.88, M + 0.35, L - 0.6, 0.03);
  curtain(k, e1.w, 0, e1.len, 0.2, M, M, 0, 1.4, 0.08); k.panel('stone', e1.w, 0, e1.len, LOW, 0.2, 0, CONC);
  for (const v of [-8.4, -2.65, 1.2, 6.8]) k.box('stone', 48.5, 49.4, LOW, M, v - 0.25, v + 0.25, CONC, 'tb');
  if (near) for (const v of [B - 0.2, -B + 0.2]) k.box('stone', 48.5, 49.4, LOW, M, v - 0.2, v + 0.2, FRAME, 'tb');
}

const PILLARS = [21.05, 24.1, 37.45, 40.45, 53.75, 56.8];
/** Underside of the red wing, its pillars, the glass room at the north end and the block at Dwight Way. */
function passage(k: HallKit): void {
  const far = k.detail === 2, s = SB[2] - 0.36; k.hpoly('stone', rect(SU0, SU1, SV0, SV1), [], s, WHITE, true);
  for (const v of PILLARS) for (const u of [1.9, 16.8]) k.box('stone', u - 0.7, u + 0.7, LOW, s, v - 0.42, v + 0.42, CONC, far ? 'tbk' : 'tb');
  const room = (v0: number, v1: number, open: number): void => { const r = rect(1.5, 17.3, v0, v1).reverse(); r.forEach((p, i) => { const q = wallAB(p, r[(i + 1) % 4]); if (i === open) { k.panel('stone', q.w, 0, q.len, LOW, s, 0, CONC); return; } curtain(k, q.w, 0, q.len, 0.4, s, 3.7, 0, 1.3); k.panel('stone', q.w, 0, q.len, LOW, 0.4, 0.02, CONC); }); };
  room(14.9, 21.1, 2); room(56.8, SV1 - 0.6, 2); k.box('stone', 8, 10.6, LOW, s, 14.9, 21.4, CONC, 'tb');
}

function roofs(k: HallKit): void {
  const near = k.detail === 0; k.hpoly('stone', rect(-A, A, -B, B), [], NB[0] - 0.3, ROOF); k.hpoly('stone', rect(SU0, SU1, SV0, SV1), [], SB[0] - 0.3, ROOF);
  solar(k, 1.8, 17.5, SV0 + 1, 67.7, SB[0] - 0.3, 30.8, 2.9);
  if (k.detail === 2) return;
  const R = NB[0] - 0.3, n = near ? 34 : 16; for (let i = 0; i < n; i++) { const u = -46 + (i * 92) / (n - 1) + 1.5 * hash(i, 1), v = (hash(i, 2) - 0.5) * 11; if (u > TU0 - 3 && u < TU1 + 3) continue; const a = 0.6 + 1.2 * hash(i, 3), b = 0.5 + 0.7 * hash(i, 4), h = 0.9 + 1.1 * hash(i, 5); k.box('stone', u - a, u + a, R + 0.2, R + h, v - b, v + b, [0xb9bcbc, 0xa3a7a8, 0xcfd0ce][i % 3], 'b'); }
  if (near) for (const [v, a, b] of [[-5.2, -47, 1], [4.6, -47, 1], [-5.2, 16, 47], [4.4, 16, 47]] as const) for (const o of [0, 0.55]) tube(k, [a, R + 0.5, v + o], [b, R + 0.5, v + o], 0.16, 5, 0xc9cbca);
}

const at3 = (u: number, h: number, v: number): [number, number, number] => [F.x(u, v), BASE + h, F.z(u, v)];
const house: Landmark = {
  id: 'heumann-house',
  name: 'Judith E. Heumann House',
  replaces: ['w1433636686'],
  views: [
    { name: 'Dwight Way and Bowditch Street', pos: at3(61, 4.6, 82), target: at3(22, 18, 34) },
    { name: 'From the south-west', pos: at3(-80, 60, 118), target: at3(2, 12, 24) },
    { name: 'Haste Street', pos: at3(-58, 1.4, -21), target: at3(-8, 17, -8) },
    { name: 'Roofs from the north-west', pos: at3(-62, 66, -74), target: at3(4, 22, 14) },
  ],
  build(ctx: LandmarkCtx) {
    const lod = buildLevels('heumann-house', F, 62, patterned(ctx, F, 'boards', BOARDS), (k) => { for (const s of SIDES) side(k, s); ends(k); core(k); base(k); passage(k); roofs(k); }, 60, 260), s = new Solids(ctx, new HallKit(F));
    const lo = LOW - 1, R = NB[0] - 0.3, Q = SB[0] - 0.3;
    s.box(-A, A, -B, B, 3.75, R); s.box(-A, 45.3, -B + 1.25, B - 1.25, lo, 3.8); s.box(A, A + 0.95, -B, -1.3, NB[4], 33); s.box(TU0, TU1, TV0, TV1, lo, TT - 0.6); s.box(5.4, 12.3, -6.2, 3.8, TT - 0.6, TT + 2.7); s.box(5.8, 13.9, TV1, SV0, lo, SB[0]);
    for (const v of [B - 0.2, -B + 0.2]) s.box(-A, A, v - 0.18, v + 0.18, R, NP); for (const u of [A - 0.2, -A + 0.2]) s.box(u - 0.18, u + 0.18, -B, B, R, NP);
    for (const v of [-8.4, -2.65, 1.2, 6.8]) s.box(48.5, 49.4, v - 0.25, v + 0.25, lo, 3.8);
    for (const o of SIDES.slice(0, 2)) for (const p of new Set(o.items.flatMap((i) => [i.a, i.b]))) if (p > 0.5 && p < 2 * A - 0.5) { const [u, v] = along(o.w, p, -0.5); s.box(u - 0.2, u + 0.2, v - 0.78, v + 0.78, lo, 3.8); }
    s.box(SU0, SU1, SV0, SV1, SB[2] - 0.36, Q); s.box(1.5, 17.3, 14.9, 21.1, lo, SB[2]); s.box(1.5, 17.3, 56.8, SV1 - 0.6, lo, SB[2]);
    for (const u of [SU0 + 0.2, SU1 - 0.2]) s.box(u - 0.18, u + 0.18, SV0, SV1, Q, SP); for (const v of [SV0 + 0.2, SV1 - 0.2]) s.box(SU0, SU1, v - 0.18, v + 0.18, Q, SP);
    for (const v of PILLARS) for (const u of [1.9, 16.8]) s.box(u - 0.7, u + 0.7, v - 0.42, v + 0.42, lo, SB[2]);
    return lod;
  },
};
export default house;
