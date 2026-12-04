/**
 * Strawberry Creek bridges: the footbridges and small road bridges where campus paths cross the open creek
 * (the Sather Gate bridge is part of the sather-gate landmark and is not repeated here).
 *
 * Positions: every bridge is an OpenStreetMap way tagged bridge=yes (way ids below), projected into world
 * metres; deck heights come from the USGS 3DEP 2021 lidar ground model under each end, so decks meet the paths.
 * Crossing the open creek checked by intersecting world.json `paths` with `creeks`.
 *
 * Which bridge is which, materials and dates:
 * - Loafer's Guide to the campus (C. Dougherty, 1987-94), https://loafersguide.github.io/guide/existing-campus/ :
 *   south fork: "first two bridges ... near the Senior Men's Hall and Men's Faculty Club" (OSM: wood);
 *   "the class of 1910 gave the concrete arch bridge between Faculty Glade and the science buildings";
 *   "the next bridge, a concrete arch with metal railings ... designed by ... Thomas D. Church, and built in
 *   1966"; "the lovely brick and iron class of 1923 bridge" (Stephens Hall to Faculty Glade); "the paved bridge
 *   from Moses to Barrows Halls" (Eshleman Road); "two wooden footbridges flank the back of Anthony Hall";
 *   "a high masonry arch, built in 1967 ... with masonry terraces"; "the bay tree bridge, with a hole in the
 *   middle, surrounded by a bench, through which a large tree grows" (OSM "Octagon Bridge"); "a concrete car
 *   bridge" (Campanile Way at West Circle); "the concrete war memorial bridge, with its Star of David railings,
 *   into the Eucalyptus Grove" (OSM "Star of David Bridge"); "a long wooden skew bridge from BART" (OSM Grinnell
 *   Pathway, surface=wood). North fork: "two more wooden footbridges ... east of Giannini"; "two bridges are
 *   wooden - one for cars and people, between Moffitt Library and Wellman Hall" (OSM Wickson Road,
 *   surface=wood) "and the next just for people".
 * - Class of 1910 Bridge: OSM way 234529362 (architect Bakewell and Brown, start_date 1911). University of
 *   California Chronicle (1911): "of concrete, from plans drawn by John Bakewell '93, and Arthur Brown, Jr.,
 *   '96"; a Roman arch on the South Drive walk, "nine steps will lead to an arched bridge across the creek";
 *   Latin inscription over the portal crediting Phoebe Apperson Hearst
 *   (https://laudatortemporisacti.blogspot.com/2017/07/an-embarrassing-mistake.html shows the panel).
 * - Wooden footbridges: photos (life.berkeley.edu 2025 "Spring Instagrammable Places"; Sasaki "UC Berkeley
 *   virtual open house" EWC_2) show weathered redwood decks with X-braced rails between square posts on
 *   concrete abutments. The masonry arch: SF Chronicle photo (Getty 1408440835) shows brown rubble stone
 *   spandrels, a smooth concrete arch ring, a low stone parapet, check dams and rubble terrace walls.
 * - Creek channel: "rock-lined" South Fork (1934) and check dams, https://creeks.berkeley.edu/creeks-and-watersheds/strawberry-creek/history
 *
 * Not found in sources (estimated from photos and the lidar): exact widths, span lengths, rail heights.
 */
import * as THREE from 'three';
import type { Landmark, LandmarkCtx, LandmarkView } from '../types';
import { Mesher, WalkBuilder, type P2, type V3 } from '../memorial-stadium/kit';
import { bar, strut, slab, tiledFace, vcFrom, hash01, shade } from './kit';

type Kind = 'wood' | 'woodCar' | 'stoneArch' | 'hearst' | 'church' | 'brick' | 'road' | 'star' | 'octagon';

export interface BridgeSpec {
  /** OSM way id. */
  osm: string;
  name: string;
  kind: Kind;
  a: P2;
  b: P2;
  /** Deck width (m). */
  w: number;
  /** Extension beyond each OSM end (m). */
  ext?: number;
  /** Rise of the deck at mid-span (m). */
  camber?: number;
  /** Deck top above the ground at the ends (m). */
  lift?: number;
}

export const BRIDGES: BridgeSpec[] = [
  // South fork, upstream to downstream.
  { osm: 'w1224670945', name: 'footbridge by Senior Hall', kind: 'wood', a: [191.7, 7.7], b: [189.1, 2.6], w: 1.8, ext: 0.7, lift: 0.1 },
  { osm: 'w1224670947', name: 'footbridge north of the Faculty Club', kind: 'wood', a: [173.6, -7.7], b: [167.0, -4.9], w: 1.8, ext: 0.4 },
  { osm: 'w234529362', name: 'Class of 1910 Bridge', kind: 'hearst', a: [112.7, 18.8], b: [100.5, 9.3], w: 3.0, ext: 0.3 },
  { osm: 'w311059222', name: 'Faculty Glade arch bridge (1966)', kind: 'church', a: [55.4, 47.3], b: [67.2, 55.6], w: 2.4, camber: 0.3 },
  { osm: 'w311059213', name: 'Class of 1923 Bridge', kind: 'brick', a: [61.3, 77.7], b: [45.5, 82.4], w: 3.0, camber: 0.25 },
  { osm: 'w234529354', name: 'Eshleman Road bridge', kind: 'road', a: [12.5, 141.4], b: [11.5, 132.1], w: 6.0, lift: 0.3 },
  { osm: 'w1034706078', name: 'footbridge behind Anthony Hall (east)', kind: 'wood', a: [-34.9, 134.7], b: [-29.0, 142.7], w: 1.8 },
  { osm: 'w760603473', name: 'footbridge behind Anthony Hall (west)', kind: 'wood', a: [-51.4, 144.2], b: [-52.3, 138.0], w: 1.8 },
  { osm: 'w312023662', name: 'masonry arch bridge (1967)', kind: 'stoneArch', a: [-258.6, 219.1], b: [-257.4, 230.7], w: 2.6, camber: 0.35 },
  { osm: 'w245284612', name: 'Octagon Bridge', kind: 'octagon', a: [-344.9, 193.3], b: [-344.6, 202.1], w: 2.4, lift: 0.25 },
  { osm: 'w314578480', name: 'Campanile Way bridge at West Circle', kind: 'road', a: [-363.0, 194.5], b: [-358.2, 186.9], w: 6.0, lift: 0.3 },
  { osm: 'w1368012867', name: 'West Circle sidewalk bridge', kind: 'road', a: [-354.1, 189.1], b: [-359.3, 196.7], w: 2.0, lift: 0.25 },
  { osm: 'w109187412', name: 'Star of David Bridge', kind: 'star', a: [-464.5, 148.9], b: [-454.9, 145.2], w: 6.5, ext: 0.8 },
  { osm: 'w109187418', name: 'Hilgard Way bridge', kind: 'wood', a: [-510.5, 92.5], b: [-513.4, 97.7], w: 3.2, ext: 0.8, lift: 0.25 },
  { osm: 'w234529359', name: 'Grinnell Pathway bridge', kind: 'wood', a: [-626.4, 156.4], b: [-612.6, 153.6], w: 2.4, ext: 0.5 },
  // North fork.
  { osm: 'w109187414', name: 'North Fork footbridge by University House', kind: 'wood', a: [-351.6, -230.7], b: [-344.7, -226.5], w: 1.8 },
  { osm: 'w1224670953', name: 'North Fork footbridge east of Giannini', kind: 'wood', a: [-323.5, -141.0], b: [-315.2, -137.2], w: 1.8, lift: 0.2 },
  // 5.3 m (not the 4.8 estimated): Wickson Road's two traffic lanes run over it, ±1.6 m off the centre line.
  { osm: 'w109187427', name: 'Wickson Road bridge', kind: 'woodCar', a: [-352.8, -70.5], b: [-342.2, -66.7], w: 5.3 },
  { osm: 'w1236396874', name: 'Wickson Road footbridge', kind: 'wood', a: [-354.6, -67.5], b: [-343.2, -63.3], w: 1.6 },
  { osm: 'w109187411', name: 'North Fork footbridge by Moffitt', kind: 'wood', a: [-361.4, -45.0], b: [-369.9, -45.1], w: 1.8, lift: 0.2 },
];

