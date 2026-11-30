/**
 * The Faculty Club, with Faculty Glade in front of it.
 *
 * Facts
 * - OSM way 24025448, building=university, name "Faculty Club" (wikidata Q119397821); the restaurant node is
 *   "The Faculty Club".
 * - Bernard Maybeck designed the first building in 1902, a single room that is now the western half of the
 *   Great Hall; John Galen Howard added a lounge to the south (1903-04) and oversaw the north and east wings;
 *   Warren Perry added the kitchen and dining room (1914 / 1925). NRHP (Berkeley, University of California MRA,
 *   1982), quoting Cardwell's Maybeck monograph: the exterior "is principally a natural colored sand plaster",
 *   "redwood shingles cover a portion of the second story walls", "the roof is of Mission tile"; Maybeck used "a
 *   low-pitched gable roof ... in keeping with the Mediterranean climate".
 *   https://en.wikipedia.org/wiki/Berkeley_Faculty_Club , https://npgallery.nps.gov/NRHP/GetAsset/NRHP/82004641_text ,
 *   https://www.berkeleyfacultyclub.com/club/history , https://old.berkeleyheritage.com/gallery/cardwell_at_faculty_club.html
 * - BAHA: "a rambling brown-shingle and stucco structure built around a magnificent, baronial social hall".
 *   https://baha-news.blogspot.com/2013/05/maybeck-legacy-celebration-weekend.html
 * - Photos: Wikimedia Commons "Faculty Club (Berkeley, CA).jpg" (2009 panorama from the glade); an early
 *   postcard (c. 1905-10) of the glade front; wikimapia and Cal Alumni Association photos of the glade side; a
 *   2015 photo of the brown-shingle creek side. They show cream sand-plaster walls on the glade side, a square
 *   tower with a south-facing gable over the arched entry, a chimney beside it, a row of small clerestory
 *   windows under the eaves of the hall wing, a large arched window, a timber pergola and low plaster terrace
 *   walls at the west end, brown shingle upper storeys and creek-side wings, low red tile roofs with deep eaves
 *   and exposed rafter tails, and green-painted window sashes.
 * Massing and heights (no published drawings found): USGS 3DEP 2021 lidar surface (0.5 m cells) sampled in the
 * building's frame (long walls at 25.5 deg south of east): west wing eaves 103.2 m, ridge 104.9 m; tower walls
 * to 107.3 m, gable ridge 108.6 m; hall wing ridge 106.2 m; north wing ridge 107.4 m; south lounge ridge 106.8 m;
 * east wing hip top 106.9 m, south gable 106.2 m; porch roof 101.6 m. Ground 95.2 m (west) to 98.9 m (east).
 *
 * Faculty Glade: "a natural amphitheater" for picnics (https://www.berkeley.edu/map/faculty-glade/). OSM nodes:
 * "The Last Dryad" (A. Stirling Calder, bronze c. 1926, on a concrete base; moved to the glade in the 1960s,
 * https://www.waymarking.com/waymarks/WM7P54_The_Last_Dryad_Berkeley_CA ; flickr photo linked from OSM shows the
 * figure leaning on a tree stump, on an octagonal bronze base and a plain pedestal), a bench described as "a
 * wooden log cut in the shape of a bench" (the 1921 redwood-trunk benches, Loafer's Guide), and the Henry Morse
 * Stephens memorial plaque on a rock (inscription "Dedicated to Henry Morse Stephens Oct 3 1857 Apr 16 1919").
 */
import * as THREE from 'three';
import type { Landmark, LandmarkCtx, LandmarkView } from '../types';
import { Mesher, WalkBuilder, type P2, type V3 } from '../memorial-stadium/kit';
import { bar, strut, vcFrom } from '../creek-bridges/kit';

// ---- frame: local u along the long walls (east-north-east), v toward the glade's south side --------------------
const O: P2 = [175, 25];
const TH = (25.5 * Math.PI) / 180;
const E: P2 = [Math.cos(TH), -Math.sin(TH)];
const N: P2 = [Math.sin(TH), Math.cos(TH)];
const X = (u: number, v: number) => O[0] + E[0] * u + N[0] * v;
const Z = (u: number, v: number) => O[1] + E[1] * u + N[1] * v;
const W = (u: number, y: number, v: number): V3 => [X(u, v), y, Z(u, v)];
const dirW = (du: number, dv: number, dy = 0): V3 => [E[0] * du + N[0] * dv, dy, E[1] * du + N[1] * dv];

const C = {
  stucco: 0xe8dcc3,
  stuccoBase: 0xcdbfa3,
  shingle: 0x5f4230,
  shingleAlt: 0x573b2b,
  timber: 0x4b3526,
  trim: 0x4f7e6b,
  door: 0x3f2c1f,
  tile: 0xb5593c,
  tileRidge: 0x9a4a32,
  soffit: 0x5a4030,
  bronze: 0x5f7f6a,
  pedestal: 0xbdb6a8,
  rock: 0x6f6a61,
  bark: 0x5c3b2a,
  logCut: 0xa77a55,
};

type RoofKind = 'gableU' | 'gableV' | 'hip' | 'shed' | 'flat';
interface Block {
  name: string;
  u0: number; u1: number; v0: number; v1: number;
  eave: number;
  ridge: number;
  roof: RoofKind;
  /** Ridge position (v for gableU, u for gableV). */
  at?: number;
  /** Eave and rake overhangs. */
  over?: number;
  rake?: number;
  /** Absolute y above which walls are shingled (Infinity: all plaster). */
  shingleFrom?: number;
  /** Walls hidden by neighbours. */
  hide?: ('u0' | 'u1' | 'v0' | 'v1')[];
  /** Low side for a shed roof ('u1' = slopes down toward u1). */
  low?: 'u0' | 'u1' | 'v0' | 'v1';
  /** Inset of the flat top of a hip roof. */
  inset?: number;
}

