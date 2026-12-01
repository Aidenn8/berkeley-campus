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

const TRIM = 0x232527, TYRE = 0x1b1c1e, RIM = 0x9a9ea4, GLASS = 0x1d2733, PLATE = 0xe6e5dc, GRILLE = 0x1a1c1f;
const HEAD = 0xc9ced2, TAIL = 0x7a1210, AMBER = 0xb8690f, BOX = 0xeeede8, CHASSIS = 0x2b2c2e;

interface WheelTag { kind: number; x: number; y: number; z: number }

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

  add(g0: THREE.BufferGeometry, part: number, color = 0xffffff, wheel?: WheelTag, keepUv = false): this {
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
      this.part.push(part, kind, wheel ? wheel.y : 0, wheel ? wheel.z : 0);
      this.hubX.push(wheel ? wheel.x : 0);
      this.uv.push(keepUv && U ? U.getX(i) : 0, keepUv && U ? U.getY(i) : 0);
    }
    if (g !== g0) g.dispose();
    g0.dispose();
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

/** Adds a wheel (tyre + five-sided hub) at local (x, r, z); `dual` doubles the rear tyres of trucks and buses. */
function wheel(geo: Geo, spec: VehicleSpec, side: number, z: number, kind: number, dual = false): void {
  const r = spec.wheelRadius;
  const wdt = r * 0.68;
  const x = side * (spec.width / 2 - wdt / 2 - 0.04);
  const tag: WheelTag = { kind, x, y: r, z };
  const tyre = new THREE.CylinderGeometry(r, r, wdt * (dual ? 1.9 : 1), 10);
  tyre.rotateZ(Math.PI / 2);
  tyre.translate(x - (dual ? side * wdt * 0.45 : 0), r, z);
  geo.add(tyre, PART.wheel, TYRE, tag);
  // Five-sided hub face (its turning shows), facing outwards.
  const hub = new THREE.CircleGeometry(r * 0.6, 5);
  hub.rotateY(side * Math.PI / 2);
  hub.translate(x + side * (wdt / 2 + 0.01), r, z);
  geo.add(hub, PART.wheel, RIM, tag);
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
}

const PROFILES: Partial<Record<VehicleKind, CarProfile>> = {
  sedan: { bottom: 0.3, hoodFront: 0.72, hoodRear: 0.95, belt: 0.98, deck: 1.02, tail: 0.9, cabinFront: 1.6, roofFront: 2.38, roofRear: 3.4, cabinRear: 4.02, roof: 1.44, tumble: 0.8 },
  hatch: { bottom: 0.3, hoodFront: 0.74, hoodRear: 0.95, belt: 0.98, deck: 1.0, tail: 0.98, cabinFront: 1.36, roofFront: 2.1, roofRear: 3.75, cabinRear: 4.22, roof: 1.48, tumble: 0.82 },
  suv: { bottom: 0.42, hoodFront: 0.9, hoodRear: 1.06, belt: 1.08, deck: 1.1, tail: 1.06, cabinFront: 1.5, roofFront: 2.25, roofRear: 4.5, cabinRear: 4.72, roof: 1.72, tumble: 0.87 },
  pickup: { bottom: 0.5, hoodFront: 1.02, hoodRear: 1.14, belt: 1.17, deck: 1.17, tail: 1.17, cabinFront: 1.62, roofFront: 2.25, roofRear: 3.2, cabinRear: 3.32, roof: 1.92, tumble: 0.88, bed: true },
};

