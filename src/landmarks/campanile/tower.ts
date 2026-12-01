/**
 * Sather Tower geometry in tower-local coordinates (see geo.ts). Writes into one builder per material.
 */
import * as THREE from 'three';
import { B, CLOCK, H, PYR, SHAFT_HW0, SHAFT_HW1, SHAFT_TOP, SLITS, shaftHw } from './dims';
import { F, hash, MeshBuilder } from './geo';

export interface Parts {
  stone: MeshBuilder; // granite + marble spire (vertex colour), night floodlight weight in aGlow
  metal: MeshBuilder; // dark bronze: numerals, lantern frame, finials, door, bell frame
  bells: MeshBuilder;
  glass: MeshBuilder; // lantern glazing (lit at night)
  hedge: MeshBuilder;
  copper: MeshBuilder; // the Lincoln bust (green patina)
  /** Observation deck interior (walls, floor, ceiling): granite with joints and corner occlusion in its shader. */
  inner: MeshBuilder;
}

export interface TowerOptions {
  /** Granite colour (from the shared material). */
  stone: number;
  /** Local face index of the entrance (north). */
  doorFace: number;
  /** Local face index of the Lincoln bust (south). */
  bustFace: number;
  /** Ground height relative to the tower base at a local (x, z), for the hedges. */
  ground(x: number, z: number): number;
}

const MARBLE = 0xd2dbc9; // spire: white marble with a faint green bloom from the bronze lantern
const DARK = 0x2b2f31; // window and doorway shadows
const BRONZE = 0x3b4640; // patinated cast bronze

/** Night floodlight weight on the stone: uplit shaft, lit cornice and spire base, dim soffits. */
export function floodGlow(y: number, ny: number): number {
  let g: number;
  if (y < SHAFT_TOP) g = 0.95 - 0.25 * (y / SHAFT_TOP);
  else if (y < H.arcadeTop) g = 0.62;
  else if (y < H.pyrBase) g = 0.78;
  else g = 0.85 - 0.55 * Math.min(1, (y - H.pyrBase) / (H.pyrTop - H.pyrBase));
  return ny < -0.5 ? g * 0.45 : g;
}

export function buildTower(p: Parts, o: TowerOptions): void {
  const s = p.stone;
  s.glow = floodGlow;
  base(s, o);
  shaft(s, o);
  door(p, o);
  upperShaft(s, o);
  belfry(p, o);
  entablature(s, o);
  attic(p, o);
  spire(p);
  bells(p);
  hedges(p, o);
  bust(p, o);
}

// ---------------------------------------------------------------------------------------------- base + shaft

function base(s: MeshBuilder, o: TowerOptions): void {
  s.color(o.stone, 0.97);
  // footing (hidden below grade) and the base moulding
  const h0 = SHAFT_HW0;
  s.squareLathe([[h0 + 0.12, H.footing], [h0 + 0.12, 0.18], [h0 + 0.08, 0.26], [h0 + 0.05, H.baseMould], [h0 + 0.03, H.baseMould]]);
}

interface Hole { u0: number; u1: number; y0: number; y1: number; depth: number }

function holesFor(k: number, o: TowerOptions): Hole[] {
  const holes: Hole[] = [];
  for (let i = 0; i < SLITS.count; i++) {
    if (k === o.doorFace && i === 0) continue;
    const y = SLITS.first + i * SLITS.step;
    holes.push({ u0: -SLITS.halfW, u1: SLITS.halfW, y0: y - SLITS.halfH, y1: y + SLITS.halfH, depth: SLITS.depth });
  }
  if (k === o.doorFace) holes.push({ u0: -1.0, u1: 1.0, y0: H.baseMould, y1: 3.3, depth: 0.5 });
  return holes;
}

/** Normalised strip boundaries across a face: pilaster | reveal | panel | reveal | pilaster. */
const PIL = 1.6, REV = 0.22;
const S_P = 1 - PIL / SHAFT_HW0, S_R = S_P - REV / SHAFT_HW0;
const OFF_REV = -0.05, OFF_PAN = -0.11;
const COURSE = 0.52;

/** Point on face k: normalised s (or absolute u when `abs`), height y, offset from the face plane. */
function sp(k: number, s: number, y: number, off: number, abs = false) {
  const hw = shaftHw(y);
  return F(k, abs ? s : s * hw, y, hw + off);
}