// Lidar-fitted blocks (local metres, absolute y).
const BLOCKS: Block[] = [
  { name: 'west wing', u0: -41.5, u1: -23, v0: -2.5, v1: 8.6, eave: 103.3, ridge: 104.9, roof: 'gableU', at: 3.05, shingleFrom: 99.4, hide: ['u1'] },
  { name: 'tower', u0: -23, u1: -16.2, v0: -2.5, v1: 5.3, eave: 107.3, ridge: 108.7, roof: 'gableV', over: 0.75, rake: 0.6 },
  { name: 'entry', u0: -23, u1: -16.2, v0: 5.3, v1: 9.6, eave: 103.2, ridge: 104.0, roof: 'shed', low: 'v1', hide: ['v0'] },
  { name: 'hall wing', u0: -16.2, u1: 4.6, v0: -2.5, v1: 9.3, eave: 104.4, ridge: 106.2, roof: 'gableU', at: 3.4, hide: ['u0'] },
  { name: 'kitchen link', u0: 4.6, u1: 11.0, v0: -2.5, v1: 5.9, eave: 101.3, ridge: 101.3, roof: 'flat', hide: ['u0'] },
  { name: 'north wing', u0: -9.6, u1: 10.0, v0: -28.2, v1: -2.5, eave: 103.4, ridge: 107.4, roof: 'gableV', at: 0.2, shingleFrom: 96.0, hide: ['v1'] },
  { name: 'north lean-to', u0: 10.0, u1: 15.7, v0: -15.6, v1: -2.4, eave: 101.6, ridge: 103.2, roof: 'shed', low: 'u1', shingleFrom: 96.0, hide: ['u0'] },
  { name: 'south lounge', u0: -13.1, u1: -4.5, v0: 9.3, v1: 21.8, eave: 104.9, ridge: 106.8, roof: 'gableV', at: -10.6, hide: ['v0'] },
  { name: 'courtyard link', u0: -4.5, u1: 2.5, v0: 13.6, v1: 21.8, eave: 101.8, ridge: 101.8, roof: 'flat', hide: ['u0'] },
  { name: 'east wing', u0: 2.5, u1: 22.5, v0: 5.9, v1: 21.5, eave: 105.5, ridge: 106.9, roof: 'hip', inset: 2.0, shingleFrom: 101.2 },
  { name: 'east wing south', u0: 7.7, u1: 22.5, v0: 21.5, v1: 36.4, eave: 104.2, ridge: 106.2, roof: 'gableV', at: 15.1, shingleFrom: 100.8, hide: ['v0'] },
];

interface Out {
  stucco: Mesher;
  tile: Mesher;
  wood: Mesher;
  glass: Mesher;
  bronze: Mesher;
  walk: WalkBuilder;
}

// ---- polygon helpers (convex) --------------------------------------------------------------------------------

function clipY(poly: P2[], y: number, keepAbove: boolean): P2[] {
  const out: P2[] = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const ina = keepAbove ? a[1] >= y : a[1] <= y;
    const inb = keepAbove ? b[1] >= y : b[1] <= y;
    if (ina) out.push(a);
    if (ina !== inb) {
      const t = (y - a[1]) / (b[1] - a[1]);
      out.push([a[0] + (b[0] - a[0]) * t, y]);
    }
  }
  return out;
}

function band(poly: P2[], y0: number, y1: number): P2[] {
  return clipY(clipY(poly, y0, true), y1, false);
}

/** A wall in the local frame: from (u, v) point A along unit direction d for len metres, outward normal n. */
interface Wall { a: P2; d: P2; n: P2; len: number }
const wallPt = (w: Wall, s: number, y: number, out = 0): V3 => W(w.a[0] + w.d[0] * s + w.n[0] * out, y, w.a[1] + w.d[1] * s + w.n[1] * out);

/** Fills a convex outline (s, y) on a wall with plaster below `split` and shingle courses above. */
function wallFace(o: Out, w: Wall, outline: P2[], split: number): void {
  const hint = dirW(w.n[0], w.n[1]);
  const fan = (m: Mesher, poly: P2[], color: number) => {
    if (poly.length < 3) return;
    const pts = poly.map(([s, y]) => wallPt(w, s, y));
    m.face(pts, hint, color);
  };
  const ys = outline.map((p) => p[1]);
  const lo = Math.min(...ys), hi = Math.max(...ys);
  if (split > lo) {
    // Plaster, with a slightly darker plinth.
    fan(o.stucco, band(outline, lo, Math.min(split, lo + 0.55)), C.stuccoBase);
    fan(o.stucco, band(outline, lo + 0.55, Math.min(split, hi)), C.stucco);
  }
  if (split < hi) {
    const courseH = 0.24;
    let k = 0;
    for (let y = Math.max(split, lo); y < hi - 1e-3; y += courseH, k++) fan(o.wood, band(outline, y, Math.min(hi, y + courseH)), k % 2 ? C.shingle : C.shingleAlt);
    // Drip board where the shingles start over plaster.
    if (split > lo) {
      const p = band(outline, split - 0.02, split + 0.02);
      if (p.length) {
        const s0 = Math.min(...p.map((q) => q[0])), s1 = Math.max(...p.map((q) => q[0]));
        bar(o.wood, wallPt(w, s0, split, 0.05), wallPt(w, s1, split, 0.05), 0.1, 0.12, C.timber);
      }
    }
  }
}

// ---- windows, doors -------------------------------------------------------------------------------------------

/** A rectangular window (s0..s1, y0..y1) on a wall: glass, green sash frame, muntins, sill. */
function windowRect(o: Out, w: Wall, s0: number, s1: number, y0: number, y1: number, panes: [number, number] = [2, 2]): void {
  const hint = dirW(w.n[0], w.n[1]);
  o.glass.quad(wallPt(w, s0, y0, 0.02), wallPt(w, s1, y0, 0.02), wallPt(w, s1, y1, 0.02), wallPt(w, s0, y1, 0.02), hint, 0xffffff);
  const f = 0.07, d = 0.05;
  bar(o.wood, wallPt(w, s0, y1, d), wallPt(w, s1, y1, d), 0.1, f * 1.4, C.trim);
  bar(o.wood, wallPt(w, s0, y0, d), wallPt(w, s1, y0, d), 0.1, f, C.trim);
  bar(o.wood, wallPt(w, s0 - 0.05, y0 - 0.06, 0.08), wallPt(w, s1 + 0.05, y0 - 0.06, 0.08), 0.16, 0.06, C.trim);
  for (const s of [s0, s1]) strut(o.wood, wallPt(w, s, y0, d), wallPt(w, s, y1, d), f, C.trim);
  for (let i = 1; i < panes[0]; i++) {
    const s = s0 + ((s1 - s0) * i) / panes[0];
    strut(o.wood, wallPt(w, s, y0, d), wallPt(w, s, y1, d), 0.035, C.trim);
  }
  for (let j = 1; j < panes[1]; j++) {
    const y = y0 + ((y1 - y0) * j) / panes[1];
    strut(o.wood, wallPt(w, s0, y, d), wallPt(w, s1, y, d), 0.035, C.trim);
  }
}

