/**
 * Stylised low-poly vehicle models, built in code: soft lofted bodies with wheel arches, a glass cabin with a
 * body-colour roof and pillars, bumpers, grille, plates, mirrors, head/tail lights and indicators, and wheels
 * with a five-sided hub so their turning reads. Every vertex carries a part id the vehicle material uses:
 * paint (per-instance colour), fixed colour, glass, headlight, taillight, indicator left/right, wheel and the
 * bus route sign. Local frame: x right, y up, z back (the vehicle faces -z), origin on the ground at the
 * middle of its length.
 */
import * as THREE from 'three';
import { BUS_GREEN, BUS_GREEN_DARK, SPECS, type VehicleKind, type VehicleSpec } from './specs';

export const PART = { paint: 0, fixed: 1, glass: 2, head: 3, tail: 4, indL: 5, indR: 6, wheel: 7, sign: 8 } as const;
/** Wheel kinds: spin only, spin + steer, articulated rear section, articulated rear-section wheel. */
export const WHEEL = { none: 0, spin: 1, steer: 2, rearUnit: 3, rearWheel: 4 } as const;

const TRIM = 0x1e2022, TYRE = 0x151618, RIM = 0xa7abb0, RIM_DARK = 0x2a2c30, RIM_EDGE = 0x8d9197, HUBCAP = 0x5a5e64, GLASS = 0x2a3644, PLATE = 0xe6e5dc, GRILLE = 0x161719;
const ARCH = 0x0d0e0f, SEAM = 0x2a2b2d;
const HEAD = 0xc9ced2, TAIL = 0x7a1210, AMBER = 0xb8690f, BOX = 0xeeede8, CHASSIS = 0x2b2c2e;

interface WheelTag { kind: number; x: number; y: number; z: number }

/**
 * What the glass shows inside (see the vehicle material): code 1 car with two seat rows, 4 one row, 2 bus unit
 * with the driver, 3 bus unit without; hw cabin half width; z front-row z (bus: first seat row); y head height
 * (bus: last seat row z); belt and ceiling heights.
 */
export interface InteriorTag { code: number; hw: number; z: number; y: number; belt: number; ceil: number }

/** Accumulates non-indexed parts with their part ids, colours and wheel hubs. */
class Geo {
  private pos: number[] = [];
  private nor: number[] = [];
  private col: number[] = [];
  private part: number[] = [];
  private hubX: number[] = [];
  private uv: number[] = [];
  /** Vertices behind this local z belong to the articulated rear unit (bus18). */
  rearFrom = Infinity;
  private readonly c = new THREE.Color();

  add(g0: THREE.BufferGeometry, part: number, color = 0xffffff, wheel?: WheelTag, keepUv = false, int?: InteriorTag): this {
    const g = g0.index ? g0.toNonIndexed() : g0;
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    const P = g.getAttribute('position'), N = g.getAttribute('normal'), U = g.getAttribute('uv');
    this.c.setHex(color);
    for (let i = 0; i < P.count; i++) {
      const z = P.getZ(i);
      this.pos.push(P.getX(i), P.getY(i), z);
      this.nor.push(N.getX(i), N.getY(i), N.getZ(i));
      this.col.push(this.c.r, this.c.g, this.c.b);
      let kind = wheel ? wheel.kind : WHEEL.none;
      const rear = (wheel ? wheel.z : z) > this.rearFrom;
      if (rear) kind = wheel ? WHEEL.rearWheel : WHEEL.rearUnit;
      if (int) {
        this.part.push(part, kind, int.code * 10 + int.hw, int.z);
        this.hubX.push(int.y);
        this.uv.push(int.belt, int.ceil);
      } else {
        this.part.push(part, kind, wheel ? wheel.y : 0, wheel ? wheel.z : 0);
        this.hubX.push(wheel ? wheel.x : 0);
        this.uv.push(keepUv && U ? U.getX(i) : 0, keepUv && U ? U.getY(i) : 0);
      }
    }
    if (g !== g0) g.dispose();
    g0.dispose();
    return this;
  }

  /** Adds several pieces with the same part and colour. */
  all(gs: THREE.BufferGeometry[], part: number, color = 0xffffff, int?: InteriorTag): this {
    for (const g of gs) this.add(g, part, color, undefined, false, int);
    return this;
  }

  build(): THREE.BufferGeometry {
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    out.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    out.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    out.setAttribute('aPart', new THREE.Float32BufferAttribute(this.part, 4));
    out.setAttribute('aHubX', new THREE.Float32BufferAttribute(this.hubX, 1));
    out.setAttribute('aUv', new THREE.Float32BufferAttribute(this.uv, 2));
    out.computeBoundingSphere();
    out.computeBoundingBox();
    return out;
  }
}

// ---------------------------------------------------------------------------------------------------------
// Shapes

interface Station {
  /** Local z. */
  z: number;
  /** Half width at the bottom and (optionally) at the top. */
  w: number;
  wt?: number;
  y0: number;
  y1: number;
  /** Corner radii (top, bottom). */
  rt?: number;
  rb?: number;
}

/** Rounded-rectangle cross-section, counter-clockwise seen from +z, starting at the bottom centre. */
function section(s: Station, segT: number, segB: number): [number, number][] {
  const wt = s.wt ?? s.w;
  const h = s.y1 - s.y0;
  const rt = Math.min(s.rt ?? 0.1, h * 0.45, wt * 0.45), rb = Math.min(s.rb ?? 0.04, h * 0.3, s.w * 0.3);
  const pts: [number, number][] = [];
  const arc = (cx: number, cy: number, r: number, a0: number, a1: number, n: number) => {
    for (let i = 0; i <= n; i++) {
      const a = n === 0 ? (a0 + a1) / 2 : a0 + ((a1 - a0) * i) / n;
      pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
    }
  };
  arc(s.w - rb, s.y0 + rb, rb, -Math.PI / 2, 0, segB);
  arc(wt - rt, s.y1 - rt, rt, 0, Math.PI / 2, segT);
  arc(-(wt - rt), s.y1 - rt, rt, Math.PI / 2, Math.PI, segT);
  arc(-(s.w - rb), s.y0 + rb, rb, Math.PI, Math.PI * 1.5, segB);
  return pts;
}

/**
 * A tube through the stations split into parts: part(segment, quad) picks the part of each quad (segment k
 * joins stations k and k+1; quads run round the ring from the bottom right, counter-clockwise seen from +z).
 * Normals stay smooth across the parts. Returns [part, geometry] pairs; no caps.
 */
function loftParts(st: Station[], segT: number, segB: number, part: (seg: number, quad: number) => number): [number, THREE.BufferGeometry][] {
  const rings = st.map((s) => section(s, segT, segB));
  const K = rings[0].length;
  const pos: number[] = [];
  st.forEach((s, k) => { for (const [x, y] of rings[k]) pos.push(x, y, s.z); });
  const all: number[] = [];
  const byPart = new Map<number, number[]>();
  for (let k = 0; k + 1 < st.length; k++) {
    for (let i = 0; i < K; i++) {
      const a = k * K + i, b = k * K + ((i + 1) % K), c = (k + 1) * K + ((i + 1) % K), d = (k + 1) * K + i;
      all.push(a, b, d, b, c, d);
      const p = part(k, i);
      let l = byPart.get(p);
      if (!l) byPart.set(p, (l = []));
      l.push(a, b, d, b, c, d);
    }
  }
  const whole = new THREE.BufferGeometry();
  const P = new THREE.Float32BufferAttribute(pos, 3);
  whole.setAttribute('position', P);
  whole.setIndex(all);
  whole.computeVertexNormals();
  const N = whole.getAttribute('normal');
  const out: [number, THREE.BufferGeometry][] = [];
  for (const [p, idx] of byPart) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', P);
    g.setAttribute('normal', N);
    g.setIndex(idx);
    out.push([p, g]);
  }
  return out;
}

