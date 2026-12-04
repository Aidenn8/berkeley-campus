/**
 * South Hall, the oldest building on the campus.
 *
 * Facts used (all checked):
 * - Completed 1873 (cornerstone 9 Oct 1872), designed by David Farquharson (Farquharson & Kenitzer), Second
 *   Empire; the only surviving building of the original campus; four storeys; walls of brick; cast iron
 *   (sand-painted) window surrounds, spandrels and fluted corner pilasters; rusticated stone base; mansard
 *   roof with banks of dormers with ornamental hoods and oeil-de-boeuf windows, iron cresting and numerous
 *   chimneys; the main stair, first on the west, was moved to the east front when Wheeler Hall was planned;
 *   the porch has segmental arches, square corner supports and a balustrade with urn-like finials (rebuilt
 *   in glass-fibre reinforced concrete, 1997). Sources: https://www.ischool.berkeley.edu/about/southhall ,
 *   https://en.wikipedia.org/wiki/South_Hall_(UC_Berkeley) , https://capitalstrategies.berkeley.edu/south-hall
 *   (2020 refurbishment: masonry and granite, wood cornices, roof shingles, third-floor dormers, east portico).
 * - Footprint from OpenStreetMap (w24024509): 45.5 x 16.3 m, west centre bay projecting 1.15 m.
 * - Heights from USGS 3DEP lidar (2021): ground ~92.3 m, main cornice 107.3 m (15 m), centre mansard curb
 *   ~111 m with a low roof to 113.0 m, end-pavilion mansards ~110.2 m, chimneys to ~114.9 m.
 * - Elevation from Wikimedia Commons photos ("South Hall--UC Berkeley--Panoramic", DSC04885/04888): east
 *   front of 12 bays (2-8-2: end pavilions with tall brick chimney piers, centre block with paired middle
 *   windows), 8 arched dormers in a 3-2-3 rhythm on the centre mansard, oculus dormers on the pavilions,
 *   red-brown brick, grey-tan trim, grey rusticated base, grey-purple shingle mansard, black cresting, red doors.
 * - End walls, pavilion piers, basement and stair from Flickr photos of the south end ("ischool berkeley southside
 *   of South Hall", "South Hall, Berkeley") and the front ("South Hall, Built 1873"): five bays between four brick
 *   piers that carry on as chimneys with tapered tops, arched windows below and cast-iron plant panels above, tall
 *   basement windows between blocks of rock-faced granite. The ivy of old pictures is gone from all later ones.
 */
import * as THREE from 'three';
import type { Landmark, LandmarkCtx } from '../types';
import { Bucket, M, assemble, colliders, frameFromFootprint, groundFn, painted, shade, toWorld, type Frame, type V2, type V3 } from '../doe-library/kit';
import { Face, balustrade } from '../doe-library/face';

const NAME = 'South Hall';

const BRICK = 0x84665d; // weathered: measured on six photos, the red is only 1.4 times the green
const TRIM = 0xa39580; // sand-painted cast iron and wood
const TRIM_DARK = 0x857a68;
const STONE = 0x8f8b84; // rusticated base
const STONE_JOINT = 0x5f5c57;
const SLATE = 0x60656a;
const SLATE_B = 0x6a625c;
const SLATE_C = 0x72767a;
const DOOR = 0x7a3528;
const IRON_PANEL = 0x7f6850; // cast-iron panels of the end walls
const BLIND = 0xa9a69c;

// heights above the ground line G
const Y = {
  base: 2.6, water: 2.9, s1: 3.45, a1: 6.75, belt: 8.3, belt2: 8.9, s2: 9.35, a2: 12.05, frieze: 13.3, corn: 14.3, top: 15.0,
  curb: 18.7, ridge: 20.7, pav: 17.9,
};
const W = 8.13; // half width (east and west faces)
const HL = 22.75; // half length
const CB = 11.6; // centre block half length (pavilions beyond)