/** A round-headed opening: glass (or a dark door) with a sash ring. */
function arched(o: Out, w: Wall, sc: number, width: number, y0: number, spring: number, door: boolean): void {
  const hint = dirW(w.n[0], w.n[1]);
  const r = width / 2;
  const pts: P2[] = [[sc - r, y0], [sc + r, y0], [sc + r, spring]];
  for (let i = 1; i < 10; i++) {
    const t = (i / 10) * Math.PI;
    pts.push([sc + r * Math.cos(t), spring + r * Math.sin(t)]);
  }
  pts.push([sc - r, spring]);
  const m = door ? o.wood : o.glass;
  m.face(pts.map(([s, y]) => wallPt(w, s, y, 0.02)), hint, door ? C.door : 0xffffff);
  // A deep plaster surround reads as the thick wall of the arched entry.
  if (door) {
    for (let i = 1; i + 1 < pts.length; i++) bar(o.stucco, wallPt(w, pts[i][0], pts[i][1], 0.1), wallPt(w, pts[i + 1][0], pts[i + 1][1], 0.1), 0.2, 0.24, C.stuccoBase);
    for (const sj of [sc - r - 0.12, sc + r + 0.12]) bar(o.stucco, wallPt(w, sj, y0, 0.1), wallPt(w, sj, spring, 0.1), 0.2, 0.24, C.stuccoBase);
    bar(o.stucco, wallPt(w, sc - r - 0.3, y0 - 0.1, 0.35), wallPt(w, sc + r + 0.3, y0 - 0.1, 0.35), 0.7, 0.2, C.stuccoBase);
    for (const k of [-0.25, 0.25]) strut(o.wood, wallPt(w, sc + k * r, y0 + 0.05, 0.05), wallPt(w, sc + k * r, spring + Math.sqrt(1 - k * k) * r - 0.1, 0.05), 0.03, C.timber);
  }
  // Frame ring and mullions.
  const d = 0.05;
  for (let i = 1; i + 1 < pts.length; i++) strut(o.wood, wallPt(w, pts[i][0], pts[i][1], d), wallPt(w, pts[i + 1][0], pts[i + 1][1], d), 0.08, C.trim);
  strut(o.wood, wallPt(w, sc - r, y0, d), wallPt(w, sc - r, spring, d), 0.08, C.trim);
  if (!door) {
    for (const k of [-0.5, 0, 0.5]) strut(o.wood, wallPt(w, sc + k * r, y0, d), wallPt(w, sc + k * r, spring + Math.sqrt(1 - k * k) * r - 0.05, d), 0.04, C.trim);
    strut(o.wood, wallPt(w, sc - r, spring, d), wallPt(w, sc + r, spring, d), 0.05, C.trim);
    strut(o.wood, wallPt(w, sc - r, (y0 + spring) / 2, d), wallPt(w, sc + r, (y0 + spring) / 2, d), 0.04, C.trim);
  }
}

// ---- block geometry -------------------------------------------------------------------------------------------

function wallsOf(b: Block): Record<'u0' | 'u1' | 'v0' | 'v1', Wall> {
  return {
    v0: { a: [b.u1, b.v0], d: [-1, 0], n: [0, -1], len: b.u1 - b.u0 },
    v1: { a: [b.u0, b.v1], d: [1, 0], n: [0, 1], len: b.u1 - b.u0 },
    u0: { a: [b.u0, b.v0], d: [0, 1], n: [-1, 0], len: b.v1 - b.v0 },
    u1: { a: [b.u1, b.v1], d: [0, -1], n: [1, 0], len: b.v1 - b.v0 },
  };
}

/** Top outline (s, y) of a wall of a block, from base up to the eave or the gable. */
function wallOutline(b: Block, side: 'u0' | 'u1' | 'v0' | 'v1', base: number): P2[] {
  const w = wallsOf(b)[side];
  const L = w.len;
  const gableEnd = (b.roof === 'gableU' && (side === 'u0' || side === 'u1')) || (b.roof === 'gableV' && (side === 'v0' || side === 'v1'));
  if (gableEnd) {
    // Ridge position along this wall.
    const rAbs = b.at ?? (b.roof === 'gableU' ? (b.v0 + b.v1) / 2 : (b.u0 + b.u1) / 2);
    const start = b.roof === 'gableU' ? (side === 'u0' ? b.v0 : b.v1) : side === 'v1' ? b.u0 : b.u1;
    const sgn = b.roof === 'gableU' ? (side === 'u0' ? 1 : -1) : side === 'v1' ? 1 : -1;
    const rs = (rAbs - start) * sgn;
    return [[0, base], [L, base], [L, b.eave], [rs, b.ridge], [0, b.eave]];
  }
  if (b.roof === 'shed') {
    const lowSide = b.low!;
    const opposite = { u0: 'u1', u1: 'u0', v0: 'v1', v1: 'v0' } as const;
    if (side === lowSide) return [[0, base], [L, base], [L, b.eave], [0, b.eave]];
    if (side === opposite[lowSide]) return [[0, base], [L, base], [L, b.ridge], [0, b.ridge]];
    // Side walls: slope from the high side to the low side along s.
    const towardLow = (side === 'v0' && lowSide === 'u0') || (side === 'v1' && lowSide === 'u1') || (side === 'u0' && lowSide === 'v1') || (side === 'u1' && lowSide === 'v0');
    return towardLow ? [[0, base], [L, base], [L, b.eave], [0, b.ridge]] : [[0, base], [L, base], [L, b.ridge], [0, b.eave]];
  }
  return [[0, base], [L, base], [L, b.eave], [0, b.eave]];
}