// ---- palette (sRGB) ----------------------------------------------------------------------------------------
const C = {
  plank: 0x7d6650,
  plankAlt: 0x6f5a46,
  timber: 0x6a4f39,
  timberDark: 0x4f3a2a,
  railWood: 0x76583e,
  concrete: 0xb3ada2,
  concreteLight: 0xc4beb2,
  concreteDark: 0x8f8a81,
  concreteDeck: 0xa29d94,
  asphalt: 0x67655f,
  metal: 0x2f3236,
  brick: 0x9a5540,
  brickDeck: 0x8e4e3b,
  rubble: [0x9b8770, 0x8a7560, 0xa89580, 0x7d6b58, 0xb09a82, 0x947f69, 0x86766a, 0xa08060],
  rubbleCap: 0x8a8174,
  bench: 0x7a5c41,
};


/** A bridge's local frame: u along the deck from the (extended) start, v across, deck profile from the lidar. */
class Frame {
  readonly a: P2;
  readonly d: P2;
  readonly n: P2;
  readonly L: number;
  readonly half: number;
  readonly yaw: number;
  private prof: { u: number; y: number }[] = [];
  camber = 0;

  constructor(readonly spec: BridgeSpec, readonly ctx: LandmarkCtx) {
    const ext = spec.ext ?? 0.4;
    const dx = spec.b[0] - spec.a[0], dz = spec.b[1] - spec.a[1];
    const l = Math.hypot(dx, dz);
    this.d = [dx / l, dz / l];
    this.n = [-this.d[1], this.d[0]];
    this.a = [spec.a[0] - this.d[0] * ext, spec.a[1] - this.d[1] * ext];
    this.L = l + 2 * ext;
    this.half = spec.w / 2;
    this.yaw = Math.atan2(-this.d[1], this.d[0]);
  }

  P(u: number, v: number): P2 {
    return [this.a[0] + this.d[0] * u + this.n[0] * v, this.a[1] + this.d[1] * u + this.n[1] * v];
  }
  W(u: number, v: number, y: number): V3 {
    const [x, z] = this.P(u, v);
    return [x, y, z];
  }
  g(u: number, v = 0): number {
    const [x, z] = this.P(u, v);
    return this.ctx.heightAt(x, z);
  }
  /** Highest ground across the deck width at u. */
  gMax(u: number, pad = 0): number {
    return Math.max(this.g(u, -this.half - pad), this.g(u, 0), this.g(u, this.half + pad));
  }
  /** Lowest ground across the deck width (and a margin) at u. */
  gMin(u: number, pad = 0.6): number {
    return Math.min(this.g(u, -this.half - pad), this.g(u, 0), this.g(u, this.half + pad));
  }
  /** Outward side vector for side s (+1 / -1). */
  side(s: number): V3 {
    return [this.n[0] * s, 0, this.n[1] * s];
  }
  along(): V3 {
    return [this.d[0], 0, this.d[1]];
  }

  /**
   * Default deck: straight between the path ground at both (extended) ends, plus lift and camber. Where the
   * ground pokes through the middle of the span the camber grows to clear it; near the ends the bank may
   * meet the deck edge, as real banks do.
   */
  autoProfile(): void {
    const lift = this.spec.lift ?? 0.06;
    this.camber = this.spec.camber ?? 0;
    const y0 = this.g(0) + lift, y1 = this.g(this.L) + lift;
    this.prof = [{ u: 0, y: y0 }, { u: this.L, y: y1 }];
    let need = this.camber;
    for (let u = 0.15 * this.L; u <= 0.85 * this.L; u += 0.25) {
      const t = u / this.L, k = 4 * t * (1 - t);
      const lin = y0 + (y1 - y0) * t;
      need = Math.max(need, (this.gMax(u) + 0.05 - lin) / k);
    }
    this.camber = Math.min(need, Math.max(this.camber, 0.6));
    let bump = 0;
    for (let u = 0.15 * this.L; u <= 0.85 * this.L; u += 0.25) bump = Math.max(bump, this.gMax(u) + 0.05 - this.y(u));
    if (bump > 0) this.prof = [{ u: 0, y: y0 + bump }, { u: this.L, y: y1 + bump }];
  }
  setProfile(p: { u: number; y: number }[], camber = 0): void {
    this.prof = p;
    this.camber = camber;
  }
  /** Deck top at u. */
  y(u: number): number {
    const p = this.prof;
    let y = p[p.length - 1].y;
    if (u <= p[0].u) y = p[0].y;
    else {
      for (let i = 0; i + 1 < p.length; i++) {
        if (u <= p[i + 1].u) {
          const t = (u - p[i].u) / Math.max(1e-6, p[i + 1].u - p[i].u);
          y = p[i].y + (p[i + 1].y - p[i].y) * t;
          break;
        }
      }
    }
    const t = Math.max(0, Math.min(1, u / this.L));
    return y + this.camber * 4 * t * (1 - t);
  }
  /** Sample positions along the deck (every ~step m, always including both ends and given breaks). */
  samples(step = 0.5, u0 = 0, u1 = this.L, extra: number[] = []): number[] {
    const n = Math.max(1, Math.ceil((u1 - u0) / step));
    const s = new Set<number>();
    for (let i = 0; i <= n; i++) s.add(+(u0 + ((u1 - u0) * i) / n).toFixed(4));
    for (const e of extra) if (e > u0 && e < u1) s.add(+e.toFixed(4));
    return [...s].sort((p, q) => p - q);
  }
}

interface Out {
  m: Record<'wood' | 'stone' | 'concrete' | 'brick' | 'metal', Mesher>;
  walk: WalkBuilder;
  ctx: LandmarkCtx;
}

// ---- common parts -----------------------------------------------------------------------------------------

/** Deck slab: top (optionally tinted per plank), both edges, underside. */
function deckSlab(F: Frame, m: Mesher, thick: number, top: number, edge: number, opts: { planks?: number; alt?: number; u0?: number; u1?: number; half?: number } = {}): void {
  const u0 = opts.u0 ?? 0, u1 = opts.u1 ?? F.L, h = opts.half ?? F.half;
  const us = opts.planks ? F.samples(opts.planks, u0, u1) : F.samples(0.75, u0, u1);
  for (let i = 0; i + 1 < us.length; i++) {
    const p = us[i], q = us[i + 1];
    const c = opts.planks && opts.alt !== undefined ? (hash01(i * 31 + Math.round(F.a[0] * 7)) < 0.5 ? top : opts.alt) : top;
    const yp = F.y(p), yq = F.y(q);
    m.quad(F.W(p, -h, yp), F.W(q, -h, yq), F.W(q, h, yq), F.W(p, h, yp), [0, 1, 0], c);
    m.quad(F.W(p, -h, yp - thick), F.W(q, -h, yq - thick), F.W(q, h, yq - thick), F.W(p, h, yp - thick), [0, -1, 0], edge);
    for (const s of [-1, 1]) m.quad(F.W(p, s * h, yp - thick), F.W(q, s * h, yq - thick), F.W(q, s * h, yq), F.W(p, s * h, yp), F.side(s), edge);
  }
  for (const [u, sgn] of [[u0, -1], [u1, 1]] as const) {
    const y = F.y(u);
    m.quad(F.W(u, -h, y - thick), F.W(u, h, y - thick), F.W(u, h, y), F.W(u, -h, y), [F.d[0] * sgn, 0, F.d[1] * sgn], edge);
  }
}

