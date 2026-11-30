import * as THREE from 'three';
import { B, DIM, EYE_X, EYE_Y } from './skeleton';
import { GeoBuilder, blob, pathTube, ramp, ringTube, type Ring, type Weight } from './shapes';

/** Colour slots; the rig resolves each to a colour from the look. */
export const SLOT = {
  skin: 0, blush: 1, mouth: 2, eye: 3, eyeHi: 4, brow: 5, hair: 6, hairTie: 7,
  top: 8, topAccent: 9, topInner: 10, zip: 11, string: 12,
  bottoms: 13, bottomsAccent: 14, sock: 15, shoe: 16, sole: 17,
  hat: 18, hatAccent: 19, pack: 20, packAccent: 21, lace: 22,
} as const;
export const SLOT_COUNT = 23;

export interface BodyGeometry {
  geometry: THREE.BufferGeometry;
  /** Colour slot per vertex. */
  slots: Uint8Array;
  /** Vertex ranges per part name. */
  parts: Map<string, Array<[number, number]>>;
  /** Triangles per part (for budgets). */
  tris: Map<string, number>;
}

const [HX, HY, HZ] = DIM.headC;
const [RX, RY, RZ] = DIM.headR;

function torsoWeight(p: THREE.Vector3): Weight {
  if (p.y < 1.05) return [B.hips, B.spine, ramp(p.y, 0.94, 1.05)];
  return [B.spine, B.chest, ramp(p.y, 1.08, 1.21)];
}

/** Point on the head ellipsoid in direction (x, y) of the face (front, -z), pushed out by `out`. */
function onFace(x: number, y: number, out = 0): { p: THREE.Vector3; n: THREE.Vector3 } {
  const u = x / RX;
  const v = y / RY;
  const w = Math.sqrt(Math.max(0, 1 - u * u - v * v));
  const p = new THREE.Vector3(HX + x, HY + y, HZ - RZ * w);
  const n = new THREE.Vector3(x / (RX * RX), y / (RY * RY), -(RZ * w) / (RZ * RZ)).normalize();
  p.addScaledVector(n, out);
  return { p, n };
}

function faceQuat(n: THREE.Vector3, roll = 0): THREE.Quaternion {
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, -1), n);
  if (roll) q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), roll));
  return q;
}

/** Deterministic lumpy noise on the unit sphere. */
function lumps(d: THREE.Vector3, f: number): number {
  return Math.sin(f * d.x + 1.3) * Math.sin(f * d.y + 0.7) * Math.sin(f * d.z + 2.1);
}

interface HairOpts {
  scale: number;
  /** Hairline height (unit-sphere y) at the front centre, sides and back. */
  front: number;
  side: number;
  back: number;
  bumps?: number;
  bumpFreq?: number;
  /** Fringe: wavy lowering of the front hairline. */
  fringe?: number;
  part?: number;
  seg?: [number, number];
  /** Extra height on top (y scale). */
  top?: number;
}

/** Hair as a shell over the skull; points below the hairline tuck inside the head. */
function hairShell(o: HairOpts): THREE.BufferGeometry {
  const d = new THREE.Vector3();
  return blob([HX, HY, HZ], [RX, RY, RZ], {
    seg: o.seg ?? [20, 14],
    shape: (p) => {
      d.copy(p).normalize();
      const frontness = Math.max(0, -d.z) / Math.max(1e-6, Math.hypot(d.x, d.z));
      const backness = Math.max(0, d.z) / Math.max(1e-6, Math.hypot(d.x, d.z));
      let line = o.side + (o.front - o.side) * frontness ** 1.5 + (o.back - o.side) * backness;
      if (o.fringe && d.z < 0) {
        // Side-swept fringe: low and choppy on one side of the parting, high on the other.
        const ang = Math.atan2(d.x, -d.z);
        const sweep = 0.5 + 0.5 * Math.tanh((ang - 0.25) * -3 * (o.part ?? 1));
        const tips = 0.75 + 0.25 * Math.abs(Math.sin(ang * 8));
        line -= o.fringe * frontness * (0.25 + 0.75 * sweep) * tips;
      }
      let k = o.scale + (o.bumps ?? 0) * lumps(d, o.bumpFreq ?? 9);
      if (o.top && d.y > 0) p.y *= 1 + o.top * d.y;
      const below = line - d.y;
      if (below > 0) k = 0.9 + (k - 0.9) * Math.max(0, 1 - below / 0.12);
      p.multiplyScalar(k);
    },
  });
}