function carModel(spec: VehicleSpec, p: CarProfile): THREE.BufferGeometry {
  const geo = new Geo();
  const L = spec.length, W = spec.width / 2, r = spec.wheelRadius;
  const Z = (d: number) => -L / 2 + d;
  const axles = [spec.frontOverhang, spec.frontOverhang + spec.wheelbase];
  // Lower body: stations along the length, with arches over the wheels.
  const ds = new Set<number>([0, 0.14, 0.5, p.cabinFront, (p.cabinFront + p.cabinRear) / 2, p.cabinRear, L - 0.55, L - 0.14, L]);
  if (p.bed) { ds.add(p.cabinRear + 0.05); ds.add(p.cabinRear + 0.12); }
  for (const a of axles) for (const f of [-1.2, -0.7, 0, 0.7, 1.2]) ds.add(a + f * r);
  const sorted = [...ds].filter((d) => d >= 0 && d <= L).sort((a, b) => a - b);
  const y1Keys: [number, number][] = [
    [0, p.hoodFront - 0.1], [0.14, p.hoodFront], [p.cabinFront, p.hoodRear], [p.cabinFront + 0.2, p.belt],
    [p.cabinRear, p.belt], [L - 0.55, p.deck], [L - 0.14, p.tail], [L, p.tail - 0.1],
  ];
  if (p.bed) y1Keys.splice(4, 4, [p.cabinRear + 0.05, p.belt], [p.cabinRear + 0.12, p.belt - 0.32], [L - 0.14, p.belt - 0.32], [L, p.belt - 0.36]);
  const wKeys: [number, number][] = [[0, W - 0.12], [0.2, W - 0.03], [0.65, W], [L - 0.65, W], [L - 0.2, W - 0.03], [L, W - 0.1]];
  const stations: Station[] = sorted.map((d) => {
    let y0 = lerpKeys([[0, p.bottom + 0.1], [0.3, p.bottom], [L - 0.3, p.bottom], [L, p.bottom + 0.12]], d);
    for (const a of axles) {
      const dz = d - a, R = r * 1.14;
      if (Math.abs(dz) < R) y0 = Math.max(y0, r + Math.sqrt(R * R - dz * dz) + 0.01);
    }
    const w = lerpKeys(wKeys, d);
    const y1 = lerpKeys(y1Keys, d);
    return { z: Z(d), w, wt: w - 0.03, y0: Math.min(y0, y1 - 0.12), y1, rt: 0.13, rb: 0.05 };
  });
  for (const g of loft(stations, 2, 1)) geo.add(g, PART.paint);

  // Cabin: one tube from the windscreen base to the rear window base. Its top corners are body colour (A and C
  // pillars, roof rails), the top between the pillars is the roof, a band at the B pillar is body colour, the
  // rest is glass.
  const gw = W - 0.07;
  const top = gw * p.tumble;
  const rearTop = p.bed ? p.belt + 0.02 : p.deck + 0.02;
  const bz = p.roofFront + (p.roofRear - p.roofFront) * 0.45;
  const roofSt = (d: number): Station => ({ z: Z(d), w: gw, wt: top, y0: p.belt - 0.04, y1: p.roof, rt: 0.1, rb: 0.01 });
  const cabin: Station[] = [
    { z: Z(p.cabinFront), w: gw, wt: gw - 0.04, y0: p.hoodRear - 0.06, y1: p.hoodRear + 0.02, rt: 0.05, rb: 0.01 },
    roofSt(p.roofFront),
    ...(p.bed ? [] : [roofSt(bz - 0.07), roofSt(bz + 0.07)]),
    roofSt(p.roofRear),
    { z: Z(p.cabinRear), w: gw, wt: gw - 0.04, y0: rearTop - 0.08, y1: rearTop, rt: 0.05, rb: 0.01 },
  ];
  const last = cabin.length - 2;
  // Ring with segT 2, segB 0: quads 0 right side, 1-2 right top corner, 3 top, 4-5 left top corner, 6 left side, 7 bottom.
  const cabinPart = (seg: number, q: number) => {
    if (q === 1 || q === 2 || q === 4 || q === 5) return PART.paint;
    if (q === 3) return seg === 0 || seg === last ? PART.glass : PART.paint;
    if ((q === 0 || q === 6) && !p.bed && seg === 2) return PART.paint;
    return PART.glass;
  };
  for (const [part, g] of loftParts(cabin, 2, 0, cabinPart)) geo.add(g, part, part === PART.glass ? GLASS : 0xffffff);

  // Pickup bed: rails, tailgate, liner.
  if (p.bed) {
    const bedL = L - p.cabinRear - 0.16;
    const midD = p.cabinRear + 0.12 + bedL / 2;
    for (const s of [-1, 1]) geo.add(box(0.07, 0.34, bedL, s * (W - 0.05), p.belt - 0.15, Z(midD)), PART.paint);
    geo.add(box(W * 2 - 0.1, 0.34, 0.06, 0, p.belt - 0.17, Z(L - 0.05)), PART.paint);
    geo.add(box(W * 2 - 0.22, 0.02, bedL - 0.06, 0, p.belt - 0.31, Z(midD)), PART.fixed, 0x2a2b2d);
  }

  // Front and back details.
  const bumperY = p.bottom + 0.13;
  geo.add(box(W * 2 - 0.05, 0.22, 0.2, 0, bumperY, Z(0.08)), PART.fixed, TRIM);
  geo.add(box(W * 2 - 0.05, 0.22, 0.2, 0, bumperY + 0.02, Z(L - 0.08)), PART.fixed, TRIM);
  geo.add(box(W * 0.9, 0.13, 0.06, 0, p.hoodFront - 0.22, Z(0.035)), PART.fixed, GRILLE);
  geo.add(box(0.3, 0.15, 0.03, 0, bumperY + 0.02, Z(-0.03)), PART.fixed, PLATE);
  geo.add(box(0.3, 0.15, 0.03, 0, p.tail - 0.3, Z(L + 0.005)), PART.fixed, PLATE);
  for (const s of [-1, 1]) {
    geo.add(box(0.36, 0.11, 0.14, s * (W - 0.24), p.hoodFront - 0.08, Z(0.07)), PART.head, HEAD);
    geo.add(box(0.34, 0.12, 0.1, s * (W - 0.21), p.tail - 0.1, Z(L - 0.035)), PART.tail, TAIL);
    geo.add(box(0.06, 0.07, 0.2, s * (W - 0.03), p.hoodFront - 0.13, Z(0.2)), s < 0 ? PART.indL : PART.indR, AMBER);
    geo.add(box(0.07, 0.08, 0.12, s * (W - 0.05), p.tail - 0.21, Z(L - 0.05)), s < 0 ? PART.indL : PART.indR, AMBER);
    geo.add(box(0.12, 0.09, 0.16, s * (W + 0.06), p.belt + 0.06, Z(p.cabinFront + 0.3)), PART.paint);
    for (let a = 0; a < 2; a++) wheel(geo, spec, s, Z(axles[a]), a === 0 ? WHEEL.steer : WHEEL.spin);
  }
  return geo.build();
}