/** Invisible walkable surface along the deck. */
function walkDeck(F: Frame, walk: WalkBuilder, u0 = 0, u1 = F.L, half = F.half, step = 0.5): void {
  const rows = F.samples(step, u0, u1).map((u) => [F.W(u, -half, F.y(u)), F.W(u, half, F.y(u))]);
  walk.grid(rows);
}

/** Rail colliders along both sides, split into ~4 m boxes so sloped decks stay tight. */
function railColliders(F: Frame, ctx: LandmarkCtx, v: number, h: number, u0 = 0, u1 = F.L, thick = 0.12): void {
  const n = Math.max(1, Math.ceil((u1 - u0) / 4));
  for (let i = 0; i < n; i++) {
    const p = u0 + ((u1 - u0) * i) / n, q = u0 + ((u1 - u0) * (i + 1)) / n;
    const yp = F.y(p), yq = F.y(q);
    const lo = Math.min(yp, yq), hi = Math.max(yp, yq) + h;
    for (const s of [-1, 1]) {
      const [x, z] = F.P((p + q) / 2, s * v);
      ctx.addCollider({ kind: 'box', center: [x, (lo + hi) / 2, z], half: [(q - p) / 2, (hi - lo) / 2, thick / 2], yaw: F.yaw });
    }
  }
}

/** Concrete abutment blocks under both deck ends, down into the bank. */
function abutments(F: Frame, m: Mesher, depthBelowDeck: number, color: number, len = 0.7, pad = 0.15): void {
  for (const [u0, u1] of [[-0.1, len], [F.L - len, F.L + 0.1]]) {
    const uc = (u0 + u1) / 2;
    const [x, z] = F.P(uc, 0);
    const top = Math.min(F.y(u0), F.y(u1)) - depthBelowDeck;
    const bot = Math.min(F.gMin(u0), F.gMin(u1)) - 0.6;
    if (top - bot < 0.05) continue;
    m.box(x, z, bot, top, (u1 - u0) / 2, F.half + pad, Math.atan2(F.d[1], F.d[0]), color);
  }
}

// ---- wooden footbridges -------------------------------------------------------------------------------------

function woodBridge(F: Frame, o: Out): void {
  const m = o.m.wood;
  F.autoProfile();
  const h = F.half;
  deckSlab(F, m, 0.1, C.plank, C.timberDark, { planks: 0.32, alt: C.plankAlt });
  // Two stringers.
  for (const s of [-1, 1]) {
    const v = s * (h - 0.28);
    bar(m, F.W(-0.05, v, F.y(0) - 0.25), F.W(F.L + 0.05, v, F.y(F.L) - 0.25), 0.18, 0.3, C.timberDark);
  }
  abutments(F, o.m.concrete, 0.4, C.concreteDark, 0.6);
  // Long spans get a timber bent in the middle.
  if (F.L > 11) {
    const um = F.L / 2;
    const bed = F.gMin(um, 0);
    for (const s of [-1, 1]) {
      const [x, z] = F.P(um, s * (h - 0.28));
      m.box(x, z, bed - 0.3, F.y(um) - 0.4, 0.12, 0.12, 0, C.timberDark);
    }
    bar(m, F.W(um, -h, F.y(um) - 0.45), F.W(um, h, F.y(um) - 0.45), 0.2, 0.18, C.timberDark);
  }
  // Rails: square posts, top and bottom rails, an X between each pair of posts.
  const bays = Math.max(2, Math.round(F.L / 1.55));
  const railH = 1.05;
  for (const s of [-1, 1]) {
    const v = s * (h - 0.05);
    const us: number[] = [];
    for (let i = 0; i <= bays; i++) us.push(0.12 + ((F.L - 0.24) * i) / bays);
    for (const u of us) {
      const [x, z] = F.P(u, v);
      m.box(x, z, F.y(u) - 0.3, F.y(u) + railH, 0.055, 0.055, Math.atan2(F.d[1], F.d[0]), C.timber);
    }
    for (let i = 0; i < bays; i++) {
      const p = us[i], q = us[i + 1];
      const yb = (u: number) => F.y(u) + 0.16, yt = (u: number) => F.y(u) + railH - 0.08;
      bar(m, F.W(p, v, yt(p) + 0.03), F.W(q, v, yt(q) + 0.03), 0.13, 0.065, C.railWood, true);
      bar(m, F.W(p, v, yb(p)), F.W(q, v, yb(q)), 0.07, 0.07, C.railWood, true);
      strut(m, F.W(p, v, yb(p)), F.W(q, v, yt(q)), 0.05, C.timber);
      strut(m, F.W(p, v, yt(p)), F.W(q, v, yb(q)), 0.05, C.timber);
    }
  }
  walkDeck(F, o.walk);
  railColliders(F, o.ctx, h - 0.05, railH);
}

function woodCarBridge(F: Frame, o: Out): void {
  const m = o.m.wood;
  F.autoProfile();
  const h = F.half;
  deckSlab(F, m, 0.16, C.plank, C.timberDark, { planks: 0.3, alt: C.plankAlt });
  for (const v of [-h + 0.4, -h / 3, h / 3, h - 0.4]) bar(m, F.W(-0.05, v, F.y(0) - 0.34), F.W(F.L + 0.05, v, F.y(F.L) - 0.34), 0.25, 0.36, C.timberDark);
  abutments(F, o.m.concrete, 0.5, C.concreteDark, 0.8, 0.3);
  const bays = Math.max(2, Math.round(F.L / 2.1));
  for (const s of [-1, 1]) {
    const v = s * (h - 0.12);
    // Wheel guard.
    bar(m, F.W(0, s * (h - 0.35), F.y(0) + 0.12), F.W(F.L, s * (h - 0.35), F.y(F.L) + 0.12), 0.25, 0.24, C.timber);
    const us: number[] = [];
    for (let i = 0; i <= bays; i++) us.push(0.15 + ((F.L - 0.3) * i) / bays);
    for (const u of us) {
      const [x, z] = F.P(u, v);
      m.box(x, z, F.y(u) - 0.3, F.y(u) + 1.1, 0.1, 0.1, Math.atan2(F.d[1], F.d[0]), C.timber);
    }
    bar(m, F.W(us[0], v, F.y(0) + 1.05), F.W(us[bays], v, F.y(F.L) + 1.05), 0.16, 0.12, C.railWood);
    bar(m, F.W(us[0], v, F.y(0) + 0.6), F.W(us[bays], v, F.y(F.L) + 0.6), 0.1, 0.16, C.railWood);
  }
  walkDeck(F, o.walk);
  railColliders(F, o.ctx, h - 0.12, 1.1);
}