/** A closed tube through the stations (sorted by z) with smooth normals, plus flat end caps. */
function loft(st: Station[], segT = 2, segB = 1, caps = true): THREE.BufferGeometry[] {
  const rings = st.map((s) => section(s, segT, segB));
  const K = rings[0].length;
  const pos: number[] = [];
  st.forEach((s, k) => { for (const [x, y] of rings[k]) pos.push(x, y, s.z); });
  const idx: number[] = [];
  for (let k = 0; k + 1 < st.length; k++) {
    for (let i = 0; i < K; i++) {
      const a = k * K + i, b = k * K + ((i + 1) % K), c = (k + 1) * K + ((i + 1) % K), d = (k + 1) * K + i;
      idx.push(a, b, d, b, c, d);
    }
  }
  const side = new THREE.BufferGeometry();
  side.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  side.setIndex(idx);
  side.computeVertexNormals();
  const out = [side];
  if (caps) {
    for (const [k, back] of [[0, false], [st.length - 1, true]] as [number, boolean][]) {
      const s = st[k];
      const cp: number[] = [];
      const cy = (s.y0 + s.y1) / 2;
      for (let i = 0; i < K; i++) {
        const [x0, y0] = rings[k][i], [x1, y1] = rings[k][(i + 1) % K];
        if (back) cp.push(0, cy, s.z, x0, y0, s.z, x1, y1, s.z);
        else cp.push(0, cy, s.z, x1, y1, s.z, x0, y0, s.z);
      }
      const cap = new THREE.BufferGeometry();
      cap.setAttribute('position', new THREE.Float32BufferAttribute(cp, 3));
      cap.computeVertexNormals();
      out.push(cap);
    }
  }
  return out;
}

function box(w: number, h: number, d: number, x: number, y: number, z: number): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  g.translate(x, y, z);
  return g;
}

/** A flat w × h panel at (x, y, z) facing -z (face = -1) or +z (face = 1). */
function panel(w: number, h: number, x: number, y: number, z: number, face: number): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(w, h);
  if (face < 0) g.rotateY(Math.PI);
  g.translate(x, y, z);
  return g;
}

/** A square-section bar from a to b. */
function beam(a: THREE.Vector3, b: THREE.Vector3, sx: number, sy: number): THREE.BufferGeometry {
  const len = a.distanceTo(b);
  const g = new THREE.BoxGeometry(sx, sy, len);
  const m = new THREE.Matrix4().lookAt(a, b, new THREE.Vector3(0, 1, 0));
  m.setPosition(a.clone().add(b).multiplyScalar(0.5));
  g.applyMatrix4(m);
  return g;
}

/** Piecewise-linear lookup over [x, y] keys (sorted by x). */
function lerpKeys(keys: [number, number][], x: number): number {
  if (x <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    if (x <= keys[i][0]) {
      const [x0, y0] = keys[i - 1], [x1, y1] = keys[i];
      return y0 + ((y1 - y0) * (x - x0)) / Math.max(1e-6, x1 - x0);
    }
  }
  return keys[keys.length - 1][1];
}

/**
 * A box with bevelled, rounded edges (w × h × d centred at x, y, z): a short loft with inset end rings, so
 * lights, bumpers, mirrors and trim catch a highlight along their edges instead of reading as cut blocks.
 */
function rbox(w: number, h: number, d: number, x: number, y: number, z: number, r = 0.03, seg = 1): THREE.BufferGeometry[] {
  const rr = Math.max(0.003, Math.min(r, w / 2 - 0.002, h / 2 - 0.002, d / 2 - 0.002));
  const full = (zz: number): Station => ({ z: zz, w: w / 2, y0: -h / 2, y1: h / 2, rt: rr, rb: rr });
  const inset = (zz: number): Station => ({ z: zz, w: w / 2 - rr * 0.7, y0: -h / 2 + rr * 0.7, y1: h / 2 - rr * 0.7, rt: rr * 0.35, rb: rr * 0.35 });
  const gs = loft([inset(-d / 2), full(-d / 2 + rr), full(d / 2 - rr), inset(d / 2)], seg, seg);
  for (const g of gs) g.translate(x, y, z);
  return gs;
}

/**
 * Lower body: a lofted tube with end caps; the underside inside the wheel arches is dark liner, so the arches
 * read as openings with the wheels sitting in them.
 */
function bodyLoft(geo: Geo, st: Station[], segT: number, segB: number, inArch: (z: number) => boolean): void {
  const K = 2 * (segB + 1) + 2 * (segT + 1);
  const parts = loftParts(st, segT, segB, (seg, q) => {
    const under = q < segB || q >= K - 1 - segB;
    return under && inArch((st[seg].z + st[seg + 1].z) / 2) ? PART.fixed : PART.paint;
  });
  for (const [part, g] of parts) geo.add(g, part, part === PART.fixed ? ARCH : 0xffffff);
  const [side, ...caps] = loft(st, segT, segB, true);
  side.dispose();
  geo.all(caps, PART.paint);
}

/** A dark half-ring trim round a wheel arch on the body side (x = side face). */
function archTrim(geo: Geo, x: number, side: number, y: number, z: number, R: number, t = 0.06): void {
  const g = new THREE.RingGeometry(R, R + t, 14, 1, 0, Math.PI);
  g.rotateY(side * Math.PI / 2);
  g.translate(x, y, z);
  geo.add(g, PART.fixed, ARCH);
}

/**
 * Adds a wheel at local (x, r, z): an 18-sided tyre and a rim whose turning shows. Cars get a five-spoke alloy
 * (silver spokes over a dark dish, centre cap); trucks and buses a steel disc with a raised hub and a ring of
 * wheel nuts. `dual` doubles the rear tyres of trucks and buses.
 */