/** Roof surfaces, soffits, fascia, rafter tails; walkable copies. */
function roofOf(o: Out, b: Block): void {
  const ov = b.over ?? 0.75, rk = b.rake ?? 0.5, th = 0.2;
  const tile = o.tile, wood = o.wood;
  const quadRoof = (p: V3[], up: boolean) => {
    tile.quad(p[0], p[1], p[2], p[3], [0, up ? 1 : -1, 0], C.tile);
    const q = p.map((v) => [v[0], v[1] - th, v[2]] as V3);
    wood.quad(q[0], q[1], q[2], q[3], [0, -1, 0], C.soffit);
    o.walk.grid([[p[0], p[1]], [p[3], p[2]]]);
  };
  const fascia = (a: V3, c: V3) => bar(wood, [a[0], a[1] - th / 2, a[2]], [c[0], c[1] - th / 2, c[2]], 0.08, th + 0.06, C.timber);
  if (b.roof === 'gableU' || b.roof === 'gableV') {
    const alongU = b.roof === 'gableU';
    // Local coordinates: a = along the ridge, c = across.
    const a0 = (alongU ? b.u0 : b.v0) - rk, a1 = (alongU ? b.u1 : b.v1) + rk;
    const c0 = alongU ? b.v0 : b.u0, c1 = alongU ? b.v1 : b.u1;
    const cr = b.at ?? (c0 + c1) / 2;
    const P = (a: number, c: number, y: number): V3 => (alongU ? W(a, y, c) : W(c, y, a));
    const sl0 = (b.ridge - b.eave) / (cr - c0), sl1 = (b.ridge - b.eave) / (c1 - cr);
    const e0 = b.eave - ov * sl0, e1 = b.eave - ov * sl1;
    quadRoof([P(a0, c0 - ov, e0), P(a1, c0 - ov, e0), P(a1, cr, b.ridge), P(a0, cr, b.ridge)], true);
    quadRoof([P(a1, c1 + ov, e1), P(a0, c1 + ov, e1), P(a0, cr, b.ridge), P(a1, cr, b.ridge)], true);
    bar(tile, P(a0, cr, b.ridge + 0.06), P(a1, cr, b.ridge + 0.06), 0.3, 0.14, C.tileRidge);
    fascia(P(a0, c0 - ov, e0), P(a1, c0 - ov, e0));
    fascia(P(a0, c1 + ov, e1), P(a1, c1 + ov, e1));
    // Bargeboards on the rakes.
    for (const a of [a0, a1]) {
      bar(wood, P(a, c0 - ov, e0 - th / 2), P(a, cr, b.ridge - th / 2), 0.08, th + 0.1, C.timber);
      bar(wood, P(a, cr, b.ridge - th / 2), P(a, c1 + ov, e1 - th / 2), 0.08, th + 0.1, C.timber);
    }
    // Exposed rafter tails along both eaves.
    const n = Math.max(2, Math.round((a1 - a0 - 2 * rk) / 0.7));
    for (let i = 0; i <= n; i++) {
      const a = a0 + rk + ((a1 - a0 - 2 * rk) * i) / n;
      bar(wood, P(a, c0, b.eave - th - 0.02), P(a, c0 - ov + 0.06, e0 - th - 0.02), 0.08, 0.14, C.timber, true);
      bar(wood, P(a, c1, b.eave - th - 0.02), P(a, c1 + ov - 0.06, e1 - th - 0.02), 0.08, 0.14, C.timber, true);
    }
    // Gable-end purlin ends under the rakes.
    for (const f of [0.35, 0.7]) {
      for (const a of [a0, a1]) {
        const inner = a === a0 ? a0 + rk : a1 - rk;
        for (const c of [c0 + (cr - c0) * f, cr + (c1 - cr) * (1 - f)]) {
          const y = c <= cr ? e0 + (b.ridge - e0) * ((c - (c0 - ov)) / (cr - (c0 - ov))) : e1 + (b.ridge - e1) * (((c1 + ov) - c) / ((c1 + ov) - cr));
          bar(wood, P(inner, c, y - th - 0.1), P(a + (a === a0 ? 0.05 : -0.05), c, y - th - 0.1), 0.12, 0.16, C.timber);
        }
      }
    }
    return;
  }
  if (b.roof === 'shed') {
    const ul = b.u0 - ov, uh = b.u1 + ov, vl = b.v0 - ov, vh = b.v1 + ov;
    const run = b.low === 'u0' || b.low === 'u1' ? b.u1 - b.u0 : b.v1 - b.v0;
    const slope = (b.ridge - b.eave) / run;
    const yAt = (u: number, v: number) => {
      switch (b.low) {
        case 'u1': return b.ridge - (u - b.u0) * slope;
        case 'u0': return b.ridge - (b.u1 - u) * slope;
        case 'v1': return b.ridge - (v - b.v0) * slope;
        default: return b.ridge - (b.v1 - v) * slope;
      }
    };
    const P = (u: number, v: number) => W(u, yAt(u, v), v);
    quadRoof([P(ul, vl), P(uh, vl), P(uh, vh), P(ul, vh)], true);
    fascia(P(ul, vh), P(uh, vh));
    fascia(P(ul, vl), P(uh, vl));
    return;
  }
  if (b.roof === 'hip') {
    const u0 = b.u0 - ov, u1 = b.u1 + ov, v0 = b.v0 - ov, v1 = b.v1 + ov;
    const ins = (b.inset ?? 2) + ov;
    const slope = (b.ridge - b.eave) / (ins - ov);
    const ye = b.eave - ov * slope;
    const T = [W(u0 + ins, b.ridge, v0 + ins), W(u1 - ins, b.ridge, v0 + ins), W(u1 - ins, b.ridge, v1 - ins), W(u0 + ins, b.ridge, v1 - ins)];
    const B = [W(u0, ye, v0), W(u1, ye, v0), W(u1, ye, v1), W(u0, ye, v1)];
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      tile.quad(B[i], B[j], T[j], T[i], [0, 1, 0], C.tile);
      const q = [B[i], B[j], T[j], T[i]].map((v) => [v[0], v[1] - th, v[2]] as V3);
      wood.quad(q[0], q[1], q[2], q[3], [0, -1, 0], C.soffit);
      fascia(B[i], B[j]);
      o.walk.grid([[B[i], B[j]], [T[i], T[j]]]);
    }
    tile.quad(T[0], T[1], T[2], T[3], [0, 1, 0], C.tileRidge);
    o.walk.grid([[T[0], T[1]], [T[3], T[2]]]);
    return;
  }
  // Flat: membrane roof with a low plaster parapet.
  const P = (u: number, v: number, y: number) => W(u, y, v);
  o.stucco.quad(P(b.u0, b.v0, b.eave), P(b.u1, b.v0, b.eave), P(b.u1, b.v1, b.eave), P(b.u0, b.v1, b.eave), [0, 1, 0], 0x8d8579);
  for (const [p, q] of [[[b.u0, b.v0], [b.u1, b.v0]], [[b.u1, b.v0], [b.u1, b.v1]], [[b.u1, b.v1], [b.u0, b.v1]], [[b.u0, b.v1], [b.u0, b.v0]]] as [P2, P2][]) {
    bar(o.stucco, P(p[0], p[1], b.eave + 0.2), P(q[0], q[1], b.eave + 0.2), 0.3, 0.4, C.stucco);
  }
  o.walk.grid([[P(b.u0, b.v0, b.eave), P(b.u1, b.v0, b.eave)], [P(b.u0, b.v1, b.eave), P(b.u1, b.v1, b.eave)]]);
}

// ---- glade touches --------------------------------------------------------------------------------------------