// ---- arches -------------------------------------------------------------------------------------------------

interface Arch { u0: number; u1: number; ys: number; yc: number; at(u: number): number }

/** Fits a segmental arch to the ravine under the deck: springs where the banks rise to near the deck. */
function fitArch(F: Frame, uLo: number, uHi: number, crownDepth: number, clear = 0.9): Arch | null {
  let uMin = (uLo + uHi) / 2, gm = Infinity;
  for (let u = uLo; u <= uHi; u += 0.25) {
    const g = F.g(u);
    if (g < gm) { gm = g; uMin = u; }
  }
  const deckAt = (u: number) => F.y(u) - crownDepth;
  let u0 = uMin, u1 = uMin;
  while (u0 > uLo && F.g(u0) < deckAt(u0) - clear) u0 -= 0.25;
  while (u1 < uHi && F.g(u1) < deckAt(u1) - clear) u1 += 0.25;
  u0 = Math.max(uLo, u0 - 0.4);
  u1 = Math.min(uHi, u1 + 0.4);
  const ys = gm + 0.25;
  const um = (u0 + u1) / 2;
  const yc = deckAt(um);
  const rise = yc - ys;
  if (rise < 0.35 || u1 - u0 < 1.5) return null;
  const half = (u1 - u0) / 2;
  const R = (half * half + rise * rise) / (2 * rise);
  const cy = yc - R;
  return { u0, u1, ys, yc, at: (u) => (u <= u0 || u >= u1 ? ys : cy + Math.sqrt(Math.max(0, R * R - (u - um) ** 2))) };
}

/**
 * Solid bridge body: side faces from the arch (or the bank) up to the parapet top, the arch soffit, the arch
 * ring band, and the inner parapet faces. `tile` paints the outer faces (rubble, brick or plain concrete).
 */
function archBody(
  F: Frame, o: Out, arch: Arch | null, opts: {
    body: Mesher; ring: Mesher; ringColor: number; soffit: number; parapetH: number; parapetT: number;
    palette: number[]; cellW: number; cellH: number; inner: number; cap: Mesher; capColor: number; capOver?: number;
    u0?: number; u1?: number;
  },
): void {
  const { body, parapetH, parapetT } = opts;
  const u0 = opts.u0 ?? 0, u1 = opts.u1 ?? F.L;
  const outer = F.half + parapetT;
  const len = u1 - u0;
  const ringT = 0.28;
  const bottom = (u: number) => {
    if (arch && u > arch.u0 && u < arch.u1) return arch.at(u) + ringT;
    return Math.min(F.gMin(u, 0.2), F.y(u) - 0.5) - 0.4;
  };
  const top = (u: number) => F.y(u) + parapetH;
  for (const s of [-1, 1]) {
    const o0 = F.W(u0, s * outer, 0);
    tiledFace(body, o0, F.along(), len, (q) => bottom(u0 + q), (q) => top(u0 + q), F.side(s), opts.palette, opts.cellW, opts.cellH, Math.round(F.a[0] * 13 + s * 7), 0.5);
    // Inner parapet face.
    if (parapetH > 0.05) {
      const us = F.samples(0.8, u0, u1);
      for (let i = 0; i + 1 < us.length; i++) {
        const p = us[i], q = us[i + 1];
        body.quad(F.W(p, s * F.half, F.y(p)), F.W(q, s * F.half, F.y(q)), F.W(q, s * F.half, top(q)), F.W(p, s * F.half, top(p)), F.side(-s), opts.inner);
      }
      // Coping.
      const over = opts.capOver ?? 0.04;
      const cs = F.samples(1.2, u0, u1);
      for (let i = 0; i + 1 < cs.length; i++) {
        const p = cs[i], q = cs[i + 1];
        const vm = s * (F.half + parapetT / 2);
        bar(opts.cap, F.W(p, vm, top(p) + 0.05), F.W(q, vm, top(q) + 0.05), parapetT + 2 * over, 0.1, opts.capColor, i > 0 && i < cs.length - 2);
      }
    }
    // Ends of the parapet walls.
    for (const [u, sg] of [[u0, -1], [u1, 1]] as const) {
      body.quad(F.W(u, s * F.half, bottom(u)), F.W(u, s * outer, bottom(u)), F.W(u, s * outer, top(u)), F.W(u, s * F.half, top(u)), [F.d[0] * sg, 0, F.d[1] * sg], opts.inner);
    }
  }
  if (!arch) return;
  // Arch ring (slightly proud of the face) and soffit.
  const us = F.samples(0.35, arch.u0, arch.u1);
  for (const s of [-1, 1]) {
    const v = s * (outer + 0.03);
    for (let i = 0; i + 1 < us.length; i++) {
      const p = us[i], q = us[i + 1];
      opts.ring.quad(F.W(p, v, arch.at(p)), F.W(q, v, arch.at(q)), F.W(q, v, arch.at(q) + ringT), F.W(p, v, arch.at(p) + ringT), F.side(s), opts.ringColor);
      opts.ring.quad(F.W(p, v, arch.at(p)), F.W(q, v, arch.at(q)), F.W(q, s * outer, arch.at(q)), F.W(p, s * outer, arch.at(p)), [0, -1, 0], opts.ringColor);
    }
  }
  for (let i = 0; i + 1 < us.length; i++) {
    const p = us[i], q = us[i + 1];
    opts.ring.quad(F.W(p, -outer, arch.at(p)), F.W(q, -outer, arch.at(q)), F.W(q, outer, arch.at(q)), F.W(p, outer, arch.at(p)), [0, -1, 0], opts.soffit);
  }
  // Springing pads down to the creek bed.
  for (const u of [arch.u0, arch.u1]) {
    const [x, z] = F.P(u, 0);
    const low = Math.min(arch.ys - 0.8, F.gMin(u, 0.4) - 0.3);
    o.m.concrete.box(x, z, low, arch.ys + 0.05, 0.35, outer + 0.05, Math.atan2(F.d[1], F.d[0]), shade(opts.ringColor, 0.85));
  }
}

interface Crossing { x: number; z: number; tx: number; tz: number; u: number; bed: number; lowBed: number }

/** Where the creek centreline crosses the deck, its direction there, and the bed height (and the lowest bed
 * within 10 m along the creek, for crossings where the lidar ground spans the creek like a dam). */
function crossing(F: Frame, ctx: LandmarkCtx): Crossing | null {
  let best: { d: number; x: number; z: number; tx: number; tz: number; ci: number; s: number } | null = null;
  const mid = F.P(F.L / 2, 0);
  ctx.world.creeks.forEach((c, ci) => {
    let s = 0;
    for (let i = 0; i + 1 < c.points.length; i++) {
      const [ax, az] = c.points[i], [bx, bz] = c.points[i + 1];
      const L = Math.hypot(bx - ax, bz - az);
      if (L < 1e-6) continue;
      const t = Math.max(0, Math.min(1, ((mid[0] - ax) * (bx - ax) + (mid[1] - az) * (bz - az)) / (L * L)));
      const x = ax + (bx - ax) * t, z = az + (bz - az) * t;
      const d = Math.hypot(x - mid[0], z - mid[1]);
      if (!best || d < best.d) best = { d, x, z, tx: (bx - ax) / L, tz: (bz - az) / L, ci, s: s + t * L };
      s += L;
    }
  });
  if (!best) return null;
  const b: { d: number; x: number; z: number; tx: number; tz: number; ci: number; s: number } = best;
  if (b.d > 6) return null;
  const pts = ctx.world.creeks[b.ci].points;
  let lowBed = Infinity;
  for (let ds = -10; ds <= 10; ds += 1) {
    let s = b.s + ds;
    for (let i = 0; i + 1 < pts.length; i++) {
      const L = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
      if (s <= L || i === pts.length - 2) {
        const t = Math.max(0, Math.min(1, s / L));
        lowBed = Math.min(lowBed, ctx.heightAt(pts[i][0] + (pts[i + 1][0] - pts[i][0]) * t, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * t));
        break;
      }
      s -= L;
    }
  }
  const u = (b.x - F.a[0]) * F.d[0] + (b.z - F.a[1]) * F.d[1];
  return { x: b.x, z: b.z, tx: b.tx, tz: b.tz, u, bed: ctx.heightAt(b.x, b.z), lowBed };
}

