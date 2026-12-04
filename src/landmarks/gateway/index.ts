/**
 * The Barbara & Gerson Bakar Gateway (Weiss/Manfredi with Gensler, opened 2026): two wings round a hollow front on Hearst
 * and a hollow court on the campus side, three storeys of glass and scalloped panels over a dark glass ground floor, the
 * open passage of the Morgan Bikeway under them, and a roof terrace with an oval skylight between two glazed pavilions.
 *
 * Evidence
 * - Plan: the as-built floor plans on the campus page, one drawing unit 0.1017 m, laid on OSM w1460048471 (floor area
 *   367,270 sq ft agrees). All outlines here are in drawing units, see `M`.
 * - Heights over the ground floor (79.9 m): storeys, bands and parapet from a level photo of the Hearst front (October 2026)
 *   and from an aerial of the same week with the plan laid over it; roof edge 28.1.
 * - Fronts: those two, the Hearst front from the bus stop (Berkeleyside, September 2026), photos of the name, the court, the
 *   canopy and the terrace on the campus and the architects' pages. Bays 1.5 m on the straight fronts (21 on the west wing,
 *   counted), 1.2 m on the curves. How much of a bay is glass changes along a front and from floor to floor, as in the photos.
 * Approximate: the service side on Macfarlane Lane and the front on University House Way have no photo: they carry the same
 * bays; the machinery in the roof well; the furniture. Nothing is modelled inside.
 */
import type { Landmark, LandmarkCtx } from '../types';
import { Frame, HallKit, Solids, buildLevels, hallMaterials, hash, lettering, wallAB, type UV, type V3 } from '../halls/kit';
import { edges, offset, sheet } from '../north/flat';
import { tint } from '../north/parts';
import { along, band, bays, lites, length, oval, ringWithHole, smooth, thin, tuft, type Bays, type Glow } from '../newer/parts';

const BASE = 79.9, F = new Frame(-499.602, -227.455, (-0.2404 * Math.PI) / 180, BASE);
const at3 = (u: number, h: number, v: number): [number, number, number] => [F.x(u, v), BASE + h, F.z(u, v)];
/** Drawing units of the floor plans to metres in the frame. */
const M = (x: number, y: number): UV => [(x - 800) * 0.1017016, (y - 400) * 0.1017016];
const Q = (...p: [number, number][]): UV[] => p.map(([x, y]) => M(x, y));

const SOFFIT = 5.1, J = [6.45, 11.17, 15.9, 20.62], TOP = 22.75, DECK = 21.55, GLASS = 27.75, ROOF = 28.12;
const PANEL = 0xa9a196, LEDGE = 0xb7b0a6, FIN = 0x8d8780, FRAME = 0x26292b, UNDER = 0x8f877d, METAL = 0xb3aaa0, ROOFING = 0xc4c3bf, RED = 0xb5786c, CONC = 0xa7a49c, DARK = 0x56595b, WHITE = 0xe9e9e6;

const [A, B, C, D, E, Fc, G, H] = Q([2, 273], [303, 188], [553, 115], [1097, 2], [1617, 577], [1285, 641], [943, 704], [172, 798]);
const on = (a: UV, b: UV, px: number): UV => { const t = ((px - 800) * 0.1017016 - a[0]) / (b[0] - a[0]); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; };
/** The hollow front on Hearst, from C round to B, and the one on the court, from G round to F. */
const NORTH = smooth([C, ...Q([550, 177], [542, 247], [533, 293], [521, 334], [503, 375], [490, 395], [471, 413], [450, 422], [428, 421], [403, 409], [385, 391], [368, 367], [348, 329], [338, 300], [319, 245]), B], 1.22);
const COURT = smooth([G, ...Q([928, 654], [911, 580], [906, 533], [907, 490], [914, 454], [927, 426], [946, 406], [975, 394], [1012, 395], [1049, 407], [1081, 424], [1123, 454], [1156, 483], [1202, 531], [1238, 575]), Fc], 1.22);
/** Over the south end of the passage the front steps back in a curve, further on each lower storey. */
const BITE: UV[][] = [
  smooth([on(H, G, 383), ...Q([396, 761], [405, 704], [419, 669], [432, 656], [456, 646], [480, 646], [502, 656], [516, 671], [529, 692], [545, 736]), on(H, G, 569)], 1.22),
  smooth([on(H, G, 388), ...Q([410, 765], [427, 751], [445, 741], [469, 734], [499, 735], [530, 745]), on(H, G, 573)], 1.22),
  smooth([on(H, G, 388), ...Q([420, 765], [440, 756], [469, 749], [504, 748], [539, 753]), on(H, G, 577)], 1.22),
];
const outline = (bite: UV[] | null): UV[] => [H, ...(bite ?? []), ...COURT, E, D, ...NORTH, A];
const FULL = outline(null), LOW = outline(BITE[0]);