function wheel(geo: Geo, spec: VehicleSpec, side: number, z: number, kind: number, dual = false, heavy = false): void {
  const r = spec.wheelRadius;
  const wdt = r * 0.68;
  const x = side * (spec.width / 2 - wdt / 2 - (heavy ? 0.1 : 0.05));
  const tag: WheelTag = { kind, x, y: r, z };
  const tyre = new THREE.CylinderGeometry(r, r, wdt * (dual ? 1.9 : 1), 18);
  tyre.rotateZ(Math.PI / 2);
  tyre.translate(x - (dual ? side * wdt * 0.45 : 0), r, z);
  geo.add(tyre, PART.wheel, TYRE, tag);
  const face = x + side * (wdt / 2);
  const disc = (rad: number, n: number, off: number, color: number) => {
    const g = new THREE.CircleGeometry(rad, n);
    g.rotateY(side * Math.PI / 2);
    g.translate(face + side * off, r, z);
    geo.add(g, PART.wheel, color, tag);
  };
  if (!heavy) {
    disc(r * 0.66, 16, 0.006, RIM_DARK);
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2;
      const g = new THREE.BoxGeometry(0.012, r * 0.13, r * 0.5);
      g.translate(0, 0, r * 0.33);
      g.rotateX(a);
      g.translate(face + side * 0.014, r, z);
      geo.add(g, PART.wheel, RIM, tag);
    }
    disc(r * 0.66, 16, 0.004, RIM_EDGE);
    disc(r * 0.17, 8, 0.022, RIM);
  } else {
    disc(r * 0.64, 16, 0.006, RIM);
    disc(r * 0.34, 10, 0.03, HUBCAP);
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      const g = new THREE.BoxGeometry(0.03, 0.04, 0.04);
      g.translate(0, Math.cos(a) * r * 0.25, Math.sin(a) * r * 0.25);
      g.translate(face + side * 0.04, r, z);
      geo.add(g, PART.wheel, RIM, tag);
    }
  }
}

/** Side mirror on a short stalk: body-colour housing, glass facing back. */
function mirror(geo: Geo, side: number, x: number, y: number, z: number, s = 1): void {
  geo.add(box(0.07 * s, 0.035 * s, 0.1 * s, x - side * 0.06 * s, y - 0.02 * s, z), PART.fixed, TRIM);
  geo.all(rbox(0.17 * s, 0.11 * s, 0.09 * s, x + side * 0.05 * s, y, z, 0.035 * s), PART.paint);
  geo.add(panel(0.14 * s, 0.085 * s, x + side * 0.05 * s, y, z + 0.047 * s, 1), PART.glass, GLASS);
}

// ---------------------------------------------------------------------------------------------------------
// Cars

interface CarProfile {
  bottom: number;
  hoodFront: number;
  hoodRear: number;
  belt: number;
  deck: number;
  tail: number;
  /** Distances from the front bumper. */
  cabinFront: number;
  roofFront: number;
  roofRear: number;
  cabinRear: number;
  roof: number;
  tumble: number;
  /** Pickup bed behind the cab (from cabinRear). */
  bed?: boolean;
  /** Black plastic wheel-arch trim (SUVs, pickups). */
  cladding?: boolean;
}

const PROFILES: Partial<Record<VehicleKind, CarProfile>> = {
  sedan: { bottom: 0.3, hoodFront: 0.74, hoodRear: 0.96, belt: 0.99, deck: 1.03, tail: 0.92, cabinFront: 1.6, roofFront: 2.4, roofRear: 3.38, cabinRear: 4.0, roof: 1.44, tumble: 0.8 },
  hatch: { bottom: 0.3, hoodFront: 0.76, hoodRear: 0.96, belt: 0.99, deck: 1.0, tail: 0.98, cabinFront: 1.36, roofFront: 2.12, roofRear: 3.75, cabinRear: 4.2, roof: 1.48, tumble: 0.82 },
  suv: { bottom: 0.42, hoodFront: 0.92, hoodRear: 1.07, belt: 1.09, deck: 1.1, tail: 1.06, cabinFront: 1.5, roofFront: 2.27, roofRear: 4.5, cabinRear: 4.7, roof: 1.72, tumble: 0.86, cladding: true },
  pickup: { bottom: 0.5, hoodFront: 1.04, hoodRear: 1.15, belt: 1.17, deck: 1.17, tail: 1.17, cabinFront: 1.62, roofFront: 2.27, roofRear: 3.2, cabinRear: 3.32, roof: 1.92, tumble: 0.88, bed: true, cladding: true },
};