function addTube(b: GeoBuilder, rings: Ring[], segs: number, w: (p: THREE.Vector3) => Weight, power = 2): void {
  const t = ringTube(rings, segs, power);
  b.add(t.geo, t.slots, w);
}

/** Mirrors a ring list builder for left (s = -1) and right (s = +1). */
function sides(fn: (s: -1 | 1) => void): void {
  fn(-1);
  fn(1);
}

function arm(b: GeoBuilder, s: -1 | 1, long: boolean, jacket: boolean): void {
  const S = SLOT;
  const x = s * DIM.armX;
  const ua = s < 0 ? B.upperArmL : B.upperArmR;
  const fa = s < 0 ? B.forearmL : B.forearmR;
  const top = S.top;
  const rings: Ring[] = long
    ? [
        { y: 0.85, rx: 0, rz: 0, slot: S.skin },
        { y: 0.86, rx: 0.029, rz: 0.028, slot: S.skin },
        { y: 0.864, rx: 0.043, rz: 0.042, slot: S.topAccent },
        { y: 0.902, rx: 0.044, rz: 0.043, slot: S.topAccent },
        { y: 0.906, rx: 0.047, rz: 0.046, slot: top },
        { y: 0.97, rx: 0.047, rz: 0.046, slot: top },
        { y: 1.06, rx: 0.049, rz: 0.048, slot: top },
        { y: 1.15, rx: 0.052, rz: 0.05, slot: top },
        { y: 1.24, rx: 0.055, rz: 0.053, slot: top },
        { y: 1.3, rx: 0.056, rz: 0.054, slot: top },
        { y: 1.322, rx: 0.048, rz: 0.047, slot: top },
        { y: 1.343, rx: 0, rz: 0, slot: top },
      ]
    : [
        { y: 0.85, rx: 0, rz: 0, slot: S.skin },
        { y: 0.86, rx: 0.029, rz: 0.028, slot: S.skin },
        { y: 0.92, rx: 0.033, rz: 0.032, slot: S.skin },
        { y: 1.0, rx: 0.037, rz: 0.036, slot: S.skin },
        { y: 1.095, rx: 0.037, rz: 0.036, slot: S.skin },
        { y: 1.17, rx: 0.041, rz: 0.04, slot: S.skin },
        { y: 1.218, rx: 0.043, rz: 0.042, slot: S.skin },
        { y: 1.222, rx: 0.055, rz: 0.054, slot: top },
        { y: 1.27, rx: 0.056, rz: 0.055, slot: top },
        { y: 1.3, rx: 0.056, rz: 0.055, slot: top },
        { y: 1.322, rx: 0.048, rz: 0.047, slot: top },
        { y: 1.343, rx: 0, rz: 0, slot: top },
      ];
  for (const r of rings) r.cx = x;
  if (jacket) for (const r of rings) if (r.slot === top) { r.rx += 0.004; r.rz += 0.004; }
  addTube(b, rings, 8, (p) => [ua, fa, ramp(p.y, 1.145, 1.05)]);
}

function hand(b: GeoBuilder, s: -1 | 1): void {
  const x = s * DIM.armX;
  const hb = s < 0 ? B.handL : B.handR;
  b.add(blob([x - s * 0.002, 0.806, -0.004], [0.028, 0.058, 0.046], { seg: [8, 6], power: 0.85 }), SLOT.skin, hb);
  const thumb = blob([x - s * 0.013, 0.832, -0.043], [0.017, 0.031, 0.017], {
    seg: [6, 4],
    rot: new THREE.Euler(0.35, 0, -s * 0.25),
  });
  b.add(thumb, SLOT.skin, hb);
}