/** Rubble retaining walls along both banks of the creek, upstream and downstream of a crossing. */
function channelWalls(F: Frame, o: Out, len: number, offset: number, palette: number[]): void {
  const ctx = o.ctx;
  const cr = crossing(F, ctx);
  if (!cr) return;
  const { x, z, tx, tz, bed } = cr;
  const nx = -tz, nz = tx;
  const barrel = F.half + 0.6;
  // Distance along the creek from the crossing to just outside the bridge faces.
  const cosA = Math.abs(tx * F.d[0] + tz * F.d[1]);
  const sinA = Math.sqrt(Math.max(0.05, 1 - cosA * cosA));
  const start = barrel / sinA;
  const m = o.m.stone;
  for (const dir of [-1, 1]) {
    for (const side of [-1, 1]) {
      const ox = x + tx * dir * start + nx * side * offset, oz = z + tz * dir * start + nz * side * offset;
      const a: V3 = [tx * dir, 0, tz * dir];
      const top = (s: number) => ctx.heightAt(ox + a[0] * s + nx * side * 0.25, oz + a[2] * s + nz * side * 0.25) + 0.08;
      const bottom = () => bed - 0.35;
      const hint: V3 = [-nx * side, 0, -nz * side];
      tiledFace(m, [ox, 0, oz], a, len, bottom, (s) => Math.max(bed + 0.3, top(s)), hint, palette, 0.55, 0.38, Math.round(ox * 3 + oz), 0.5);
      // Wall cap and a plain back face (seen only where the bank is lower than the wall).
      const n = Math.max(1, Math.round(len / 1.5));
      for (let i = 0; i < n; i++) {
        const s0 = (len * i) / n, s1 = (len * (i + 1)) / n;
        const t0 = Math.max(bed + 0.3, top(s0)), t1 = Math.max(bed + 0.3, top(s1));
        const p0: V3 = [ox + a[0] * s0 + nx * side * 0.2, t0, oz + a[2] * s0 + nz * side * 0.2];
        const p1: V3 = [ox + a[0] * s1 + nx * side * 0.2, t1, oz + a[2] * s1 + nz * side * 0.2];
        bar(m, p0, p1, 0.45, 0.1, C.rubbleCap);
        const b0: V3 = [ox + a[0] * s0 + nx * side * 0.4, bed - 0.35, oz + a[2] * s0 + nz * side * 0.4];
        const b1: V3 = [ox + a[0] * s1 + nx * side * 0.4, bed - 0.35, oz + a[2] * s1 + nz * side * 0.4];
        m.quad(b0, b1, [b1[0], t1, b1[2]], [b0[0], t0, b0[2]], [nx * side, 0, nz * side], palette[0]);
      }
    }
  }
}

function stoneArchBridge(F: Frame, o: Out): void {
  F.autoProfile();
  const arch = fitArch(F, 0.8, F.L - 0.8, 0.55);
  archBody(F, o, arch, {
    body: o.m.stone, ring: o.m.concrete, ringColor: C.concreteLight, soffit: C.concreteDark, parapetH: 0.5, parapetT: 0.38,
    palette: C.rubble, cellW: 0.5, cellH: 0.36, inner: 0x76685a, cap: o.m.stone, capColor: C.rubbleCap,
  });
  deckSlab(F, o.m.concrete, 0.12, C.concreteDeck, C.concreteDark);
  channelWalls(F, o, 5, 1.45, C.rubble);
  walkDeck(F, o.walk);
  railColliders(F, o.ctx, F.half + 0.19, 0.5, 0, F.L, 0.38);
}