/** Arched window: glass, surround (jambs, arched hood with keystone, sill), sash bars. */
function archWindow(f: Face, trim: Bucket, glass: Bucket, s: number, y0: number, ySpring: number, w: number) {
  const r = w / 2, crown = ySpring + r;
  // glass just proud of the brick, recessed behind the cast-iron surround; most windows have their blinds down part way
  const pane = (b: Bucket, yb: number, d: number, color: number) => {
    const pts: V2[] = [[s - r, yb], [s + r, yb]];
    for (let i = 0; i <= 10; i++) { const a = (Math.PI * i) / 10; pts.push([s + Math.cos(a) * r, ySpring + Math.sin(a) * r]); }
    const out = f.uv(0, -1), o = f.uv(0, 0);
    for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(pts.map(([a, c]) => new THREE.Vector2(a, c)), [])) {
      const A = f.p(pts[i][0], pts[i][1], d), B = f.p(pts[j][0], pts[j][1], d), C = f.p(pts[k][0], pts[k][1], d);
      const nx = (B[1] - A[1]) * (C[2] - A[2]) - (B[2] - A[2]) * (C[1] - A[1]);
      const nz = (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]);
      if (nx * (out[0] - o[0]) + nz * (out[1] - o[1]) >= 0) b.tri(A, B, C, color); else b.tri(A, C, B, color);
    }
  };
  pane(glass, y0, -0.03, 0xffffff);
  const [hu, hv] = f.uv(s, 0);
  const h = Math.abs(Math.sin(hu * 12.9898 + hv * 78.233 + ySpring * 4.1) * 43758.5453) % 1;
  if (h > 0.3) pane(trim, y0 + (ySpring - y0) * (h > 0.8 ? 0.02 : 0.95 - h * 0.8), -0.042, shade(BLIND, 0.8 + 0.25 * h));
  // sash bars (white-grey)
  f.box(trim, s - 0.035, y0, -0.06, s + 0.035, ySpring + r * 0.9, -0.03, 0xd8d4cc, 'i');
  f.box(trim, s - r, (y0 + ySpring) / 2 - 0.035, -0.06, s + r, (y0 + ySpring) / 2 + 0.035, -0.03, 0xd8d4cc, 'i');
  // cast-iron surround: jambs, arched hood, keystone, sill on brackets
  const t = 0.2;
  f.box(trim, s - r - t, y0, -0.08, s - r, ySpring, 0.02, TRIM, 'i');
  f.box(trim, s + r, y0, -0.08, s + r + t, ySpring, 0.02, TRIM, 'i');
  const hood = new THREE.Shape();
  hood.absarc(0, 0, r + t + 0.08, 0, Math.PI, false);
  hood.lineTo(-r, 0);
  hood.absarc(0, 0, r, Math.PI, 0, true);
  hood.closePath();
  trim.geom(new THREE.ExtrudeGeometry(hood, { depth: 0.14, bevelEnabled: false, curveSegments: 8 }), f.matrix(s, ySpring, -0.1), TRIM, true);
  f.box(trim, s - 0.14, crown - 0.05, -0.16, s + 0.14, crown + t + 0.2, 0.02, TRIM_DARK, 'i');
  f.box(trim, s - r - t - 0.08, y0 - 0.14, -0.16, s + r + t + 0.08, y0, 0.02, TRIM, 'i');
  for (const b of [s - r, s + r]) f.box(trim, b - 0.08, y0 - 0.38, -0.12, b + 0.08, y0 - 0.14, 0.02, TRIM_DARK, 'i');
}

/** Open iron cresting along a line: thin rails, bars and little spikes. */
function cresting(b: Bucket, a: V2, c: V2, y: number, h: number) {
  const dx = c[0] - a[0], dz = c[1] - a[1], len = Math.hypot(dx, dz);
  if (!(len > 0.2)) return;
  const yaw = -Math.atan2(dz, dx);
  const mx = (a[0] + c[0]) / 2, mz = (a[1] + c[1]) / 2;
  const IRON = 0x2c2c2e;
  b.box(mx, y + 0.03, mz, len, 0.06, 0.05, IRON, yaw, 'b');
  b.box(mx, y + h * 0.75, mz, len, 0.05, 0.05, IRON, yaw, 'b');
  const n = Math.max(1, Math.round(len / 0.32));
  for (let i = 0; i <= n; i++) {
    const t = i / n, x = a[0] + dx * t, z = a[1] + dz * t;
    const tall = i % 3 === 0;
    b.box(x, y + (tall ? h : h * 0.75) / 2, z, 0.035, tall ? h : h * 0.75, 0.035, IRON, yaw, 'b');
    if (i < n && i % 2 === 0) {
      const xm = a[0] + dx * (t + 0.5 / n), zm = a[1] + dz * (t + 0.5 / n);
      b.box(xm, y + h * 0.42, zm, 0.16, 0.16, 0.03, IRON, yaw + Math.PI / 4 * 0, 'b');
    }
  }
}