function leg(b: GeoBuilder, s: -1 | 1, style: 'jeans' | 'shorts' | 'joggers'): void {
  const S = SLOT;
  const x = s * DIM.hipX;
  const th = s < 0 ? B.thighL : B.thighR;
  const sh = s < 0 ? B.shinL : B.shinR;
  const P = S.bottoms;
  const r = (y: number, rad: number, slot: number): Ring => ({ y, rx: rad, rz: rad * 1.03, slot });
  let rings: Ring[];
  if (style === 'jeans') {
    rings = [
      r(0.095, 0, P), r(0.1, 0.036, P), r(0.104, 0.064, P), r(0.16, 0.062, P), r(0.29, 0.063, P), r(0.38, 0.066, P),
      r(0.45, 0.068, P), r(0.54, 0.076, P), r(0.66, 0.084, P), r(0.77, 0.088, P), r(0.83, 0.082, P), r(0.88, 0, P),
    ];
  } else if (style === 'joggers') {
    const A = S.bottomsAccent;
    rings = [
      r(0.105, 0, A), r(0.11, 0.042, A), r(0.16, 0.043, A), r(0.163, 0.052, P), r(0.2, 0.058, P), r(0.29, 0.065, P),
      r(0.38, 0.069, P), r(0.45, 0.07, P), r(0.54, 0.078, P), r(0.66, 0.086, P), r(0.77, 0.089, P), r(0.83, 0.083, P),
      r(0.88, 0, P),
    ];
  } else {
    const K = S.skin;
    const C = S.sock;
    rings = [
      r(0.1, 0, C), r(0.105, 0.036, C), r(0.175, 0.037, C), r(0.178, 0.036, K), r(0.29, 0.046, K), r(0.38, 0.049, K),
      r(0.45, 0.049, K), r(0.55, 0.057, K), r(0.552, 0.082, P), r(0.66, 0.086, P), r(0.77, 0.088, P), r(0.83, 0.082, P),
      r(0.88, 0, P),
    ];
  }
  for (const ring of rings) ring.cx = x;
  addTube(b, rings, 8, (p) => [th, sh, ramp(p.y, 0.52, 0.4)]);
}

function shoe(b: GeoBuilder, s: -1 | 1): void {
  const x = s * DIM.hipX;
  const fb = s < 0 ? B.footL : B.footR;
  const upper = blob([x, 0.06, -0.035], [0.058, 0.055, 0.135], {
    seg: [10, 7],
    power: 0.8,
    shape: (p) => {
      // Lower, rounder toe box; flat bottom.
      const toe = ramp(-p.z, 0.15, 0.95);
      if (p.y > -0.4) p.y = -0.4 + (p.y + 0.4) * (1 - 0.42 * toe);
      if (p.y < -0.55) p.y = -0.55;
    },
  });
  b.add(upper, SLOT.shoe, fb);
  const sole = blob([x, 0.017, -0.035], [0.063, 0.018, 0.142], { seg: [10, 4], power: 0.6 });
  b.add(sole, SLOT.sole, fb);
  const lace = blob([x, 0.106, -0.082], [0.03, 0.01, 0.048], { seg: [5, 3], rot: new THREE.Euler(-0.35, 0, 0) });
  b.add(lace, SLOT.lace, fb);
}