/** "The Last Dryad": a slender bronze figure leaning on a stump, on an octagonal base and a plain pedestal. */
function dryad(o: Out, ctx: LandmarkCtx, x: number, z: number, yaw: number): void {
  const g = ctx.heightAt(x, z);
  const s = o.stucco, m = o.bronze;
  s.box(x, z, g - 0.3, g + 1.0, 0.5, 0.5, yaw, C.pedestal);
  s.box(x, z, g + 1.0, g + 1.08, 0.56, 0.56, yaw, C.pedestal);
  m.cylinder(x, z, g + 1.08, g + 1.22, 0.5, 8, C.bronze, true, 0.46);
  const c = Math.cos(yaw), sn = Math.sin(yaw);
  const L = (a: number, b: number, y: number): V3 => [x + c * a - sn * b, g + 1.22 + y, z + sn * a + c * b];
  // Stump behind the figure.
  strut(m, L(-0.12, 0.12, 0), L(-0.05, 0.05, 0.95), 0.26, C.bronze);
  // Legs: one standing, one raised onto the stump.
  strut(m, L(0.12, -0.05, 0), L(0.07, -0.02, 0.85), 0.1, C.bronze);
  strut(m, L(-0.02, 0.0, 0.85), L(-0.12, -0.18, 1.2), 0.11, C.bronze);
  strut(m, L(-0.12, -0.18, 1.2), L(-0.1, 0.02, 0.95), 0.09, C.bronze);
  // Torso, head, raised arms.
  strut(m, L(0.03, -0.01, 0.85), L(0.0, 0.0, 1.45), 0.2, C.bronze);
  strut(m, L(0.0, 0.0, 1.45), L(0.0, 0.0, 1.52), 0.08, C.bronze);
  m.cylinder(L(0, 0.02, 0)[0], L(0, 0.02, 0)[2], g + 1.22 + 1.52, g + 1.22 + 1.74, 0.09, 6, C.bronze, true, 0.07);
  strut(m, L(0.1, 0.0, 1.42), L(0.05, -0.1, 1.72), 0.06, C.bronze);
  strut(m, L(-0.1, 0.0, 1.42), L(0.02, -0.12, 1.7), 0.06, C.bronze);
  ctx.addCollider({ kind: 'box', center: [x, g + 0.4, z], half: [0.56, 0.7, 0.56], yaw: -yaw, walkableTop: true });
}

/** A redwood-trunk bench: a log with a seat and back cut into it. */
function logBench(o: Out, ctx: LandmarkCtx, x: number, z: number, yaw: number): void {
  const g = ctx.heightAt(x, z);
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const len = 2.4, r = 0.45;
  const P = (a: number, b: number, y: number): V3 => [x + c * a - s * b, g + y, z + s * a + c * b];
  const seg = 9;
  // Back half of the log (behind the seat) at full height; front half cut down to the seat.
  for (let i = 0; i < seg; i++) {
    const t0 = (i / seg) * Math.PI * 2, t1 = ((i + 1) / seg) * Math.PI * 2;
    const b0 = Math.cos(t0) * r, b1 = Math.cos(t1) * r;
    const y0 = r + Math.sin(t0) * r, y1 = r + Math.sin(t1) * r;
    const cut = (b: number, y: number) => (b < -0.05 ? Math.min(y, 0.45) : y);
    const q = [P(-len / 2, b0, cut(b0, y0)), P(len / 2, b0, cut(b0, y0)), P(len / 2, b1, cut(b1, y1)), P(-len / 2, b1, cut(b1, y1))];
    o.wood.quad(q[0], q[1], q[2], q[3], [-s * (b0 + b1), (y0 + y1) / 2 - r, c * (b0 + b1)], C.bark);
  }
  o.wood.quad(P(-len / 2, -r, 0.45), P(len / 2, -r, 0.45), P(len / 2, -0.05, 0.45), P(-len / 2, -0.05, 0.45), [0, 1, 0], C.logCut);
  o.wood.quad(P(-len / 2, -0.05, 0.45), P(len / 2, -0.05, 0.45), P(len / 2, -0.05, 2 * r - 0.02), P(-len / 2, -0.05, 2 * r - 0.02), [-s * -1, 0, c * -1], C.logCut);
  for (const e of [-1, 1]) {
    const pts: V3[] = [];
    for (let i = 0; i < seg; i++) {
      const t = (i / seg) * Math.PI * 2;
      const b = Math.cos(t) * r, y = r + Math.sin(t) * r;
      pts.push(P((e * len) / 2, b, b < -0.05 ? Math.min(y, 0.45) : y));
    }
    o.wood.face(pts, [c * e, 0, s * e], C.logCut);
  }
  ctx.addCollider({ kind: 'box', center: [x, g + 0.25, z], half: [len / 2, 0.25, r], yaw: -yaw, walkableTop: true });
}

/** The Henry Morse Stephens memorial: a bronze plaque set on a rock. */
function plaqueRock(o: Out, ctx: LandmarkCtx, x: number, z: number, facing: number): void {
  const g = ctx.heightAt(x, z);
  const geo = new THREE.IcosahedronGeometry(0.5, 0);
  const pos = geo.getAttribute('position');
  const tris: V3[] = [];
  for (let i = 0; i < pos.count; i++) tris.push([x + pos.getX(i) * 1.15, g + 0.12 + pos.getY(i) * 0.8, z + pos.getZ(i) * 0.95]);
  for (let i = 0; i < tris.length; i += 3) {
    const cx = (tris[i][0] + tris[i + 1][0] + tris[i + 2][0]) / 3 - x, cy = (tris[i][1] + tris[i + 1][1] + tris[i + 2][1]) / 3 - g - 0.12, cz = (tris[i][2] + tris[i + 1][2] + tris[i + 2][2]) / 3 - z;
    o.stucco.tri(tris[i], tris[i + 1], tris[i + 2], [cx, cy, cz], i % 2 ? C.rock : 0x635e56);
  }
  const fx = Math.sin(facing), fz = -Math.cos(facing);
  const px = x + fx * 0.5, pz = z + fz * 0.5;
  const sx = -fz, sz = fx;
  o.bronze.quad([px - sx * 0.22, g + 0.2, pz - sz * 0.22], [px + sx * 0.22, g + 0.2, pz + sz * 0.22], [px + sx * 0.22, g + 0.5, pz + sz * 0.22], [px - sx * 0.22, g + 0.5, pz - sz * 0.22], [fx, 0.3, fz], 0x6b5a3a);
  ctx.addCollider({ kind: 'cylinder', center: [x, z], radius: 0.8, yMin: g - 0.3, yMax: g + 0.85, walkableTop: true });
}

// ---- views ----------------------------------------------------------------------------------------------------

const views: LandmarkView[] = [
  {
    // From the lawn, the club behind the glade's big oak (Cal Alumni Association photo angle).
    name: 'Faculty Glade with the Faculty Club',
    pos: [124.0, 99.34, 72.0],
    target: [160.0, 101.5, 36.0],
  },
  {
    // The 2009 Commons panorama angle: pergola and terrace, the tower, the arched window of the lounge.
    name: 'the tower, pergola and arched window from the glade path',
    pos: [141.0, 99.93, 63.0],
    target: [158.5, 101.5, 36.0],
  },
  {
    name: 'creek side, brown shingle',
    pos: [178.0, 100.2, -16.0],
    target: [168.0, 101.0, 8.0],
  },
];