/** Ground floor: the west wing and the main part, with the passage between them. */
const WEST = Q([202, 768], [390, 746], [372, 660], [368, 515], [362, 468], [306, 310], [270, 224], [42, 287]);
const MAIN: UV[] = [...Q([551, 728], [930, 683]), ...smooth(Q([930, 683], [906, 605], [897, 530], [899, 478], [910, 432], [935, 397], [975, 380], [1020, 381], [1070, 399], [1120, 431], [1162, 472], [1212, 532], [1284, 620]), 2).slice(1, -1), ...Q([1284, 620], [1565, 565], [1080, 28], [596, 132], [572, 215], [548, 330], [530, 430], [524, 500], [530, 560])];

/** Level 5: two glazed pavilions; the side on the terrace is curved and has the trellis. */
const PW_IN = smooth(Q([843, 504], [740, 516], [640, 528], [540, 541], [475, 543], [425, 525], [385, 495], [345, 440], [300, 340], [262, 232]), 1.6);
const PW: UV[] = [...Q([205, 765], [865, 685]), ...PW_IN, ...Q([50, 290])];
const PE_IN = smooth(Q([580, 327], [690, 301], [800, 278], [880, 262], [950, 260], [1010, 272], [1060, 300], [1105, 350], [1170, 420], [1240, 503], [1340, 600]), 1.6);
const PE: UV[] = [...PE_IN, ...Q([1533, 565], [1060, 40], [612, 137])];
const OCULUS: UV = M(711, 408);
const CANOPY: UV = M(1018, 485);

type End = 'tip' | 'curve';
/** Glass in a bay (share of its width) on storeys 2 to 4, the parapet and the strip under storey 2, by the photos: wide beside
 * a curved front high up, wide at the sharp outer corners low down, narrow between. */
function share(row: number, i: number, n: number, a: End, b: End): number {
  const reach = (e: End) => (e === 'curve' ? [0, 1, 4, 5, 5][row + 1] : [8, 8, 5, 1, 0][row + 1]);
  const near = (d: number, r: number) => (r > 0 && d < r ? 0.42 * (1 - (d / r) ** 2) + 0.04 : 0);
  return 0.5 + Math.max(near(i, reach(a)), near(n - 1 - i, reach(b))) + 0.03 * (hash(i, row) - 0.5);
}
const ROWS = [0.21, 0.78];

/** A straight front from a to b, or the part of it between s0 and s1 on the given storeys (-1 strip, 0..2 storeys, 3 parapet). */
function front(k: HallKit, a: UV, b: UV, ends: [End, End], storeys: number[], s0 = 0, s1?: number, span: [number, number] = [0, 1]): void {
  const { w, len } = wallAB(a, b), e = s1 ?? len, n = Math.max(1, Math.round((e - s0) / 1.51)), N = Math.round(len / 1.51), o: Bays = { panel: PANEL, frame: FRAME, hollow: true, out: 0.3 };
  for (const r of storeys) {
    const y0 = r < 0 ? SOFFIT : J[r] + 0.18, y1 = r < 0 ? J[0] - 0.18 : r === 3 ? TOP - 0.12 : J[r + 1] - 0.18, i0 = Math.round(span[0] * N);
    bays(k, w, s0, e, n, y0, y1, (i) => share(r, i0 + i, N, ends[0], ends[1]), { ...o, rows: r >= 0 && r < 3 ? ROWS : undefined, lit: r < 0 || r === 3 ? 'never' : 0.3 });
  }
}

/** Ground floor wall: tall dark panes on a kerb, down to the ground. */
function groundFloor(k: HallKit, ring: UV[], g: (u: number, v: number) => number, solidAt: (i: number) => boolean): void {
  for (const e of edges(ring)) {
    const n = Math.max(1, Math.ceil(e.len / 6)), gr = Array.from({ length: n + 1 }, (_, j) => { const p = along(e.w, (j * e.len) / n, 0.5); return g(p[0], p[1]); });
    const low = Math.min(-0.2, ...gr) - 0.5, buried = Math.min(...gr) > SOFFIT - 0.3;
    if (solidAt(e.i) || buried) { k.panel('stone', e.w, 0, e.len, low, SOFFIT, 0, CONC, 0.9); continue; }
    k.panel('stone', e.w, 0, e.len, low, 0.22, 0, CONC, low < -1 ? 0.95 : 0.8);
    const m = Math.max(1, Math.round(e.len / 1.9)), path = Array.from({ length: m + 1 }, (_, j) => along(e.w, (e.len * j) / m));
    if (path.length > 2 || k.detail < 2) lites(k, path, 0.22, SOFFIT, { frame: 0x17191a, lit: 'mixed', rows: [0.62], fin: k.detail === 0 ? 0x1d1f20 : undefined, out: 0.07, w: 0.06 });
    else lites(k, path, 0.22, SOFFIT, { lit: 'mixed' });
  }
}