function torso(b: GeoBuilder, style: 'tee' | 'hoodie' | 'jacket'): void {
  const S = SLOT;
  const P = S.bottoms;
  const T = S.top;
  const bag = style === 'tee' ? 0 : style === 'hoodie' ? 0.012 : 0.014;
  const hemY = style === 'tee' ? 0.935 : style === 'hoodie' ? 0.905 : 0.885;
  const lower: Ring[] = [
    { y: 0.775, rx: 0, rz: 0, slot: P },
    { y: 0.795, rx: 0.07, rz: 0.06, slot: P },
    { y: 0.835, rx: 0.14, rz: 0.1, cz: 0.006, slot: P },
    { y: 0.88, rx: 0.152, rz: 0.106, cz: 0.008, slot: P },
  ];
  const below = lower.filter((r) => r.y < hemY - 0.004);
  below.push({ y: hemY - 0.004, rx: 0.15, rz: 0.104, cz: 0.006, slot: P });
  const hem = style === 'hoodie' ? S.topAccent : T;
  const upper: Ring[] = [
    { y: hemY, rx: 0.161 + bag, rz: 0.114 + bag, cz: 0.004, slot: hem },
    { y: hemY + (style === 'hoodie' ? 0.04 : 0.03), rx: 0.157 + bag, rz: 0.111 + bag, cz: 0.002, slot: hem },
  ];
  if (style === 'hoodie') upper.push({ y: hemY + 0.043, rx: 0.159 + bag, rz: 0.113 + bag, cz: 0.002, slot: T });
  const body: Ring[] = [
    { y: 1.04, rx: 0.142 + bag, rz: 0.1 + bag, slot: T },
    { y: 1.14, rx: 0.15 + bag, rz: 0.104 + bag, cz: -0.004, slot: T },
    { y: 1.23, rx: 0.16 + bag, rz: 0.108 + bag, cz: -0.007, slot: T },
    { y: 1.3, rx: 0.162 + bag, rz: 0.106 + bag, cz: -0.004, slot: T },
    { y: 1.342, rx: 0.162 + bag * 0.5, rz: 0.097 + bag * 0.5, slot: T },
    { y: 1.374, rx: 0.106, rz: 0.075, slot: T },
  ];
  const collar: Ring[] =
    style === 'tee'
      ? [
          { y: 1.382, rx: 0.064, rz: 0.056, slot: S.topAccent },
          { y: 1.39, rx: 0.054, rz: 0.049, slot: S.topAccent },
          { y: 1.37, rx: 0, rz: 0, slot: S.skin },
        ]
      : style === 'hoodie'
        ? [
            { y: 1.385, rx: 0.074, rz: 0.062, slot: S.topAccent },
            { y: 1.378, rx: 0, rz: 0, slot: S.topAccent },
          ]
        : [
            { y: 1.388, rx: 0.072, rz: 0.064, slot: S.topAccent },
            { y: 1.425, rx: 0.066, rz: 0.058, slot: S.topAccent },
            { y: 1.43, rx: 0.056, rz: 0.05, slot: S.topAccent },
            { y: 1.4, rx: 0, rz: 0, slot: S.topAccent },
          ];
  addTube(b, [...below, ...upper, ...body, ...collar], 12, torsoWeight, 2.5);

  if (style === 'hoodie') {
    // Hood bunched around the back of the neck.
    const hood = blob([0, 1.37, 0.07], [0.118, 0.075, 0.068], {
      seg: [10, 6],
      shape: (p) => {
        // A soft roll lying on the upper back, open toward the neck.
        if (p.z < 0) p.z *= 0.35;
        p.y += 0.25 * p.z * p.z;
      },
    });
    b.add(hood, S.top, B.chest);
    const inner = blob([0, 1.405, 0.05], [0.07, 0.028, 0.034], { seg: [6, 4] });
    b.add(inner, S.topAccent, B.chest);
    // Front pocket and drawstrings.
    const pocket = blob([0, 1.01, -0.106 - bag], [0.085, 0.052, 0.013], { seg: [8, 4], power: 0.6 });
    b.add(pocket, S.topAccent, torsoWeight);
    sides((s) => {
      const str = pathTube([new THREE.Vector3(s * 0.03, 1.375, -0.085), new THREE.Vector3(s * 0.036, 1.31, -0.114), new THREE.Vector3(s * 0.038, 1.255, -0.12)], 0.006, 0.006, 4, { caps: true });
      b.add(str, S.string, B.chest);
    });
  }
  if (style === 'jacket') {
    // Open V at the collar shows the shirt beneath; a darker zip runs from the V down to the hem.
    const shirt = blob([0, 1.3, -0.104 - bag + 0.004], [0.064, 0.085, 0.012], {
      seg: [8, 5],
      power: 0.75,
      shape: (p) => { p.x *= 0.12 + 0.88 * ramp(p.y, -1, 1); },
    });
    b.add(shirt, S.topInner, torsoWeight);
    const zip = pathTube([new THREE.Vector3(0, hemY + 0.01, -0.12 - bag), new THREE.Vector3(0, 1.08, -0.118 - bag), new THREE.Vector3(0, 1.22, -0.122 - bag)], 0.006, 0.004, 4, { caps: true, up: new THREE.Vector3(1, 0, 0) });
    b.add(zip, S.zip, torsoWeight);
    sides((s) => {
      const pocket = blob([s * 0.1, 0.985, -0.106 - bag], [0.042, 0.028, 0.01], { seg: [5, 3], power: 0.6 });
      b.add(pocket, S.topAccent, torsoWeight);
    });
  }
}