function shaft(s: MeshBuilder, o: TowerOptions): void {
  const stone = new THREE.Color(o.stone);
  const tone = (k: number, c: number, b: number) => 1 + (hash(k * 7 + 3, c, b) - 0.5) * 0.075;
  for (let k = 0; k < 4; k++) {
    const holes = holesFor(k, o);
    // plinth: flush full width, slightly proud
    rowWithHoles(s, k, H.baseMould, H.plinthTop, -1.006, 1.006, 0.03, holes.filter((h) => h.y0 < H.plinthTop), () => s.color(stone.getHex(), 0.95));
    // plinth top ledge back to each strip
    const ledge = (s0: number, s1: number, off: number) => {
      s.color(stone.getHex(), 0.98);
      s.quad(sp(k, s0, H.plinthTop, 0.03), sp(k, s1, H.plinthTop, 0.03), sp(k, s1, H.plinthTop, off), sp(k, s0, H.plinthTop, off));
    };
    const doorHole = holes.find((h) => h.y0 < H.plinthTop);
    ledge(-1, -S_P, 0);
    ledge(-S_P, -S_R, OFF_REV);
    if (doorHole) {
      ledge(-S_R, doorHole.u0 / shaftHw(H.plinthTop), OFF_PAN);
      ledge(doorHole.u1 / shaftHw(H.plinthTop), S_R, OFF_PAN);
    } else ledge(-S_R, S_R, OFF_PAN);
    ledge(S_R, S_P, OFF_REV);
    ledge(S_P, 1, 0);

    // courses up the shaft
    const n = Math.round((SHAFT_TOP - H.plinthTop) / COURSE);
    for (let c = 0; c < n; c++) {
      const y0 = H.plinthTop + ((SHAFT_TOP - H.plinthTop) * c) / n;
      const y1 = H.plinthTop + ((SHAFT_TOP - H.plinthTop) * (c + 1)) / n;
      const clockZone = y0 > CLOCK.y - CLOCK.r - 0.3;
      const t = tone(k, c, 0);
      s.color(stone.getHex(), t);
      strip(s, k, -1, -S_P, y0, y1, 0);
      s.color(stone.getHex(), tone(k, c, 9));
      strip(s, k, S_P, 1, y0, y1, 0);
      s.color(stone.getHex(), 0.985 * t);
      strip(s, k, -S_P, -S_R, y0, y1, OFF_REV);
      strip(s, k, S_R, S_P, y0, y1, OFF_REV);
      // panel in staggered blocks
      const j = c % 2 === 0 ? [-S_R, -0.21, 0.24, S_R] : [-S_R, -0.43, 0.02, 0.45, S_R];
      if (clockZone) s.glow = (y, ny) => floodGlow(y, ny) + 0.35;
      for (let b = 0; b + 1 < j.length; b++) {
        rowWithHoles(s, k, y0, y1, j[b], j[b + 1], OFF_PAN, holes, () => s.color(stone.getHex(), tone(k, c, b + 1)));
      }
      s.glow = floodGlow;
    }
    // reveal steps, full height
    s.color(stone.getHex(), 0.93);
    step(s, k, -S_P, 0, OFF_REV, true);
    step(s, k, -S_R, OFF_REV, OFF_PAN, true);
    step(s, k, S_R, OFF_REV, OFF_PAN, false);
    step(s, k, S_P, 0, OFF_REV, false);
    // hole reveals (slits; the door is built in door())
    for (const h of holes) if (h.y0 >= H.plinthTop) holeReveal(s, k, h, OFF_PAN, o.stone);
  }
}

function strip(s: MeshBuilder, k: number, s0: number, s1: number, y0: number, y1: number, off: number): void {
  s.quad(sp(k, s0, y0, off), sp(k, s1, y0, off), sp(k, s1, y1, off), sp(k, s0, y1, off));
}

/** A vertical step face along normalised s, between two offsets; faces +u when `right`. */
function step(s: MeshBuilder, k: number, sv: number, offFront: number, offBack: number, right: boolean): void {
  const a = sp(k, sv, H.plinthTop, offFront), b = sp(k, sv, H.plinthTop, offBack);
  const c = sp(k, sv, SHAFT_TOP, offBack), d = sp(k, sv, SHAFT_TOP, offFront);
  if (right) s.quad(a, b, c, d);
  else s.quad(b, a, d, c);
}

/** Fills [s0, s1] × [y0, y1] at offset `off`, leaving out rectangular holes (absolute u). */
function rowWithHoles(s: MeshBuilder, k: number, y0: number, y1: number, s0: number, s1: number, off: number, holes: Hole[], paint: () => void): void {
  paint();
  const ys = [y0, y1];
  for (const h of holes) for (const y of [h.y0, h.y1]) if (y > y0 + 1e-6 && y < y1 - 1e-6) ys.push(y);
  ys.sort((a, b) => a - b);
  for (let i = 0; i + 1 < ys.length; i++) {
    const ya = ys[i], yb = ys[i + 1], ym = (ya + yb) / 2;
    // u-intervals to fill: [s0, s1] minus holes active at ym (holes in absolute u)
    let spans: [number, number][] = [[s0 * shaftHw(ym), s1 * shaftHw(ym)]];
    for (const h of holes) {
      if (h.y0 > ym || h.y1 < ym) continue;
      const next: [number, number][] = [];
      for (const [a, b] of spans) {
        if (h.u1 <= a || h.u0 >= b) next.push([a, b]);
        else {
          if (h.u0 > a) next.push([a, h.u0]);
          if (h.u1 < b) next.push([h.u1, b]);
        }
      }
      spans = next;
    }
    const hwm = shaftHw(ym);
    for (const [a, b] of spans) {
      // keep boundaries that came from s0/s1 on the tapering lines, hole edges at fixed u
      const ua = (u: number, y: number) => (Math.abs(u - s0 * hwm) < 1e-6 ? s0 * shaftHw(y) : Math.abs(u - s1 * hwm) < 1e-6 ? s1 * shaftHw(y) : u);
      s.quad(sp(k, ua(a, ya), ya, off, true), sp(k, ua(b, ya), ya, off, true), sp(k, ua(b, yb), yb, off, true), sp(k, ua(a, yb), yb, off, true));
    }
  }
}

function holeReveal(s: MeshBuilder, k: number, h: Hole, off: number, stone: number): void {
  const P = (u: number, y: number, dd: number) => sp(k, u, y, off - dd, true);
  s.color(stone, 0.8);
  s.quad(P(h.u0, h.y0, 0), P(h.u0, h.y0, h.depth), P(h.u0, h.y1, h.depth), P(h.u0, h.y1, 0)); // left side, faces +u
  s.quad(P(h.u1, h.y0, h.depth), P(h.u1, h.y0, 0), P(h.u1, h.y1, 0), P(h.u1, h.y1, h.depth)); // right side
  s.color(stone, 0.6);
  s.quad(P(h.u0, h.y1, 0), P(h.u0, h.y1, h.depth), P(h.u1, h.y1, h.depth), P(h.u1, h.y1, 0)); // head, faces down
  s.color(stone, 0.9);
  s.quad(P(h.u0, h.y0, h.depth), P(h.u0, h.y0, 0), P(h.u1, h.y0, 0), P(h.u1, h.y0, h.depth)); // sill, faces up
  s.color(DARK, 1);
  const g = s.glow;
  s.glow = 0.05;
  s.quad(P(h.u0, h.y0, h.depth), P(h.u1, h.y0, h.depth), P(h.u1, h.y1, h.depth), P(h.u0, h.y1, h.depth));
  s.glow = g;
}