function carModel(spec: VehicleSpec, p: CarProfile): THREE.BufferGeometry {
  const geo = new Geo();
  const L = spec.length, W = spec.width / 2, r = spec.wheelRadius;
  const Z = (d: number) => -L / 2 + d;
  const axles = [spec.frontOverhang, spec.frontOverhang + spec.wheelbase];
  const R = r * 1.16;
  // Lower body: stations along the length with arches over the wheels; the nose and tail round off in plan
  // and the section has soft shoulders that tuck in towards the top.
  const ds = new Set<number>([0, 0.05, 0.16, 0.36, 0.6, p.cabinFront, (p.cabinFront + p.cabinRear) / 2, p.cabinRear, L - 0.6, L - 0.34, L - 0.14, L - 0.04, L]);
  if (p.bed) { ds.add(p.cabinRear + 0.05); ds.add(p.cabinRear + 0.12); }
  for (const a of axles) for (const f of [-1.0, -0.84, -0.5, 0, 0.5, 0.84, 1.0]) ds.add(a + f * R);
  const sorted = [...ds].filter((d) => d >= 0 && d <= L).sort((a, b) => a - b);
  const y1Keys: [number, number][] = [
    [0, p.hoodFront - 0.1], [0.05, p.hoodFront - 0.05], [0.16, p.hoodFront - 0.015], [0.36, p.hoodFront + 0.02], [p.cabinFront, p.hoodRear], [p.cabinFront + 0.2, p.belt],
    [p.cabinRear, p.belt], [L - 0.6, p.deck], [L - 0.14, p.tail], [L - 0.04, p.tail - 0.06], [L, p.tail - 0.14],
  ];
  if (p.bed) y1Keys.splice(6, 5, [p.cabinRear + 0.05, p.belt], [p.cabinRear + 0.12, p.belt - 0.32], [L - 0.14, p.belt - 0.32], [L, p.belt - 0.36]);
  const wKeys: [number, number][] = [[0, W - 0.2], [0.05, W - 0.12], [0.16, W - 0.06], [0.36, W - 0.02], [0.6, W], [L - 0.6, W], [L - 0.34, W - 0.02], [L - 0.14, W - 0.06], [L - 0.04, W - 0.1], [L, W - 0.16]];
  const archAt = (d: number) => axles.some((a) => Math.abs(d - a) < R);
  const stations: Station[] = sorted.map((d) => {
    let y0 = lerpKeys([[0, p.bottom + 0.12], [0.36, p.bottom], [L - 0.36, p.bottom], [L, p.bottom + 0.14]], d);
    for (const a of axles) {
      const dz = d - a;
      if (Math.abs(dz) < R) y0 = Math.max(y0, r + Math.sqrt(R * R - dz * dz) + 0.01);
    }
    const w = lerpKeys(wKeys, d);
    const y1 = lerpKeys(y1Keys, d);
    return { z: Z(d), w, wt: w - 0.06, y0: Math.min(y0, y1 - 0.14), y1, rt: 0.2, rb: 0.08 };
  });
  bodyLoft(geo, stations, 3, 2, (z) => archAt(z + L / 2));
  if (p.cladding) for (const a of axles) for (const s of [-1, 1]) archTrim(geo, s * (W + 0.004), s, r, Z(a), R, 0.07);

  // Cabin: one tube from the windscreen base to the rear window base. Its top corners are body colour (A and C
  // pillars, roof rails), the top between the pillars is the roof, the B pillar is black trim, the rest is
  // glass showing the seats and people inside.
  const gw = W - 0.08;
  const top = gw * p.tumble;
  const rearTop = p.bed ? p.belt + 0.02 : p.deck + 0.02;
  const bz = p.roofFront + (p.roofRear - p.roofFront) * 0.45;
  const roofSt = (d: number): Station => ({ z: Z(d), w: gw, wt: top, y0: p.belt - 0.04, y1: p.roof, rt: 0.14, rb: 0.01 });
  const cabin: Station[] = [
    { z: Z(p.cabinFront), w: gw, wt: gw - 0.04, y0: p.hoodRear - 0.06, y1: p.hoodRear + 0.02, rt: 0.05, rb: 0.01 },
    roofSt(p.roofFront),
    ...(p.bed ? [] : [roofSt(bz - 0.06), roofSt(bz + 0.06)]),
    roofSt(p.roofRear),
    { z: Z(p.cabinRear), w: gw, wt: gw - 0.04, y0: rearTop - 0.08, y1: rearTop, rt: 0.05, rb: 0.01 },
  ];
  const last = cabin.length - 2;
  const BLACK = 99;
  // Ring with segT 2, segB 0: quads 0 right side, 1-2 right top corner, 3 top, 4-5 left top corner, 6 left side, 7 bottom.
  const cabinPart = (seg: number, q: number) => {
    if (q === 1 || q === 2 || q === 4 || q === 5) return PART.paint;
    if (q === 3) return seg === 0 || seg === last ? PART.glass : PART.paint;
    if ((q === 0 || q === 6) && !p.bed && seg === 2) return BLACK;
    return PART.glass;
  };
  const twoRows = !p.bed && p.roofRear - p.roofFront > 1.2;
  const int: InteriorTag = {
    code: twoRows ? 1 : 4, hw: gw - 0.06, z: Z(p.roofFront + 0.55), y: p.roof - 0.31, belt: p.belt, ceil: p.roof - 0.07,
  };
  for (const [part, g] of loftParts(cabin, 2, 0, cabinPart)) {
    if (part === PART.glass) geo.add(g, PART.glass, GLASS, undefined, false, int);
    else if (part === BLACK) geo.add(g, PART.fixed, TRIM);
    else geo.add(g, part);
  }
  // Black window surround along the belt and a thin chrome-less seal at the screen bases.
  for (const s of [-1, 1]) {
    const a = p.cabinFront + 0.25, b = p.cabinRear - (p.bed ? 0.05 : 0.3);
    geo.add(box(0.02, 0.035, b - a, s * (gw + 0.01), p.belt - 0.01, Z((a + b) / 2)), PART.fixed, TRIM);
  }

  // Pickup bed: rails, tailgate, liner.
  if (p.bed) {
    const bedL = L - p.cabinRear - 0.16;
    const midD = p.cabinRear + 0.12 + bedL / 2;
    for (const s of [-1, 1]) geo.all(rbox(0.08, 0.34, bedL, s * (W - 0.05), p.belt - 0.15, Z(midD), 0.03), PART.paint);
    geo.all(rbox(W * 2 - 0.1, 0.34, 0.07, 0, p.belt - 0.17, Z(L - 0.05), 0.03), PART.paint);
    geo.add(box(W * 2 - 0.22, 0.02, bedL - 0.06, 0, p.belt - 0.31, Z(midD)), PART.fixed, 0x2a2b2d);
  }

  // Doors: shut lines and handles on the sides.
  const seams = p.bed ? [p.cabinFront + 0.12, p.cabinRear - 0.02] : [p.cabinFront + 0.12, bz, p.cabinRear - 0.3];
  for (const s of [-1, 1]) {
    for (const d of seams) geo.add(box(0.012, p.belt - p.bottom - 0.32, 0.012, s * (W + 0.002), (p.belt + p.bottom) / 2 + 0.02, Z(d)), PART.fixed, SEAM);
    for (let k = 0; k + 1 < seams.length; k++) geo.add(box(0.03, 0.035, 0.17, s * (W + 0.008), p.belt - 0.12, Z(seams[k + 1] - 0.3)), PART.fixed, TRIM);
  }

  // Front: grille and lower intake in a dark surround, licence plate, headlight housings with lenses inset.
  const nose = Z(0);
  geo.all(rbox(W * 0.95, 0.15, 0.08, 0, p.hoodFront - 0.2, nose + 0.012, 0.04), PART.fixed, GRILLE);
  geo.all(rbox(W * 1.15, 0.1, 0.08, 0, p.bottom + 0.16, nose + 0.03, 0.04), PART.fixed, GRILLE);
  geo.add(box(0.3, 0.15, 0.03, 0, p.bottom + 0.3, nose - 0.03), PART.fixed, PLATE);
  // Rear: dark diffuser, plate, taillight clusters that wrap round the corners.
  const tailZ = Z(L);
  geo.add(box(W * 1.5, 0.1, 0.08, 0, p.bottom + 0.12, tailZ - 0.06), PART.fixed, GRILLE);
  geo.add(box(0.3, 0.15, 0.03, 0, p.tail - 0.32, tailZ - 0.01), PART.fixed, PLATE);
  for (const s of [-1, 1]) {
    const hx = s * (W - 0.32);
    geo.all(rbox(0.46, 0.15, 0.16, hx, p.hoodFront - 0.09, nose + 0.13, 0.05), PART.fixed, TRIM);
    geo.all(rbox(0.4, 0.1, 0.16, hx, p.hoodFront - 0.085, nose + 0.12, 0.045), PART.head, HEAD);
    geo.add(box(0.06, 0.05, 0.2, s * (W - 0.1), p.hoodFront - 0.1, nose + 0.15), s < 0 ? PART.indL : PART.indR, AMBER);
    const tx = s * (W - 0.28);
    geo.all(rbox(0.42, 0.16, 0.12, tx, p.tail - 0.1, tailZ - 0.04, 0.05), PART.fixed, TRIM);
    geo.all(rbox(0.38, 0.12, 0.12, tx, p.tail - 0.1, tailZ - 0.035, 0.045), PART.tail, TAIL);
    geo.add(box(0.06, 0.11, 0.26, s * (W - 0.06), p.tail - 0.1, tailZ - 0.2), PART.tail, TAIL);
    geo.add(box(0.12, 0.045, 0.06, s * (W - 0.18), p.tail - 0.2, tailZ - 0.03), s < 0 ? PART.indL : PART.indR, AMBER);
    mirror(geo, s, s * (gw + 0.12), p.belt + 0.08, Z(p.cabinFront + 0.32));
    for (let a = 0; a < 2; a++) wheel(geo, spec, s, Z(axles[a]), a === 0 ? WHEEL.steer : WHEEL.spin);
  }
  return geo.build();
}

// ---------------------------------------------------------------------------------------------------------
// Van, box truck, buses

/** A window: black frame behind a slightly smaller pane on a side face (x = face, outward side). */
function sideWindow(geo: Geo, side: number, x: number, y: number, z: number, h: number, l: number, int?: InteriorTag, frame = 0.05): void {
  geo.add(box(0.012, h + frame * 2, l + frame * 2, x + side * 0.004, y, z), PART.fixed, TRIM);
  geo.add(box(0.012, h, l, x + side * 0.011, y, z), PART.glass, GLASS, undefined, false, int);
}