function smoothT(g: THREE.BufferGeometry): THREE.BufferGeometry {
  g.deleteAttribute('uv');
  g.computeVertexNormals();
  return g;
}

function headAndFace(b: GeoBuilder): void {
  const S = SLOT;
  // Head: a soft egg, slightly fuller at the cheeks.
  const head = blob([HX, HY, HZ], [RX, RY, RZ], {
    seg: [14, 10],
    shape: (p) => {
      if (p.y < 0) {
        const jaw = 1 - 0.1 * p.y * p.y;
        p.x *= jaw;
      }
      if (p.y < -0.2 && p.z < 0) p.z *= 1 - 0.08 * -p.y;
    },
  });
  b.add(head, S.skin, B.head);
  // Neck.
  addTube(
    b,
    [
      { y: 1.32, rx: 0, rz: 0, slot: S.skin },
      { y: 1.33, rx: 0.052, rz: 0.05, slot: S.skin },
      { y: 1.4, rx: 0.05, rz: 0.049, slot: S.skin },
      { y: 1.465, rx: 0.052, rz: 0.052, cz: 0.012, slot: S.skin },
      { y: 1.49, rx: 0, rz: 0, cz: 0.01, slot: S.skin },
    ],
    7,
    (p) => (p.y < 1.4 ? [B.chest, B.neck, ramp(p.y, 1.34, 1.39)] : [B.neck, B.head, ramp(p.y, 1.41, 1.46)]),
  );
  // Ears.
  sides((s) => {
    const ear = blob([HX + s * (RX - 0.004), HY - 0.012, HZ + 0.012], [0.018, 0.032, 0.024], { seg: [6, 4] });
    b.add(ear, S.skin, B.head);
  });
  // Nose: a small soft button.
  const nose = onFace(0, -0.03, 0.004);
  b.add(blob(nose.p.toArray(), [0.016, 0.018, 0.013], { seg: [6, 4], rot: faceQuat(nose.n) }), S.skin, B.head);
  // Eyes: tall dark ovals with a highlight; they sit on their own bones so they can blink.
  sides((s) => {
    const eb = s < 0 ? B.eyeL : B.eyeR;
    const e = onFace(s * EYE_X, EYE_Y, -0.003);
    b.add(blob(e.p.toArray(), [0.021, 0.03, 0.0065], { seg: [8, 6], rot: faceQuat(e.n) }), S.eye, eb);
    const h = onFace(s * EYE_X + s * 0.008, EYE_Y + 0.013, 0.0025);
    b.add(blob(h.p.toArray(), [0.0075, 0.0085, 0.004], { seg: [5, 3], rot: faceQuat(h.n) }), S.eyeHi, eb);
    const br = onFace(s * (EYE_X + 0.003), EYE_Y + 0.05, 0.004);
    b.add(blob(br.p.toArray(), [0.024, 0.006, 0.006], { seg: [6, 3], power: 0.9, rot: faceQuat(br.n, -s * 0.1) }), S.brow, B.head);
    const ch = onFace(s * 0.079, -0.048, 0.0);
    b.add(blob(ch.p.toArray(), [0.017, 0.011, 0.004], { seg: [6, 3], rot: faceQuat(ch.n) }), S.blush, B.head);
  });
  // Mouth: a small smile.
  const m = onFace(0, -0.074, 0.002);
  const smile = new THREE.TorusGeometry(0.019, 0.0042, 3, 8, Math.PI * 0.62);
  smile.rotateZ(Math.PI + Math.PI * 0.19);
  smile.translate(0, 0.012, 0);
  smile.applyQuaternion(faceQuat(m.n));
  smile.translate(m.p.x, m.p.y, m.p.z);
  b.add(smoothT(smile), S.mouth, B.head);
}