/** Thin roof over a pavilion: overhang, warm grey fascia with a thin edge, pale roofing. */
function pavilion(k: HallKit, ring: UV[], inner: UV[], lit: (i: number) => Glow, well?: UV[]): void {
  const E5 = edges(ring), first = ring.findIndex((p) => p === inner[0]), last = first + inner.length - 1, curved = (i: number) => i >= first && i < last;
  for (const e of E5) {
    const n = Math.max(1, Math.round(e.len / 1.6));
    const path = Array.from({ length: n + 1 }, (_, j) => along(e.w, (e.len * j) / n));
    if (k.detail === 2 && n > 4) lites(k, path, DECK, GLASS, { lit: lit(e.i) }); // thinned to every fourth mullion
    else lites(k, k.detail === 2 ? [e.a, e.b] : path, DECK, GLASS, { lit: lit(e.i), rows: [0.72] });
  }
  const over = E5.map((e) => (curved(e.i) ? -0.9 : -1.0)), roof = offset(ring, over), edge = offset(ring, over.map((d) => d + 0.35));
  k.hpoly('stone', roof, [], GLASS, 0xa79f94, true);
  E5.forEach((_, i) => {
    const j = (i + 1) % ring.length, V = (p: UV, h: number): V3 => [p[0], h, p[1]];
    k.quad('stone', V(roof[i], GLASS), V(roof[j], GLASS), V(roof[j], ROOF), V(roof[i], ROOF), METAL);
    if (k.detail < 2) k.upPoly('stone', [V(roof[i], ROOF), V(roof[j], ROOF), V(edge[j], ROOF), V(edge[i], ROOF)], METAL, 1.05);
  });
  const top = k.detail < 2 ? edge : roof;
  if (well && k.detail < 2) ringWithHole(k, top, well, ROOF, ROOFING); else k.hpoly('stone', top, [], ROOF, ROOFING);
  if (well && k.detail < 2) {
    k.hpoly('stone', well, [], ROOF - 3, 0x6d6f70);
    for (const e of edges(well.slice().reverse())) k.panel('stone', e.w, 0, e.len, ROOF - 3, ROOF, 0, 0x8d8f8f, 0.9);
    const [a, b, , d] = well; // three tilted fan housings side by side
    for (const t of [0.12, 0.4, 0.68]) {
      const P = (s: number, r: number): UV => [a[0] + (b[0] - a[0]) * s + (d[0] - a[0]) * r, a[1] + (b[1] - a[1]) * s + (d[1] - a[1]) * r], q = [P(t, 0.15), P(t + 0.2, 0.15), P(t + 0.2, 0.85), P(t, 0.85)];
      k.upPoly('stone', q.map(([u, v], i) => [u, ROOF - (i === 0 || i === 3 ? 0.9 : 0.1), v] as V3), 0x9aa0a3);
      q.forEach((p, i) => { const z = q[(i + 1) % 4], h = (m: number) => ROOF - (m === 0 || m === 3 ? 0.9 : 0.1); for (const [m, n] of [[p, z], [z, p]] as const) k.quad('stone', [m[0], ROOF - 3, m[1]], [n[0], ROOF - 3, n[1]], [n[0], h(n === p ? i : (i + 1) % 4), n[1]], [m[0], h(m === p ? i : (i + 1) % 4), m[1]], 0xc9b9a2, 0.95); });
    }
  } else if (well) k.hpoly('stone', well, [], ROOF + 0.05, 0x85888a);
  // trellis of long slats along the curved side
  const run = inner.slice(1, -1), n = run.length;
  const out = (d: number): UV[] => run.map((p, i) => { const { w } = wallAB(run[Math.max(0, i - 1)], run[Math.min(n - 1, i + 1)]); return [p[0] - w.dir[1] * d, p[1] + w.dir[0] * d]; });
  const strip = (d0: number, d1: number, y: number, c: number, th: number) => { const s = k.detail + 1, a = thin(out(d0), s), b = thin(out(d1), s); for (let i = 0; i + 1 < a.length; i++) sheet(k, [[a[i][0], y, a[i][1]], [a[i + 1][0], y, a[i + 1][1]], [b[i + 1][0], y, b[i + 1][1]], [b[i][0], y, b[i][1]]], c, th); };
  if (k.detail === 2) strip(0.9, 2.5, GLASS + 0.35, tint(METAL, 0.75), 0.05);
  else {
    for (const d of k.detail ? [1.3, 1.9] : [1.12, 1.4, 1.68, 1.96, 2.24]) strip(d, d + (k.detail ? 0.3 : 0.1), GLASS + 0.32, tint(METAL, 0.8), 0.12);
    strip(2.5, 2.66, GLASS + 0.5, METAL, 0.42);
    const a = out(0.85), b = out(2.6);
    for (let i = 1; i < n - 1; i += 3) { const { w, len } = wallAB(a[i], b[i]); k.wbox('stone', w, 0, len, GLASS + 0.06, GLASS + 0.2, -0.06, 0.06, METAL, ''); }
  }
}