function vanModel(spec: VehicleSpec): THREE.BufferGeometry {
  const geo = new Geo();
  const L = spec.length, W = spec.width / 2, r = spec.wheelRadius, H = spec.height;
  const Z = (d: number) => -L / 2 + d;
  const axles = [spec.frontOverhang, spec.frontOverhang + spec.wheelbase];
  const R = r * 1.16;
  const ds = new Set<number>([0, 0.05, 0.14, 0.45, 0.85, 1.25, 1.7, 2.0, 2.4, L - 0.4, L - 0.1, L - 0.03, L]);
  for (const a of axles) for (const f of [-1.0, -0.84, -0.5, 0, 0.5, 0.84, 1.0]) ds.add(a + f * R);
  const y1Keys: [number, number][] = [[0, 0.84], [0.05, 0.93], [0.14, 0.99], [0.85, 1.14], [1.7, H - 0.16], [2.0, H - 0.04], [2.4, H], [L - 0.1, H], [L, H - 0.08]];
  const stations: Station[] = [...ds].sort((a, b) => a - b).map((d) => {
    let y0 = lerpKeys([[0, 0.46], [0.3, 0.36], [L - 0.3, 0.36], [L, 0.44]], d);
    for (const a of axles) {
      const dz = d - a;
      if (Math.abs(dz) < R) y0 = Math.max(y0, r + Math.sqrt(R * R - dz * dz) + 0.01);
    }
    const w = lerpKeys([[0, W - 0.18], [0.05, W - 0.1], [0.14, W - 0.05], [0.45, W - 0.01], [1.2, W], [L - 0.03, W - 0.03], [L, W - 0.06]], d);
    const y1 = lerpKeys(y1Keys, d);
    return { z: Z(d), w, wt: w - 0.07, y0, y1, rt: d > 1.6 ? 0.2 : 0.12, rb: 0.07 };
  });
  bodyLoft(geo, stations, 3, 2, (z) => axles.some((a) => Math.abs(z + L / 2 - a) < R));
  const V = (x: number, y: number, d: number) => new THREE.Vector3(x, y, Z(d));
  const int: InteriorTag = { code: 4, hw: W - 0.12, z: Z(2.05), y: 1.72, belt: 1.25, ceil: H - 0.15 };
  // Windscreen in a black surround along the slope, cab side windows, rear door windows.
  geo.add(beam(V(0, 1.18, 0.86), V(0, H - 0.2, 1.68), W * 2 - 0.22, 0.05), PART.fixed, TRIM);
  geo.add(beam(V(0, 1.22, 0.84), V(0, H - 0.26, 1.64), W * 2 - 0.36, 0.05), PART.glass, GLASS, undefined, false, int);
  for (const s of [-1, 1]) {
    sideWindow(geo, s, s * W, 1.62, Z(2.1), 0.6, 0.78, int, 0.04);
    sideWindow(geo, s, s * W, 1.74, Z(3.45), 0.48, 1.5, undefined, 0.04);
    geo.add(box(0.8, 0.55, 0.03, s * 0.45, 1.75, Z(L + 0.003)), PART.glass, GLASS);
    geo.add(box(0.012, 1.55, 0.012, s * (W + 0.002), 1.15, Z(2.55)), PART.fixed, SEAM);
    mirror(geo, s, s * (W + 0.12), 1.6, Z(1.6), 1.4);
    geo.all(rbox(0.42, 0.17, 0.16, s * (W - 0.3), 0.88, Z(0.1), 0.05), PART.fixed, TRIM);
    geo.all(rbox(0.36, 0.12, 0.16, s * (W - 0.3), 0.885, Z(0.09), 0.045), PART.head, HEAD);
    geo.all(rbox(0.14, 0.46, 0.08, s * (W - 0.08), 1.05, Z(L - 0.02), 0.04), PART.tail, TAIL);
    geo.all(rbox(0.06, 0.06, 0.2, s * (W - 0.03), 0.8, Z(0.25), 0.02), s < 0 ? PART.indL : PART.indR, AMBER);
    geo.all(rbox(0.13, 0.1, 0.06, s * (W - 0.08), 0.76, Z(L - 0.02), 0.02), s < 0 ? PART.indL : PART.indR, AMBER);
    for (let a = 0; a < 2; a++) wheel(geo, spec, s, Z(axles[a]), a === 0 ? WHEEL.steer : WHEEL.spin);
  }
  geo.all(rbox(W * 2 - 0.06, 0.24, 0.22, 0, 0.5, Z(0.1), 0.06), PART.fixed, TRIM);
  geo.all(rbox(W * 2 - 0.06, 0.2, 0.18, 0, 0.5, Z(L - 0.07), 0.05), PART.fixed, TRIM);
  geo.all(rbox(W * 1.1, 0.2, 0.06, 0, 0.7, Z(0.04), 0.03), PART.fixed, GRILLE);
  geo.add(box(0.3, 0.15, 0.03, 0, 0.52, Z(L + 0.02)), PART.fixed, PLATE);
  geo.add(box(0.012, H - 0.9, 0.012, 0, 1.55, Z(L + 0.004)), PART.fixed, SEAM);
  return geo.build();
}