function hair(b: GeoBuilder): void {
  const S = SLOT;
  b.setPart('hair_short');
  b.add(hairShell({ scale: 1.085, front: 0.42, side: 0.0, back: -0.5, bumps: 0.018, bumpFreq: 11, fringe: 0.24, part: 1, top: 0.06, seg: [18, 12] }), S.hair, B.hair);
  b.setPart('tuft');

  const tuft = blob([HX + 0.02, HY + RY * 1.07, HZ + 0.055], [0.026, 0.05, 0.02], { seg: [6, 5], rot: new THREE.Euler(-0.75, 0, -0.35) });
  b.add(tuft, S.hair, B.hair);
  const tuft2 = blob([HX - 0.012, HY + RY * 1.05, HZ + 0.07], [0.02, 0.04, 0.017], { seg: [6, 4], rot: new THREE.Euler(-1.0, 0, 0.4) });
  b.add(tuft2, S.hair, B.hair);

  b.setPart('hair_buzz');
  b.add(hairShell({ scale: 1.028, front: 0.5, side: 0.05, back: -0.45, seg: [16, 10] }), S.hair, B.hair);

  b.setPart('hair_long');
  b.add(hairShell({ scale: 1.09, front: 0.5, side: -0.25, back: -0.75, fringe: 0.16, part: -1, top: 0.05, seg: [18, 12] }), S.hair, B.hair);
  const curtain = blob([0, HY - 0.085, HZ + 0.065], [0.134, 0.165, 0.075], {
    seg: [10, 6],
    power: 0.9,
    shape: (p) => {
      if (p.y < 0) p.x *= 1 - 0.18 * -p.y;
      p.z += 0.25 * p.y * p.y;
    },
  });
  b.add(curtain, S.hair, (p) => [B.head, B.hairBack, ramp(HY - p.y, 0.06, 0.19)]);
  sides((s) => {
    const lock = blob([s * (RX - 0.006), HY - 0.045, HZ - 0.03], [0.03, 0.105, 0.047], { seg: [6, 5], rot: new THREE.Euler(0.1, 0, s * 0.05) });
    b.add(lock, S.hair, B.head);
  });

  b.setPart('hair_bun');
  b.add(hairShell({ scale: 1.05, front: 0.55, side: 0.0, back: -0.5, top: 0.04, seg: [16, 11] }), S.hair, B.hair);
  b.setPart('bun');
  b.add(blob([0, HY + 0.135, HZ + 0.075], [0.064, 0.06, 0.06], { seg: [8, 6], shape: (p) => { p.multiplyScalar(1 + 0.04 * lumps(p, 7)); } }), S.hair, B.bun);
  const tie = new THREE.TorusGeometry(0.045, 0.011, 4, 10);
  tie.rotateX(Math.PI / 2 - 0.6);
  tie.translate(0, HY + 0.095, HZ + 0.06);
  b.add(smoothT(tie), S.hairTie, B.bun);

  b.setPart('hair_curly');
  b.add(hairShell({ scale: 1.15, front: 0.48, side: -0.1, back: -0.55, bumps: 0.06, bumpFreq: 10, top: 0.1, seg: [20, 14] }), S.hair, B.hair);
}

function hats(b: GeoBuilder): void {
  const S = SLOT;
  // Hats sit on the forehead, above the brows, and lower at the back: tilt the front up.
  const tilt = new THREE.Euler(0.22, 0, 0);
  const lift = 0.035;
  b.setPart('hat_cap');
  const crown = blob([HX, HY + lift, HZ + 0.01], [RX * 1.12, RY * 1.1, RZ * 1.12], { seg: [14, 6], theta: Math.PI * 0.5, rot: tilt });
  b.add(crown, S.hat, B.hat);
  const brim = blob([HX, HY + lift + 0.028, HZ - 0.15], [0.1, 0.011, 0.08], {
    seg: [10, 4],
    power: 0.9,
    shape: (p) => {
      p.y -= 0.9 * Math.max(0, -p.z) * Math.max(0, -p.z) - 0.4 * p.x * p.x;
    },
    rot: new THREE.Euler(0.05, 0, 0),
  });
  b.add(brim, S.hatAccent, B.hat);
  b.add(blob([HX, HY + lift + RY * 1.1, HZ + 0.03], [0.014, 0.008, 0.014], { seg: [6, 4] }), S.hatAccent, B.hat);

  b.setPart('hat_beanie');
  const dome = blob([HX, HY + lift, HZ + 0.012], [RX * 1.12, RY * 1.18, RZ * 1.12], {
    seg: [14, 7],
    theta: Math.PI * 0.53,
    rot: tilt,
    shape: (p) => {
      p.multiplyScalar(1 + 0.012 * Math.sin(Math.atan2(p.x, p.z) * 14) * (p.y < 0.6 ? 1 : 0));
    },
  });
  b.add(dome, S.hat, B.hat);
  const cuffRings: Ring[] = [
    { y: -0.03, rx: RX * 1.12, rz: RZ * 1.13, slot: S.hatAccent },
    { y: -0.026, rx: RX * 1.17, rz: RZ * 1.18, slot: S.hatAccent },
    { y: 0.026, rx: RX * 1.17, rz: RZ * 1.18, slot: S.hatAccent },
    { y: 0.03, rx: RX * 1.11, rz: RZ * 1.12, slot: S.hatAccent },
  ];
  const cuff = ringTube(cuffRings, 14);
  cuff.geo.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(tilt));
  cuff.geo.translate(HX, HY + lift + 0.012, HZ + 0.012);
  b.add(cuff.geo, S.hatAccent, B.hat);
}