/** Class of 1910 Bridge: concrete arch, nine steps up to a Roman arch on the South Drive walk. */
function hearstBridge(F: Frame, o: Out): { arch: V3; gateU: number } {
  const c = o.m.concrete;
  // Level deck from the south bank; nine steps climb the north bank to the arch on the South Drive walk.
  const yL = F.gMax(0) + 0.05;
  const tread = 0.45;
  const uTop = F.L - 0.3; // the OSM end: head of the steps
  const yTop = F.gMax(uTop + 0.9) + 0.03;
  const riser = (yTop - yL) / 9;
  const uS0 = uTop - 8 * tread;
  // The walk follows the middle of each tread; it runs on past the OSM end through the arch.
  F.setProfile([{ u: 0, y: yL }, { u: uS0 - 0.2, y: yL }, { u: uS0 + tread / 2, y: yL + riser }, { u: uTop + tread / 2, y: yTop }, { u: F.L + 2.5, y: yTop }]);
  const arch = fitArch(F, 0.6, uS0, 0.5);
  archBody(F, o, arch, {
    body: c, ring: c, ringColor: C.concreteLight, soffit: C.concreteDark, parapetH: 0.95, parapetT: 0.3,
    palette: [C.concrete, shade(C.concrete, 0.96), shade(C.concrete, 1.03)], cellW: 1.6, cellH: 0.9, inner: C.concrete,
    cap: c, capColor: C.concreteLight, u1: uS0 + 0.4,
  });
  deckSlab(F, c, 0.15, C.concreteDeck, C.concreteDark, { u1: uS0 + 0.4 });
  // Steps, with cheek walls each side.
  for (let i = 0; i < 9; i++) {
    const ua = uS0 + i * tread, ub = uS0 + (i + 1) * tread + (i === 8 ? 2.6 : 0);
    const y = yL + riser * (i + 1);
    const [x, z] = F.P((ua + ub) / 2, 0);
    c.box(x, z, yL - 0.4, y, (ub - ua) / 2, F.half, Math.atan2(F.d[1], F.d[0]), i % 2 ? C.concreteDeck : shade(C.concreteDeck, 1.04));
  }
  for (const s of [-1, 1]) {
    const v = s * (F.half + 0.15);
    const p0 = F.W(uS0 + 0.2, v, yL + riser), p1 = F.W(uTop + 0.6, v, yTop);
    bar(c, p0, p1, 0.3, 1.9, C.concrete, false, C.concreteLight);
  }
  // Roman arch on the walk: two piers, a round arch, an attic with the inscription panel.
  const gateU = uTop + 1.0;
  const depth = 0.9;
  const open = F.half - 0.1;
  const wide = open + 0.95;
  const spring = 2.35;
  const archR = open;
  const top = spring + archR + 1.45;
  const yG = yTop;
  const outline: P2[] = [[-wide, 0], [wide, 0], [wide, top], [-wide, top]];
  const hole: P2[] = [[-open, 0]];
  for (let i = 0; i <= 12; i++) {
    const t = Math.PI - (i / 12) * Math.PI;
    hole.push([open * Math.cos(t), spring + archR * Math.sin(t)]);
  }
  hole.push([open, 0]);
  hole.reverse();
  const at = (s: number, t: number, k: number): V3 => F.W(gateU + (k - 0.5) * depth, s, yG + t);
  slab(c, outline, [hole.slice(0, -1)], at, [-F.d[0], 0, -F.d[1]], C.concreteLight, C.concrete);
  // Plinths, impost bands, cornice, attic panel, keystone.
  const yawG = Math.atan2(F.d[1], F.d[0]);
  for (const s of [-1, 1]) {
    const [x, z] = F.P(gateU, s * (open + wide) / 2);
    c.box(x, z, yG - 0.3, yG + 0.45, depth / 2 + 0.06, (wide - open) / 2 + 0.06, yawG, C.concrete);
    c.box(x, z, yG + spring - 0.12, yG + spring + 0.06, depth / 2 + 0.04, (wide - open) / 2 + 0.04, yawG, C.concrete);
  }
  {
    const [x, z] = F.P(gateU, 0);
    c.box(x, z, yG + top - 0.55, yG + top - 0.4, depth / 2 + 0.08, wide + 0.08, yawG, C.concrete);
    c.box(x, z, yG + top, yG + top + 0.16, depth / 2 + 0.1, wide + 0.1, yawG, C.concreteLight);
    c.box(x, z, yG + spring + archR - 0.05, yG + spring + archR + 0.45, depth / 2 + 0.03, 0.2, yawG, C.concreteLight);
  }
  // Inscription panel with incised lines (five lines of capitals), on both faces.
  for (const k of [-1, 1]) {
    const u = gateU + k * (depth / 2 + 0.012);
    const t0 = spring + archR + 0.5, t1 = top - 0.62;
    const pw = Math.min(wide - 0.35, 1.9);
    c.quad(F.W(u, -pw, yG + t0), F.W(u, pw, yG + t0), F.W(u, pw, yG + t1), F.W(u, -pw, yG + t1), [F.d[0] * k, 0, F.d[1] * k], 0xc9c3b7);
    for (let line = 0; line < 5; line++) {
      const ty = t1 - 0.1 - ((t1 - t0 - 0.2) * (line + 0.5)) / 5;
      const lw = line === 4 ? pw * 0.65 : pw - 0.12;
      const u2 = u + k * 0.004;
      c.quad(F.W(u2, -lw, yG + ty - 0.035), F.W(u2, lw, yG + ty - 0.035), F.W(u2, lw, yG + ty + 0.035), F.W(u2, -lw, yG + ty + 0.035), [F.d[0] * k, 0, F.d[1] * k], 0x8f897e);
    }
  }
  // Gate colliders: the two piers; the walk passes through the opening.
  for (const s of [-1, 1]) {
    const [x, z] = F.P(gateU, s * (open + wide) / 2);
    o.ctx.addCollider({ kind: 'box', center: [x, yG + top / 2, z], half: [depth / 2, top / 2, (wide - open) / 2], yaw: F.yaw, walkableTop: true });
  }
  const [gx, gz] = F.P(gateU, 0);
  o.ctx.addCollider({ kind: 'box', center: [gx, yG + (spring + archR + 0.2 + top) / 2, gz], half: [depth / 2, (top - spring - archR - 0.2) / 2, wide], yaw: F.yaw, walkableTop: true });
  channelWalls(F, o, 3.5, 1.45, C.rubble);
  walkDeck(F, o.walk, 0, F.L + 2.5);
  railColliders(F, o.ctx, F.half + 0.15, 0.95, 0, uS0 + 0.4, 0.3);
  railColliders(F, o.ctx, F.half + 0.15, 1.0, uS0 + 0.4, uTop + 0.9, 0.3);
  return { arch: F.W(gateU, 0, yG + 2.5), gateU };
}

/** Metal railing: posts, top and mid rails, optional pickets. */
function metalRail(F: Frame, m: Mesher, v: number, h: number, opts: { pitch?: number; pickets?: number; u0?: number; u1?: number; base?: number } = {}): void {
  const u0 = opts.u0 ?? 0.1, u1 = opts.u1 ?? F.L - 0.1, base = opts.base ?? 0;
  const n = Math.max(1, Math.round((u1 - u0) / (opts.pitch ?? 1.6)));
  const us: number[] = [];
  for (let i = 0; i <= n; i++) us.push(u0 + ((u1 - u0) * i) / n);
  for (const u of us) {
    const [x, z] = F.P(u, v);
    m.box(x, z, F.y(u) + base - 0.05, F.y(u) + base + h, 0.03, 0.03, Math.atan2(F.d[1], F.d[0]), C.metal);
  }
  for (let i = 0; i < n; i++) {
    const p = us[i], q = us[i + 1];
    bar(m, F.W(p, v, F.y(p) + base + h), F.W(q, v, F.y(q) + base + h), 0.06, 0.05, C.metal, true);
    bar(m, F.W(p, v, F.y(p) + base + 0.12), F.W(q, v, F.y(q) + base + 0.12), 0.04, 0.04, C.metal, true);
    if (opts.pickets) {
      const k = Math.max(1, Math.round((q - p) / opts.pickets));
      for (let j = 1; j < k; j++) {
        const u = p + ((q - p) * j) / k;
        const [x, z] = F.P(u, v);
        m.box(x, z, F.y(u) + base + 0.12, F.y(u) + base + h, 0.011, 0.011, Math.atan2(F.d[1], F.d[0]), C.metal);
      }
    } else {
      bar(m, F.W(p, v, F.y(p) + base + h * 0.55), F.W(q, v, F.y(q) + base + h * 0.55), 0.03, 0.03, C.metal, true);
    }
  }
}

function churchBridge(F: Frame, o: Out): void {
  F.autoProfile();
  const arch = fitArch(F, 0.6, F.L - 0.6, 0.35, 0.6);
  archBody(F, o, arch, {
    body: o.m.concrete, ring: o.m.concrete, ringColor: C.concreteLight, soffit: C.concreteDark, parapetH: 0.12, parapetT: 0.1,
    palette: [C.concrete, shade(C.concrete, 0.97)], cellW: 2, cellH: 1.2, inner: C.concrete, cap: o.m.concrete, capColor: C.concreteLight,
  });
  deckSlab(F, o.m.concrete, 0.12, C.concreteDeck, C.concreteDark);
  for (const s of [-1, 1]) metalRail(F, o.m.metal, s * (F.half + 0.05), 1.0, { base: 0.12 });
  walkDeck(F, o.walk);
  railColliders(F, o.ctx, F.half + 0.05, 1.1);
}

function brickBridge(F: Frame, o: Out): void {
  F.autoProfile();
  const arch = fitArch(F, 0.8, F.L - 0.8, 0.45, 0.6);
  archBody(F, o, arch, {
    body: o.m.brick, ring: o.m.concrete, ringColor: C.concreteLight, soffit: C.concreteDark, parapetH: 0.45, parapetT: 0.3,
    palette: [C.brick], cellW: 3, cellH: 3, inner: shade(C.brick, 0.95),
    cap: o.m.concrete, capColor: C.concreteLight,
  });
  deckSlab(F, o.m.brick, 0.1, C.brickDeck, shade(C.brick, 0.85));
  for (const s of [-1, 1]) metalRail(F, o.m.metal, s * (F.half + 0.15), 0.6, { base: 0.5, pitch: 1.8, pickets: 0.14 });
  walkDeck(F, o.walk);
  railColliders(F, o.ctx, F.half + 0.15, 1.15, 0, F.L, 0.3);
}