// ---------------------------------------------------------------------------------------------- door

function door(p: Parts, o: TowerOptions): void {
  const s = p.stone, k = o.doorFace;
  const h = holesFor(k, o).find((x) => x.y0 < H.plinthTop)!;
  // reveal
  const P = (u: number, y: number, off: number) => sp(k, u, y, off, true);
  s.color(o.stone, 0.82);
  const back = OFF_PAN - h.depth;
  s.quad(P(h.u0, h.y0, OFF_PAN), P(h.u0, h.y0, back), P(h.u0, h.y1, back), P(h.u0, h.y1, OFF_PAN));
  s.quad(P(h.u1, h.y0, back), P(h.u1, h.y0, OFF_PAN), P(h.u1, h.y1, OFF_PAN), P(h.u1, h.y1, back));
  s.color(o.stone, 0.62);
  s.quad(P(h.u0, h.y1, OFF_PAN), P(h.u0, h.y1, back), P(h.u1, h.y1, back), P(h.u1, h.y1, OFF_PAN));
  s.color(o.stone, 0.9);
  s.quad(P(h.u0, h.y0, back), P(h.u0, h.y0, OFF_PAN), P(h.u1, h.y0, OFF_PAN), P(h.u1, h.y0, back));
  // granite surround: jambs, lintel, cornice hood on brackets
  const hw = shaftHw(2);
  s.color(o.stone, 1.02);
  s.faceBox(k, -1.38, -1.0, H.baseMould, 3.3, hw + OFF_PAN, hw + 0.07);
  s.faceBox(k, 1.0, 1.38, H.baseMould, 3.3, hw + OFF_PAN, hw + 0.07);
  s.faceBox(k, -1.38, 1.38, 3.3, 3.78, hw + OFF_PAN, hw + 0.07);
  s.faceBox(k, -1.62, 1.62, 3.78, 3.96, hw + OFF_PAN, hw + 0.3);
  s.faceBox(k, -1.7, 1.7, 3.96, 4.08, hw + OFF_PAN, hw + 0.36);
  s.faceBox(k, -1.5, -1.3, 3.3, 3.78, hw + 0.07, hw + 0.26);
  s.faceBox(k, 1.3, 1.5, 3.3, 3.78, hw + 0.07, hw + 0.26);
  // bronze double doors with panels
  const m = p.metal;
  const dz = hw + back + 0.01;
  m.color(BRONZE, 0.9);
  m.faceRect(k, h.u0, h.u1, h.y0, h.y1, dz);
  m.color(BRONZE, 1.25);
  for (const side of [-1, 1]) {
    for (const [y0, y1] of [[0.6, 1.6], [1.85, 3.05]]) {
      const ua = side < 0 ? -0.86 : 0.14, ub = side < 0 ? -0.14 : 0.86;
      m.faceBox(k, ua, ub, y0, y1, dz, dz + 0.04);
    }
  }
  m.color(0x8a7a52, 1);
  m.faceBox(k, -0.12, -0.04, 1.6, 1.85, dz, dz + 0.08);
  m.faceBox(k, 0.04, 0.12, 1.6, 1.85, dz, dz + 0.08);
}

// ---------------------------------------------------------------------------------------------- upper shaft

function upperShaft(s: MeshBuilder, o: TowerOptions): void {
  const h1 = SHAFT_HW1;
  s.color(o.stone, 1.0);
  // soffit from the recessed panel out to the fascia, fascia, frieze band, cove and the balcony ledge
  s.squareLathe([
    [h1 + OFF_PAN - 0.01, SHAFT_TOP], [h1 + 0.03, SHAFT_TOP], [h1 + 0.03, H.fasciaTop], [h1 + 0.07, H.fasciaTop],
    [h1 + 0.07, H.friezeTop], [h1 + 0.1, H.friezeTop], [4.8, 59.35], [4.9, 59.58], [B.ledgeHw, H.coveTop],
    [B.ledgeHw, H.ledgeTop], [B.pierHw - 0.06, H.ledgeTop],
  ]);
  // rosettes on the frieze band
  s.color(o.stone, 1.06);
  const d = h1 + 0.07;
  for (let k = 0; k < 4; k++) {
    const nR = 21;
    for (let i = 0; i < nR; i++) {
      const u = -d + ((i + 0.5) / nR) * 2 * d;
      s.faceBox(k, u - 0.15, u + 0.15, 58.52, 58.83, d - 0.02, d + 0.07);
    }
  }
}

// ---------------------------------------------------------------------------------------------- belfry

const OPEN_C = [-B.bay, 0, B.bay];
/** Inside the belfry: the same pale Sierra granite, a touch warmer (daylight bounced off the floor). */
const INNER_STONE = 0xd6cebd;
const ARCH_SEG = 10;