/** The name on a curved band, one word to a stretch of it, middle word at `mid`. */
function name(k: HallKit, path: UV[], mid: number, y: number, h: number, color: number, out: number): void {
  const L = length(path), words: [string, number][] = [['BARBARA &', -8.9], ['GERSON', -1.5], ['BAKAR', 4], ['GATEWAY', 10]];
  const at = (s: number): UV => { let g = 0; for (let i = 1; i < path.length; i++) { const d = Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]); if (g + d >= s || i === path.length - 1) { const t = (s - g) / d; return [path[i - 1][0] + (path[i][0] - path[i - 1][0]) * t, path[i - 1][1] + (path[i][1] - path[i - 1][1]) * t]; } g += d; } return path[0]; };
  for (const [t, off] of words) { const s = L * mid + off * h, half = t.length * h * 0.42, { w, len } = wallAB(at(s - half), at(s + half)); lettering(k, w, len / 2, y, t, h, color, out, 0.13); }
}

function make(k: HallKit, g: (u: number, v: number) => number): void {
  const near = k.detail === 0;
  // ---- ground floor, and the underside of everything over it
  groundFloor(k, WEST, g, () => false);
  groundFloor(k, MAIN, g, (i) => { const a = MAIN[i]; return a[0] === M(1565, 565)[0]; });
  k.hpoly('stone', LOW, [], SOFFIT, UNDER, true);
  for (const p of [[446, 470], [452, 560], [458, 640], [430, 330], [448, 210]] as const) if (near) { const [u, v] = M(p[0], p[1]); k.hpoly('stone', oval([u, v], 0.16, 0.16, 0, 8), [], SOFFIT - 0.01, 0xfff0d0, true); }
  // ---- straight fronts
  front(k, Fc, E, ['curve', 'tip'], [-1, 0, 1, 2, 3]);
  front(k, E, D, ['tip', 'tip'], [-1, 0, 1, 2, 3]);
  front(k, D, C, ['tip', 'curve'], [-1, 0, 1, 2, 3]);
  front(k, B, A, ['curve', 'tip'], [-1, 0, 1, 2, 3]);
  front(k, A, H, ['tip', 'tip'], [-1, 0, 1, 2, 3]);
  // campus side: straight beside the curved steps over the passage
  const south = wallAB(H, G), S = (p: UV) => Math.hypot(p[0] - H[0], p[1] - H[1]);
  front(k, H, G, ['tip', 'curve'], [3]);
  for (const r of [-1, 0, 1, 2]) {
    const bite = BITE[Math.max(0, r)], a = S(bite[0]), b = S(bite[bite.length - 1]);
    front(k, H, G, ['tip', 'curve'], [r], 0, a, [0, a / south.len]); front(k, H, G, ['tip', 'curve'], [r], b, south.len, [b / south.len, 1]);
  }
  // ---- curved fronts: a blade at every mullion
  const rows: [number, number][] = [[SOFFIT, J[0] - 0.18], [J[0] + 0.18, J[1] - 0.18], [J[1] + 0.18, J[2] - 0.18], [J[2] + 0.18, J[3] - 0.18], [J[3] + 0.18, TOP - 0.12]];
  for (const path of [NORTH, COURT]) rows.forEach(([y0, y1], r) => lites(k, path, y0, y1, { frame: FRAME, fin: FIN, out: 0.3, w: 0.09, lit: r === 0 || r === 4 ? 'never' : path === NORTH ? 'mixed' : false }));
  for (let r = 0; r < 4; r++) lites(k, BITE[Math.max(0, r - 1)], rows[r][0], rows[r][1], { frame: FRAME, fin: FIN, out: 0.25, w: 0.09, lit: r === 0 ? 'never' : 'mixed' });
  // undersides of the steps, with a deeper edge over each
  [[BITE[1], BITE[0], J[1]], [BITE[2], BITE[1], J[2]], [[BITE[2][0], BITE[2][BITE[2].length - 1]], BITE[2], J[3]]].forEach(([a, b, y]) => {
    const p = a as UV[], q = b as UV[], h = y as number;
    k.hpoly('stone', [...p, ...q.slice().reverse()], [], h - 0.18, UNDER, true);
    band(k, p, h - 0.2, h + (h === J[1] ? 0.62 : 0.3), 0, 0.12, LEDGE, 'k');
  });
  // ---- slab bands and the coping
  const straight = (a: UV, b: UV) => { const { w, len } = wallAB(a, b); return (y0: number, y1: number, out: number) => k.wbox('stone', w, 0, len, y0, y1, -0.12, out, LEDGE, 'k'); };
  const runs = [straight(Fc, E), straight(E, D), straight(D, C), straight(B, A), straight(A, H)];
  J.forEach((y, r) => {
    for (const f of runs) f(y - 0.18, y + 0.18, 0.04);
    for (const path of [NORTH, COURT]) band(k, path, y - 0.18, y + 0.18, -0.06, 0.1, LEDGE, k.detail ? 'ektb' : 'ekt');
    const bite = BITE[Math.max(0, Math.min(2, r - 1))], a = S(bite[0]), b = S(bite[bite.length - 1]);
    if (r === 3) k.wbox('stone', south.w, 0, south.len, y - 0.18, y + 0.18, -0.12, 0.04, LEDGE, 'k');
    else { k.wbox('stone', south.w, 0, a, y - 0.18, y + 0.18, -0.12, 0.04, LEDGE, 'k'); k.wbox('stone', south.w, b, south.len, y - 0.18, y + 0.18, -0.12, 0.04, LEDGE, 'k'); }
    if (r === 0) band(k, BITE[0], y - 0.18, y + 0.18, -0.06, 0.12, LEDGE, 'k');
  });
  const ringIn = offset(FULL, 0.45);
  edges(FULL).forEach((e) => {
    const i = e.i, j = (i + 1) % FULL.length, V = (p: UV, h: number): V3 => [p[0], h, p[1]], o = offsetPt(e, 0.1);
    if (k.detail === 2 && e.len < 2 && i % 2) return;
    const jj = k.detail === 2 && e.len < 2 ? (i + 2) % FULL.length : j, qo = jj === j ? o[1] : FULL[jj];
    k.quad('stone', V(o[0], TOP - 0.26), V(qo, TOP - 0.26), V(qo, TOP), V(o[0], TOP), METAL);
    k.upPoly('stone', [V(o[0], TOP), V(qo, TOP), V(ringIn[jj], TOP), V(ringIn[i], TOP)], METAL, 1.05);
    k.quad('stone', V(ringIn[jj], DECK - 0.1), V(ringIn[i], DECK - 0.1), V(ringIn[i], TOP), V(ringIn[jj], TOP), METAL, 0.96);
  });
  if (near) {
    name(k, NORTH, 0.5, SOFFIT + 0.1, 0.44, 0xc9ccce, 0.34);
    name(k, BITE[1], 0.5, J[1] + 0.02, 0.42, 0x5d5853, 0.17);
  }
  // ---- roof terrace
  k.hpoly('stone', offset(FULL, 0.4), [], DECK, RED);
  pavilion(k, PW, PW_IN, (i) => i > 0 && i < PW.length - 1 && 'mixed');
  pavilion(k, PE, PE_IN, (i) => i < PE_IN.length && 'mixed', Q([985, 85], [750, 120], [770, 245], [978, 222]));
  k.sub(0, 0, 0, () => {
    const box = (x0: number, y0: number, x1: number, y1: number, h: number, c = 0xb9bab8) => { const [a, b] = [M(x0, y0), M(x1, y1)]; k.box('stone', a[0], b[0], ROOF, ROOF + h, a[1], b[1], c, 'b'); };
    box(640, 170, 735, 235, 1.9); box(650, 560, 770, 600, 1.8); box(120, 330, 250, 480, 0.8, ROOFING);
  });
  // oval skylight with its kerb, rail and planting
  const oc = (d: number, n: number) => oval(OCULUS, 11.1 + d, 6.9 + d, -19, n), seg = near ? 40 : 20, kerb = oc(0, seg), glass = oc(-0.35, seg), bed = oval([OCULUS[0] + 1.1, OCULUS[1] + 0.1], 15.2, 8.7, -19, seg);
  ringWithHole(k, bed, oc(0.02, seg), DECK + 0.05, 0x6a7052);
  edges(kerb).forEach((e) => { k.panel('stone', e.w, 0, e.len, DECK, DECK + 0.95, 0, METAL); if (k.detail < 2) k.upPoly('stone', [[e.a[0], DECK + 0.95, e.a[1]], [e.b[0], DECK + 0.95, e.b[1]], [glass[(e.i + 1) % seg][0], DECK + 0.95, glass[(e.i + 1) % seg][1]], [glass[e.i][0], DECK + 0.95, glass[e.i][1]]], 0xd9dad8); });
  k.alwaysLit = 'mixed'; k.hpoly('glass', k.detail < 2 ? glass : kerb, [], DECK + 0.93, 0x66747c); k.alwaysLit = false;
  if (near) {
    k.sub(OCULUS[0], OCULUS[1], -19, () => { for (let i = -3; i <= 3; i++) { const x = i * 2.7, r = 6.5 * Math.sqrt(Math.max(0, 1 - (x / 10.7) ** 2)); k.box('stone', x - 0.04, x + 0.04, DECK + 0.93, DECK + 0.97, -r, r, 0xb9bcbc, 'b'); } for (let i = -2; i <= 2; i++) { const z = i * 2.4, r = 10.7 * Math.sqrt(Math.max(0, 1 - (z / 6.5) ** 2)); k.box('stone', -r, r, DECK + 0.93, DECK + 0.97, z - 0.04, z + 0.04, 0xb9bcbc, 'b'); } });
    edges(oc(0.12, 40)).forEach((e) => { k.wbox('stone', e.w, 0, e.len, DECK + 1.45, DECK + 1.49, -0.02, 0.02, 0xc9cccc, 'ek'); if (e.i % 4 === 0) k.wbox('stone', e.w, -0.025, 0.025, DECK + 0.4, DECK + 1.45, -0.02, 0.02, 0xc9cccc, 'btk'); });
    for (let i = 0; i < 54; i++) { const t = i * 2.399, r = 0.35 + 0.6 * hash(i, 4), c = Math.cos((19 * Math.PI) / 180), s = -Math.sin((19 * Math.PI) / 180), x = Math.cos(t), y = Math.sin(t), a = 11.2 + (x > 0 ? 4.6 : 2.6) * r, b = 7 + 1.5 * r, du = x * a, dv = y * b; tuft(k, OCULUS[0] + du * c - dv * s, DECK + 0.05, OCULUS[1] + du * s + dv * c, 0.55 + 0.35 * hash(i, 9), i % 3 ? 0x7d8f74 : 0x5f7a4a, 4); }
    for (const [x, y] of [[425, 465], [470, 470], [515, 450], [885, 315], [940, 305], [992, 318], [958, 385], [1005, 420]] as const) { const [u, v] = M(x, y); k.column('stone', u, v, DECK, DECK + 0.72, 0.05, 0.05, WHITE, 4); k.hpoly('stone', oval([u, v], 0.5, 0.5, 0, 10), [], DECK + 0.76, WHITE); for (const a of [0.4, 3.2]) { const cu = u + Math.cos(a) * 0.85, cv = v + Math.sin(a) * 0.85; k.column('stone', cu, cv, DECK, DECK + 0.42, 0.16, 0.05, WHITE, 4); k.box('stone', cu - 0.2, cu + 0.2, DECK + 0.42, DECK + 0.46, cv - 0.2, cv + 0.2, WHITE, ''); k.box('stone', cu + Math.cos(a) * 0.18 - 0.2, cu + Math.cos(a) * 0.18 + 0.2, DECK + 0.46, DECK + 0.85, cv + Math.sin(a) * 0.18 - 0.02, cv + Math.sin(a) * 0.18 + 0.02, WHITE, 'b'); } }
  }
  // planter behind the parapet of the Hearst curve
  const bedAt = (d: number) => NORTH.slice(6, -6).map((p, i, a) => { const { w } = wallAB(a[Math.max(0, i - 1)], a[Math.min(a.length - 1, i + 1)]); return [p[0] + w.dir[1] * d, p[1] - w.dir[0] * d] as UV; });
  const [b0, b1] = [thin(bedAt(0.45), k.detail + 1), thin(bedAt(2.5), k.detail + 1)];
  for (let i = 0; i + 1 < b0.length; i++) {
    k.upPoly('stone', [[b0[i][0], DECK + 0.3, b0[i][1]], [b0[i + 1][0], DECK + 0.3, b0[i + 1][1]], [b1[i + 1][0], DECK + 0.05, b1[i + 1][1]], [b1[i][0], DECK + 0.05, b1[i][1]]], 0x56594a);
    if (near) for (const t of [0.3, 0.7]) tuft(k, b0[i][0] + (b1[i][0] - b0[i][0]) * t + 0.4 * hash(i, t), DECK + 0.1, b0[i][1] + (b1[i][1] - b0[i][1]) * t, 0.6, i % 2 ? 0x7a8c62 : 0x8c9a55, 3);
  }
  court(k, g);
  hearst(k, g);
}