function roadBridge(F: Frame, o: Out): void {
  F.autoProfile();
  const c = o.m.concrete;
  const narrow = F.spec.w < 3;
  deckSlab(F, c, 0.3, C.concreteDeck, C.concreteDark);
  if (narrow) {
    for (const s of [-1, 1]) metalRail(F, o.m.metal, s * (F.half - 0.04), 1.0);
    railColliders(F, o.ctx, F.half - 0.04, 1.05);
  } else {
    // Concrete curbs and parapets.
    for (const s of [-1, 1]) {
      const v = s * (F.half - 0.15);
      const us = F.samples(2.5);
      for (let i = 0; i + 1 < us.length; i++) {
        const p = us[i], q = us[i + 1];
        bar(c, F.W(p, v, F.y(p) + 0.4), F.W(q, v, F.y(q) + 0.4), 0.3, 0.95, C.concrete, i > 0 && i < us.length - 2, C.concreteLight);
      }
    }
    railColliders(F, o.ctx, F.half - 0.15, 0.85, 0, F.L, 0.3);
  }
  abutments(F, c, 0.25, C.concreteDark, 0.5, 0);
  // Where the lidar ground runs across the creek at deck level (the deck was measured as ground), close the
  // sides with concrete headwalls down to the creek bed nearby, with the dark mouth of the opening.
  const cr = crossing(F, o.ctx);
  if (cr && !narrow) {
    const yD = F.y(cr.u);
    const bed = Math.min(cr.bed, cr.lowBed + 0.3);
    if (yD - bed > 1.0) {
      const span = 2.6, u0 = cr.u - span / 2 - 0.6, u1 = cr.u + span / 2 + 0.6;
      for (const s of [-1, 1]) {
        const v = s * (F.half + 0.02);
        const face: P2[] = [[u0, bed - 0.3], [u1, bed - 0.3], [u1, F.y(u1) - 0.02], [u0, F.y(u0) - 0.02]];
        const mouth: P2[] = [[cr.u - span / 2, bed - 0.1], [cr.u + span / 2, bed - 0.1], [cr.u + span / 2, yD - 0.55], [cr.u - span / 2, yD - 0.55]];
        slab(c, face, [mouth], (uu, yy, k) => F.W(uu, v + s * k * 0.3, yy), F.side(-s), C.concrete, C.concreteDark, { front: false });
        c.quad(F.W(mouth[0][0], v, mouth[0][1]), F.W(mouth[1][0], v, mouth[1][1]), F.W(mouth[2][0], v, mouth[2][1]), F.W(mouth[3][0], v, mouth[3][1]), F.side(s), 0x1c1d1e);
      }
    }
  }
  walkDeck(F, o.walk);
}

/** Star of David Bridge: concrete deck and posts; metal panels, each with a six-pointed star. */
function starBridge(F: Frame, o: Out): void {
  F.autoProfile();
  const c = o.m.concrete, m = o.m.metal;
  deckSlab(F, c, 0.35, C.concreteDeck, C.concreteDark);
  const arch = fitArch(F, 0.8, F.L - 0.8, 0.45, 0.5);
  archBody(F, o, arch, {
    body: c, ring: c, ringColor: C.concreteLight, soffit: C.concreteDark, parapetH: 0.18, parapetT: 0.25,
    palette: [C.concrete, shade(C.concrete, 0.97)], cellW: 2, cellH: 1, inner: C.concrete, cap: c, capColor: C.concreteLight,
  });
  const n = Math.max(2, Math.round((F.L - 0.4) / 2.2));
  const yawB = Math.atan2(F.d[1], F.d[0]);
  for (const s of [-1, 1]) {
    const v = s * (F.half + 0.12);
    const us: number[] = [];
    for (let i = 0; i <= n; i++) us.push(0.2 + ((F.L - 0.4) * i) / n);
    for (const [i, u] of us.entries()) {
      const [x, z] = F.P(u, v);
      const endPost = i === 0 || i === n;
      c.box(x, z, F.y(u), F.y(u) + (endPost ? 1.25 : 1.05), endPost ? 0.28 : 0.15, endPost ? 0.28 : 0.15, yawB, C.concreteLight);
    }
    for (let i = 0; i < n; i++) {
      const p = us[i] + 0.16, q = us[i + 1] - 0.16;
      const base = 0.18;
      bar(m, F.W(p, v, F.y(p) + 0.98), F.W(q, v, F.y(q) + 0.98), 0.05, 0.05, C.metal, true);
      bar(m, F.W(p, v, F.y(p) + base + 0.05), F.W(q, v, F.y(q) + base + 0.05), 0.04, 0.04, C.metal, true);
      // The star: two interlaced triangles centred in the panel.
      const um = (p + q) / 2, ym = (F.y(p) + F.y(q)) / 2 + 0.58, r = 0.32;
      for (const rot of [Math.PI / 2, -Math.PI / 2]) {
        const pts: V3[] = [];
        for (let k = 0; k < 3; k++) {
          const t = rot + (k * 2 * Math.PI) / 3;
          pts.push(F.W(um + r * Math.cos(t), v, ym + r * Math.sin(t)));
        }
        for (let k = 0; k < 3; k++) strut(m, pts[k], pts[(k + 1) % 3], 0.03, C.metal);
      }
      // Ties from the star to the rails.
      strut(m, F.W(um, v, ym + r), F.W(um, v, F.y(um) + 0.98), 0.025, C.metal);
      strut(m, F.W(um, v, ym - r), F.W(um, v, F.y(um) + base + 0.05), 0.025, C.metal);
    }
  }
  walkDeck(F, o.walk);
  railColliders(F, o.ctx, F.half + 0.12, 1.05, 0, F.L, 0.3);
}