function belfry(p: Parts, o: TowerOptions): void {
  const s = p.stone;
  for (let k = 0; k < 4; k++) {
    s.glow = floodGlow;
    s.color(o.stone, 1.0);
    // corner piers with sunken panels
    for (const side of [-1, 1]) {
      const ua = side < 0 ? -B.pierHw : B.pierInner, ub = side < 0 ? -B.pierInner : B.pierHw;
      const ia = ua + 0.15, ib = ub - 0.15, y0 = H.ledgeTop, y1 = H.arcadeTop, iy0 = 61.45, iy1 = 66.85;
      s.color(o.stone, 1.0);
      s.faceRect(k, ua, ub, y0, iy0, B.pierHw);
      s.faceRect(k, ua, ub, iy1, y1, B.pierHw);
      s.faceRect(k, ua, ia, iy0, iy1, B.pierHw);
      s.faceRect(k, ib, ub, iy0, iy1, B.pierHw);
      s.color(o.stone, 0.95);
      s.faceRect(k, ia, ib, iy0, iy1, B.pierHw - 0.05);
      s.color(o.stone, 0.85);
      s.quad(F(k, ia, iy0, B.pierHw), F(k, ia, iy0, B.pierHw - 0.05), F(k, ia, iy1, B.pierHw - 0.05), F(k, ia, iy1, B.pierHw));
      s.quad(F(k, ib, iy0, B.pierHw - 0.05), F(k, ib, iy0, B.pierHw), F(k, ib, iy1, B.pierHw), F(k, ib, iy1, B.pierHw - 0.05));
      s.quad(F(k, ia, iy1, B.pierHw), F(k, ia, iy1, B.pierHw - 0.05), F(k, ib, iy1, B.pierHw - 0.05), F(k, ib, iy1, B.pierHw));
      s.quad(F(k, ia, iy0, B.pierHw - 0.05), F(k, ia, iy0, B.pierHw), F(k, ib, iy0, B.pierHw), F(k, ib, iy0, B.pierHw - 0.05));
      // step from the pier face back to the arcade plane
      const u = side < 0 ? -B.pierInner : B.pierInner;
      if (side < 0) s.quad(F(k, u, y0, B.pierHw), F(k, u, y0, B.arcadeHw), F(k, u, y1, B.arcadeHw), F(k, u, y1, B.pierHw));
      else s.quad(F(k, u, y0, B.arcadeHw), F(k, u, y0, B.pierHw), F(k, u, y1, B.pierHw), F(k, u, y1, B.arcadeHw));
    }
    arcadeWall(s, k, B.arcadeHw, H.parapetTop, H.arcadeTop, -B.pierInner, B.pierInner, false, o.stone);
    s.color(o.stone, 0.8);
    s.quad(F(k, -B.pierInner, H.arcadeTop, B.pierHw), F(k, B.pierInner, H.arcadeTop, B.pierHw), F(k, B.pierInner, H.arcadeTop, B.arcadeHw), F(k, -B.pierInner, H.arcadeTop, B.arcadeHw));
    grilles(p.metal, k);
    // interior face of the walls
    // inside: lit by daylight bouncing off the floor and walls (warm), not a black box
    const inn = p.inner;
    inn.glow = 0.3;
    arcadeWall(inn, k, B.innerHw, H.parapetTop, H.ceiling, -B.innerHw, B.innerHw, true, INNER_STONE, 0.9);
    inn.color(INNER_STONE, 0.86);
    inn.faceRect(k, -B.innerHw, B.innerHw, H.deck, H.parapetTop, B.innerHw, true);
    s.glow = 0.3;
    // reveals and arch soffits through the 1.2 m wall
    for (const c of OPEN_C) archReveal(s, k, c, o.stone);
    s.glow = floodGlow;
    // archivolts, columns and capitals
    for (const c of OPEN_C) archivolt(s, k, c, o.stone);
    for (const c of [-B.bay / 2, B.bay / 2]) column(s, k, c, o.stone);
    balustrade(s, k, o.stone);
  }
  // deck floor and ceiling
  const inn = p.inner;
  inn.glow = 0.28;
  inn.color(INNER_STONE, 0.9);
  const i = B.innerHw;
  inn.quad([-i, H.deck, i], [i, H.deck, i], [i, H.deck, -i], [-i, H.deck, -i]);
  inn.color(INNER_STONE, 0.7);
  inn.quad([-i, H.ceiling, -i], [i, H.ceiling, -i], [i, H.ceiling, i], [-i, H.ceiling, i]);
  s.glow = floodGlow;
}

/** Wall plane at distance d between u0 and u1 with the three arch openings cut out (above the sill). */
function arcadeWall(s: MeshBuilder, k: number, d: number, y0: number, y1: number, u0: number, u1: number, inward: boolean, stone: number, shade = 1): void {
  s.color(stone, shade);
  const rect = (a: number, b: number, ya: number, yb: number) => s.faceRect(k, a, b, ya, yb, d, inward);
  const o = B.openHalf;
  rect(u0, OPEN_C[0] - o, y0, y1);
  rect(OPEN_C[0] + o, OPEN_C[1] - o, y0, y1);
  rect(OPEN_C[1] + o, OPEN_C[2] - o, y0, y1);
  rect(OPEN_C[2] + o, u1, y0, y1);
  for (const c of OPEN_C) {
    // spandrel strip above the arch curve
    for (let i = 0; i < ARCH_SEG; i++) {
      const a0 = Math.PI - (i / ARCH_SEG) * Math.PI, a1 = Math.PI - ((i + 1) / ARCH_SEG) * Math.PI;
      const ua = c + o * Math.cos(a0), ub = c + o * Math.cos(a1);
      const ya = H.springing + o * Math.sin(a0), yb = H.springing + o * Math.sin(a1);
      const q = [F(k, ua, ya, d), F(k, ub, yb, d), F(k, ub, y1, d), F(k, ua, y1, d)] as const;
      if (inward) s.quad(q[1], q[0], q[3], q[2]);
      else s.quad(q[0], q[1], q[2], q[3]);
    }
  }
}

function archReveal(s: MeshBuilder, k: number, c: number, stone: number): void {
  const o = B.openHalf, dOut = B.arcadeHw, dIn = B.innerHw;
  s.color(stone, 0.62);
  s.quad(F(k, c - o, H.parapetTop, dOut), F(k, c - o, H.parapetTop, dIn), F(k, c - o, H.springing, dIn), F(k, c - o, H.springing, dOut));
  s.quad(F(k, c + o, H.parapetTop, dIn), F(k, c + o, H.parapetTop, dOut), F(k, c + o, H.springing, dOut), F(k, c + o, H.springing, dIn));
  s.color(stone, 0.5);
  for (let i = 0; i < ARCH_SEG; i++) {
    const a0 = Math.PI - (i / ARCH_SEG) * Math.PI, a1 = Math.PI - ((i + 1) / ARCH_SEG) * Math.PI;
    const ua = c + o * Math.cos(a0), ub = c + o * Math.cos(a1);
    const ya = H.springing + o * Math.sin(a0), yb = H.springing + o * Math.sin(a1);
    s.quad(F(k, ub, yb, dOut), F(k, ua, ya, dOut), F(k, ua, ya, dIn), F(k, ub, yb, dIn));
  }
}