// ---------------------------------------------------------------------------------------------------------
// Van, box truck, buses

function vanModel(spec: VehicleSpec): THREE.BufferGeometry {
  const geo = new Geo();
  const L = spec.length, W = spec.width / 2, r = spec.wheelRadius, H = spec.height;
  const Z = (d: number) => -L / 2 + d;
  const axles = [spec.frontOverhang, spec.frontOverhang + spec.wheelbase];
  const ds = new Set<number>([0, 0.12, 0.45, 0.85, 1.25, 1.7, 2.4, L - 0.4, L - 0.1, L]);
  for (const a of axles) for (const f of [-1.2, -0.7, 0, 0.7, 1.2]) ds.add(a + f * r);
  const y1Keys: [number, number][] = [[0, 0.88], [0.12, 0.98], [0.85, 1.12], [1.7, H - 0.12], [2.4, H], [L - 0.1, H], [L, H - 0.06]];
  const stations: Station[] = [...ds].sort((a, b) => a - b).map((d) => {
    let y0 = lerpKeys([[0, 0.44], [0.3, 0.36], [L - 0.3, 0.36], [L, 0.44]], d);
    for (const a of axles) {
      const dz = d - a, R = r * 1.14;
      if (Math.abs(dz) < R) y0 = Math.max(y0, r + Math.sqrt(R * R - dz * dz) + 0.01);
    }
    const w = lerpKeys([[0, W - 0.12], [0.3, W - 0.03], [1.2, W], [L, W - 0.02]], d);
    const y1 = lerpKeys(y1Keys, d);
    return { z: Z(d), w, wt: w - 0.06, y0, y1, rt: d > 1.6 ? 0.16 : 0.1, rb: 0.05 };
  });
  for (const g of loft(stations, 2, 1)) geo.add(g, PART.paint);
  const V = (x: number, y: number, d: number) => new THREE.Vector3(x, y, Z(d));
  // Windscreen along the slope, cab side windows, rear door windows.
  geo.add(beam(V(0, 1.2, 0.9), V(0, H - 0.2, 1.66), W * 2 - 0.3, 0.05), PART.glass, GLASS);
  for (const s of [-1, 1]) {
    geo.add(box(0.03, 0.62, 0.82, s * (W + 0.002), 1.62, Z(2.05)), PART.glass, GLASS);
    geo.add(box(0.03, 0.5, 1.6, s * (W + 0.002), 1.72, Z(3.4)), PART.glass, GLASS);
    geo.add(box(0.8, 0.55, 0.03, s * 0.45, 1.75, Z(L + 0.003)), PART.glass, GLASS);
    geo.add(box(0.12, 0.1, 0.16, s * (W + 0.06), 1.55, Z(1.55)), PART.fixed, TRIM);
    geo.add(box(0.36, 0.13, 0.12, s * (W - 0.24), 0.86, Z(0.06)), PART.head, HEAD);
    geo.add(box(0.12, 0.42, 0.07, s * (W - 0.07), 1.05, Z(L - 0.02)), PART.tail, TAIL);
    geo.add(box(0.06, 0.07, 0.18, s * (W - 0.03), 0.8, Z(0.2)), s < 0 ? PART.indL : PART.indR, AMBER);
    geo.add(box(0.12, 0.1, 0.06, s * (W - 0.07), 0.78, Z(L - 0.02)), s < 0 ? PART.indL : PART.indR, AMBER);
    for (let a = 0; a < 2; a++) wheel(geo, spec, s, Z(axles[a]), a === 0 ? WHEEL.steer : WHEEL.spin);
  }
  geo.add(box(W * 2 - 0.04, 0.24, 0.2, 0, 0.5, Z(0.08)), PART.fixed, TRIM);
  geo.add(box(W * 2 - 0.04, 0.2, 0.16, 0, 0.5, Z(L - 0.06)), PART.fixed, TRIM);
  geo.add(box(W * 1.1, 0.22, 0.05, 0, 0.72, Z(0.02)), PART.fixed, GRILLE);
  geo.add(box(0.3, 0.15, 0.03, 0, 0.52, Z(L + 0.02)), PART.fixed, PLATE);
  return geo.build();
}