function backpack(b: GeoBuilder): void {
  const S = SLOT;
  b.setPart('backpack');
  const body = blob([0, 1.15, 0.185], [0.128, 0.155, 0.072], { seg: [10, 8], power: 0.68 });
  b.add(body, S.pack, B.pack);
  const pocket = blob([0, 1.065, 0.25], [0.094, 0.068, 0.028], { seg: [8, 4], power: 0.65 });
  b.add(pocket, S.packAccent, B.pack);
  const flap = blob([0, 1.28, 0.194], [0.116, 0.04, 0.066], { seg: [8, 4], power: 0.7 });
  b.add(flap, S.packAccent, B.pack);
  const handle = new THREE.TorusGeometry(0.028, 0.007, 4, 8, Math.PI);
  handle.translate(0, 1.318, 0.168);
  b.add(smoothT(handle), S.packAccent, B.pack);
  sides((s) => {
    const pts = [
      new THREE.Vector3(s * 0.078, 1.27, 0.12),
      new THREE.Vector3(s * 0.092, 1.36, 0.078),
      new THREE.Vector3(s * 0.097, 1.392, 0.0),
      new THREE.Vector3(s * 0.102, 1.36, -0.088),
      new THREE.Vector3(s * 0.112, 1.27, -0.13),
      new THREE.Vector3(s * 0.122, 1.16, -0.128),
      new THREE.Vector3(s * 0.136, 1.07, -0.104),
    ];
    const strap = pathTube(pts, 0.008, 0.022, 4, { up: new THREE.Vector3(0, 1, 0) });
    b.add(strap, S.packAccent, (p) => (p.z > 0.1 ? [B.chest, B.pack, ramp(p.z, 0.1, 0.12)] : B.chest));
  });
}

/** Builds every part and variant of the student into one skinned geometry. */
export function buildBody(): BodyGeometry {
  const b = new GeoBuilder();
  b.setPart('head');
  headAndFace(b);
  b.setPart('hands');
  sides((s) => hand(b, s));
  b.setPart('shoes');
  sides((s) => shoe(b, s));
  for (const t of ['tee', 'hoodie', 'jacket'] as const) {
    b.setPart('torso_' + t);
    torso(b, t);
  }
  b.setPart('arms_short');
  sides((s) => arm(b, s, false, false));
  b.setPart('arms_long');
  sides((s) => arm(b, s, true, false));
  b.setPart('arms_jacket');
  sides((s) => arm(b, s, true, true));
  for (const l of ['jeans', 'shorts', 'joggers'] as const) {
    b.setPart('legs_' + l);
    sides((s) => leg(b, s, l));
  }
  hair(b);
  hats(b);
  backpack(b);

  const geometry = b.build();
  const tris = new Map<string, number>();
  const partOf = new Int16Array(b.vertexCount);
  const names = [...b.parts.keys()];
  names.forEach((n, k) => {
    for (const [s, c] of b.parts.get(n)!) partOf.fill(k, s, s + c);
  });
  for (let i = 0; i < b.idx.length; i += 3) {
    const n = names[partOf[b.idx[i]]];
    tris.set(n, (tris.get(n) ?? 0) + 1);
  }
  return { geometry, slots: Uint8Array.from(b.slot), parts: b.parts, tris };
}