function truckModel(spec: VehicleSpec): THREE.BufferGeometry {
  const geo = new Geo();
  const L = spec.length, W = spec.width / 2, r = spec.wheelRadius, H = spec.height;
  const Z = (d: number) => -L / 2 + d;
  const cab = 2.2, cw = W - 0.12;
  const fa = spec.frontOverhang, ra = spec.frontOverhang + spec.wheelbase;
  const R = r * 1.14;
  const ds = [0, 0.05, 0.14, 0.55, 1.0, 1.45, cab];
  for (const f of [-1.0, -0.84, -0.5, 0, 0.5, 0.84, 1.0]) ds.push(fa + f * R);
  const stations: Station[] = [...new Set(ds)].filter((d) => d <= cab).sort((a, b) => a - b).map((d) => {
    let y0 = 0.62;
    const dz = d - fa;
    if (Math.abs(dz) < R) y0 = Math.max(y0, r + Math.sqrt(R * R - dz * dz) + 0.01);
    const y1 = lerpKeys([[0, 1.18], [0.05, 1.26], [0.14, 1.32], [0.55, 1.44], [1.0, 2.55], [1.45, 2.75], [cab, 2.75]], d);
    const w = lerpKeys([[0, cw - 0.14], [0.05, cw - 0.07], [0.25, cw], [cab, cw]], d);
    return { z: Z(d), w, wt: w - 0.08, y0, y1, rt: 0.18, rb: 0.06 };
  });
  bodyLoft(geo, stations, 3, 2, (z) => Math.abs(z + L / 2 - fa) < R);
  const V = (x: number, y: number, d: number) => new THREE.Vector3(x, y, Z(d));
  const int: InteriorTag = { code: 4, hw: cw - 0.08, z: Z(1.55), y: 2.2, belt: 1.75, ceil: 2.62 };
  geo.add(beam(V(0, 1.46, 0.58), V(0, 2.52, 1.0), cw * 2 - 0.14, 0.05), PART.fixed, TRIM);
  geo.add(beam(V(0, 1.5, 0.56), V(0, 2.47, 0.96), cw * 2 - 0.28, 0.05), PART.glass, GLASS, undefined, false, int);
  // Cargo box with corner posts and a roof rail, chassis, bumpers.
  const bl = L - cab - 0.12, bmid = Z(cab + 0.12 + bl / 2);
  geo.all(rbox(W * 2, H - 1.0, bl, 0, (H + 1.0) / 2, bmid, 0.05), PART.fixed, BOX);
  for (const s of [-1, 1]) for (const e of [-1, 1]) geo.add(box(0.06, H - 1.0, 0.06, s * (W - 0.01), (H + 1.0) / 2, bmid + e * (bl / 2 - 0.02)), PART.fixed, 0xb9bbbd);
  geo.add(box(W * 2 + 0.01, 0.1, bl + 0.02, 0, 1.0, bmid), PART.fixed, 0xb9bbbd);
  geo.add(box(W * 1.5, 0.32, L - 0.6, 0, 0.78, Z(L / 2 + 0.2)), PART.fixed, CHASSIS);
  geo.all(rbox(cw * 2 + 0.06, 0.26, 0.22, 0, 0.62, Z(0.1), 0.06), PART.fixed, TRIM);
  geo.all(rbox(W * 2 - 0.1, 0.16, 0.12, 0, 0.62, Z(L - 0.04), 0.04), PART.fixed, TRIM);
  geo.all(rbox(cw * 1.1, 0.26, 0.06, 0, 0.98, Z(0.04), 0.03), PART.fixed, GRILLE);
  for (const s of [-1, 1]) {
    sideWindow(geo, s, s * cw, 2.05, Z(1.6), 0.55, 0.6, int, 0.04);
    geo.add(beam(V(s * (cw + 0.02), 2.35, 1.2), V(s * (cw + 0.22), 2.35, 0.9), 0.03, 0.03), PART.fixed, TRIM);
    geo.all(rbox(0.1, 0.36, 0.08, s * (cw + 0.24), 2.1, Z(0.9), 0.03), PART.fixed, TRIM);
    geo.all(rbox(0.38, 0.17, 0.14, s * (cw - 0.26), 1.02, Z(0.1), 0.05), PART.fixed, TRIM);
    geo.all(rbox(0.32, 0.12, 0.14, s * (cw - 0.26), 1.025, Z(0.09), 0.045), PART.head, HEAD);
    geo.all(rbox(0.2, 0.2, 0.06, s * (W - 0.14), 0.72, Z(L), 0.03), PART.tail, TAIL);
    geo.all(rbox(0.07, 0.08, 0.2, s * (cw - 0.02), 1.12, Z(0.22), 0.02), s < 0 ? PART.indL : PART.indR, AMBER);
    geo.all(rbox(0.12, 0.1, 0.06, s * (W - 0.36), 0.72, Z(L), 0.02), s < 0 ? PART.indL : PART.indR, AMBER);
    archTrim(geo, s * (cw + 0.004), s, r, Z(fa), R, 0.07);
    wheel(geo, spec, s, Z(fa), WHEEL.steer, false, true);
    wheel(geo, spec, s, Z(ra), WHEEL.spin, true, true);
  }
  return geo.build();
}

/**
 * One bus unit (body shell, windows, livery) from distance d0 to d1 behind the front: a tall rounded body with
 * soft roof edges and corners, wheels in arches with black trim, a row of framed passenger windows with black
 * pillars between them (gaps left for the doors on the kerb side), and the livery bands.
 */
function busUnit(geo: Geo, spec: VehicleSpec, d0: number, d1: number, front: boolean, rearEnd: boolean, axles: number[], doors: number[][], int: InteriorTag): void {
  const L = spec.length, W = spec.width / 2, r = spec.wheelRadius, H = spec.height;
  const Z = (d: number) => -L / 2 + d;
  const R = r * 1.14;
  const ds = new Set<number>([d0, d0 + 0.05, d0 + 0.14, d0 + 0.3, (d0 + d1) / 2, d1 - 0.3, d1 - 0.14, d1 - 0.05, d1]);
  for (const a of axles) for (const f of [-1.0, -0.84, -0.5, 0, 0.5, 0.84, 1.0]) ds.add(a + f * R);
  const ease = [0.14, 0.06, 0.02, 0];
  const stations: Station[] = [...ds].filter((d) => d >= d0 && d <= d1).sort((a, b) => a - b).map((d) => {
    let y0 = 0.32;
    for (const a of axles) {
      const dz = d - a;
      if (Math.abs(dz) < R) y0 = Math.max(y0, r + Math.sqrt(R * R - dz * dz) + 0.02);
    }
    const shrink = (from: number) => lerpKeys([[0, ease[0]], [0.05, ease[1]], [0.14, ease[2]], [0.3, ease[3]]], from);
    const k = Math.max(front ? shrink(d - d0) : 0, rearEnd ? shrink(d1 - d) : 0);
    return { z: Z(d), w: W - k, wt: W - 0.07 - k, y0: y0 + k * 0.4, y1: H - 0.1 - k * 0.6, rt: 0.36, rb: 0.08 };
  });
  bodyLoft(geo, stations, 3, 1, (z) => axles.some((a) => Math.abs(z + L / 2 - a) < R));
  for (const a of axles) for (const s of [-1, 1]) archTrim(geo, s * (W + 0.006), s, r, Z(a), R + 0.01, 0.07);
  // Passenger windows: start behind the driver's window (left) or the front door (right).
  const wy = 1.9, wh = 1.06;
  for (const s of [-1, 1]) {
    const start = front ? (s < 0 ? d0 + 1.75 : d0 + 1.5) : d0 + 0.35;
    const end = d1 - (rearEnd ? 1.05 : 0.35);
    const gaps = s > 0 ? doors.filter(([a, b]) => b > start && a < end) : [];
    const runs: [number, number][] = [];
    let at = start;
    for (const [a, b] of gaps) { if (a - 0.12 > at) runs.push([at, a - 0.12]); at = b + 0.12; }
    if (end > at) runs.push([at, end]);
    for (const [a, b] of runs) {
      const n = Math.max(1, Math.round((b - a) / 1.45));
      const pl = (b - a) / n;
      // One black frame along the run; panes with black pillars between them; a slider rail in each pane.
      geo.add(box(0.012, wh + 0.12, b - a + 0.08, s * (W + 0.004), wy, Z((a + b) / 2)), PART.fixed, TRIM);
      for (let i = 0; i < n; i++) {
        const c = a + pl * (i + 0.5);
        geo.add(box(0.012, wh, pl - 0.1, s * (W + 0.011), wy, Z(c)), PART.glass, GLASS, undefined, false, int);
        geo.add(box(0.014, 0.035, pl - 0.1, s * (W + 0.016), wy + wh * 0.22, Z(c)), PART.fixed, TRIM);
      }
    }
    // Driver's window (left, front unit).
    if (front && s < 0) {
      geo.add(box(0.012, wh + 0.32, 1.32, s * (W + 0.004), wy - 0.1, Z(d0 + 0.95)), PART.fixed, TRIM);
      geo.add(box(0.012, wh + 0.2, 1.2, s * (W + 0.011), wy - 0.1, Z(d0 + 0.95)), PART.glass, GLASS, undefined, false, int);
    }
    // Livery: green skirt between the arches, a belt band under the windows, a dark green cant band above.
    const cuts = [d0 + 0.25, ...axles.flatMap((a) => [a - R - 0.08, a + R + 0.08]), d1 - 0.25].filter((d) => d >= d0 && d <= d1);
    for (let i = 0; i + 1 < cuts.length; i += 2) {
      for (const [a0, b0] of [[cuts[i], cuts[i + 1]]]) {
        // Split round the doors on the kerb side.
        const pieces: [number, number][] = [];
        let pat = a0;
        for (const [da, db] of s > 0 ? doors : []) { if (db > a0 && da < b0) { if (da > pat) pieces.push([pat, da]); pat = Math.max(pat, db); } }
        if (b0 > pat) pieces.push([pat, b0]);
        for (const [a, b] of pieces) if (b - a > 0.25) geo.add(box(0.012, 0.5, b - a, s * (W + 0.006), 0.66, Z((a + b) / 2)), PART.fixed, BUS_GREEN);
      }
    }
    const bandPieces: [number, number][] = [];
    let bat = d0 + 0.2;
    for (const [da, db] of s > 0 ? doors : []) { if (db > bat && da < d1) { if (da > bat) bandPieces.push([bat, da]); bat = Math.max(bat, db); } }
    if (d1 - 0.2 > bat) bandPieces.push([bat, d1 - 0.2]);
    for (const [a, b] of bandPieces) if (b - a > 0.2) geo.add(box(0.012, 0.11, b - a, s * (W + 0.006), 1.2, Z((a + b) / 2)), PART.fixed, BUS_GREEN);
    geo.add(box(0.012, 0.08, d1 - d0 - 0.5, s * (W + 0.002), 2.62, Z((d0 + d1) / 2)), PART.fixed, BUS_GREEN_DARK);
  }
}