function buildSouthHall(ctx: LandmarkCtx): THREE.Object3D {
  const bld = ctx.building(NAME);
  if (!bld) throw new Error(`${NAME} not found`);
  const fit = frameFromFootprint(bld.footprint, 'x');
  const lu = fit.local.map((p) => p[0]);
  const uE = Math.max(...lu);
  const uWm = fit.local.filter(([, v]) => Math.abs(v) > fit.hv * 0.7).map(([u]) => u);
  const uW = uWm.length ? Math.min(...uWm) : Math.min(...lu);
  const uc = (uE + uW) / 2;
  const [ox, oz] = toWorld(fit.frame, uc, 0);
  const frame: Frame = { ox, oz, yaw: fit.frame.yaw };
  const proj = Math.max(0, uW - Math.min(...lu)); // west centre projection (1.15 m)
  const ground = groundFn(ctx, frame);
  const C = colliders(ctx, frame);
  // ground line: median of the ground round the walls
  const ring: number[] = [];
  for (let v = -HL; v <= HL; v += 3) ring.push(ground(-W, v), ground(W, v));
  for (let u = -W; u <= W; u += 3) ring.push(ground(u, -HL), ground(u, HL));
  ring.sort((a, b) => a - b);
  const G = ring[Math.floor(ring.length / 2)];
  const lo = ring[0] - 0.6;

  const brick = new Bucket(), trim = new Bucket(), slate = new Bucket(), glass = new Bucket(), iron = new Bucket(), walk = new Bucket();

  /** Rock-faced granite base from s0 to s1 in rows of blocks, with tall windows at `wins`; its face stands `d` out. */
  const base = (f: Face, s0: number, s1: number, wins: number[], d: number, back = 0.6) => {
    f.box(trim, s0, lo, -d, s1, G + Y.base, back, STONE_JOINT, 'i');
    const hw = 0.62, top = G + 2.25, e = -d - 0.02;
    const rows = 5, y1 = G + Y.base, rh = Y.base / rows;
    for (let i = -1; i < rows; i++) {
      const ya = i < 0 ? lo : y1 - rh * (rows - i), yb = y1 - rh * (rows - 1 - i) - 0.035;
      // solid stretches of this row, cut by the windows
      const cut = ya < top && yb > G + 0.45 ? wins.filter((w) => w > s0 && w < s1) : [];
      let from = s0;
      for (const w of [...cut, NaN]) {
        const to = Number.isNaN(w) ? s1 : w - hw - 0.14;
        const n = Math.max(1, Math.round((to - from) / 0.85));
        for (let k = 0; k < n && to - from > 0.1; k++) {
          const shift = i % 2 ? 0.5 : 0;
          const a = from + ((to - from) * Math.max(0, k - shift + (n > 1 ? 0 : shift))) / n;
          const c = k === n - 1 ? to : from + ((to - from) * (k + 1 - (n > 1 ? shift : 0))) / n;
          const tone = 0.84 + 0.3 * (Math.abs(Math.sin((a + f.ou) * 91.7 + (i + f.ov) * 37.1) * 4375.85) % 1);
          f.quad(trim, [c - 0.03, ya, e], [a, ya, e], [a, yb, e], [c - 0.03, yb, e], shade(STONE, tone));
        }
        from = w + hw + 0.14;
      }
    }
    for (const w of wins) {
      f.box(trim, w - hw - 0.12, G + 0.36, -d - 0.05, w + hw + 0.12, top + 0.1, -d, TRIM, 'i');
      f.quad(glass, [w + hw, G + 0.48, -d - 0.056], [w - hw, G + 0.48, -d - 0.056], [w - hw, top, -d - 0.056], [w + hw, top, -d - 0.056], 0xffffff);
      for (const [x0, y0, x1, yt] of [[w - 0.03, G + 0.48, w + 0.03, top], [w - hw, G + 1.34, w + hw, G + 1.4]]) {
        f.quad(trim, [x1, y0, -d - 0.066], [x0, y0, -d - 0.066], [x0, yt, -d - 0.066], [x1, yt, -d - 0.066], 0xcfcbc2);
      }
    }
  };
  /** A chimney over the cornice: slotted shaft, hood with a small gable on each side, brick top drawn in. */
  const chimney = (f: Face, s: number, d: number, hw: number, hd: number, h: number) => {
    const y0 = G + Y.top - 0.25, y1 = G + Y.top + h * 0.55, y2 = G + Y.top + h;
    f.box(brick, s - hw, y0, d - hd, s + hw, y1, d + hd, BRICK, 'bt');
    const slots = Math.max(1, Math.round(hw / 0.45));
    for (let i = 0; i < slots; i++) {
      const x = s + (i - (slots - 1) / 2) * ((2 * hw) / (slots + 0.4));
      f.box(brick, x - 0.07, y0 + 0.55, d - hd - 0.012, x + 0.07, y1 - 0.35, d - hd, shade(BRICK, 0.5), 'i');
    }
    f.box(trim, s - hw - 0.14, y1, d - hd - 0.14, s + hw + 0.14, y1 + 0.16, d + hd + 0.14, TRIM, '');
    const gh = Math.min(0.5, hw * 0.55), gw = Math.min(hw * 0.75, 0.75);
    for (const o of [d - hd - 0.15, d + hd + 0.15]) {
      const q = o < d ? ([[gw, 0], [-gw, 0], [0, gh]] as V2[]) : ([[-gw, 0], [gw, 0], [0, gh]] as V2[]);
      f.tri(trim, [s + q[0][0], y1 + 0.16 + q[0][1], o], [s + q[1][0], y1 + 0.16 + q[1][1], o], [s + q[2][0], y1 + 0.16 + q[2][1], o], TRIM);
    }
    // the drawn-in top
    const a = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, z]) => [s + x * hw, d + z * hd]);
    const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, z]) => [s + x * (hw - 0.22), d + z * (hd - 0.2)]);
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      f.quad(brick, [a[j][0], y1 + 0.16, a[j][1]], [a[i][0], y1 + 0.16, a[i][1]], [c[i][0], y2, c[i][1]], [c[j][0], y2, c[j][1]], shade(BRICK, 0.82));
    }
    f.box(trim, s - hw + 0.16, y2, d - hd + 0.14, s + hw - 0.16, y2 + 0.1, d + hd - 0.14, TRIM_DARK, 'b');
    const [u0, v0] = f.uv(s - hw, d - hd), [u1, v1] = f.uv(s + hw, d + hd);
    C.box(Math.min(u0, u1), y0, Math.min(v0, v1), Math.max(u0, u1), y2, Math.max(v0, v1), true);
  };
  /** Frieze, brackets and wooden cornice along a wall. */
  const cornice = (f: Face, len: number, back = 0.6) => {
    f.box(trim, -0.2, G + Y.frieze, -0.06, len + 0.2, G + Y.corn, back, TRIM, 'i');
    for (let s = 0.25; s < len; s += 0.85) f.box(trim, s, G + Y.corn - 0.55, -0.75, s + 0.18, G + Y.corn, -0.06, TRIM_DARK, 'i');
    f.box(trim, -0.85, G + Y.corn, -0.85, len + 0.85, G + Y.top, back, TRIM, 'i');
  };
  /** A storey of arched windows over another, with spandrel and frieze panels. */
  const bay = (f: Face, s: number, w: number, lower = true) => {
    if (lower) {
      archWindow(f, trim, glass, s, G + Y.s1, G + Y.a1, w);
      f.box(trim, s - 0.75, G + Y.belt - 0.95, -0.06, s + 0.75, G + Y.belt - 0.1, 0.0, TRIM_DARK, 'i');
    }
    archWindow(f, trim, glass, s, G + Y.s2, G + Y.a2, w - 0.05);
    f.box(trim, s - 0.75, G + Y.frieze, -0.06, s + 0.75, G + Y.frieze + 0.7, 0.0, TRIM_DARK, 'i');
  };
  /** Fluted cast-iron pilaster, two storeys. */
  const pilaster = (f: Face, s: number, hw: number, color: number) => {
    f.box(trim, s - hw, G + Y.water, -0.12, s + hw, G + Y.frieze, 0.0, color, 'i');
    for (const [y0, y1] of [[Y.water + 0.6, Y.belt - 0.3], [Y.belt2 + 0.35, Y.frieze - 0.35]]) {
      for (const x of [-0.5, 0.5]) f.quad(trim, [s + (x + 0.22) * hw, G + y0, -0.125], [s + (x - 0.22) * hw, G + y0, -0.125], [s + (x - 0.22) * hw, G + y1, -0.125], [s + (x + 0.22) * hw, G + y1, -0.125], shade(color, 0.72));
    }
  };

  // ---- the four walls ----
  // east: s from the north corner going south; west: s from the south corner going north; ends likewise
  const faces: { f: Face; len: number; kind: 'long' | 'end'; east?: boolean }[] = [
    { f: new Face(W, -HL, -Math.PI / 2), len: 2 * HL, kind: 'long', east: true },
    { f: new Face(-W, HL, Math.PI / 2), len: 2 * HL, kind: 'long', east: false },
    { f: new Face(-W, -HL, 0), len: 2 * W, kind: 'end' },
    { f: new Face(W, HL, Math.PI), len: 2 * W, kind: 'end' },
  ];
  const PIER = 17.17; // middle of the pavilions' broad brick piers
  for (const { f, len, kind, east } of faces) {
    const wallBox = (b: Bucket, s0: number, y0: number, d: number, s1: number, y1: number, color: number) => f.box(b, s0, G + y0, d, s1, G + y1, 0.6, color, 'i');
    wallBox(brick, 0, Y.water, 0, len, Y.frieze, BRICK);
    cornice(f, len);
    if (kind === 'long') {
      // window bays (s positions along the face); on the west the projecting centre bay hides the middle ones
      const all = [-20.0, -14.35, -9.84, -6.88, -3.97, -0.88, 0.88, 3.97, 6.88, 9.84, 14.35, 20.0];
      const bays = all.filter((v) => east || proj < 0.3 || Math.abs(v) > 12.4).map((x) => x + HL);
      const porch = (s: number) => east === true && Math.abs(s - HL) < 2.6;
      base(f, -0.15, len + 0.15, bays.filter((s) => !porch(s) && (!east || Math.abs(s - HL) > 5)), 0.15);
      f.box(trim, -0.25, G + Y.base, -0.25, len + 0.25, G + Y.water, 0.6, TRIM, 'i');
      f.box(trim, -0.12, G + Y.belt, -0.14, len + 0.12, G + Y.belt2, 0.6, TRIM, 'i');
      for (const s of bays) bay(f, s, 1.45, !porch(s));
      for (const s of [0.35, HL - CB, HL + CB, len - 0.35]) pilaster(f, s, 0.35, TRIM);
      for (const s of [HL - PIER, HL + PIER]) {
        // broad brick pier between the two windows of a pavilion, up to a broad chimney
        f.box(trim, s - 1.6, lo, -0.42, s + 1.6, G + Y.base, 0, STONE, 'i');
        f.box(trim, s - 1.6, G + Y.base, -0.5, s + 1.6, G + Y.water, 0, TRIM, 'i');
        f.box(brick, s - 1.5, G + Y.water, -0.3, s + 1.5, G + Y.frieze, 0, BRICK, 'i');
        f.box(trim, s - 1.58, G + Y.belt, -0.4, s + 1.58, G + Y.belt2, 0, TRIM, 'i');
        f.box(trim, s - 1.6, G + Y.frieze, -0.38, s + 1.6, G + Y.corn, 0, TRIM, 'i');
        chimney(f, s, 0.35, 1.5, 0.64, 3.3);
      }
    } else {
      // end walls: five bays between four brick piers that go on as chimneys
      const mid = len / 2, bays = [-6.4, -3.2, 0, 3.2, 6.4].map((x) => mid + x), piers = [-4.8, -1.6, 1.6, 4.8].map((x) => mid + x);
      base(f, -0.15, len + 0.15, bays, 0.15);
      f.box(trim, -0.25, G + Y.base, -0.25, len + 0.25, G + Y.water, 0.6, TRIM, 'i');
      f.box(trim, -0.12, G + Y.belt, -0.14, len + 0.12, G + Y.belt2, 0.6, TRIM, 'i');
      for (const s of bays) {
        archWindow(f, trim, glass, s, G + Y.s1, G + Y.a1 + 0.15, 1.15);
        // cast-iron panels: a tall one with a plant in relief, a small one over it
        for (const [y0, y1, hw] of [[Y.belt2 + 0.45, Y.belt2 + 3.15, 0.66], [Y.belt2 + 3.4, Y.belt2 + 4.15, 0.6]]) {
          f.box(trim, s - hw, G + y0, -0.09, s + hw, G + y1, 0, IRON_PANEL, 'i');
          f.quad(trim, [s + hw - 0.14, G + y0 + 0.14, -0.095], [s - hw + 0.14, G + y0 + 0.14, -0.095], [s - hw + 0.14, G + y1 - 0.14, -0.095], [s + hw - 0.14, G + y1 - 0.14, -0.095], shade(IRON_PANEL, 0.72));
        }
        const yp = G + Y.belt2 + 0.75;
        for (const [dx, h] of [[0, 2.15], [-0.14, 1.8], [0.15, 1.7], [-0.27, 1.3], [0.28, 1.2], [-0.2, 0.75], [0.2, 0.8]]) {
          const x1 = s + dx, ym = yp + h * 0.78, xm = s + dx * 0.85;
          f.tri(trim, [s + 0.03, yp, -0.11], [s - 0.03, yp, -0.11], [xm, ym, -0.112], shade(IRON_PANEL, 1.0));
          f.tri(trim, [xm + 0.07, ym - 0.08, -0.115], [xm - 0.07, ym - 0.02, -0.115], [x1, yp + h, -0.11], shade(IRON_PANEL, 1.1));
        }
        f.box(trim, s - 0.45, G + Y.belt - 0.85, -0.08, s + 0.45, G + Y.belt - 0.15, 0, shade(IRON_PANEL, 1.1), 'i'); // crest over the window
      }
      for (const s of piers) {
        f.box(trim, s - 0.72, lo, -0.5, s + 0.72, G + Y.base, 0, STONE, 'i');
        for (let y = G + 0.5; y < G + Y.base; y += 0.52) f.box(trim, s - 0.725, y, -0.505, s + 0.725, y + 0.035, 0, STONE_JOINT, 'itb');
        f.box(trim, s - 0.74, G + Y.base, -0.56, s + 0.74, G + Y.water, 0, TRIM, 'i');
        f.box(brick, s - 0.64, G + Y.water, -0.42, s + 0.64, G + Y.belt, 0, BRICK, 'i');
        f.box(trim, s - 0.7, G + Y.belt, -0.5, s + 0.7, G + Y.belt2 - 0.25, 0, IRON_PANEL, 'i');
        f.box(brick, s - 0.6, G + Y.belt2 - 0.25, -0.34, s + 0.6, G + Y.frieze, 0, BRICK, 'i');
        f.box(trim, s - 0.68, G + Y.frieze - 0.1, -0.46, s + 0.68, G + Y.corn - 0.2, 0, TRIM, 'i');
        chimney(f, s, 0.3, 0.6, 0.62, 3.3);
      }
      for (const s of [0.4, len - 0.4]) pilaster(f, s, 0.4, IRON_PANEL);
    }
  }
  // the west centre bay projects 1.15 m (the original front)
  if (proj > 0.3) {
    const wf = new Face(-W - proj, 12.4, Math.PI / 2), back = proj + 0.1;
    const bays = [2.4, 5.5, 8.5, 12.4 - 0.88, 12.4 + 0.88, 16.3, 19.3, 22.4];
    base(wf, -0.15, 24.95, bays.filter((s) => Math.abs(s - 12.4) > 1), 0.15, back);
    wf.box(trim, -0.25, G + Y.base, -0.25, 25.05, G + Y.water, back, TRIM, 'i');
    wf.box(brick, 0, G + Y.water, 0, 24.8, G + Y.frieze, back, BRICK, 'i');
    wf.box(trim, -0.12, G + Y.belt, -0.14, 24.92, G + Y.belt2, back, TRIM, 'i');
    cornice(wf, 24.8, back);
    for (const s of bays) bay(wf, s, 1.4);
    for (const s of [0.35, 24.45]) pilaster(wf, s, 0.35, TRIM);
  }
  const body: V2[] = [[-W, -HL], [W, -HL], [W, HL], [-W, HL], [-W, 12.4], [-W - proj, 12.4], [-W - proj, -12.4], [-W, -12.4]];
  C.prism(body, lo, G + Y.top, false);

  // ---- mansard roofs ----
  const yT = G + Y.top;
  const slateRow = (i: number) => (i % 3 === 0 ? SLATE : i % 3 === 1 ? SLATE_B : SLATE_C);
  /** Steep mansard band round a rectangle: from (inset 0, y0) to (inset dIn, y1), in courses. */
  const mansard = (u0: number, v0: number, u1: number, v1: number, y0: number, y1: number, dIn: number, sides: boolean[]) => {
    const rows = 5;
    for (let r = 0; r < rows; r++) {
      const t0 = r / rows, t1 = (r + 1) / rows;
      const a0 = dIn * t0, a1 = dIn * t1, h0 = y0 + (y1 - y0) * t0, h1 = y0 + (y1 - y0) * t1;
      const col = slateRow(r);
      // corners of the two rings
      const P = (a: number, h: number): [number, number, number][] => [[u0 + a, h, v0 + a], [u1 - a, h, v0 + a], [u1 - a, h, v1 - a], [u0 + a, h, v1 - a]];
      const A = P(a0, h0), B = P(a1, h1);
      for (let e = 0; e < 4; e++) {
        if (!sides[e]) continue;
        const j = (e + 1) % 4;
        // outward-facing quad: A[e] -> A[j] -> B[j] -> B[e] winds so the normal points out of the rectangle
        slate.quad(A[j], A[e], B[e], B[j], col);
        walk.quad(A[j], A[e], B[e], B[j], 0);
      }
    }
  };
  // centre block: steep mansard 15.0 -> 18.7 m above ground, curb, low hipped top to the ridge
  mansard(-W - 0.55, -CB, W + 0.55, CB, yT, G + Y.curb, 1.45, [true, true, true, true]);
  const cu = W + 0.55 - 1.45;
  const curb: [number, number, number][] = [[-cu, G + Y.curb, -CB], [cu, G + Y.curb, -CB], [cu, G + Y.curb, CB], [-cu, G + Y.curb, CB]];
  const rid: [number, number, number][] = [[-0.6, G + Y.ridge, -CB + 4.5], [0.6, G + Y.ridge, -CB + 4.5], [0.6, G + Y.ridge, CB - 4.5], [-0.6, G + Y.ridge, CB - 4.5]];
  for (let e = 0; e < 4; e++) {
    const j = (e + 1) % 4;
    slate.upQuad(curb[e], curb[j], rid[j], rid[e], shade(SLATE, 0.9));
    walk.upQuad(curb[e], curb[j], rid[j], rid[e], 0);
  }
  slate.upQuad(rid[0], rid[1], rid[2], rid[3], shade(SLATE, 0.9));
  walk.upQuad(rid[0], rid[1], rid[2], rid[3], 0);
  trim.boxMM(-cu - 0.12, G + Y.curb - 0.15, -CB, cu + 0.12, G + Y.curb + 0.1, CB, TRIM, 'b');
  // end pavilions: lower mansards with flat tops
  for (const sg of [-1, 1]) {
    // (lidar: they start at the wall line, behind the cornice's ledge, and lean in 2.4 m)
    const lean = 2.4, v0 = sg < 0 ? -HL - 0.05 : CB, v1 = sg < 0 ? -CB : HL + 0.05;
    const sides = sg < 0 ? [true, true, false, true] : [false, true, true, true];
    mansard(-W - 0.05, v0, W + 0.05, v1, yT, G + Y.pav, lean, sides);
    const pu = W + 0.05 - lean, pv0 = sg < 0 ? v0 + lean : v0 - 1.45, pv1 = sg < 0 ? v1 + 1.45 : v1 - lean;
    slate.boxMM(-pu, G + Y.pav - 0.3, pv0, pu, G + Y.pav, pv1, shade(SLATE, 0.85), 'b');
    walk.upQuad([-pu, G + Y.pav, pv0], [pu, G + Y.pav, pv0], [pu, G + Y.pav, pv1], [-pu, G + Y.pav, pv1], 0);
    trim.boxMM(-pu - 0.1, G + Y.pav - 0.12, pv0 - (sg < 0 ? 0.1 : 0), pu + 0.1, G + Y.pav + 0.08, pv1 + (sg > 0 ? 0.1 : 0), TRIM, 'b');
    // cresting round the pavilion top
    const cr: V2[] = [[-pu, pv0], [pu, pv0], [pu, pv1], [-pu, pv1]];
    for (let e = 0; e < 4; e++) {
      const a = cr[e], b = cr[(e + 1) % 4];
      if (sg < 0 && e === 2) continue;
      if (sg > 0 && e === 0) continue;
      cresting(iron, a, b, G + Y.pav + 0.08, 0.6);
    }
    // oculus dormers on the long sides and the end
    for (const v of [sg * 14.3, sg * 20.0]) {
      for (const su of [-1, 1]) {
        const m = M.at(su * (W - 0.75), yT + 1.35, v, su > 0 ? Math.PI / 2 : -Math.PI / 2);
        trim.geom(new THREE.CylinderGeometry(0.62, 0.62, 1.2, 12), new THREE.Matrix4().multiplyMatrices(m, new THREE.Matrix4().makeRotationX(Math.PI / 2)), TRIM, true);
        glass.geom(new THREE.CircleGeometry(0.4, 12), new THREE.Matrix4().multiplyMatrices(m, M.at(0, 0, 0.61)), 0xffffff, true);
        trim.geom(new THREE.ConeGeometry(0.3, 0.45, 4), new THREE.Matrix4().multiplyMatrices(m, M.at(0, 0.8, 0.35)), TRIM_DARK, true);
      }
    }
    const ev = sg * (HL - 0.75);
    for (const u of [-3.2, 0, 3.2]) {
      const m = M.at(u, yT + 1.35, ev, sg > 0 ? 0 : Math.PI);
      trim.geom(new THREE.CylinderGeometry(0.62, 0.62, 1.2, 12), new THREE.Matrix4().multiplyMatrices(m, new THREE.Matrix4().makeRotationX(Math.PI / 2)), TRIM, true);
      glass.geom(new THREE.CircleGeometry(0.4, 12), new THREE.Matrix4().multiplyMatrices(m, M.at(0, 0, 0.61)), 0xffffff, true);
    }
  }
  // centre-block dormers: round-arched windows with ornate hoods, 3-2-3 on each long side
  for (const su of [-1, 1]) {
    for (const v of [-8.76, -6.95, -5.06, -0.88, 0.88, 5.06, 6.95, 8.76]) {
      const yaw = su > 0 ? -Math.PI / 2 : Math.PI / 2;
      const f = new Face(su * (W + 0.6), v, yaw); // face of the dormer, s across it
      const y0 = yT + 0.15;
      f.box(trim, -0.75, y0, 0.02, 0.75, y0 + 2.25, 1.3, TRIM, 'b');
      f.box(glass, -0.5, y0 + 0.35, 0.0, 0.5, y0 + 2.0, 0.02, 0xffffff, 'bi');
      archWindow(f, trim, glass, 0, y0 + 0.35, y0 + 1.6, 1.0);
      // hood: a little pediment-like crest
      f.box(trim, -0.85, y0 + 2.25, -0.2, 0.85, y0 + 2.45, 1.3, TRIM_DARK, 'b');
      f.box(trim, -0.35, y0 + 2.45, -0.15, 0.35, y0 + 2.95, 0.2, TRIM, 'b');
      f.box(slate, -0.85, y0 + 2.45, -0.1, 0.85, y0 + 2.6, 1.6, shade(SLATE, 0.8), 'b');
    }
  }
  // iron cresting along the centre curb
  const cc: V2[] = [[-cu, -CB], [cu, -CB], [cu, CB], [-cu, CB]];
  for (let e = 0; e < 4; e++) cresting(iron, cc[e], cc[(e + 1) % 4], G + Y.curb + 0.1, 0.75);
  for (const [u, v] of [[-cu, -CB], [cu, -CB], [cu, CB], [-cu, CB]]) iron.boxMM(u - 0.06, G + Y.curb + 0.1, v - 0.06, u + 0.06, G + Y.curb + 1.4, v + 0.06, 0x2c2c2e);
  // roof chimneys (lidar: 113.2 m at the ends of the centre block, 114.9 m on its ridge)
  for (const [u, v, h] of [[-3.9, -12.4, -0.2], [4.2, -12.4, -0.2], [-3.4, 12.6, -0.2], [3.8, 12.6, -0.2], [-0.7, -4.2, 1.55], [-1.9, 5.0, 1.55], [1.9, -6.0, 1.55], [2.5, 7.0, 1.55]]) {
    const yb = Math.abs(v) > CB ? G + Y.pav - 0.2 : G + Y.ridge - 1.2;
    const yt = G + Y.ridge + h;
    brick.boxMM(u - 0.45, yb, v - 0.7, u + 0.45, yt, v + 0.7, BRICK, 'b');
    trim.boxMM(u - 0.55, yt, v - 0.8, u + 0.55, yt + 0.22, v + 0.8, TRIM_DARK, 'b');
    for (const dv of [-0.35, 0.35]) brick.boxMM(u - 0.18, yt + 0.22, v + dv - 0.15, u + 0.18, yt + 0.5, v + dv + 0.15, shade(BRICK, 0.8), 'b');
    C.box(u - 0.45, yb, v - 0.7, u + 0.45, yt + 0.22, v + 0.7, true);
  }

  // ---- east porch and double stair ----
  const E = new Face(W, 0, -Math.PI / 2); // s along +v from the porch centre, d into the building (west)
  const pf = G + Y.water; // main floor
  const PD = 2.9; // porch depth
  // porch: square corner supports, segmental arches on three sides, entablature, balcony with balustrade
  for (const s of [-2.5, 2.5]) {
    E.box(trim, s - 0.5, pf, -PD, s + 0.5, G + Y.belt, -PD + 1.0, TRIM, 'b');
    E.box(trim, s - 0.5, pf, -0.9, s + 0.5, G + Y.belt, 0, TRIM, 'b');
    for (const y of [pf + 1.2, pf + 2.6, pf + 4.0]) E.box(trim, s - 0.55, y, -PD - 0.05, s + 0.55, y + 0.12, -PD + 1.05, TRIM_DARK, 'b');
  }
  const arch = new THREE.Shape();
  arch.moveTo(-2.0, G + Y.belt - 2.2);
  arch.lineTo(-2.0, G + Y.belt);
  arch.lineTo(2.0, G + Y.belt);
  arch.lineTo(2.0, G + Y.belt - 2.2);
  arch.absarc(0, G + Y.belt - 3.2, Math.hypot(2.0, 1.0), Math.atan2(1.0, 2.0), Math.PI - Math.atan2(1.0, 2.0), false);
  arch.closePath();
  trim.geom(new THREE.ExtrudeGeometry(arch, { depth: 0.6, bevelEnabled: false, curveSegments: 8 }), E.matrix(0, 0, -PD), TRIM, true);
  E.box(trim, -3.1, G + Y.belt, -PD - 0.25, 3.1, G + Y.belt2 + 0.1, 0.0, TRIM, 'b');
  balustrade(trim, E.uv(-2.9, -PD + 0.1), E.uv(2.9, -PD + 0.1), G + Y.belt2 + 0.1, TRIM, { h: 0.95, spacing: 0.3 });
  for (const s of [-2.9, 2.9]) {
    const [u, v] = E.uv(s, -PD + 0.1);
    trim.geom(new THREE.SphereGeometry(0.28, 8, 6), M.at(u, G + Y.belt2 + 1.35, v), TRIM, true);
  }
  // doorway: red double doors under a fanlight
  E.box(trim, -1.25, pf, -0.1, 1.25, pf + 4.1, 0.05, TRIM, 'i');
  E.box(brick, -0.95, pf, -0.12, 0.95, pf + 3.2, -0.1, DOOR, 'i');
  E.box(glass, -0.95, pf + 3.25, -0.12, 0.95, pf + 3.9, -0.1, 0xffffff, 'i');
  // landing in front of the porch, twin flights falling away to the north and south
  const lb = Math.min(ground(W + 2, -7), ground(W + 2, 7)) - 0.4;
  const STAIR = shade(TRIM, 0.92);
  const front = -PD - 0.55; // outer face of the panelled front
  E.box(trim, -3.1, lb, -PD - 0.3, 3.1, pf, 0, STAIR, 'b');
  E.box(trim, -3.4, lb, front, 3.4, pf + 0.12, -PD - 0.3, STAIR, 'b');
  C.box(W, lb, -3.1, W + PD + 0.3, pf, 3.1, true);
  const panel = (s0: number, s1: number, yb: number, ya0: number, ya1: number) => {
    // a sunk panel on the front, its top may slope
    E.quad(trim, [s1, yb, front - 0.006], [s0, yb, front - 0.006], [s0, ya0, front - 0.006], [s1, ya1, front - 0.006], TRIM_DARK);
  };
  for (const s of [-2.35, -0.8, 0.8, 2.35]) panel(s - 0.62, s + 0.62, G + 0.4, pf - 0.3, pf - 0.3);
  const post = (s: number, y: number) => {
    const [u, v] = E.uv(s, -PD - 0.42);
    trim.boxMM(u - 0.24, lb, v - 0.24, u + 0.24, y, v + 0.24, STAIR, 'b');
    trim.boxMM(u - 0.3, y, v - 0.3, u + 0.3, y + 0.12, v + 0.3, TRIM, '');
    trim.geom(new THREE.SphereGeometry(0.22, 8, 6), M.at(u, y + 0.36, v, 0, 1, 1.25, 1), TRIM, true);
  };
  balustrade(trim, E.uv(-3.1, -PD - 0.42), E.uv(3.1, -PD - 0.42), pf + 0.12, TRIM, { h: 0.85, spacing: 0.3 });
  const nSteps = Math.max(4, Math.round((pf - G) / 0.18));
  const run = 0.3;
  for (const sg of [-1, 1]) {
    for (let i = 0; i < nSteps; i++) {
      const s0 = sg * (3.1 + run * i), s1 = sg * (3.1 + run * (i + 1));
      const top = pf - ((pf - G) * (i + 1)) / (nSteps + 0.5);
      E.box(trim, Math.min(s0, s1), lb, -PD - 0.3, Math.max(s0, s1), top, -0.9, shade(STONE, 1.08), 'b');
      const [ua, va] = E.uv(Math.min(s0, s1), -PD - 0.3), [ub, vb] = E.uv(Math.max(s0, s1), -0.9);
      C.box(Math.min(ua, ub), lb, Math.min(va, vb), Math.max(ua, ub), top, Math.max(va, vb), true);
    }
    // panelled cheek wall on the outer side along the steps, a sloping balustrade on it
    const sEnd = sg * (3.1 + run * nSteps);
    const slope = (s: number) => pf + ((G - pf) * (Math.abs(s) - 3.1)) / (run * nSteps);
    const bar = (y0: number, y1: number, d0: number, d1: number, color: number) => {
      // a beam of constant height following the stair, between heights y0 and y1 above it
      const [a, b] = sg > 0 ? [3.1, sEnd] : [sEnd, -3.1];
      const q = (d: number, flip: boolean) => {
        const P: V3[] = [[b, slope(b) + y0, d], [a, slope(a) + y0, d], [a, slope(a) + y1, d], [b, slope(b) + y1, d]];
        if (flip) P.reverse();
        E.quad(trim, P[0], P[1], P[2], P[3], color);
      };
      q(d0, false);
      q(d1, true);
      trim.upQuad(E.p(a, slope(a) + y1, d0), E.p(b, slope(b) + y1, d0), E.p(b, slope(b) + y1, d1), E.p(a, slope(a) + y1, d1), color);
    };
    bar(lb - pf - 3, 0.14, front, -PD - 0.28, STAIR);
    bar(0.82, 0.98, -PD - 0.54, -PD - 0.3, TRIM);
    for (let s = 3.5; s < Math.abs(sEnd) - 0.25; s += 0.3) {
      const [u, v] = E.uv(sg * s, -PD - 0.42), y = slope(sg * s);
      trim.boxMM(u - 0.055, y + 0.12, v - 0.055, u + 0.055, y + 0.84, v + 0.055, TRIM, 'tb');
    }
    const pe = [3.75, 4.75, 5.75];
    for (const p of pe) {
      const [a, b] = sg > 0 ? [p - 0.4, p + 0.4] : [-p - 0.4, -p + 0.4];
      if (Math.min(slope(a), slope(b)) - 0.25 > G + 0.5) panel(a, b, G + 0.4, slope(a) - 0.25, slope(b) - 0.25);
    }
    post(sg * 3.2, pf + 1.05);
    post(sEnd, G + 1.15);
    const [ca, cb] = [E.uv(sg * 3.1, -PD - 0.42), E.uv(sEnd, -PD - 0.42)];
    C.box(Math.min(ca[0], cb[0]) - 0.15, lb, Math.min(ca[1], cb[1]) - 0.05, Math.max(ca[0], cb[0]) + 0.15, G + 1.2, Math.max(ca[1], cb[1]) + 0.05);
  }

  const mats = ctx.mats;
  const slateMat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.72, metalness: 0.05, name: 'south hall slate' });
  const group = assemble(frame, [
    [brick, painted(mats.brick), 'south hall brick'],
    [trim, painted(mats.stucco), 'south hall trim'],
    [slate, slateMat, 'south hall mansard'],
    [glass, mats.glass, 'south hall windows'],
    [iron, painted(mats.metalDark), 'south hall cresting'],
  ]);
  C.walkable(walk);
  group.name = 'south-hall';
  group.userData.levels = { G };
  return group;
}

const VIEW_FRAME: Frame = { ox: -60.98, oz: 80.26, yaw: 0.2883 };
const vw = (u: number, y: number, v: number): [number, number, number] => {
  const [x, z] = toWorld(VIEW_FRAME, u, v);
  return [Math.round(x * 10) / 10, y, Math.round(z * 10) / 10];
};

const southHall: Landmark = {
  id: 'south-hall',
  name: 'South Hall',
  replaces: [NAME],
  // the lidar tree finder took the east porch (10 m tall, outside the OSM outline) for two trees
  clearTrees: [{ x: -51.0, z: 76.0, r: 1.6 }, { x: -50.0, z: 79.0, r: 1.6 }],
  views: [
    { name: 'South Hall from the Campanile esplanade', pos: [-22, 96.0, 30], target: vw(2, 101.5, -4) },
    { name: 'South Hall east front', pos: vw(40, 94.6, 4), target: vw(0, 102.5, 0) },
  ],
  build: buildSouthHall,
};

export default southHall;