/**
 * Bronze lunette grilles in the arch heads: a transom at the springing, bars up to the curve and an arched rib
 * just inside it, so from the deck the openings read as arches (the shafts below stay open, so the deck is a
 * place you can climb in and out of, and no bars hang in mid-air).
 */
function grilles(m: MeshBuilder, k: number): void {
  m.color(0x2a302c, 1);
  const o = B.openHalf, d = B.arcadeHw - 0.25, y0 = H.springing, n = 7;
  const curve = (u: number, c: number, r: number) => H.springing + Math.sqrt(Math.max(0, r * r - (u - c) * (u - c)));
  for (const c of OPEN_C) {
    for (let i = 1; i < n; i++) {
      const u = c - o + (2 * o * i) / n;
      const top = curve(u, c, o) - 0.02;
      m.faceBox(k, u - 0.02, u + 0.02, y0, top, d - 0.02, d + 0.02);
      m.faceRect(k, u - 0.02, u + 0.02, y0, top, d - 0.02, true);
    }
    // transom
    m.faceBox(k, c - o, c + o, y0 - 0.05, y0 + 0.04, d - 0.035, d + 0.035);
    m.faceRect(k, c - o, c + o, y0 - 0.05, y0 + 0.04, d - 0.035, true);
    // arched rib, in short straight pieces just inside the stone curve
    const r = o - 0.07, seg = 10;
    for (let i = 0; i < seg; i++) {
      const a0 = Math.PI - (i / seg) * Math.PI, a1 = Math.PI - ((i + 1) / seg) * Math.PI;
      const ua = c + r * Math.cos(a0), ub = c + r * Math.cos(a1);
      const ya = H.springing + r * Math.sin(a0), yb = H.springing + r * Math.sin(a1);
      m.faceBox(k, Math.min(ua, ub) - 0.02, Math.max(ua, ub) + 0.02, Math.min(ya, yb) - 0.02, Math.max(ya, yb) + 0.02, d - 0.03, d + 0.03);
    }
  }
}

function archivolt(s: MeshBuilder, k: number, c: number, stone: number): void {
  const r0 = B.openHalf, r1 = B.openHalf + 0.17, d0 = B.arcadeHw, d1 = B.arcadeHw + 0.07;
  s.color(stone, 1.04);
  for (let i = 0; i < ARCH_SEG; i++) {
    const a0 = Math.PI - (i / ARCH_SEG) * Math.PI, a1 = Math.PI - ((i + 1) / ARCH_SEG) * Math.PI;
    const p = (r: number, a: number, d: number) => F(k, c + r * Math.cos(a), H.springing + r * Math.sin(a), d);
    s.quad(p(r0, a0, d1), p(r0, a1, d1), p(r1, a1, d1), p(r1, a0, d1)); // face
    s.quad(p(r1, a0, d1), p(r1, a1, d1), p(r1, a1, d0), p(r1, a0, d0)); // outer edge
    s.quad(p(r0, a1, d1), p(r0, a0, d1), p(r0, a0, d0), p(r0, a1, d0)); // inner edge
  }
  // keystone
  s.faceBox(k, c - 0.12, c + 0.12, H.crown - 0.02, H.crown + 0.3, d0, d1 + 0.04);
}

function column(s: MeshBuilder, k: number, u: number, stone: number): void {
  const d = B.arcadeHw + 0.06;
  const [cx, , cz] = F(k, u, 0, d);
  s.color(stone, 1.03);
  s.lathe([[0.24, H.parapetTop], [0.24, H.parapetTop + 0.12], [0.19, H.parapetTop + 0.2], [0.17, 64.9], [0.2, 65.0]], 8, cx, cz, Math.PI / 8);
  // capital and impost block
  s.faceBox(k, u - 0.27, u + 0.27, 65.0, 65.45, B.arcadeHw - 0.01, d + 0.24);
  s.faceBox(k, u - 0.32, u + 0.32, 65.45, H.springing, B.arcadeHw - 0.01, d + 0.27);
}

function balustrade(s: MeshBuilder, k: number, stone: number): void {
  const o = B.openHalf, dFront = 4.52;
  s.color(stone, 1.0);
  // pedestals under the piers' inner margins and the columns
  for (const [a, b] of [[-B.pierInner, OPEN_C[0] - o], [OPEN_C[0] + o, OPEN_C[1] - o], [OPEN_C[1] + o, OPEN_C[2] - o], [OPEN_C[2] + o, B.pierInner]]) {
    s.faceBox(k, a, b, H.ledgeTop, H.parapetTop, B.arcadeHw - 0.01, dFront + 0.02);
  }
  for (const c of OPEN_C) {
    const a = c - o, b = c + o;
    s.color(stone, 1.0);
    s.faceBox(k, a, b, H.ledgeTop, H.ledgeTop + 0.22, 4.3, dFront); // base rail
    s.faceBox(k, a, b, 61.13, H.parapetTop, 4.3, dFront + 0.03); // top rail
    // sill behind, to the inner face (the walkable parapet top)
    s.color(stone, 0.92);
    s.quad(F(k, a, H.parapetTop, 4.3), F(k, b, H.parapetTop, 4.3), F(k, b, H.parapetTop, B.innerHw), F(k, a, H.parapetTop, B.innerHw));
    // shadowed back wall between the balusters
    s.color(stone, 0.55);
    s.faceRect(k, a, b, H.ledgeTop + 0.22, 61.13, 4.3);
    // squat balusters
    s.color(stone, 1.02);
    for (let i = 0; i < 5; i++) {
      const u = a + ((i + 0.5) / 5) * (b - a);
      const [cx, , cz] = F(k, u, 0, 4.42);
      const y0 = H.ledgeTop + 0.22, hgt = 61.13 - y0;
      s.lathe([[0.075, y0], [0.11, y0 + 0.12 * hgt], [0.125, y0 + 0.38 * hgt], [0.085, y0 + 0.62 * hgt], [0.06, y0 + 0.78 * hgt], [0.085, y0 + 0.9 * hgt], [0.085, y0 + hgt]], 6, cx, cz);
    }
  }
}