const offsetPt = (e: { w: { dir: [number, number] }; a: UV; b: UV }, d: number): [UV, UV] => [[e.a[0] - e.w.dir[1] * d, e.a[1] + e.w.dir[0] * d], [e.b[0] - e.w.dir[1] * d, e.b[1] + e.w.dir[0] * d]];

/** The court is dug out to the ground floor; ground of 2021 still lies over it in older bakes. */
const dug = (g: (u: number, v: number) => number): boolean => g(CANOPY[0], CANOPY[1]) < 0.8;
const COLUMNS = Q([1018, 431], [1070, 463], [967, 512], [1083, 528], [1018, 544]);

/** Round canopy before the court doors, on five columns, and the paving under it. */
function court(k: HallKit, g: (u: number, v: number) => number): void {
  if (!dug(g)) return;
  const n = k.detail === 2 ? 16 : 32, rim = oval(CANOPY, 10.2, 9.2, 0, n), inner = oval(CANOPY, 8.9, 7.9, 0, n), y = 4.75;
  ringWithHole(k, rim, inner, y, WHITE);
  k.hpoly('stone', rim, [inner.slice().reverse()], y - 0.3, tint(WHITE, 0.85), true);
  for (const e of edges(rim)) k.panel('stone', e.w, 0, e.len, y - 0.3, y, 0, WHITE);
  if (k.detail < 2) {
    for (const e of edges(inner.slice().reverse())) k.panel('stone', e.w, 0, e.len, y - 0.3, y, 0, WHITE, 0.9);
    const m = k.detail ? 8 : 20;
    for (let i = 0; i < m; i++) { const z = -7.8 + ((i + 0.5) * 15.6) / m, r = 8.85 * Math.sqrt(Math.max(0, 1 - (z / 7.85) ** 2)); k.box('stone', CANOPY[0] - r, CANOPY[0] + r, y - 0.2, y - 0.06, CANOPY[1] + z - (k.detail ? 0.22 : 0.05), CANOPY[1] + z + (k.detail ? 0.22 : 0.05), WHITE, k.detail ? '' : 'b'); }
    for (const [u, v] of COLUMNS) k.column('stone', u, v, Math.min(0, g(u, v)) - 0.2, y - 0.25, 0.13, 0.13, WHITE, 10);
    // paving: the disc under the canopy, in rings
    const pave = (r0: number, r1: number, c: number) => { const a = oval(CANOPY, r0 * 10.2, r0 * 9.2, 0, 32), b = oval(CANOPY, r1 * 10.2, r1 * 9.2, 0, 32); for (let i = 0; i < 32; i++) { const j = (i + 1) % 32; k.upPoly('stone', [a[i], a[j], b[j], b[i]].map(([u, v]) => [u, Math.max(0, g(u, v)) + 0.05, v] as V3), c); } };
    pave(0.02, 0.5, 0xa99c90); pave(0.5, 0.96, 0xb3a89d); pave(0.96, 1.04, 0xd3cfc6);
  }
}