/** A bifold door on the kerb side: black frame, two glass leaves with a rail across, from a to b. */
function busDoor(geo: Geo, W: number, Z: (d: number) => number, a: number, b: number, int: InteriorTag): void {
  const l = b - a, c = Z((a + b) / 2);
  geo.add(box(0.014, 2.3, l, W + 0.004, 1.5, c), PART.fixed, TRIM);
  for (const e of [-1, 1]) {
    const lc = c + e * l / 4;
    geo.add(box(0.012, 1.95, l / 2 - 0.12, W + 0.012, 1.55, lc), PART.glass, GLASS, undefined, false, int);
    geo.add(box(0.014, 0.05, l / 2 - 0.12, W + 0.016, 1.2, lc), PART.fixed, TRIM);
  }
}

function busModel(spec: VehicleSpec): THREE.BufferGeometry {
  const geo = new Geo();
  const L = spec.length, W = spec.width / 2, H = spec.height, r = spec.wheelRadius;
  const Z = (d: number) => -L / 2 + d;
  const art = spec.joint !== undefined;
  const fa = spec.frontOverhang, ra = spec.frontOverhang + spec.wheelbase;
  const doors = art ? [[0.25, 1.35], [5.6, 6.8], [13.2, 14.4]] : [[0.25, 1.35], [5.9, 7.1]];
  const base = { hw: W - 0.08, belt: 1.34, ceil: 2.6 };
  const intF: InteriorTag = { ...base, code: 2, z: Z(2.95), y: Z(art ? spec.joint! - 0.6 : L - 0.7) };
  const intR: InteriorTag = { ...base, code: 3, z: Z(art ? spec.joint! + 0.5 : 0), y: Z(L - 0.7) };
  if (art) {
    const j = spec.joint!;
    busUnit(geo, spec, 0, j - 0.3, true, false, [fa, ra], doors.filter(([a]) => a < j), intF);
    geo.rearFrom = Z(j);
    busUnit(geo, spec, j + 0.3, L, false, true, [spec.rearAxle2!], doors.filter(([a]) => a > j), intR);
    // Bellows at the joint (turns with the rear unit's half, close enough).
    geo.rearFrom = Infinity;
    for (let k = 0; k < 4; k++) geo.add(box(W * 2 - 0.2, H - 0.55, 0.12, 0, (H + 0.45) / 2, Z(j - 0.25 + k * 0.16)), PART.fixed, k % 2 ? 0x2c2e31 : 0x3a3d41);
  } else {
    busUnit(geo, spec, 0, L, true, true, [fa, ra], doors, intF);
  }
  const front = Z(0);
  // Front: one black mask holding the split windscreen and the destination sign above it.
  geo.all(rbox(W * 2 - 0.14, 2.08, 0.06, 0, 1.98, front + 0.01, 0.08), PART.fixed, TRIM);
  for (const e of [-1, 1]) geo.add(box(W - 0.2, 1.52, 0.02, e * (W / 2 - 0.04), 1.8, front - 0.025), PART.glass, GLASS, undefined, false, intF);
  const sign = new THREE.BoxGeometry(2.05, 0.3, 0.02);
  sign.translate(0, 2.8, front - 0.025);
  geo.add(sign, PART.sign, 0x050505, undefined, true);
  // Headlights in housings, bumper, bike rack folded up, mirrors on arms.
  geo.all(rbox(W * 2 - 0.04, 0.3, 0.2, 0, 0.5, front + 0.06, 0.08), PART.fixed, TRIM);
  geo.add(box(1.5, 0.05, 0.05, 0, 0.66, front - 0.26), PART.fixed, 0x3d4043);
  for (const s of [-1, 1]) {
    geo.add(box(0.05, 0.4, 0.28, s * 0.72, 0.66, front - 0.13), PART.fixed, 0x3d4043);
    geo.all(rbox(0.5, 0.2, 0.1, s * (W - 0.36), 0.82, front + 0.02, 0.06), PART.fixed, TRIM);
    geo.all(rbox(0.2, 0.13, 0.1, s * (W - 0.24), 0.82, front + 0.01, 0.05), PART.head, HEAD);
    geo.all(rbox(0.2, 0.13, 0.1, s * (W - 0.48), 0.82, front + 0.01, 0.05), PART.head, HEAD);
    geo.all(rbox(0.14, 0.07, 0.06, s * (W - 0.12), 1.0, front + 0.0, 0.02), s < 0 ? PART.indL : PART.indR, AMBER);
    geo.add(beam(new THREE.Vector3(s * (W - 0.06), 2.62, Z(0.15)), new THREE.Vector3(s * (W + 0.22), 2.72, Z(-0.32)), 0.04, 0.04), PART.fixed, TRIM);
    geo.all(rbox(0.1, 0.46, 0.12, s * (W + 0.24), 2.45, Z(-0.36), 0.04), PART.fixed, TRIM);
  }
  // Doors on the kerb (right) side, and a small route sign by the front door.
  for (const [a, b] of doors) {
    geo.rearFrom = art ? Z(spec.joint!) : Infinity;
    busDoor(geo, W, Z, a, b, art && a > spec.joint! ? intR : intF);
  }
  const side = new THREE.BoxGeometry(0.02, 0.18, 1.2);
  side.translate(W + 0.012, 2.7, Z(2.1));
  geo.add(side, PART.sign, 0x050505, undefined, true);
  // Roof: air-conditioning pod with rounded edges, a hatch.
  geo.rearFrom = art ? Z(spec.joint!) : Infinity;
  geo.all(rbox(1.9, 0.26, 2.8, 0, H - 0.02, Z(4.4), 0.1), PART.fixed, 0xd9dad6);
  geo.all(rbox(0.7, 0.06, 0.7, 0, H - 0.1, Z(8.4), 0.03), PART.fixed, 0xb9bcbd);
  // Rear: small window, engine-bay louvres, tall taillight clusters, route sign, plate.
  const back = Z(L);
  geo.add(box(W * 2 - 0.6, 0.42, 0.02, 0, 2.4, back + 0.008), PART.fixed, TRIM);
  geo.add(box(W * 2 - 0.7, 0.34, 0.02, 0, 2.4, back + 0.014), PART.glass, GLASS, undefined, false, art ? intR : intF);
  for (let k = 0; k < 5; k++) geo.add(box(W * 1.3, 0.035, 0.02, 0, 1.0 + k * 0.12, back + 0.01), PART.fixed, GRILLE);
  const rs = new THREE.BoxGeometry(0.95, 0.15, 0.02);
  rs.translate(0, 2.84, back + 0.012);
  geo.add(rs, PART.sign, 0x050505, undefined, true);
  geo.add(box(0.3, 0.15, 0.03, 0, 0.62, back + 0.012), PART.fixed, PLATE);
  geo.all(rbox(W * 2 - 0.04, 0.26, 0.16, 0, 0.48, back - 0.05, 0.06), PART.fixed, TRIM);
  for (const s of [-1, 1]) {
    geo.all(rbox(0.24, 0.62, 0.08, s * (W - 0.16), 1.15, back - 0.01, 0.05), PART.fixed, TRIM);
    geo.all(rbox(0.18, 0.26, 0.08, s * (W - 0.16), 1.28, back, 0.04), PART.tail, TAIL);
    geo.all(rbox(0.18, 0.13, 0.08, s * (W - 0.16), 0.97, back, 0.03), s < 0 ? PART.indL : PART.indR, AMBER);
  }
  geo.rearFrom = Infinity;
  for (const s of [-1, 1]) {
    wheel(geo, spec, s, Z(fa), WHEEL.steer, false, true);
    wheel(geo, spec, s, Z(ra), WHEEL.spin, true, true);
    if (art) wheel(geo, spec, s, Z(spec.rearAxle2!), WHEEL.spin, true, true);
  }
  void r;
  return geo.build();
}