function truckModel(spec: VehicleSpec): THREE.BufferGeometry {
  const geo = new Geo();
  const L = spec.length, W = spec.width / 2, r = spec.wheelRadius, H = spec.height;
  const Z = (d: number) => -L / 2 + d;
  const cab = 2.2, cw = W - 0.12;
  const fa = spec.frontOverhang, ra = spec.frontOverhang + spec.wheelbase;
  const ds = [0, 0.12, 0.55, 1.0, 1.45, cab];
  for (const f of [-1.2, -0.7, 0, 0.7, 1.2]) ds.push(fa + f * r);
  const stations: Station[] = [...new Set(ds)].filter((d) => d <= cab).sort((a, b) => a - b).map((d) => {
    let y0 = 0.62;
    const dz = d - fa, R = r * 1.12;
    if (Math.abs(dz) < R) y0 = Math.max(y0, r + Math.sqrt(R * R - dz * dz) + 0.01);
    const y1 = lerpKeys([[0, 1.2], [0.12, 1.3], [0.55, 1.42], [1.0, 2.55], [1.45, 2.75], [cab, 2.75]], d);
    const w = lerpKeys([[0, cw - 0.1], [0.25, cw], [cab, cw]], d);
    return { z: Z(d), w, wt: w - 0.08, y0, y1, rt: 0.14, rb: 0.05 };
  });
  for (const g of loft(stations, 2, 1)) geo.add(g, PART.paint);
  const V = (x: number, y: number, d: number) => new THREE.Vector3(x, y, Z(d));
  geo.add(beam(V(0, 1.48, 0.6), V(0, 2.5, 1.0), cw * 2 - 0.22, 0.05), PART.glass, GLASS);
  // Cargo box, chassis, bumper.
  geo.add(box(W * 2, H - 1.0, L - cab - 0.12, 0, (H + 1.0) / 2, Z(cab + 0.12 + (L - cab - 0.12) / 2)), PART.fixed, BOX);
  geo.add(box(W * 2 + 0.01, 0.1, L - cab - 0.1, 0, 1.0, Z(cab + 0.11 + (L - cab - 0.12) / 2)), PART.fixed, 0xb9bbbd);
  geo.add(box(W * 1.5, 0.32, L - 0.6, 0, 0.78, Z(L / 2 + 0.2)), PART.fixed, CHASSIS);
  geo.add(box(cw * 2 + 0.06, 0.26, 0.22, 0, 0.62, Z(0.08)), PART.fixed, TRIM);
  geo.add(box(W * 2 - 0.1, 0.16, 0.12, 0, 0.62, Z(L - 0.04)), PART.fixed, TRIM);
  geo.add(box(cw * 1.1, 0.26, 0.05, 0, 0.98, Z(0.02)), PART.fixed, GRILLE);
  for (const s of [-1, 1]) {
    geo.add(box(0.03, 0.55, 0.6, s * (cw + 0.002), 2.05, Z(1.6)), PART.glass, GLASS);
    geo.add(box(0.1, 0.32, 0.08, s * (cw + 0.12), 2.05, Z(1.0)), PART.fixed, TRIM);
    geo.add(box(0.34, 0.14, 0.12, s * (cw - 0.24), 1.02, Z(0.06)), PART.head, HEAD);
    geo.add(box(0.2, 0.2, 0.06, s * (W - 0.14), 0.72, Z(L - 0.0)), PART.tail, TAIL);
    geo.add(box(0.07, 0.08, 0.2, s * (cw - 0.02), 1.12, Z(0.2)), s < 0 ? PART.indL : PART.indR, AMBER);
    geo.add(box(0.12, 0.1, 0.06, s * (W - 0.36), 0.72, Z(L - 0.0)), s < 0 ? PART.indL : PART.indR, AMBER);
    wheel(geo, spec, s, Z(fa), WHEEL.steer);
    wheel(geo, spec, s, Z(ra), WHEEL.spin, true);
  }
  return geo.build();
}