/** North court on Hearst: pale paving with dark bars running through the passage, two long planters; the planted bank west of it. */
const PLANT_W = Q([331, 124], [395, 109], [412, 297], [367, 312]), PLANT_E = Q([507, 56], [564, 44], [560, 279], [512, 285]);
const BANK = Q([-70, 262], [272, 148], [292, 222]);
function hearst(k: HallKit, g: (u: number, v: number) => number): void {
  if (k.detail === 2) return;
  const [u0, v0] = M(318, 60), [u1, v1] = M(575, 790);
  const inside = (p: UV[], u: number, v: number) => { let on = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if (p[i][1] > v !== p[j][1] > v && u < ((p[j][0] - p[i][0]) * (v - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) on = !on; return on; };
  const AREA = Q([331, 118], [507, 60], [520, 290], [524, 500], [530, 560], [551, 728], [556, 790], [396, 808], [392, 748], [372, 660], [368, 515], [362, 468], [306, 310], [270, 224], [325, 200]);
  k.drape(g, u0, u1, v0, v1, 0.08, 0xb9b2a6, 2.4, 'stone', (u, v) => inside(AREA, u, v));
  for (let r = 3; r < 23; r++) { // dark bars across the way
    const v = v0 + r * 3.2, c = u0 + 11.5 + (r > 10 ? 3.4 : 0) + 3.6 * (hash(r, 3) - 0.5);
    for (const [a, b] of k.detail ? [[c - 4.6, c + 4.6]] : [[c - 4.6, c - 1.5], [c - 1.5, c + 1.5], [c + 1.5, c + 4.6]]) k.upPoly('stone', [[a, g(a, v) + 0.13, v], [b, g(b, v) + 0.13, v], [b, g(b, v + 0.9) + 0.13, v + 0.9], [a, g(a, v + 0.9) + 0.13, v + 0.9]], 0x756d63);
  }
  for (const ring of [PLANT_W, PLANT_E]) {
    const y = ring.map(([u, v]) => Math.max(0.1, g(u, v)) + 0.35);
    edges(ring.slice().reverse()).forEach((e) => { const i = ring.indexOf(e.a), j = ring.indexOf(e.b); k.quad('stone', [e.a[0], g(...e.a) - 0.3, e.a[1]], [e.b[0], g(...e.b) - 0.3, e.b[1]], [e.b[0], y[j], e.b[1]], [e.a[0], y[i], e.a[1]], DARK); });
    k.upPoly('stone', ring.map(([u, v], i) => [u, y[i], v] as V3), 0x66704c);
    if (k.detail === 0) for (let i = 0; i < 34; i++) { const s = hash(i, 1), t = 0.06 + 0.88 * hash(i, 2), L: UV = [ring[0][0] + (ring[3][0] - ring[0][0]) * t, ring[0][1] + (ring[3][1] - ring[0][1]) * t], R: UV = [ring[1][0] + (ring[2][0] - ring[1][0]) * t, ring[1][1] + (ring[2][1] - ring[1][1]) * t], q = 0.1 + 0.8 * s; tuft(k, L[0] + (R[0] - L[0]) * q, y[0] + (y[3] - y[0]) * t, L[1] + (R[1] - L[1]) * q, 0.5, i % 2 ? 0x4f6a3c : 0x6d7f4a, 3); }
  }
  // the bank: a dark low wall along the pavement, then mulch with tufts up to the sill of the ground floor
  const [a, b] = BANK, front = wallAB(b, a), n = 12, W7 = wallAB(WEST[6], WEST[7]);
  const lo = (t: number): V3 => { const [u, v] = along(front.w, t * front.len); return [u, Math.min(-0.2, g(u, v) + 1.0), v]; }, hi = (t: number): V3 => { const [u, v] = along(W7.w, t * W7.len, 0.05); return [u, 0.1, v]; };
  for (let i = 0; i < n; i++) {
    const t = i / n, s = (i + 1) / n, p = lo(t), q = lo(s);
    k.upPoly('stone', [p, q, hi(s)], 0x7d6049, 0.95 + 0.1 * hash(i)); k.upPoly('stone', [p, hi(s), hi(t)], 0x7d6049, 0.95 + 0.1 * hash(i, 2));
    const [P0, Q0] = [along(front.w, t * front.len, 0.28), along(front.w, s * front.len, 0.28)], e = 0.08;
    k.quad('stone', [P0[0], g(...P0) - 0.4, P0[1]], [Q0[0], g(...Q0) - 0.4, Q0[1]], [Q0[0], q[1] + e, Q0[1]], [P0[0], p[1] + e, P0[1]], DARK); k.upPoly('stone', [[P0[0], p[1] + e, P0[1]], [Q0[0], q[1] + e, Q0[1]], [q[0], q[1] + e, q[2]], [p[0], p[1] + e, p[2]]], DARK, 1.15);
    if (k.detail === 0) for (let j = 0; j < 8; j++) { const x = t + (s - t) * hash(i, j), z = 0.05 + 0.88 * hash(j, i, 7), P = lo(x), T = hi(x); tuft(k, P[0] + (T[0] - P[0]) * z, P[1] + (T[1] - P[1]) * z, P[2] + (T[2] - P[2]) * z, 0.3 + 0.12 * hash(j), j % 4 ? 0x3f5530 : 0x77804a, 3); }
  }
  // ends of the bank: beside the court steps, and down Macfarlane Lane
  const side = (p: V3, q: V3) => { const { w, len } = wallAB([p[0], p[2]], [q[0], q[2]]); k.quad('stone', [p[0], g(p[0], p[2]) - 0.4, p[2]], [q[0], g(q[0], q[2]) - 0.4, q[2]], q, p, DARK); return [w, len]; };
  side(hi(0), lo(0)); side(lo(1), hi(1));
}

const gateway: Landmark = {
  id: 'gateway',
  name: 'The Gateway',
  replaces: ['w1460048471'],
  views: [
    { name: 'Across Hearst at Arch Street', pos: at3(-44, 2.6, -55), target: at3(-34, 12, 0) },
    { name: 'From the bus stop on Hearst', pos: at3(-82, 0.9, -46), target: at3(-52, 14, -2) },
    { name: 'South court', pos: at3(22, 5.2, 38), target: at3(20, 10, 0) },
    { name: 'Campus end of the passage', pos: at3(-52, 1.9, 62), target: at3(-31, 11, 30) },
  ],
  build(ctx: LandmarkCtx) {
    const g = (u: number, v: number) => ctx.heightAt(F.x(u, v), F.z(u, v)) - BASE;
    const lod = buildLevels('gateway', F, 85, hallMaterials(ctx), (k) => make(k, g), 45, 170);
    const s = new Solids(ctx, new HallKit(F));
    s.prism(WEST, -6, SOFFIT); s.prism(MAIN, -6, SOFFIT); s.prism(thinRing(LOW), SOFFIT, J[1]); s.prism(thinRing(FULL), J[1], DECK);
    for (const ring of [PW, PE]) s.prism(thinRing(ring), DECK, ROOF);
    s.prism(oval(OCULUS, 11.1, 6.9, -19, 16), DECK, DECK + 0.95);
    for (const e of edges(thinRing(FULL))) { const p = along(e.w, e.len / 2, -0.22), m = s.k.W(...p); ctx.addCollider({ kind: 'box', center: [m[0], BASE + (DECK + TOP) / 2, m[1]], half: [e.len / 2, (TOP - DECK) / 2, 0.22], yaw: s.k.yawHere - Math.atan2(e.w.dir[1], e.w.dir[0]), walkableTop: true }); }
    if (dug(g)) for (const [u, v] of COLUMNS) s.post(u, v, 0.15, -0.5, 4.6);
    for (const ring of [PLANT_W, PLANT_E]) { const y = Math.max(...ring.map(([u, v]) => Math.max(0.1, g(u, v)) + 0.35)); s.prism(ring, -2, y); }
    // the bank is walkable: a fall of 3 m over its depth
    const walk = new HallKit(F), [a, b] = BANK, W7 = wallAB(WEST[6], WEST[7]), fr = wallAB(b, a), lo = (t: number): V3 => { const [u, v] = along(fr.w, t * fr.len); return [u, Math.min(-0.2, g(u, v) + 1.0), v]; }, hi = (t: number): V3 => { const [u, v] = along(W7.w, t * W7.len, 0.05); return [u, 0.1, v]; };
    for (let i = 0; i < 6; i++) { const t = i / 6, q = (i + 1) / 6; walk.upPoly('tile', [lo(t), lo(q), hi(q)], 0xffffff); walk.upPoly('tile', [lo(t), hi(q), hi(t)], 0xffffff); }
    s.walk(walk, 'gateway-bank');
    for (const [x, y] of [[440, 470], [455, 620], [440, 250]] as const) { const [u, v] = M(x, y); ctx.addLamp(F.x(u, v), BASE + SOFFIT - 0.4, F.z(u, v), { intensity: 0.8 }); }
    return lod;
  },
};
/** Every third point of the curves: plenty for colliders. */
function thinRing(r: UV[]): UV[] { return r.filter((p, i) => { const a = r[(i + r.length - 1) % r.length], b = r[(i + 1) % r.length], t = Math.abs((p[0] - a[0]) * (b[1] - p[1]) - (p[1] - a[1]) * (b[0] - p[0])); return i % 3 === 0 || t > 1.2; }); }
export default gateway;