// ---------------------------------------------------------------------------------------------- entablature

function entablature(s: MeshBuilder, o: TowerOptions): void {
  s.glow = floodGlow;
  s.color(o.stone, 1.0);
  s.squareLathe([
    [B.pierHw, H.arcadeTop], [4.64, H.arcadeTop], [4.64, 67.5], [4.67, 67.55], [4.67, H.architraveTop], [B.pierHw, H.architraveTop],
    [B.pierHw, H.friezeTop2], [4.66, H.friezeTop2], [4.66, H.dentilTop],
  ]);
  s.color(o.stone, 0.97);
  s.squareLathe([[4.66, H.dentilTop], [4.86, 68.85], [5.08, 69.02], [5.12, 69.05], [5.12, 69.75], [B.corniceHw, 69.85], [B.corniceHw, H.corniceTop], [B.atticHw, H.corniceTop]]);
  // frieze carvings and dentils
  for (let k = 0; k < 4; k++) {
    s.color(o.stone, 1.05);
    const n = 15;
    for (let i = 0; i < n; i++) {
      const u = -4.3 + ((i + 0.5) / n) * 8.6;
      s.faceBox(k, u - 0.17, u + 0.17, 67.83, 68.3, B.pierHw - 0.01, B.pierHw + 0.08);
    }
    s.color(o.stone, 1.0);
    const nd = 34;
    for (let i = 0; i < nd; i++) {
      const u = -4.55 + ((i + 0.5) / nd) * 9.1;
      s.faceBox(k, u - 0.065, u + 0.065, H.friezeTop2 + 0.02, H.dentilTop, 4.65, 4.76);
    }
  }
}

// ---------------------------------------------------------------------------------------------- attic, pinnacles

const PED = 3.15; // corner pedestals span |u| from PED to the corner

function attic(p: Parts, o: TowerOptions): void {
  const s = p.stone;
  s.glow = floodGlow;
  for (let k = 0; k < 4; k++) {
    s.color(o.stone, 0.98);
    s.faceRect(k, -PED, PED, H.corniceTop, 71.82, B.atticHw);
    // coping
    s.color(o.stone, 1.02);
    s.faceBox(k, -PED, PED, 71.82, H.atticTop, B.atticHw - 0.05, B.atticHw + 0.06);
    // three panels with carved fleurons, separated by plain strips
    for (const c of [-2.1, 0, 2.1]) {
      s.color(o.stone, 1.05);
      s.faceBox(k, c - 0.85, c + 0.85, 70.32, 70.42, B.atticHw - 0.01, B.atticHw + 0.05);
      s.faceBox(k, c - 0.85, c + 0.85, 71.6, 71.7, B.atticHw - 0.01, B.atticHw + 0.05);
      // fleuron: a ring with a lily
      const yc = 71.0, d = B.atticHw + 0.02;
      for (let i = 0; i < 10; i++) {
        const a0 = (i / 10) * Math.PI * 2, a1 = ((i + 1) / 10) * Math.PI * 2;
        const pr = (r: number, a: number, dd: number) => F(k, c + r * Math.cos(a), yc + r * Math.sin(a), dd);
        s.quad(pr(0.3, a0, d + 0.06), pr(0.3, a1, d + 0.06), pr(0.38, a1, d + 0.06), pr(0.38, a0, d + 0.06));
        s.quad(pr(0.38, a1, d + 0.06), pr(0.38, a0, d + 0.06), pr(0.38, a0, d - 0.03), pr(0.38, a1, d - 0.03));
      }
      s.faceBox(k, c - 0.06, c + 0.06, 70.62, 71.45, d - 0.03, d + 0.1);
      s.faceBox(k, c - 0.22, c - 0.08, 70.85, 71.2, d - 0.03, d + 0.08);
      s.faceBox(k, c + 0.08, c + 0.22, 70.85, 71.2, d - 0.03, d + 0.08);
      s.faceBox(k, c - 0.18, c + 0.18, 70.78, 70.86, d - 0.03, d + 0.11);
    }
  }
  // roof terrace between the attic and the spire base
  s.color(o.stone, 0.9);
  s.squareLathe([[B.atticHw - 0.05, H.atticTop], [3.45, H.atticTop]]);
  // corner pedestals and pinnacles
  for (const [sx, sz] of [[1, 1], [1, -1], [-1, -1], [-1, 1]]) {
    const cx = sx * (PED + B.pierHw) / 2, cz = sz * (PED + B.pierHw) / 2, hw = (B.pierHw - PED) / 2 + 0.03;
    const m = new THREE.Matrix4().makeTranslation(cx, 0, cz);
    s.transformed(m, () => {
      s.color(o.stone, 1.0);
      s.squareLathe([[hw, H.corniceTop], [hw, 71.95], [hw + 0.06, 72.05], [hw + 0.06, H.pedestalTop], [0.62, H.pedestalTop]]);
      s.color(o.stone, 1.04);
      s.squareLathe([[0.64, H.pedestalTop], [0.64, 72.5], [0.58, 72.58], [0.55, 72.66], [0.45, 75.05], [0.52, 75.1], [0.52, 75.26], [0.32, H.pinnacleTop], [0.16, H.pinnacleTop]]);
    });
    p.metal.color(BRONZE, 1.1);
    p.metal.lathe([[0.16, H.pinnacleTop], [0.24, H.pinnacleTop + 0.15], [0.28, H.pinnacleTop + 0.4], [0.24, H.pinnacleTop + 0.65], [0.12, H.finialTop - 0.12], [0.0, H.finialTop]], 8, cx, cz);
  }
}

// ---------------------------------------------------------------------------------------------- spire