/** Octagon ("bay tree") bridge: wooden deck widening into an octagon round a tree, with a bench round the trunk. */
function octagonBridge(F: Frame, o: Out): { tree: P2 } {
  F.autoProfile();
  const m = o.m.wood;
  // The tree that grows through the deck: the nearest lidar tree to the deck centre, if close.
  const t = o.ctx.world.trees;
  const mid = F.P(F.L / 2, 0);
  let tree: P2 = mid, best = 3.2;
  for (let i = 0; i < t.count; i++) {
    const d = Math.hypot(t.x[i] - mid[0], t.z[i] - mid[1]);
    if (d < best) { best = d; tree = [t.x[i], t.z[i]]; }
  }
  const y = Math.max(F.y(F.L / 2), F.gMax(F.L / 2, 2) + 0.2);
  F.setProfile([{ u: 0, y: F.y(0) }, { u: F.L, y: F.y(F.L) }]);
  const R = 3.0, hole = 0.75;
  const oct = (r: number, k: number): P2 => {
    const a = Math.PI / 8 + (k * Math.PI) / 4;
    return [tree[0] + r * Math.cos(a), tree[1] + r * Math.sin(a)];
  };
  // Octagon platform (ring between the hole and R).
  for (let k = 0; k < 8; k++) {
    const a0 = oct(hole, k), a1 = oct(hole, k + 1), b0 = oct(R, k), b1 = oct(R, k + 1);
    m.quad([a0[0], y, a0[1]], [a1[0], y, a1[1]], [b1[0], y, b1[1]], [b0[0], y, b0[1]], [0, 1, 0], k % 2 ? C.plank : C.plankAlt);
    m.quad([b0[0], y - 0.25, b0[1]], [b1[0], y - 0.25, b1[1]], [b1[0], y, b1[1]], [b0[0], y, b0[1]], [b0[0] + b1[0] - 2 * tree[0], 0, b0[1] + b1[1] - 2 * tree[1]], C.timberDark);
    // Bench round the trunk: seat, front board.
    const s0 = oct(hole + 0.05, k), s1 = oct(hole + 0.05, k + 1), f0 = oct(hole + 0.5, k), f1 = oct(hole + 0.5, k + 1);
    m.quad([s0[0], y + 0.45, s0[1]], [s1[0], y + 0.45, s1[1]], [f1[0], y + 0.45, f1[1]], [f0[0], y + 0.45, f0[1]], [0, 1, 0], C.bench);
    m.quad([f0[0], y, f0[1]], [f1[0], y, f1[1]], [f1[0], y + 0.45, f1[1]], [f0[0], y + 0.45, f0[1]], [f0[0] + f1[0] - 2 * tree[0], 0, f0[1] + f1[1] - 2 * tree[1]], C.timber);
  }
  // Approach decks to the octagon.
  const ut = (tree[0] - F.a[0]) * F.d[0] + (tree[1] - F.a[1]) * F.d[1];
  F.setProfile([{ u: 0, y: F.y(0) }, { u: Math.max(0.5, ut - R * 0.9), y }, { u: Math.min(F.L - 0.5, ut + R * 0.9), y }, { u: F.L, y: F.y(F.L) }]);
  deckSlab(F, m, 0.25, C.plank, C.timberDark, { planks: 0.4, alt: C.plankAlt, u1: Math.max(0.6, ut - R * 0.85) });
  deckSlab(F, m, 0.25, C.plank, C.timberDark, { planks: 0.4, alt: C.plankAlt, u0: Math.min(F.L - 0.6, ut + R * 0.85) });
  // Railing round the octagon, open where the deck passes.
  for (let k = 0; k < 8; k++) {
    const a0 = oct(R - 0.06, k), a1 = oct(R - 0.06, k + 1);
    const mx = (a0[0] + a1[0]) / 2 - tree[0], mz = (a0[1] + a1[1]) / 2 - tree[1];
    const along = Math.abs((mx * F.d[0] + mz * F.d[1]) / Math.hypot(mx, mz));
    if (along > 0.75) continue;
    for (const p of [a0, a1]) m.box(p[0], p[1], y - 0.2, y + 1.0, 0.06, 0.06, 0, C.timber);
    bar(m, [a0[0], y + 0.97, a0[1]], [a1[0], y + 0.97, a1[1]], 0.12, 0.07, C.railWood);
    bar(m, [a0[0], y + 0.5, a0[1]], [a1[0], y + 0.5, a1[1]], 0.07, 0.07, C.railWood);
    const [cx, cz] = [(a0[0] + a1[0]) / 2, (a0[1] + a1[1]) / 2];
    o.ctx.addCollider({ kind: 'box', center: [cx, y + 0.5, cz], half: [Math.hypot(a1[0] - a0[0], a1[1] - a0[1]) / 2, 0.55, 0.06], yaw: Math.atan2(-(a1[1] - a0[1]), a1[0] - a0[0]) });
  }
  // Walkable: approach strips plus the octagon (as a fan; the trunk hole is a collider).
  walkDeck(F, o.walk);
  for (let k = 0; k < 8; k++) {
    const b0 = oct(R, k), b1 = oct(R, k + 1);
    o.walk.tri([tree[0], y, tree[1]], [b0[0], y, b0[1]], [b1[0], y, b1[1]]);
  }
  o.ctx.addCollider({ kind: 'cylinder', center: tree, radius: hole + 0.5, yMin: y - 0.3, yMax: y + 0.45, walkableTop: true });
  return { tree };
}

// ---- landmark -----------------------------------------------------------------------------------------------

const views: LandmarkView[] = [
  {
    // From the creek bed below the masonry arch, looking upstream through the arch (SF Chronicle photo angle).
    name: 'a creek bridge from the water\'s edge',
    pos: [-266.2, 76.3, 222.4],
    target: [-257.8, 76.4, 224.9],
  },
  {
    name: 'Class of 1910 Bridge from the creek, its gate above',
    pos: [98.0, 93.98, 23.5],
    target: [106.0, 94.3, 13.0],
  },
  {
    name: 'Eucalyptus Grove at golden hour',
    pos: [-505.4, 71.3, 66.0],
    target: [-560.0, 82.0, 72.0],
  },
  {
    name: 'wooden footbridge on the North Fork',
    pos: [-354.5, 84.6, -221.5],
    target: [-347.5, 83.0, -229.0],
  },
];

function build(ctx: LandmarkCtx): THREE.Object3D {
  const o: Out = {
    m: { wood: new Mesher(), stone: new Mesher(), concrete: new Mesher(), brick: new Mesher(), metal: new Mesher() },
    walk: new WalkBuilder(),
    ctx,
  };
  const info: Record<string, unknown> = {};
  for (const spec of BRIDGES) {
    const F = new Frame(spec, ctx);
    switch (spec.kind) {
      case 'wood': woodBridge(F, o); break;
      case 'woodCar': woodCarBridge(F, o); break;
      case 'stoneArch': stoneArchBridge(F, o); break;
      case 'hearst': info.hearst = hearstBridge(F, o); break;
      case 'church': churchBridge(F, o); break;
      case 'brick': brickBridge(F, o); break;
      case 'road': roadBridge(F, o); break;
      case 'star': starBridge(F, o); break;
      case 'octagon': info.octagon = octagonBridge(F, o); break;
    }
  }
  const group = new THREE.Group();
  group.name = 'creek-bridges';
  const mats = {
    wood: vcFrom(ctx.mats.wood, { roughness: 0.85 }),
    stone: vcFrom(ctx.mats.graniteDark, { roughness: 0.92 }),
    concrete: vcFrom(ctx.mats.concrete, { roughness: 0.9 }),
    brick: vcFrom(ctx.mats.brick, { roughness: 0.88 }),
    metal: vcFrom(ctx.mats.metalDark, { roughness: 0.55, metalness: 0.4 }),
  };
  let tris = 0;
  for (const k of Object.keys(o.m) as (keyof Out['m'])[]) {
    const mesher = o.m[k];
    if (!mesher.triangles) continue;
    tris += mesher.triangles;
    const mesh = new THREE.Mesh(mesher.geometry(), mats[k]);
    mesh.name = `creek-bridges-${k}`;
    group.add(mesh);
  }
  const walk = o.walk.mesh();
  walk.name = 'creek-bridges-walk';
  group.add(walk);
  ctx.addWalkable(walk);
  group.userData = { tris, ...info };
  return group;
}

const creekBridges: Landmark = {
  id: 'creek-bridges',
  name: 'Strawberry Creek bridges',
  // Bridges are not OSM buildings: nothing to replace.
  replaces: [],
  // A bay tree grows through the Octagon Bridge; no other deck has a trunk on it.
  decks: BRIDGES.filter((b) => b.kind !== 'octagon').map((b) => ({ a: b.a, b: b.b, half: b.w / 2 + 0.1 })),
  views,
  build,
};

export default creekBridges;