/** One bus unit (body shell, windows, livery) from distance d0 to d1 behind the front. */
function busUnit(geo: Geo, spec: VehicleSpec, d0: number, d1: number, front: boolean, rearEnd: boolean, axles: number[]): void {
  const L = spec.length, W = spec.width / 2, r = spec.wheelRadius, H = spec.height;
  const Z = (d: number) => -L / 2 + d;
  const ds = new Set<number>([d0, d0 + 0.12, (d0 + d1) / 2, d1 - 0.12, d1]);
  for (const a of axles) for (const f of [-1.2, -0.7, 0, 0.7, 1.2]) ds.add(a + f * r);
  const stations: Station[] = [...ds].filter((d) => d >= d0 && d <= d1).sort((a, b) => a - b).map((d) => {
    let y0 = 0.34;
    for (const a of axles) {
      const dz = d - a, R = r * 1.12;
      if (Math.abs(dz) < R) y0 = Math.max(y0, r + Math.sqrt(R * R - dz * dz) + 0.01);
    }
    const endF = front ? Math.min(1, (d - d0) / 0.12) : 1, endR = rearEnd ? Math.min(1, (d1 - d) / 0.12) : 1;
    const e = Math.min(endF, endR);
    return { z: Z(d), w: W - 0.05 * (1 - e), wt: W - 0.06 - 0.05 * (1 - e), y0, y1: H - 0.06 * (1 - e), rt: 0.22, rb: 0.06 };
  });
  for (const g of loft(stations, 2, 1)) geo.add(g, PART.paint);
  const wf = front ? d0 + 2.55 : d0 + 0.4, wr = d1 - (rearEnd ? 0.9 : 0.3);
  for (const s of [-1, 1]) {
    // Passenger windows, green band and skirt, roof edge.
    geo.add(box(0.03, 1.22, wr - wf, s * (W + 0.002), 1.93, Z((wf + wr) / 2)), PART.glass, GLASS);
    geo.add(box(0.025, 0.16, d1 - d0 - 0.3, s * (W + 0.004), 1.15, Z((d0 + d1) / 2)), PART.fixed, BUS_GREEN);
    geo.add(box(0.03, 0.07, d1 - d0 - 0.3, s * (W - 0.02), H - 0.14, Z((d0 + d1) / 2)), PART.fixed, BUS_GREEN_DARK);
    // Skirt between the wheel arches.
    const cuts = [d0 + 0.2, ...axles.flatMap((a) => [a - r * 1.2, a + r * 1.2]), d1 - 0.2].filter((d) => d >= d0 && d <= d1);
    for (let i = 0; i + 1 < cuts.length; i += 2) {
      if (cuts[i + 1] - cuts[i] < 0.3) continue;
      geo.add(box(0.03, 0.52, cuts[i + 1] - cuts[i], s * (W + 0.004), 0.62, Z((cuts[i] + cuts[i + 1]) / 2)), PART.fixed, BUS_GREEN);
    }
  }
}