function spire(p: Parts): void {
  const s = p.stone;
  s.glow = floodGlow;
  // frieze band at the base of the pyramid
  s.color(MARBLE, 1.02);
  s.squareLathe([[3.45, H.atticTop], [3.45, 72.5], [3.56, 72.56], [3.56, H.pyrBase], [PYR.hw0, H.pyrBase]]);
  // four faces, each with a sunken border line drawn as a slightly darker inner panel
  const hwAt = (y: number) => PYR.hw0 + ((PYR.hw1 - PYR.hw0) * (y - H.pyrBase)) / (H.pyrTop - H.pyrBase);
  const inset = 0.32;
  for (let k = 0; k < 4; k++) {
    const P = (u: number, y: number) => F(k, u, y, hwAt(y));
    const y0 = H.pyrBase, y1 = H.pyrTop, yi0 = y0 + 0.45, yi1 = y1 - 1.2;
    const w0 = PYR.hw0, w1 = PYR.hw1, wi0 = hwAt(yi0) - inset, wi1 = Math.max(0.12, hwAt(yi1) - inset);
    s.color(MARBLE, 1.0);
    s.quad(P(-w0, y0), P(w0, y0), P(wi0, yi0), P(-wi0, yi0)); // bottom border
    s.quad(P(wi0, yi0), P(w0, y0), P(w1, y1), P(wi1, yi1)); // right border
    s.quad(P(-w0, y0), P(-wi0, yi0), P(-wi1, yi1), P(-w1, y1)); // left border
    s.quad(P(-wi1, yi1), P(wi1, yi1), P(w1, y1), P(-w1, y1)); // top border
    s.color(MARBLE, 0.93);
    s.quad(P(-wi0, yi0), P(wi0, yi0), P(wi1, yi1), P(-wi1, yi1));
  }
  // collar
  s.color(MARBLE, 1.0);
  s.squareLathe([[PYR.hw1, H.pyrTop], [0.82, H.pyrTop], [0.82, 87.62], [0.72, 87.7], [0.64, 87.72], [0.64, H.collarTop], [0.0, H.collarTop]]);
  // lantern: dark bronze frame, glazed sides, pyramidal cap, corner spikes and the finial needle
  const m = p.metal;
  m.color(BRONZE, 0.85);
  m.squareLathe([[0.56, H.collarTop], [0.56, 88.42], [0.5, 88.5], [0.5, 88.55]]);
  m.squareLathe([[0.5, 90.0], [0.55, 90.05], [0.6, 90.12], [0.6, H.lanternTop]]);
  for (const [sx, sz] of [[1, 1], [1, -1], [-1, -1], [-1, 1]]) {
    m.box(sx * 0.47, 89.28, sz * 0.47, 0.07, 0.75, 0.07);
    m.lathe([[0.05, H.lanternTop], [0.035, 90.55], [0.0, 90.9]], 4, sx * 0.55, sz * 0.55, Math.PI / 4);
  }
  for (let k = 0; k < 4; k++) {
    m.faceBox(k, -0.42, 0.42, 89.2, 89.27, 0.42, 0.47); // transom bar
    m.faceBox(k, -0.03, 0.03, 88.55, 90.0, 0.42, 0.47); // mullion
  }
  m.squareLathe([[0.6, H.lanternTop], [0.12, H.capTop], [0.0, H.capTop]]);
  m.lathe([[0.07, H.capTop], [0.12, 90.95], [0.13, 91.05], [0.06, 91.2], [0.045, 92.4], [0.0, H.apex]], 6, 0, 0);
  // glazing (lit at night)
  const g = p.glass;
  for (let k = 0; k < 4; k++) g.faceRect(k, -0.42, 0.42, 88.55, 90.0, 0.43);
}

// ---------------------------------------------------------------------------------------------- bells

/** Bell frame beams (heights above the base): the big bells hang from the first, the trebles from the next. */
export const BELL_BEAMS = [64.6, 66.55, 68.1] as const;


function bells(p: Parts): void {
  const m = p.metal;
  // The carillon frame: riveted steel painted a dark bronze-green, hung so the big bells sit at eye level and
  // above as you walk round the deck (from the deck they are the thing you see first, the view the second).
  m.color(0x4a564d, 1);
  const f = 1.45;
  for (const [sx, sz] of [[1, 1], [1, -1], [-1, -1], [-1, 1]]) m.box(sx * f, (H.deck + H.ceiling) / 2, sz * f, 0.07, (H.ceiling - H.deck) / 2, 0.07);
  for (const y of BELL_BEAMS) {
    m.box(0, y, f, f, 0.07, 0.07);
    m.box(0, y, -f, f, 0.07, 0.07);
    m.box(f, y, 0, 0.07, 0.07, f);
    m.box(-f, y, 0, 0.07, 0.07, f);
  }
  // diagonal braces and the cross beams the big bells hang from
  for (const [sx, sz] of [[1, 1], [1, -1], [-1, -1], [-1, 1]]) {
    m.box(sx * f, H.deck + 0.35, 0, 0.04, 0.04, f * 0.98);
    m.box(0, H.deck + 0.35, sz * f, f * 0.98, 0.04, 0.04);
  }
  m.box(0, BELL_BEAMS[0], 0, f, 0.06, 0.06);
  m.box(0, BELL_BEAMS[0], 0, 0.06, 0.06, f);
  m.box(0, BELL_BEAMS[1], 0, f, 0.05, 0.05);
  m.box(0, BELL_BEAMS[1], 0, 0.05, 0.05, f);
  const prof: [number, number][] = [[1.0, 0], [0.97, 0.06], [0.9, 0.12], [0.8, 0.22], [0.71, 0.36], [0.65, 0.52], [0.61, 0.7], [0.58, 0.84], [0.5, 0.95], [0.32, 1.01], [0.0, 1.03]];
  const b = p.bells;
  /** A bell with its lip at `lip`, hung on a rod up to the beam at `beam`. */
  const bell = (x: number, lip: number, z: number, r: number, beam: number) => {
    b.color(0xffffff, 1);
    b.lathe(prof.map(([pr, py]) => [pr * r, lip + py * r * 1.55] as [number, number]), 28, x, z);
    // the dark mouth
    b.color(0x5a4a38, 1);
    b.lathe([[0, lip + 0.4 * r], [0.95 * r, lip + 0.02 * r]], 28, x, z);
    const crown = lip + 1.55 * 1.03 * r;
    m.color(0x4a564d, 1);
    m.box(x, crown + 0.05, z, 0.08 + 0.22 * r, 0.05, 0.08 + 0.1 * r);
    if (beam > crown + 0.1) m.box(x, (crown + beam) / 2, z, 0.03, (beam - crown) / 2, 0.03);
    // the clapper hanging in the mouth
    m.color(0x2f2f2c, 1);
    m.box(x, lip + 0.1 * r, z, 0.06 * r + 0.015, 0.09 * r + 0.02, 0.06 * r + 0.015);
  };
  // the Great Bear bell in the middle, four large bells at the frame corners, trebles above
  bell(0, 62.85, 0, 0.95, BELL_BEAMS[0]);
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + (i * Math.PI) / 2;
    bell(Math.cos(a) * 1.41, 63.15 + 0.08 * i, Math.sin(a) * 1.41, 0.4 - i * 0.03, BELL_BEAMS[0]);
  }
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    bell(Math.cos(a) * 1.05, 65.3 - 0.06 * (i % 2), Math.sin(a) * 1.05, 0.22 - 0.012 * i, BELL_BEAMS[1]);
  }
  for (let i = 0; i < 6; i++) {
    const a = 0.3 + (i * Math.PI) / 3;
    bell(Math.cos(a) * 0.5, 65.85, Math.sin(a) * 0.5, 0.13, BELL_BEAMS[1]);
  }
}