// ---------------------------------------------------------------------------------------------------------
// Far models: one car shape and one box shape, scaled per instance to the vehicle's width, height, length.

/** Unit-size car (1 × 1 × 1, origin on the ground at the middle): body, glass band, roof, lights. */
function farCarModel(): THREE.BufferGeometry {
  const geo = new Geo();
  const st: Station[] = [
    { z: -0.5, w: 0.44, y0: 0.24, y1: 0.48, rt: 0.08, rb: 0.03 },
    { z: -0.44, w: 0.5, y0: 0.2, y1: 0.6, rt: 0.08, rb: 0.03 },
    { z: 0.44, w: 0.5, y0: 0.2, y1: 0.68, rt: 0.08, rb: 0.03 },
    { z: 0.5, w: 0.45, y0: 0.24, y1: 0.62, rt: 0.08, rb: 0.03 },
  ];
  for (const g of loft(st, 1, 0)) geo.add(g, PART.paint);
  const cab: Station[] = [
    { z: -0.18, w: 0.46, wt: 0.44, y0: 0.58, y1: 0.62, rt: 0.02, rb: 0.01 },
    { z: 0.0, w: 0.46, wt: 0.38, y0: 0.6, y1: 0.97, rt: 0.06, rb: 0.01 },
    { z: 0.25, w: 0.46, wt: 0.38, y0: 0.6, y1: 0.97, rt: 0.06, rb: 0.01 },
    { z: 0.38, w: 0.46, wt: 0.44, y0: 0.64, y1: 0.69, rt: 0.02, rb: 0.01 },
  ];
  for (const g of loft(cab, 1, 0)) geo.add(g, PART.glass, GLASS);
  geo.add(box(0.8, 0.04, 0.28, 0, 0.985, 0.125), PART.paint);
  // Wheels: one dark block under the body; lights: flat panels facing out.
  geo.add(box(0.94, 0.2, 0.86, 0, 0.12, 0), PART.fixed, TYRE);
  for (const s of [-1, 1]) {
    geo.add(panel(0.2, 0.07, s * 0.3, 0.52, -0.505, -1), PART.head, HEAD);
    geo.add(panel(0.2, 0.08, s * 0.3, 0.58, 0.505, 1), PART.tail, TAIL);
  }
  return geo.build();
}

/** Unit-size box vehicle (vans, trucks, buses far away). */
function farBoxModel(): THREE.BufferGeometry {
  const geo = new Geo();
  const st: Station[] = [
    { z: -0.5, w: 0.48, y0: 0.14, y1: 0.95, rt: 0.06, rb: 0.02 },
    { z: 0.5, w: 0.5, y0: 0.12, y1: 1.0, rt: 0.06, rb: 0.02 },
  ];
  for (const g of loft(st, 1, 0)) geo.add(g, PART.paint);
  geo.add(box(0.84, 0.32, 0.02, 0, 0.62, -0.505), PART.glass, GLASS);
  for (const s of [-1, 1]) {
    geo.add(box(0.01, 0.3, 0.7, s * 0.501, 0.66, 0.05), PART.glass, GLASS);
    geo.add(panel(0.16, 0.06, s * 0.32, 0.26, -0.505, -1), PART.head, HEAD);
    geo.add(panel(0.12, 0.1, s * 0.38, 0.3, 0.505, 1), PART.tail, TAIL);
  }
  geo.add(box(1.0, 0.1, 1.0, 0, 0.07, 0), PART.fixed, TYRE);
  return geo.build();
}

export type FarShape = 'car' | 'box';
export const FAR_SHAPE: Record<VehicleKind, FarShape> = {
  sedan: 'car', hatch: 'car', suv: 'car', pickup: 'car', van: 'box', truck: 'box', bus: 'box', bus18: 'box',
};

export interface VehicleModels {
  near: Record<VehicleKind, THREE.BufferGeometry>;
  far: Record<FarShape, THREE.BufferGeometry>;
  /** bus18: local z of the joint (the rear unit turns about it). */
  jointZ: number;
}

export function buildModels(): VehicleModels {
  const near = {} as Record<VehicleKind, THREE.BufferGeometry>;
  for (const k of ['sedan', 'hatch', 'suv', 'pickup'] as const) near[k] = carModel(SPECS[k], PROFILES[k]!);
  near.van = vanModel(SPECS.van);
  near.truck = truckModel(SPECS.truck);
  near.bus = busModel(SPECS.bus);
  near.bus18 = busModel(SPECS.bus18);
  return { near, far: { car: farCarModel(), box: farBoxModel() }, jointZ: -SPECS.bus18.length / 2 + SPECS.bus18.joint! };
}

/** Triangles in a non-indexed geometry. */
export function triangles(g: THREE.BufferGeometry): number {
  return g.getAttribute('position').count / 3;
}