// ---- build ----------------------------------------------------------------------------------------------------

function build(ctx: LandmarkCtx): THREE.Object3D {
  const o: Out = { stucco: new Mesher(), tile: new Mesher(), wood: new Mesher(), glass: new Mesher(), bronze: new Mesher(), walk: new WalkBuilder() };
  const ground = (u: number, v: number) => ctx.heightAt(X(u, v), Z(u, v));
  const baseOf = (b: Block) => {
    let lo = Infinity;
    for (let i = 0; i <= 4; i++) for (let j = 0; j <= 4; j++) lo = Math.min(lo, ground(b.u0 + ((b.u1 - b.u0) * i) / 4, b.v0 + ((b.v1 - b.v0) * j) / 4));
    return lo - 0.4;
  };
  const bases: Record<string, number> = {};
  for (const b of BLOCKS) {
    const base = baseOf(b);
    bases[b.name] = base;
    const walls = wallsOf(b);
    for (const side of ['u0', 'u1', 'v0', 'v1'] as const) {
      if (b.hide?.includes(side)) continue;
      wallFace(o, walls[side], wallOutline(b, side, base), b.shingleFrom ?? Infinity);
    }
    roofOf(o, b);
    const ring: [number, number][] = [[b.u0, b.v0], [b.u1, b.v0], [b.u1, b.v1], [b.u0, b.v1]];
    ctx.addCollider({ kind: 'prism', polygon: ring.map(([u, v]) => [X(u, v), Z(u, v)]), yMin: base, yMax: b.roof === 'flat' ? b.eave : b.eave - 0.05, walkableTop: b.roof === 'flat' });
  }
  const B = Object.fromEntries(BLOCKS.map((b) => [b.name, b])) as Record<string, Block>;
  const wl = (name: string, side: 'u0' | 'u1' | 'v0' | 'v1') => wallsOf(B[name])[side];
  const g = (u: number, v: number) => ground(u, v);

  // ---- west wing: big ground-floor windows to the terrace, shingled upper storey with casements ----
  {
    const w = wl('west wing', 'u0'); // west gable end, toward the glade
    const y0 = g(-41.5, 3) + 0.7;
    windowRect(o, w, 2.2, 8.9, y0, y0 + 2.4, [6, 2]);
    windowRect(o, w, 2.6, 4.4, 100.0, 101.4, [2, 2]);
    windowRect(o, w, 6.7, 8.5, 100.0, 101.4, [2, 2]);
    windowRect(o, w, 4.9, 6.2, 102.0, 103.0, [2, 1]);
    const s = wl('west wing', 'v1'); // south side, on the terrace
    for (const sc of [3.0, 7.0, 11.0, 15.0]) windowRect(o, s, sc - 0.85, sc + 0.85, g(-41.5 + sc, 8.6) + 0.4, g(-41.5 + sc, 8.6) + 2.8, [3, 3]);
    for (const sc of [2.5, 6.0, 9.5, 13.0, 16.2]) windowRect(o, s, sc - 0.55, sc + 0.55, 100.2, 101.6, [2, 2]);
    const n = wl('west wing', 'v0');
    for (const sc of [2.5, 6.0, 9.5, 13.0, 16.0]) {
      windowRect(o, n, sc - 0.6, sc + 0.6, 97.3, 98.9, [2, 2]);
      windowRect(o, n, sc - 0.55, sc + 0.55, 100.3, 101.6, [2, 2]);
    }
  }
  // ---- pergola and terrace walls on the glade side of the west wing ----
  {
    const vW = 12.6, yT = 99.4;
    for (let u = -41.0; u <= -23.4; u += 2.2) {
      const [x, z] = [X(u, vW), Z(u, vW)];
      o.wood.box(x, z, g(u, vW) - 0.2, yT, 0.11, 0.11, -TH, C.timber);
      bar(o.wood, W(u, yT + 0.1, 8.6), W(u, yT + 0.1, vW + 0.6), 0.12, 0.24, C.timber);
    }
    bar(o.wood, W(-41.4, yT - 0.08, vW), W(-23.2, yT - 0.08, vW), 0.18, 0.22, C.timber);
    for (let v = 9.4; v < vW + 0.4; v += 0.8) bar(o.wood, W(-41.6, yT + 0.3, v), W(-23.1, yT + 0.3, v), 0.06, 0.08, C.timber);
    // Low plaster terrace walls stepping with the ground; a gap for the path.
    // Each wall runs 0.95 m above the ground at its ends, in ~3 m pieces so it steps with the slope.
    const wallAt = (u0: number, u1: number, v0: number, v1: number) => {
      const n = Math.max(1, Math.round(Math.hypot(u1 - u0, v1 - v0) / 3));
      for (let i = 0; i < n; i++) {
        const ua = u0 + ((u1 - u0) * i) / n, ub = u0 + ((u1 - u0) * (i + 1)) / n;
        const va = v0 + ((v1 - v0) * i) / n, vb = v0 + ((v1 - v0) * (i + 1)) / n;
        const yTop = Math.max(g(ua, va), g(ub, vb)) + 0.95, yBot = Math.min(g(ua, va), g(ub, vb)) - 0.3;
        const a = W(ua, (yTop + yBot) / 2, va), b2 = W(ub, (yTop + yBot) / 2, vb);
        bar(o.stucco, a, b2, 0.32, yTop - yBot, C.stucco);
        bar(o.stucco, [a[0], yTop + 0.04, a[2]], [b2[0], yTop + 0.04, b2[2]], 0.4, 0.08, C.stuccoBase);
        const len = Math.hypot(b2[0] - a[0], b2[2] - a[2]);
        ctx.addCollider({ kind: 'box', center: [(a[0] + b2[0]) / 2, (yTop + yBot) / 2, (a[2] + b2[2]) / 2], half: [len / 2, (yTop - yBot) / 2, 0.16], yaw: Math.atan2(-(b2[2] - a[2]), b2[0] - a[0]), walkableTop: true });
      }
    };
    wallAt(-42.2, -33.5, vW + 0.9, vW + 0.9);
    wallAt(-31.5, -22.9, vW + 0.9, vW + 0.9);
    wallAt(-42.2, -42.2, -1.0, vW + 0.9);
    wallAt(-22.9, -22.9, 9.6, vW + 0.9);
  }
  // ---- tower: paired windows under the south gable, single windows on the sides; chimney beside it ----
  {
    const s = wl('tower', 'v1');
    windowRect(o, s, 1.6, 3.2, 105.0, 106.6, [2, 2]);
    windowRect(o, s, 3.6, 5.2, 105.0, 106.6, [2, 2]);
    windowRect(o, wl('tower', 'v0'), 2.6, 4.2, 105.0, 106.6, [2, 2]);
    windowRect(o, wl('tower', 'u0'), 3.0, 4.6, 105.0, 106.4, [2, 2]);
    windowRect(o, wl('tower', 'u1'), 3.2, 4.8, 105.0, 106.4, [2, 2]);
    const cx = X(-15.3, 1.3), cz = Z(-15.3, 1.3);
    o.stucco.box(cx, cz, 103.5, 110.1, 0.7, 0.6, -TH, C.stucco);
    o.stucco.box(cx, cz, 110.1, 110.35, 0.8, 0.7, -TH, C.stuccoBase);
    ctx.addCollider({ kind: 'box', center: [cx, 106.8, cz], half: [0.7, 3.3, 0.6], yaw: TH, walkableTop: true });
  }
  // ---- entry: arched door under the tower, lantern ----
  {
    const s = wl('entry', 'v1');
    const yb = g(-19.6, 9.6) + 0.05;
    arched(o, s, 3.4, 1.4, yb, yb + 1.95, true);
    windowRect(o, s, 0.6, 1.6, yb + 0.9, yb + 2.2, [2, 2]);
    windowRect(o, s, 5.2, 6.2, yb + 0.9, yb + 2.2, [2, 2]);
    const lp = W(-19.6 + 1.0, yb + 2.65, 9.6 + 0.25);
    o.bronze.box(lp[0], lp[2], lp[1] - 0.2, lp[1] + 0.12, 0.12, 0.12, -TH, 0x30302c);
    ctx.addLamp(lp[0], lp[1] - 0.05, lp[2], { intensity: 0.8 });
  }
  // ---- hall wing: clerestory band under the south eave, ground-floor windows; north side windows ----
  {
    // s runs from u = -16.2 eastward; the lounge (u -13.1..-4.5) stands in front of the middle part.
    const s = wl('hall wing', 'v1');
    const clere = [0.8, 2.15, 12.5, 13.75, 15.0, 16.25, 17.5, 18.75, 20.0];
    for (const sc of clere) windowRect(o, s, sc - 0.45, sc + 0.45, 102.7, 103.85, [1, 2]);
    for (const sc of [13.6, 16.6, 19.6]) windowRect(o, s, sc - 0.8, sc + 0.8, g(-16.2 + sc, 9.3) + 0.9, g(-16.2 + sc, 9.3) + 3.0, [3, 3]);
    const n = wl('hall wing', 'v0');
    for (let i = 0; i < 6; i++) windowRect(o, n, 13.4 + i * 1.3, 14.2 + i * 1.3, 102.6, 103.8, [1, 2]);
    windowRect(o, wl('hall wing', 'u1'), 4.3, 7.5, 102.0, 103.9, [4, 2]);
  }
  // ---- south lounge: the large arched window toward the glade, clerestory band above ----
  {
    const w = wl('south lounge', 'u0');
    const yb = g(-13.1, 15.5) + 0.8;
    arched(o, w, 6.25, 3.0, yb, yb + 2.6, false);
    for (const sc of [1.6, 10.9]) windowRect(o, w, sc - 0.7, sc + 0.7, yb + 0.3, yb + 2.4, [2, 3]);
    for (let i = 0; i < 6; i++) windowRect(o, w, 1.0 + i * 1.9, 1.8 + i * 1.9, 103.3, 104.5, [1, 2]);
    const s = wl('south lounge', 'v1');
    for (const sc of [2.0, 6.6]) windowRect(o, s, sc - 0.75, sc + 0.75, g(-13.1 + sc, 21.8) + 0.9, g(-13.1 + sc, 21.8) + 2.9, [2, 3]);
    windowRect(o, s, 4.0, 5.1, 103.3, 104.9, [2, 2]);
    const cx = X(-10.6, 14.4), cz = Z(-10.6, 14.4);
    o.stucco.box(cx, cz, 105.0, 108.4, 0.6, 0.55, -TH, C.stucco);
    o.stucco.box(cx, cz, 108.4, 108.6, 0.7, 0.65, -TH, C.stuccoBase);
  }
  // ---- east wing and its south gable: plaster below, shingle above, casements ----
  {
    const e = wl('east wing', 'u1');
    for (let i = 0; i < 6; i++) {
      const sc = 1.5 + i * 2.5;
      windowRect(o, e, sc - 0.6, sc + 0.6, g(22.5, 21.5 - sc) + 1.0, g(22.5, 21.5 - sc) + 2.6, [2, 2]);
      windowRect(o, e, sc - 0.55, sc + 0.55, 102.4, 104.0, [2, 2]);
    }
    const nw = wl('east wing', 'v0');
    for (let i = 0; i < 7; i++) windowRect(o, nw, 1.5 + i * 2.7, 2.6 + i * 2.7, 102.4, 104.0, [2, 2]);
    const s = wl('east wing south', 'v1');
    for (const sc of [3.0, 7.4, 11.8]) {
      windowRect(o, s, sc - 0.75, sc + 0.75, g(7.7 + sc, 36.4) + 1.0, g(7.7 + sc, 36.4) + 2.7, [2, 3]);
      windowRect(o, s, sc - 0.6, sc + 0.6, 101.6, 103.3, [2, 2]);
    }
    windowRect(o, s, 6.9, 7.9, 104.4, 105.4, [2, 1]);
    for (const side of ['u0', 'u1'] as const) {
      const w = wl('east wing south', side);
      for (let i = 0; i < 5; i++) {
        const sc = 1.6 + i * 2.8;
        windowRect(o, w, sc - 0.55, sc + 0.55, 101.6, 103.2, [2, 2]);
      }
    }
  }
  // ---- north wing (creek side): shingled, two storeys of casements ----
  {
    const n = wl('north wing', 'v0');
    for (const sc of [3.0, 6.5, 13.1, 16.6]) {
      windowRect(o, n, sc - 0.7, sc + 0.7, 97.0, 98.8, [2, 2]);
      windowRect(o, n, sc - 0.6, sc + 0.6, 100.0, 101.6, [2, 2]);
    }
    windowRect(o, n, 9.1, 10.5, 103.6, 104.8, [2, 1]);
    for (const side of ['u0', 'u1'] as const) {
      const w = wl('north wing', side);
      for (let i = 0; i < 6; i++) {
        const sc = 2.2 + i * 4.0;
        windowRect(o, w, sc - 0.65, sc + 0.65, 97.1, 98.8, [2, 2]);
        windowRect(o, w, sc - 0.6, sc + 0.6, 100.0, 101.6, [2, 2]);
      }
    }
    const lt = wl('north lean-to', 'u1');
    for (let i = 0; i < 4; i++) windowRect(o, lt, 1.4 + i * 3.1, 2.5 + i * 3.1, 97.6, 99.4, [2, 2]);
    // Upper balcony on the east side toward the creek, with an outside stair down to the path (2015 photo).
    const yB = 99.7, u0 = 10.0, u1 = 11.4, v0 = -27.6, v1 = -16.2;
    const P = (u: number, v: number, y: number) => W(u, y, v);
    o.wood.quad(P(u0, v0, yB), P(u0, v1, yB), P(u1, v1, yB), P(u1, v0, yB), [0, 1, 0], 0x6d5641);
    o.wood.quad(P(u0, v0, yB - 0.25), P(u0, v1, yB - 0.25), P(u1, v1, yB - 0.25), P(u1, v0, yB - 0.25), [0, -1, 0], C.soffit);
    bar(o.wood, P(u1, v0, yB - 0.12), P(u1, v1, yB - 0.12), 0.1, 0.26, C.timber);
    for (let v = v0 + 0.2; v <= v1; v += 2.8) {
      o.wood.box(X(u1 - 0.1, v), Z(u1 - 0.1, v), ground(u1 - 0.1, v) - 0.2, yB + 1.0, 0.09, 0.09, -TH, C.timber);
    }
    bar(o.wood, P(u1 - 0.05, v0, yB + 1.0), P(u1 - 0.05, v1, yB + 1.0), 0.1, 0.08, C.timber);
    for (let v = v0 + 0.15; v < v1; v += 0.16) strut(o.wood, P(u1 - 0.05, v, yB), P(u1 - 0.05, v, yB + 1.0), 0.035, C.timber);
    for (const v of [v0, v1]) bar(o.wood, P(u0, v, yB + 1.0), P(u1, v, yB + 1.0), 0.08, 0.08, C.timber);
    o.walk.grid([[P(u0, v0, yB), P(u0, v1, yB)], [P(u1, v0, yB), P(u1, v1, yB)]]);
    ctx.addCollider({ kind: 'box', center: [X(u1 - 0.05, (v0 + v1) / 2), yB + 0.5, Z(u1 - 0.05, (v0 + v1) / 2)], half: [0.06, 0.5, (v1 - v0) / 2], yaw: TH });
    // Stair from the north end of the balcony down along the wall toward the creek path.
    const sv0 = v0, sv1 = v0 - 5.2, yG = ground(u0 + 0.6, sv1);
    const steps = Math.max(6, Math.round((yB - yG) / 0.19));
    for (let i = 0; i < steps; i++) {
      const v = sv0 + ((sv1 - sv0) * (i + 0.5)) / steps, y = yB - ((yB - yG) * (i + 1)) / steps;
      o.wood.box(X(u0 + 0.6, v), Z(u0 + 0.6, v), y - 0.06, y, 0.55, Math.abs(sv1 - sv0) / steps / 2 + 0.03, -TH, 0x6d5641);
    }
    for (const du of [0.05, 1.15]) {
      bar(o.wood, P(u0 + du, sv0, yB - 0.15), P(u0 + du, sv1, yG - 0.15), 0.07, 0.3, C.timber);
      bar(o.wood, P(u0 + du, sv0, yB + 0.95), P(u0 + du, sv1, yG + 0.95), 0.07, 0.07, C.timber);
    }
    o.walk.grid([[P(u0, sv0, yB), P(u0 + 1.2, sv0, yB)], [P(u0, sv1, yG), P(u0 + 1.2, sv1, yG)]]);
  }
  // ---- porch between the lounge and the east wing (flat roof on timber posts) ----
  {
    const y = 101.6;
    for (const [u, v] of [[0.6, 31.0], [4.0, 31.0], [7.5, 31.0], [0.6, 26.0]] as P2[]) o.wood.box(X(u, v), Z(u, v), g(u, v) - 0.2, y, 0.12, 0.12, -TH, C.timber);
    const P = (u: number, v: number, yy: number) => W(u, yy, v);
    o.tile.quad(P(0.2, 21.8, y + 0.25), P(7.7, 21.8, y + 0.25), P(7.7, 31.5, y), P(0.2, 31.5, y), [0, 1, 0], C.tile);
    o.wood.quad(P(0.2, 21.8, y + 0.07), P(7.7, 21.8, y + 0.07), P(7.7, 31.5, y - 0.18), P(0.2, 31.5, y - 0.18), [0, -1, 0], C.soffit);
    bar(o.wood, P(0.2, 31.5, y - 0.08), P(7.7, 31.5, y - 0.08), 0.1, 0.25, C.timber);
    bar(o.wood, P(0.2, 21.8, y + 0.1), P(0.2, 31.5, y - 0.1), 0.1, 0.25, C.timber);
    o.walk.grid([[P(0.2, 21.8, y + 0.25), P(7.7, 21.8, y + 0.25)], [P(0.2, 31.5, y), P(7.7, 31.5, y)]]);
  }

  // ---- Faculty Glade ----
  dryad(o, ctx, 93.5, 34.0, 0.6);
  logBench(o, ctx, 116.5, 96.5, -3.05);
  plaqueRock(o, ctx, 121.9, 76.9, (308 * Math.PI) / 180);

  // ---- meshes ----
  const group = new THREE.Group();
  group.name = 'faculty-club';
  const mats: Record<keyof Omit<Out, 'walk'>, THREE.Material> = {
    stucco: vcFrom(ctx.mats.stucco, { roughness: 0.95 }),
    tile: vcFrom(ctx.mats.redTile, { roughness: 0.8 }),
    wood: vcFrom(ctx.mats.wood, { roughness: 0.85 }),
    glass: ctx.mats.glass,
    bronze: vcFrom(ctx.mats.copper, { roughness: 0.55, metalness: 0.35 }),
  };
  let tris = 0;
  for (const k of Object.keys(mats) as (keyof typeof mats)[]) {
    const m = o[k];
    if (!m.triangles) continue;
    tris += m.triangles;
    const geo = m.geometry();
    if (k === 'glass') geo.deleteAttribute('color');
    const mesh = new THREE.Mesh(geo, mats[k]);
    mesh.name = `faculty-club-${k}`;
    group.add(mesh);
  }
  const walk = o.walk.mesh();
  walk.name = 'faculty-club-roofs';
  group.add(walk);
  ctx.addWalkable(walk);
  group.userData = { tris, bases };
  return group;
}

const facultyClub: Landmark = {
  id: 'faculty-club',
  name: 'The Faculty Club',
  replaces: ['Faculty Club'],
  views,
  // The data's plain bench where the log bench stands.
  clearProps: [{ x: 117.42, z: 95.93, r: 1.2 }],
  build,
};

export default facultyClub;