// ---------------------------------------------------------------------------------------------- planting

/** Hedge ring along the outer edge of the planting bed (OSM Esplanade outline), open on the entrance side. */
export const HEDGE = { r: 7.1, half: 0.45, h: 0.6, chamfer: 1.3, gap: 2.75 } as const;

export function hedgeSegments(doorFace: number): [number, number, number, number][] {
  const { r, chamfer, gap } = HEDGE;
  const segs: [number, number, number, number][] = [];
  for (let k = 0; k < 4; k++) {
    const P = (u: number, d: number) => {
      const q = F(k, u, 0, d);
      return [q[0], q[2]] as const;
    };
    if (k === doorFace) {
      segs.push([...P(-(r - chamfer), r), ...P(-gap, r)], [...P(gap, r), ...P(r - chamfer, r)]);
    } else segs.push([...P(-(r - chamfer), r), ...P(r - chamfer, r)]);
    // chamfer to the next face
    segs.push([...P(r - chamfer, r), ...P(r, r - chamfer)]);
  }
  return segs;
}

function hedges(p: Parts, o: TowerOptions): void {
  const h = p.hedge;
  h.glow = 0;
  let n = 0;
  for (const [x0, z0, x1, z1] of hedgeSegments(o.doorFace)) {
    const len = Math.hypot(x1 - x0, z1 - z0), pieces = Math.max(1, Math.round(len / 1.7));
    const yaw = Math.atan2(x1 - x0, z1 - z0); // local +z of the piece runs along the segment
    for (let i = 0; i < pieces; i++, n++) {
      const a = i / pieces, b = (i + 1) / pieces, half = len / pieces / 2;
      const cx = x0 + (x1 - x0) * (a + b) / 2, cz = z0 + (z1 - z0) * (a + b) / 2;
      const g0 = Math.min(o.ground(x0 + (x1 - x0) * a, z0 + (z1 - z0) * a), o.ground(x0 + (x1 - x0) * b, z0 + (z1 - z0) * b));
      const g1 = Math.max(o.ground(x0 + (x1 - x0) * a, z0 + (z1 - z0) * a), o.ground(x0 + (x1 - x0) * b, z0 + (z1 - z0) * b));
      const top = g1 + HEDGE.h + (hash(n, 11) - 0.5) * 0.12, bottom = g0 - 0.2;
      const m = new THREE.Matrix4().makeRotationY(yaw).setPosition(cx, 0, cz);
      h.transformed(m, () => {
        h.color(0x3d5c2f, 0.88 + hash(n, 3) * 0.22);
        h.box(0, (bottom + top - 0.12) / 2, 0, HEDGE.half, (top - 0.12 - bottom) / 2, half + 0.02, 'ny');
        h.color(0x4b6d39, 0.9 + hash(n, 5) * 0.2);
        h.box(0, top - 0.06, 0, HEDGE.half - 0.1, 0.06, half - 0.04, 'ny');
      });
    }
  }
}

// ---------------------------------------------------------------------------------------------- Lincoln bust

/** Gutzon Borglum's bronze Lincoln (1921) on a rough granite post against the south face (OSM node). */
export const BUST = { u: 0.75, d: 5.82, w: 0.36 } as const;

function bust(p: Parts, o: TowerOptions): void {
  const k = o.bustFace, s = p.stone, c = p.copper;
  const [bx, , bz] = F(k, BUST.u, 0, BUST.d);
  const g = o.ground(bx, bz);
  s.glow = 0.5;
  s.color(0xc9c4b6, 1);
  s.faceBox(k, BUST.u - BUST.w, BUST.u + BUST.w, g - 0.3, g + 1.75, BUST.d - 0.36, BUST.d + 0.32);
  // shoulders, neck and head in bronze
  const cx = bx, cz = bz;
  c.lathe([[0.0, g + 1.75], [0.36, g + 1.76], [0.38, g + 1.95], [0.3, g + 2.1], [0.13, g + 2.17], [0.12, g + 2.27]], 8, cx, cz);
  c.lathe([[0.12, g + 2.27], [0.2, g + 2.34], [0.25, g + 2.5], [0.24, g + 2.68], [0.17, g + 2.82], [0.0, g + 2.86]], 8, cx, cz);
}