function busModel(spec: VehicleSpec): THREE.BufferGeometry {
  const geo = new Geo();
  const L = spec.length, W = spec.width / 2, H = spec.height;
  const Z = (d: number) => -L / 2 + d;
  const art = spec.joint !== undefined;
  const fa = spec.frontOverhang, ra = spec.frontOverhang + spec.wheelbase;
  if (art) {
    const j = spec.joint!;
    busUnit(geo, spec, 0, j - 0.3, true, false, [fa, ra]);
    geo.rearFrom = Z(j);
    busUnit(geo, spec, j + 0.3, L, false, true, [spec.rearAxle2!]);
    // Bellows at the joint (turns with the rear unit's half, close enough).
    geo.rearFrom = Infinity;
    for (let k = 0; k < 4; k++) geo.add(box(W * 2 - 0.2, H - 0.55, 0.12, 0, (H + 0.45) / 2, Z(j - 0.25 + k * 0.16)), PART.fixed, k % 2 ? 0x2c2e31 : 0x3a3d41);
  } else {
    busUnit(geo, spec, 0, L, true, true, [fa, ra]);
  }
  // Front: windscreen, route sign, lights, bumper, bike rack; doors on the kerb (right) side.
  geo.add(box(W * 2 - 0.24, 1.75, 0.04, 0, 1.85, Z(-0.012)), PART.glass, GLASS);
  const sign = new THREE.BoxGeometry(1.7, 0.3, 0.03);
  sign.translate(0, H - 0.28, Z(-0.02));
  geo.add(sign, PART.sign, 0x050505, undefined, true);
  geo.add(box(W * 2 - 0.1, 0.32, 0.16, 0, 0.52, Z(0.04)), PART.fixed, TRIM);
  geo.add(box(1.5, 0.06, 0.06, 0, 0.62, Z(-0.28)), PART.fixed, 0x3d4043);
  for (const s of [-1, 1]) {
    geo.add(box(0.06, 0.4, 0.3, s * 0.72, 0.62, Z(-0.14)), PART.fixed, 0x3d4043);
    geo.add(box(0.38, 0.14, 0.08, s * (W - 0.32), 0.78, Z(-0.01)), PART.head, HEAD);
    geo.add(box(0.12, 0.08, 0.06, s * (W - 0.08), 0.95, Z(-0.01)), s < 0 ? PART.indL : PART.indR, AMBER);
    geo.add(box(0.16, 0.36, 0.06, s * (W - 0.12), 1.05, Z(L + 0.01)), PART.tail, TAIL);
    geo.add(box(0.12, 0.12, 0.06, s * (W - 0.12), 0.75, Z(L + 0.01)), s < 0 ? PART.indL : PART.indR, AMBER);
    geo.add(box(0.1, 0.42, 0.1, s * (W + 0.1), 2.3, Z(0.3)), PART.fixed, TRIM);
  }
  const doors = art ? [[0.2, 1.3], [5.6, 6.8], [13.2, 14.4]] : [[0.2, 1.3], [6.0, 7.2]];
  for (const [a, b] of doors) {
    geo.rearFrom = art ? Z(spec.joint!) : Infinity;
    geo.add(box(0.035, 2.2, b - a, W + 0.004, 1.5, Z((a + b) / 2)), PART.glass, 0x24303c);
  }
  geo.rearFrom = art ? Z(spec.joint!) : Infinity;
  geo.add(box(1.0, 0.24, 2.2, 0, H + 0.1, Z(4.2)), PART.fixed, 0xd9dad6);
  geo.add(box(W * 2 - 0.5, 0.5, 0.03, 0, 2.3, Z(L + 0.005)), PART.glass, GLASS);
  geo.add(box(0.3, 0.15, 0.03, 0, 0.62, Z(L + 0.012)), PART.fixed, PLATE);
  for (const s of [-1, 1]) {
    wheel(geo, spec, s, Z(fa), WHEEL.steer);
    wheel(geo, spec, s, Z(ra), WHEEL.spin, true);
    if (art) wheel(geo, spec, s, Z(spec.rearAxle2!), WHEEL.spin, true);
  }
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
