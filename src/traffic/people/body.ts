/**
 * The crowd character, in the player's shape language (src/character/body.ts): the same soft egg head with
 * tall eyes and highlights, brows, ears, a nose button and a small smile; hair as a shell over the skull whose
 * hairline, volume and curls the shader shapes per style (short with a fringe, buzz, long, bun, curly,
 * ponytail) plus the extra locks, buns and tails; caps and beanies; a rounded torso (tee, long-sleeve tee,
 * hoodie with hood, pocket and strings, jacket with collar, zip and shirt), soft backpacks and canvas totes,
 * hands with thumbs, rounded trainers with soles and laces, and a phone or a coffee cup for some.
 *
 * Built once per level of detail (near ~1.3k triangles drawn per person, mid ~0.5k, far ~0.15k) and drawn
 * instanced. Each vertex carries a body part (which joint turns it), a weight (how much of that joint's turn
 * it takes, for soft knees, elbows and waist) and a colour slot plus a variant (aRig.x = slot + 32 * variant);
 * pieces a person doesn't have (another hairstyle's bun, a hat, a hood, a bag, a prop) fold away in the shader.
 * The bicycle is a separate small mesh with wheels and cranks that turn.
 */
import * as THREE from 'three';
import { DIM, EYE_X, EYE_Y } from '../../character/skeleton';
import { blob, pathTube, ramp, ringTube, type Ring as PRing } from '../../character/shapes';
import { BIKE } from './anim';

export const PART = {
  pelvis: 0, torso: 1, head: 2, upperArmL: 3, forearmL: 4, upperArmR: 5, forearmR: 6,
  thighL: 7, shinL: 8, footL: 9, thighR: 10, shinR: 11, footR: 12, pack: 13, count: 14,
} as const;

/** Colour slots (see crowdColor in material.ts for how each resolves from the person's colours and style). */
export const SLOT = {
  skin: 0, hair: 1, top: 2, bottoms: 3, shoes: 4, pack: 5, eye: 6, sole: 7, sleeve: 8, legLower: 9,
  topAccent: 10, cuff: 11, packAccent: 12, hat: 13, hatAccent: 14, mouth: 15, eyeHi: 16, brow: 17, blush: 18,
  sock: 19, string: 20, topInner: 21, phone: 22, screen: 23, cup: 24, lid: 25, lace: 26, sleeveCuff: 27,
  hem: 28, collar: 29, hairTie: 30, zip: 31, count: 32,
} as const;

/** Optional pieces; the shader shows each only for the matching style (crowdShown in material.ts). */
export const VAR = {
  always: 0, hairShell: 1, tuft: 2, longHair: 3, bun: 4, pony: 5, cap: 6, beanie: 7, glasses: 8, hood: 9, jacket: 10,
  backpack: 11, tote: 12, phone: 13, cup: 14,
} as const;

export const BIKE_PART = { frame: 0, frontWheel: 1, rearWheel: 2, crank: 3 } as const;

export type Lod = 'near' | 'mid' | 'far';

/** Arm angles (shoulder + elbow) the hand props are modelled for: anim.ts holds them there. */
export const PHONE_ARM = 1.7;
export const CUP_ARM = 1.5;

class Builder {
  pos: number[] = []; nor: number[] = []; slot: number[] = []; part: number[] = []; w: number[] = []; idx: number[] = [];
  /** Variant for the vertices added next. */
  v = 0;
  vert(x: number, y: number, z: number, nx: number, ny: number, nz: number, slot: number, part: number, w = 1): number {
    const l = Math.hypot(nx, ny, nz) || 1;
    this.pos.push(x, y, z); this.nor.push(nx / l, ny / l, nz / l); this.slot.push(slot + 32 * this.v); this.part.push(part); this.w.push(w);
    return this.pos.length / 3 - 1;
  }
  tri(a: number, b: number, c: number): void { this.idx.push(a, b, c); }
  quad(a: number, b: number, c: number, d: number): void { this.idx.push(a, b, c, a, c, d); }
  /** Adds a geometry (body space, with normals); slot and rig (part, weight) per vertex or fixed. */
  add(g: THREE.BufferGeometry, slot: number | number[] | ((p: THREE.Vector3) => number),
    rig: readonly [number, number] | ((p: THREE.Vector3) => readonly [number, number])): void {
    const p = g.getAttribute('position'), n = g.getAttribute('normal');
    const base = this.pos.length / 3;
    const t = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      t.fromBufferAttribute(p, i);
      const s = typeof slot === 'number' ? slot : Array.isArray(slot) ? slot[i] : slot(t);
      const r = typeof rig === 'function' ? rig(t) : rig;
      this.vert(t.x, t.y, t.z, n.getX(i), n.getY(i), n.getZ(i), s, r[0], r[1]);
    }
    const index = g.getIndex();
    if (index) for (let i = 0; i < index.count; i++) this.idx.push(base + index.getX(i));
    else for (let i = 0; i < p.count; i++) this.idx.push(base + i);
    g.dispose();
  }
  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    // Colour slot (+ 32 x variant), body part and joint weight in one attribute (WebGL allows 16 attributes).
    const rig = new Float32Array(this.slot.length * 3);
    for (let i = 0; i < this.slot.length; i++) { rig[i * 3] = this.slot[i]; rig[i * 3 + 1] = this.part[i]; rig[i * 3 + 2] = this.w[i]; }
    g.setAttribute('aRig', new THREE.Float32BufferAttribute(rig, 3));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  }
}
// Simple tubes, ellipsoids and boxes for the far body.

interface TRing {
  y: number;
  rx: number;
  rz: number;
  slot: number;
  /** Joint weight for this ring. */
  w?: number;
  /** Ring centre offset. */
  cx?: number;
  cz?: number;
  /** Body part override for this ring. */
  part?: number;
}

/** A tube through rings stacked down y (top first), smooth normals, optional end caps. */
function tube(b: Builder, rings: TRing[], segs: number, part: number, cx: number, cz: number, capTop: boolean, capBottom: boolean, phase = 0): void {
  const ids: number[][] = [];
  rings.forEach((r, k) => {
    const prev = rings[Math.max(0, k - 1)], next = rings[Math.min(rings.length - 1, k + 1)];
    const dy = prev.y - next.y || 1;
    const slope = ((next.rx + next.rz) - (prev.rx + prev.rz)) / 2 / dy; // radius change per metre down
    const row: number[] = [];
    for (let s = 0; s < segs; s++) {
      const a = phase + (s / segs) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      const x = cx + (r.cx ?? 0) + ca * r.rx, z = cz + (r.cz ?? 0) + sa * r.rz;
      row.push(b.vert(x, r.y, z, ca / Math.max(r.rx, 1e-3), slope * 0.6, sa / Math.max(r.rz, 1e-3), r.slot, r.part ?? part, r.w ?? 1));
    }
    ids.push(row);
  });
  for (let k = 0; k + 1 < ids.length; k++) {
    for (let s = 0; s < segs; s++) {
      const s2 = (s + 1) % segs;
      // Rings go top to bottom; wind counter-clockwise seen from outside.
      b.quad(ids[k][s], ids[k][s2], ids[k + 1][s2], ids[k + 1][s]);
    }
  }
  const cap = (k: number, up: boolean) => {
    const r = rings[k];
    const c = b.vert(cx + (r.cx ?? 0), r.y + (up ? 0.004 : -0.004), cz + (r.cz ?? 0), 0, up ? 1 : -1, 0, r.slot, r.part ?? part, r.w ?? 1);
    for (let s = 0; s < segs; s++) {
      const s2 = (s + 1) % segs;
      if (up) b.tri(c, ids[k][s2], ids[k][s]); else b.tri(c, ids[k][s], ids[k][s2]);
    }
  };
  if (capTop) cap(0, true);
  if (capBottom) cap(rings.length - 1, false);
}

/** Ellipsoid (or a band of one between latitudes v0..v1, 0 = top pole, 1 = bottom pole). */
function ellipsoid(b: Builder, c: [number, number, number], r: [number, number, number], segs: number, rows: number,
  part: number, slotAt: (x: number, y: number, z: number) => number, opts: { v0?: number; v1?: (az: number) => number; w?: number } = {}): void {
  const v0 = opts.v0 ?? 0;
  const ids: number[][] = [];
  let top = -1;
  if (v0 === 0) top = b.vert(c[0], c[1] + r[1], c[2], 0, 1, 0, slotAt(0, 1, 0), part, opts.w ?? 1);
  for (let k = 1; k <= rows; k++) {
    const row: number[] = [];
    for (let s = 0; s < segs; s++) {
      const az = (s / segs) * Math.PI * 2;
      const v1 = opts.v1 ? opts.v1(az) : 1;
      const v = v0 + (v1 - v0) * (k / rows);
      const th = v * Math.PI;
      // Azimuth 0 points to -z (the face), increasing toward +x.
      const nx = Math.sin(th) * Math.sin(az), ny = Math.cos(th), nz = -Math.sin(th) * Math.cos(az);
      const x = c[0] + nx * r[0], y = c[1] + ny * r[1], z = c[2] + nz * r[2];
      row.push(b.vert(x, y, z, nx / r[0], ny / r[1], nz / r[2], slotAt(nx, ny, nz), part, opts.w ?? 1));
    }
    ids.push(row);
  }
  if (top >= 0) for (let s = 0; s < segs; s++) b.tri(top, ids[0][(s + 1) % segs], ids[0][s]);
  for (let k = 0; k + 1 < ids.length; k++) {
    for (let s = 0; s < segs; s++) {
      const s2 = (s + 1) % segs;
      b.quad(ids[k][s], ids[k][s2], ids[k + 1][s2], ids[k + 1][s]);
    }
  }
  if (!opts.v1 && v0 === 0 && rows > 0) {
    // Closed: bottom pole.
    const last = ids[ids.length - 1];
    const bot = b.vert(c[0], c[1] - r[1], c[2], 0, -1, 0, slotAt(0, -1, 0), part, opts.w ?? 1);
    for (let s = 0; s < segs; s++) b.tri(bot, last[s], last[(s + 1) % segs]);
  }
}

/** Axis-aligned box with flat faces; slotBottom for the underside. */
function box(b: Builder, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, slot: number, part: number,
  opts: { slotBottom?: number; skipBottom?: boolean; skipTop?: boolean; topFrontDrop?: number; w?: number } = {}): void {
  const w = opts.w ?? 1;
  const drop = opts.topFrontDrop ?? 0;
  const P = (x: number, y: number, z: number) => [x, y - (y === y1 && z === z0 ? drop : 0), z] as const;
  const face = (pts: (readonly [number, number, number])[], n: [number, number, number], s: number) => {
    const i = pts.map((p) => b.vert(p[0], p[1], p[2], n[0], n[1], n[2], s, part, w));
    b.quad(i[3], i[2], i[1], i[0]);
  };
  face([P(x0, y1, z1), P(x1, y1, z1), P(x1, y0, z1), P(x0, y0, z1)], [0, 0, 1], slot); // back (+z)
  face([P(x1, y1, z0), P(x0, y1, z0), P(x0, y0, z0), P(x1, y0, z0)], [0, drop > 0 ? 0.3 : 0, -1], slot); // front (-z)
  face([P(x0, y1, z0), P(x0, y1, z1), P(x0, y0, z1), P(x0, y0, z0)], [-1, 0, 0], slot);
  face([P(x1, y1, z1), P(x1, y1, z0), P(x1, y0, z0), P(x1, y0, z1)], [1, 0, 0], slot);
  if (!opts.skipTop) face([P(x0, y1, z0), P(x1, y1, z0), P(x1, y1, z1), P(x0, y1, z1)], [0, 1, drop > 0 ? -0.25 : 0], slot);
  if (!opts.skipBottom) face([P(x0, y0, z1), P(x1, y0, z1), P(x1, y0, z0), P(x0, y0, z0)], [0, -1, 0], opts.slotBottom ?? slot);
}


// ---------------------------------------------------------------------------------------------------------
// Near and mid bodies: the player's shapes at crowd resolution.

const [HX, HY, HZ] = DIM.headC;
const [RX, RY, RZ] = DIM.headR;
export const HEAD_CENTER: readonly [number, number, number] = [HX, HY, HZ];

type Rig = readonly [number, number];
const HEAD: Rig = [PART.head, 1];

/** Detail settings per level. */
interface Q {
  mid: boolean;
  head: [number, number];
  shell: [number, number];
  torso: number;
  limb: number;
  hand: [number, number];
  shoe: [number, number];
  pack: [number, number];
  small: [number, number];
}
const NEAR_Q: Q = { mid: false, head: [9, 7], shell: [11, 8], torso: 8, limb: 6, hand: [5, 4], shoe: [8, 5], pack: [6, 5], small: [5, 3] };
const MID_Q: Q = { mid: true, head: [7, 5], shell: [8, 6], torso: 6, limb: 4, hand: [4, 2], shoe: [4, 3], pack: [5, 4], small: [4, 3] };

/** Point on the head ellipsoid in direction (x, y) of the face (front, -z), pushed out by `out`. */
function onFace(x: number, y: number, out = 0): { p: THREE.Vector3; n: THREE.Vector3 } {
  const u = x / RX, v = y / RY;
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

/** Eye and brow centres on the face (left, right), for per-person face shapes in the shader. */
export const EYE_CENTERS = [-1, 1].map((s) => onFace(s * EYE_X, EYE_Y, -0.003).p.toArray() as [number, number, number]);
export const BROW_CENTERS = [-1, 1].map((s) => onFace(s * (EYE_X + 0.003), EYE_Y + 0.05, 0.004).p.toArray() as [number, number, number]);

function lumps(d: THREE.Vector3, f: number): number {
  return Math.sin(f * d.x + 1.3) * Math.sin(f * d.y + 0.7) * Math.sin(f * d.z + 2.1);
}

function flat(g: THREE.BufferGeometry): THREE.BufferGeometry {
  g.deleteAttribute('uv');
  g.computeVertexNormals();
  return g;
}

/** Ring list → tube; rings flagged `far` are dropped at mid detail. */
type R = PRing & { mid?: false };
function tubeOf(b: Builder, q: Q, rings: R[], segs: number, rig: (p: THREE.Vector3) => Rig, power = 2): void {
  const rs = q.mid ? rings.filter((r) => r.mid !== false) : rings;
  const t = ringTube(rs, segs, power);
  b.add(t.geo, t.slots, rig);
}

function torsoRig(p: THREE.Vector3): Rig {
  return p.y < 0.93 ? [PART.pelvis, 1] : [PART.torso, ramp(p.y, 0.93, 1.16)];
}

function headAndFace(b: Builder, q: Q): void {
  const S = SLOT;
  b.v = VAR.always;
  b.add(blob([HX, HY, HZ], [RX, RY, RZ], {
    seg: q.head,
    shape: (p) => {
      if (p.y < 0) p.x *= 1 - 0.1 * p.y * p.y;
      if (p.y < -0.2 && p.z < 0) p.z *= 1 - 0.08 * -p.y;
    },
  }), S.skin, HEAD);
  // Neck: the lower half turns with the chest, the upper with the head.
  const neck: R[] = [
    { y: 1.32, rx: 0, rz: 0, slot: S.skin },
    { y: 1.33, rx: 0.052, rz: 0.05, slot: S.skin },
    { y: 1.4, rx: 0.05, rz: 0.049, slot: S.skin, mid: false },
    { y: 1.465, rx: 0.052, rz: 0.052, cz: 0.012, slot: S.skin },
    { y: 1.49, rx: 0, rz: 0, cz: 0.01, slot: S.skin },
  ];
  tubeOf(b, q, neck, q.mid ? 5 : 6, (p) => (p.y < 1.41 ? [PART.torso, 1] : HEAD));
  // Eyes: tall dark ovals (with a highlight up close), brows, ears, nose, blush and a small smile.
  for (const s of [-1, 1]) {
    const e = onFace(s * EYE_X, EYE_Y, -0.003);
    b.add(blob(e.p.toArray(), [0.021, 0.03, 0.0065], { seg: q.mid ? [4, 2] : [5, 3], rot: faceQuat(e.n) }), S.eye, HEAD);
    if (q.mid) continue;
    const h = onFace(s * EYE_X + s * 0.008, EYE_Y + 0.013, 0.0025);
    b.add(blob(h.p.toArray(), [0.0075, 0.0085, 0.004], { seg: [4, 2], rot: faceQuat(h.n) }), S.eyeHi, HEAD);
    const br = onFace(s * (EYE_X + 0.003), EYE_Y + 0.05, 0.004);
    b.add(blob(br.p.toArray(), [0.024, 0.006, 0.006], { seg: [4, 3], power: 0.9, rot: faceQuat(br.n, -s * 0.1) }), S.brow, HEAD);
    const ch = onFace(s * 0.079, -0.048, 0.0);
    b.add(blob(ch.p.toArray(), [0.017, 0.011, 0.004], { seg: [4, 2], rot: faceQuat(ch.n) }), S.blush, HEAD);
    b.add(blob([HX + s * (RX - 0.004), HY - 0.012, HZ + 0.012], [0.018, 0.032, 0.024], { seg: [4, 3] }), S.skin, HEAD);
  }
  if (q.mid) return;
  // Glasses for some (thin dark frames round each eye and a bridge), close up only.
  b.v = VAR.glasses;
  for (const s of [-1, 1]) {
    const g = onFace(s * EYE_X, EYE_Y + 0.002, 0.014);
    const ring = new THREE.TorusGeometry(0.034, 0.0045, 3, 8);
    ring.scale(1.08, 0.9, 1);
    ring.applyQuaternion(faceQuat(g.n));
    ring.translate(g.p.x, g.p.y, g.p.z);
    b.add(flat(ring), SLOT.phone, HEAD);
  }
  const br = onFace(0, EYE_Y + 0.012, 0.02);
  b.add(blob(br.p.toArray(), [0.016, 0.004, 0.004], { seg: [4, 2] }), SLOT.phone, HEAD);
  b.v = VAR.always;
  const nose = onFace(0, -0.03, 0.004);
  b.add(blob(nose.p.toArray(), [0.016, 0.018, 0.013], { seg: [4, 3], rot: faceQuat(nose.n) }), S.skin, HEAD);
  const m = onFace(0, -0.074, 0.002);
  const smile = new THREE.TorusGeometry(0.019, 0.0042, 2, 6, Math.PI * 0.62);
  smile.rotateZ(Math.PI + Math.PI * 0.19);
  smile.translate(0, 0.012, 0);
  smile.applyQuaternion(faceQuat(m.n));
  smile.translate(m.p.x, m.p.y, m.p.z);
  b.add(flat(smile), S.mouth, HEAD);
}

function hair(b: Builder, q: Q): void {
  const S = SLOT;
  // One shell at head size; the shader sets hairline, volume and curls per style.
  b.v = VAR.hairShell;
  b.add(blob([HX, HY, HZ], [RX, RY, RZ], { seg: q.shell }), S.hair, HEAD);
  if (!q.mid) {
    b.v = VAR.tuft;
    b.add(blob([HX + 0.02, HY + RY * 1.07, HZ + 0.055], [0.026, 0.05, 0.02], { seg: [5, 4], rot: new THREE.Euler(-0.75, 0, -0.35) }), S.hair, HEAD);
    b.add(blob([HX - 0.012, HY + RY * 1.05, HZ + 0.07], [0.02, 0.04, 0.017], { seg: [5, 3], rot: new THREE.Euler(-1.0, 0, 0.4) }), S.hair, HEAD);
  }
  // Long: a curtain down the back and a lock in front of each ear.
  b.v = VAR.longHair;
  b.add(blob([0, HY - 0.085, HZ + 0.065], [0.134, 0.165, 0.075], {
    seg: q.mid ? [6, 4] : [8, 6],
    power: 0.9,
    shape: (p) => {
      if (p.y < 0) p.x *= 1 - 0.18 * -p.y;
      p.z += 0.25 * p.y * p.y;
    },
  }), S.hair, HEAD);
  for (const s of [-1, 1]) {
    b.add(blob([s * (RX - 0.006), HY - 0.045, HZ - 0.03], [0.03, 0.105, 0.047], { seg: q.small, rot: new THREE.Euler(0.1, 0, s * 0.05) }), S.hair, HEAD);
  }
  // Bun on top at the back, with a tie in the top's colour.
  b.v = VAR.bun;
  b.add(blob([0, HY + 0.135, HZ + 0.075], [0.064, 0.06, 0.06], { seg: q.mid ? [5, 4] : [7, 5], shape: (p) => { p.multiplyScalar(1 + 0.04 * lumps(p, 7)); } }), S.hair, HEAD);
  if (!q.mid) {
    const tie = new THREE.TorusGeometry(0.045, 0.011, 3, 8);
    tie.rotateX(Math.PI / 2 - 0.6);
    tie.translate(0, HY + 0.095, HZ + 0.06);
    b.add(flat(tie), S.hairTie, HEAD);
  }
  // Ponytail: a tie at the back of the head and a tapering tail.
  b.v = VAR.pony;
  const tail = [
    new THREE.Vector3(0, HY + 0.035, HZ + RZ * 0.92),
    new THREE.Vector3(0, HY + 0.0, HZ + RZ * 1.2),
    new THREE.Vector3(0, HY - 0.1, HZ + RZ * 1.3),
    new THREE.Vector3(0, HY - 0.2, HZ + RZ * 1.22),
    new THREE.Vector3(0, HY - 0.28, HZ + RZ * 1.1),
  ];
  b.add(pathTube(tail, [0.03, 0.042, 0.04, 0.03, 0.008], [0.03, 0.04, 0.036, 0.026, 0.008], q.mid ? 4 : 6, { caps: true }), S.hair, HEAD);
  if (!q.mid) {
    const tie = new THREE.TorusGeometry(0.03, 0.009, 3, 7);
    tie.rotateX(0.35);
    tie.translate(0, HY + 0.02, HZ + RZ * 1.1);
    b.add(flat(tie), S.hairTie, HEAD);
  }
}

function hats(b: Builder, q: Q): void {
  const S = SLOT;
  const tilt = new THREE.Euler(0.22, 0, 0);
  const lift = 0.035;
  b.v = VAR.cap;
  b.add(blob([HX, HY + lift, HZ + 0.01], [RX * 1.12, RY * 1.1, RZ * 1.12], { seg: q.mid ? [6, 4] : [12, 5], theta: Math.PI * 0.5, rot: tilt }), S.hat, HEAD);
  b.add(blob([HX, HY + lift + 0.028, HZ - 0.15], [0.1, 0.011, 0.08], {
    seg: q.mid ? [6, 3] : [8, 4],
    power: 0.9,
    shape: (p) => { p.y -= 0.9 * Math.max(0, -p.z) * Math.max(0, -p.z) - 0.4 * p.x * p.x; },
    rot: new THREE.Euler(0.05, 0, 0),
  }), S.hatAccent, HEAD);
  if (!q.mid) b.add(blob([HX, HY + lift + RY * 1.1, HZ + 0.03], [0.014, 0.008, 0.014], { seg: [4, 3] }), S.hatAccent, HEAD);
  b.v = VAR.beanie;
  b.add(blob([HX, HY + lift, HZ + 0.012], [RX * 1.12, RY * 1.18, RZ * 1.12], {
    seg: q.mid ? [6, 4] : [12, 6],
    theta: Math.PI * 0.53,
    rot: tilt,
    shape: (p) => { p.multiplyScalar(1 + 0.012 * Math.sin(Math.atan2(p.x, p.z) * 14) * (p.y < 0.6 ? 1 : 0)); },
  }), S.hat, HEAD);
  const cuff = ringTube([
    { y: -0.03, rx: RX * 1.12, rz: RZ * 1.13, slot: S.hatAccent },
    { y: -0.026, rx: RX * 1.17, rz: RZ * 1.18, slot: S.hatAccent },
    { y: 0.026, rx: RX * 1.17, rz: RZ * 1.18, slot: S.hatAccent },
    { y: 0.03, rx: RX * 1.11, rz: RZ * 1.12, slot: S.hatAccent },
  ], q.mid ? 6 : 12);
  cuff.geo.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(tilt));
  cuff.geo.translate(HX, HY + lift + 0.012, HZ + 0.012);
  b.add(cuff.geo, S.hatAccent, HEAD);
}

function torso(b: Builder, q: Q): void {
  const S = SLOT, P = S.bottoms, T = S.top;
  b.v = VAR.always;
  // One shirt shape; the shader puffs it out for hoodies and jackets and recolours hem and collar.
  const rings: R[] = [
    { y: 0.775, rx: 0, rz: 0, slot: P },
    { y: 0.835, rx: 0.14, rz: 0.1, cz: 0.006, slot: P },
    { y: 0.88, rx: 0.152, rz: 0.106, cz: 0.008, slot: P },
    { y: 0.92, rx: 0.161, rz: 0.114, cz: 0.004, slot: S.hem },
    { y: 0.957, rx: 0.157, rz: 0.111, cz: 0.002, slot: S.hem, mid: false },
    { y: 0.961, rx: 0.159, rz: 0.113, cz: 0.002, slot: T, mid: false },
    { y: 1.06, rx: 0.144, rz: 0.1, slot: T },
    { y: 1.16, rx: 0.152, rz: 0.104, cz: -0.004, slot: T, mid: false },
    { y: 1.24, rx: 0.16, rz: 0.108, cz: -0.007, slot: T },
    { y: 1.342, rx: 0.16, rz: 0.097, slot: T },
    { y: 1.374, rx: 0.106, rz: 0.075, slot: T },
    { y: 1.382, rx: 0.064, rz: 0.056, slot: S.collar, mid: false },
    { y: 1.39, rx: 0.054, rz: 0.049, slot: S.collar },
    { y: 1.37, rx: 0, rz: 0, slot: S.skin },
  ];
  tubeOf(b, q, rings, q.torso, torsoRig, 2.5);

  // Hoodie: hood bunched round the back of the neck, front pocket, drawstrings (built 12 mm out, as the
  // shader puffs the hoodie).
  const bag = 0.012;
  b.v = VAR.hood;
  b.add(blob([0, 1.37, 0.07 + bag * 0.5], [0.118 + bag, 0.075, 0.068], {
    seg: q.mid ? [6, 4] : [7, 4],
    shape: (p) => {
      if (p.z < 0) p.z *= 0.35;
      p.y += 0.25 * p.z * p.z;
    },
  }), T, [PART.torso, 1]);
  if (!q.mid) b.add(blob([0, 1.405, 0.05], [0.07, 0.028, 0.034], { seg: [4, 3] }), S.topAccent, [PART.torso, 1]);
  b.add(blob([0, 1.01, -0.106 - bag], [0.085, 0.052, 0.013], { seg: [5, 3], power: 0.6 }), S.topAccent, torsoRig);
  if (!q.mid) {
    for (const s of [-1, 1]) {
      b.add(pathTube([new THREE.Vector3(s * 0.03, 1.375, -0.085), new THREE.Vector3(s * 0.036, 1.31, -0.114 - bag * 0.5), new THREE.Vector3(s * 0.038, 1.255, -0.12 - bag * 0.5)], 0.006, 0.006, 3, { caps: true }), S.string, [PART.torso, 1]);
    }
  }
  // Jacket: stand-up collar, an open V showing the shirt beneath, a zip down the front.
  const jb = 0.014;
  b.v = VAR.jacket;
  const collar = ringTube([
    { y: 1.372, rx: 0.08, rz: 0.07, slot: S.topAccent },
    { y: 1.388, rx: 0.074, rz: 0.066, slot: S.topAccent },
    { y: 1.428, rx: 0.068, rz: 0.06, slot: S.topAccent },
    { y: 1.432, rx: 0.058, rz: 0.052, slot: S.topAccent },
    { y: 1.405, rx: 0, rz: 0, slot: S.topAccent },
  ], q.mid ? 7 : 10);
  b.add(collar.geo, collar.slots, [PART.torso, 1]);
  b.add(blob([0, 1.31, -0.104 - jb + 0.004], [0.05, 0.072, 0.011], {
    seg: q.mid ? [4, 3] : [6, 4],
    power: 0.75,
    shape: (p) => { p.x *= 0.12 + 0.88 * ramp(p.y, -1, 1); },
  }), S.topInner, torsoRig);
  if (!q.mid) {
    b.add(pathTube([new THREE.Vector3(0, 0.93, -0.12 - jb), new THREE.Vector3(0, 1.08, -0.118 - jb), new THREE.Vector3(0, 1.22, -0.122 - jb)], 0.006, 0.004, 3, { caps: true, up: new THREE.Vector3(1, 0, 0) }), S.zip, torsoRig);
  }
}

function arms(b: Builder, q: Q): void {
  const S = SLOT;
  b.v = VAR.always;
  for (const s of [-1, 1] as const) {
    const x = s * DIM.armX;
    const ua = s < 0 ? PART.upperArmL : PART.upperArmR, fa = s < 0 ? PART.forearmL : PART.forearmR;
    // One sleeve: the shader shrinks the sleeve to a bare arm (skin) for tees.
    const rings: R[] = [
      { y: 0.85, rx: 0, rz: 0, slot: S.skin },
      { y: 0.86, rx: 0.029, rz: 0.028, slot: S.skin, mid: false },
      { y: 0.864, rx: 0.043, rz: 0.042, slot: S.sleeveCuff },
      { y: 0.906, rx: 0.047, rz: 0.046, slot: S.sleeve },
      { y: 1.1, rx: 0.05, rz: 0.049, slot: S.sleeve },
      { y: 1.218, rx: 0.053, rz: 0.051, slot: S.sleeve },
      { y: 1.222, rx: 0.056, rz: 0.055, slot: S.top },
      { y: 1.29, rx: 0.057, rz: 0.055, slot: S.top },
      { y: 1.322, rx: 0.049, rz: 0.048, slot: S.top, mid: false },
      { y: 1.343, rx: 0, rz: 0, slot: S.top },
    ];
    for (const r of rings) r.cx = x;
    tubeOf(b, q, rings, q.limb, (p) => {
      const t = ramp(p.y, 1.145, 1.05);
      return t > 0 ? [fa, t] : [ua, 1];
    });
    // Hand with a thumb.
    b.add(blob([x - s * 0.002, 0.806, -0.004], [0.028, 0.058, 0.046], { seg: q.hand, power: 0.85 }), S.skin, [fa, 1]);
    if (!q.mid) {
      b.add(blob([x - s * 0.013, 0.832, -0.043], [0.017, 0.031, 0.017], { seg: [4, 2], rot: new THREE.Euler(0.35, 0, -s * 0.25) }), S.skin, [fa, 1]);
    }
  }
}

function legs(b: Builder, q: Q): void {
  const S = SLOT;
  b.v = VAR.always;
  for (const s of [-1, 1] as const) {
    const x = s * DIM.hipX;
    const th = s < 0 ? PART.thighL : PART.thighR, sh = s < 0 ? PART.shinL : PART.shinR, ft = s < 0 ? PART.footL : PART.footR;
    // One trouser leg: the shader slims the lower leg to a bare one (with a sock) for shorts and gathers
    // the cuff for joggers.
    const r = (y: number, rad: number, slot: number, mid?: false): R => ({ y, rx: rad, rz: rad * 1.03, slot, cx: x, mid });
    const rings: R[] = [
      r(0.1, 0, S.sock), r(0.104, 0.062, S.cuff), r(0.16, 0.06, S.cuff, false),
      r(0.175, 0.062, S.legLower), r(0.4, 0.067, S.legLower),
      r(0.545, 0.077, S.legLower), r(0.552, 0.08, S.bottoms), r(0.7, 0.086, S.bottoms),
      r(0.83, 0.082, S.bottoms, false), r(0.88, 0, S.bottoms),
    ];
    tubeOf(b, q, rings, q.limb, (p) => {
      const t = ramp(p.y, 0.52, 0.4);
      return t > 0 ? [sh, t] : [th, 1];
    });
    // Trainer: rounded upper with a low toe box, a sole, laces.
    b.add(blob([x, 0.06, -0.035], [0.058, 0.055, 0.135], {
      seg: q.shoe,
      power: 0.8,
      shape: (p) => {
        const toe = ramp(-p.z, 0.15, 0.95);
        if (p.y > -0.4) p.y = -0.4 + (p.y + 0.4) * (1 - 0.42 * toe);
        if (p.y < -0.55) p.y = -0.55;
      },
    }), S.shoes, [ft, 1]);
    if (!q.mid) {
      b.add(blob([x, 0.017, -0.035], [0.063, 0.018, 0.142], { seg: [8, 2], power: 0.6 }), S.sole, [ft, 1]);
      b.add(blob([x, 0.106, -0.082], [0.03, 0.01, 0.048], { seg: [6, 2], rot: new THREE.Euler(-0.35, 0, 0) }), S.lace, [ft, 1]);
    }
  }
}

function bags(b: Builder, q: Q): void {
  const S = SLOT;
  const PK: Rig = [PART.pack, 1];
  // Soft backpack: rounded body, front pocket, top flap, grab handle, padded straps over the shoulders.
  b.v = VAR.backpack;
  b.add(blob([0, 1.15, 0.185], [0.128, 0.155, 0.072], { seg: q.pack, power: 0.68 }), S.pack, PK);
  b.add(blob([0, 1.065, 0.25], [0.094, 0.068, 0.028], { seg: [5, 3], power: 0.65 }), S.packAccent, PK);
  if (!q.mid) {
    b.add(blob([0, 1.28, 0.194], [0.116, 0.04, 0.066], { seg: [5, 3], power: 0.7 }), S.packAccent, PK);
    const handle = new THREE.TorusGeometry(0.028, 0.007, 3, 6, Math.PI);
    handle.translate(0, 1.318, 0.168);
    b.add(flat(handle), S.packAccent, PK);
  }
  for (const s of [-1, 1]) {
    const pts = [
      new THREE.Vector3(s * 0.078, 1.27, 0.12),
      new THREE.Vector3(s * 0.092, 1.36, 0.078),
      new THREE.Vector3(s * 0.097, 1.392, 0.0),
      new THREE.Vector3(s * 0.102, 1.36, -0.088),
      new THREE.Vector3(s * 0.112, 1.27, -0.13),
      new THREE.Vector3(s * 0.122, 1.16, -0.128),
      new THREE.Vector3(s * 0.136, 1.07, -0.104),
    ];
    b.add(pathTube(q.mid ? [pts[0], pts[2], pts[4], pts[6]] : [pts[0], pts[1], pts[2], pts[3], pts[4], pts[6]], 0.008, 0.022, 3, { up: new THREE.Vector3(0, 1, 0) }), S.packAccent, PK);
  }
  // Canvas tote on the right shoulder, hanging behind the hip.
  b.v = VAR.tote;
  const tq = new THREE.Euler(0, -0.55, 0.06);
  b.add(blob([0.17, 0.87, 0.15], [0.03, 0.15, 0.135], {
    seg: q.mid ? [5, 3] : [6, 4],
    power: 0.45,
    rot: tq,
    shape: (p) => { p.x *= 0.7 + 0.3 * (1 - p.y) * 0.5; p.z *= 0.92 + 0.08 * p.y; },
  }), S.pack, PK);
  const strap = [
    new THREE.Vector3(0.095, 1.36, -0.075),
    new THREE.Vector3(0.11, 1.405, 0.0),
    new THREE.Vector3(0.13, 1.33, 0.1),
    new THREE.Vector3(0.155, 1.12, 0.14),
    new THREE.Vector3(0.165, 1.0, 0.135),
  ];
  b.add(pathTube(q.mid ? [strap[0], strap[1], strap[2], strap[4]] : strap, 0.006, 0.016, 3, { up: new THREE.Vector3(1, 0, 0) }), S.packAccent, PK);
  const strap2 = [new THREE.Vector3(0.2, 1.0, 0.19), new THREE.Vector3(0.17, 1.2, 0.17), new THREE.Vector3(0.14, 1.33, 0.11)];
  if (!q.mid) b.add(pathTube(strap2, 0.006, 0.016, 3, { up: new THREE.Vector3(1, 0, 0) }), S.packAccent, PK);
}

/** Puts a prop modelled upright in the world into the hanging arm's bind pose (arm turned `angle` forward). */
function intoArm(g: THREE.BufferGeometry, angle: number, at: THREE.Vector3): THREE.BufferGeometry {
  g.applyMatrix4(new THREE.Matrix4().makeRotationX(-angle));
  g.translate(at.x, at.y, at.z);
  return g;
}

function props(b: Builder, q: Q): void {
  const S = SLOT;
  // Phone in the right hand, screen up toward the face (anim.ts holds the arm at PHONE_ARM).
  b.v = VAR.phone;
  const L = new THREE.Vector3(0, 0.55, -0.83).normalize(), N = new THREE.Vector3(0, 0.83, 0.55).normalize();
  const basis = new THREE.Matrix4().makeBasis(new THREE.Vector3(1, 0, 0), L, N);
  const hand = new THREE.Vector3(DIM.armX - 0.022, 0.8, -0.004);
  const lift = N.clone().multiplyScalar(0.034).applyMatrix4(new THREE.Matrix4().makeRotationX(-PHONE_ARM));
  const at = hand.clone().add(lift);
  const body = new THREE.BoxGeometry(0.066, 0.138, 0.009);
  body.deleteAttribute('uv');
  body.applyMatrix4(basis);
  b.add(intoArm(body, PHONE_ARM, at), S.phone, [PART.forearmR, 1]);
  if (!q.mid) {
    const screen = new THREE.PlaneGeometry(0.056, 0.12);
    screen.deleteAttribute('uv');
    screen.translate(0, 0, 0.0052);
    screen.applyMatrix4(basis);
    b.add(intoArm(screen, PHONE_ARM, at), S.screen, [PART.forearmR, 1]);
  }
  // Takeaway coffee in the left hand, held upright (the arm at CUP_ARM).
  b.v = VAR.cup;
  const cup = ringTube([
    { y: -0.07, rx: 0, rz: 0, slot: S.cup },
    { y: -0.069, rx: 0.031, rz: 0.031, slot: S.cup },
    { y: 0.05, rx: 0.039, rz: 0.039, slot: S.cup },
    { y: 0.053, rx: 0.042, rz: 0.042, slot: S.lid },
    { y: 0.066, rx: 0.041, rz: 0.041, slot: S.lid },
    { y: 0.072, rx: 0.028, rz: 0.028, slot: S.lid },
    { y: 0.074, rx: 0, rz: 0, slot: S.lid },
  ], q.mid ? 5 : 8);
  const ch = new THREE.Vector3(-DIM.armX + 0.004, 0.79, -0.012);
  b.add(intoArm(cup.geo, CUP_ARM, ch.add(new THREE.Vector3(0, 0.02, -0.012).applyMatrix4(new THREE.Matrix4().makeRotationX(-CUP_ARM)))), cup.slots, [PART.forearmL, 1]);
}

function buildDetailed(q: Q): Builder {
  const b = new Builder();
  legs(b, q);
  torso(b, q);
  arms(b, q);
  headAndFace(b, q);
  hair(b, q);
  hats(b, q);
  bags(b, q);
  props(b, q);
  return b;
}

// ---------------------------------------------------------------------------------------------------------
// Far body: tubes and an ellipsoid head.

function buildFar(): Builder {
  const b = new Builder();
  const S = SLOT;
  for (const s of [-1, 1] as const) {
    const x = s * (DIM.hipX + 0.004);
    const thigh = s < 0 ? PART.thighL : PART.thighR, shin = s < 0 ? PART.shinL : PART.shinR;
    const kneeY = DIM.hipJointY - DIM.thigh;
    tube(b, [
      { y: 0.86, rx: 0.085, rz: 0.088, slot: S.bottoms },
      { y: kneeY, rx: 0.063, rz: 0.066, slot: S.legLower },
    ], 4, thigh, x, 0, false, false, Math.PI / 4);
    tube(b, [
      { y: kneeY + 0.02, rx: 0.063, rz: 0.066, slot: S.legLower, w: 0.5 },
      { y: 0.0, rx: 0.055, rz: 0.11, slot: S.shoes, cz: -0.045 },
    ], 4, shin, x, 0, false, true, Math.PI / 4);
  }
  tube(b, [
    { y: 1.43, rx: 0.05, rz: 0.04, slot: S.top, w: 1, part: PART.torso },
    { y: 1.34, rx: 0.155, rz: 0.1, slot: S.top, w: 1, part: PART.torso },
    { y: 0.97, rx: 0.148, rz: 0.106, slot: S.top, w: 0.2, part: PART.torso },
    { y: 0.8, rx: 0.13, rz: 0.095, slot: S.bottoms, part: PART.pelvis },
  ], 5, PART.torso, 0, 0.004, false, false, Math.PI / 2);
  for (const s of [-1, 1] as const) {
    const x = s * DIM.armX;
    const ua = s < 0 ? PART.upperArmL : PART.upperArmR, fa = s < 0 ? PART.forearmL : PART.forearmR;
    const shY = DIM.armY, elY = shY - DIM.upperArm, wrY = elY - DIM.forearm;
    tube(b, [
      { y: shY + 0.03, rx: 0.05, rz: 0.05, slot: S.top },
      { y: elY, rx: 0.044, rz: 0.046, slot: S.sleeve },
    ], 4, ua, x, 0, false, false, Math.PI / 4);
    tube(b, [
      { y: elY + 0.02, rx: 0.042, rz: 0.044, slot: S.sleeve, w: 0.5 },
      { y: wrY - 0.07, rx: 0.03, rz: 0.035, slot: S.skin },
    ], 4, fa, x, 0, false, false, Math.PI / 4);
  }
  ellipsoid(b, [HX, HY, HZ], [RX * 1.04, RY * 1.04, RZ * 1.04], 5, 3, PART.head,
    (_x, y, z) => (y > 0.25 || (z > 0.3 && y > -0.35) ? S.hair : S.skin));
  b.v = VAR.backpack;
  box(b, -0.12, 1.03, 0.1, 0.12, 1.35, 0.25, S.pack, PART.pack, { skipBottom: true });
  return b;
}

/** Crowd body geometry for a level of detail, in body space (feet at y = 0, facing -z). */
export function buildCrowdGeometry(lod: Lod): THREE.BufferGeometry {
  const b = lod === 'far' ? buildFar() : buildDetailed(lod === 'near' ? NEAR_Q : MID_Q);
  const g = b.build();
  g.name = `crowd-${lod}`;
  return g;
}

/** Triangles drawn for one style (pieces of other styles collapse), for budgets and tests. */
export function visibleTriangles(g: THREE.BufferGeometry, shown: (variant: number) => boolean): number {
  const rig = g.getAttribute('aRig');
  const idx = g.index!;
  let n = 0;
  for (let i = 0; i < idx.count; i += 3) {
    const v = Math.floor(rig.getX(idx.getX(i)) / 32);
    if (shown(v)) n++;
  }
  return n;
}

// ---------------------------------------------------------------------------------------------------------
// Bicycle

class BikeBuilder {
  pos: number[] = []; nor: number[] = []; part: number[] = []; tone: number[] = []; idx: number[] = [];
  vert(x: number, y: number, z: number, n: [number, number, number], part: number, tone: number): number {
    const l = Math.hypot(n[0], n[1], n[2]) || 1;
    this.pos.push(x, y, z); this.nor.push(n[0] / l, n[1] / l, n[2] / l); this.part.push(part); this.tone.push(tone);
    return this.pos.length / 3 - 1;
  }
  /** Thin prism along a-b with `sides` faces (no caps). tone: 0 frame colour, 1 black, 2 metal, 3 tyre. */
  rod(a: [number, number, number], c: [number, number, number], r: number, sides: number, part: number, tone: number): void {
    const d = new THREE.Vector3(c[0] - a[0], c[1] - a[1], c[2] - a[2]).normalize();
    const u = Math.abs(d.x) < 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
    const p1 = new THREE.Vector3().crossVectors(d, u).normalize(), p2 = new THREE.Vector3().crossVectors(d, p1).normalize();
    const ia: number[] = [], ic: number[] = [];
    for (let s = 0; s < sides; s++) {
      const ang = (s / sides) * Math.PI * 2;
      const n = p1.clone().multiplyScalar(Math.cos(ang)).addScaledVector(p2, Math.sin(ang));
      ia.push(this.vert(a[0] + n.x * r, a[1] + n.y * r, a[2] + n.z * r, [n.x, n.y, n.z], part, tone));
      ic.push(this.vert(c[0] + n.x * r, c[1] + n.y * r, c[2] + n.z * r, [n.x, n.y, n.z], part, tone));
    }
    for (let s = 0; s < sides; s++) {
      const s2 = (s + 1) % sides;
      this.idx.push(ia[s], ic[s2], ic[s], ia[s], ia[s2], ic[s2]);
    }
  }
  /** Wheel: tyre as a short flat-sided ring around the x axis. */
  wheel(z: number, segs: number, part: number, sides: boolean): void {
    const R = BIKE.wheelR, y = BIKE.wheelR, t = 0.028, w = 0.022;
    const outer: number[][] = [];
    const rows = sides ? [[R, -w, 3], [R, w, 3], [R - t, w, 1], [R - t, -w, 1]] : [[R, 0, 3], [R - t * 1.4, 0, 1]];
    for (const [rr, xo] of rows) {
      const row: number[] = [];
      for (let s = 0; s < segs; s++) {
        const a = (s / segs) * Math.PI * 2;
        const cy = Math.cos(a), sz = Math.sin(a);
        const n: [number, number, number] = sides ? [xo > 0 && rr < R ? 1 : xo < 0 && rr < R ? -1 : 0, cy, sz] : [1, 0, 0];
        row.push(this.vert(xo, y + cy * rr, z + sz * rr, n, part, 3));
      }
      outer.push(row);
    }
    const strip = (r0: number[], r1: number[]) => {
      for (let s = 0; s < segs; s++) {
        const s2 = (s + 1) % segs;
        this.idx.push(r0[s], r0[s2], r1[s2], r0[s], r1[s2], r1[s]);
      }
    };
    if (sides) {
      strip(outer[0], outer[1]); // tread
      strip(outer[1], outer[2]); // right side
      strip(outer[3], outer[0]); // left side
    } else {
      strip(outer[0], outer[1]);
      strip(outer[1], outer[0]);
    }
  }
  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('aPart', new THREE.Float32BufferAttribute(this.part, 1));
    g.setAttribute('aTone', new THREE.Float32BufferAttribute(this.tone, 1));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  }
}

/** Bicycle in body space (wheels on y = 0, facing -z), parts tagged for the shader. */
export function buildBikeGeometry(lod: Lod): THREE.BufferGeometry {
  const b = new BikeBuilder();
  const F = BIKE_PART;
  const ax = BIKE.wheelR;
  const bb: [number, number, number] = [0, BIKE.bbY, BIKE.bbZ];
  const rear: [number, number, number] = [0, ax, BIKE.rearZ], front: [number, number, number] = [0, ax, BIKE.frontZ];
  const seatTop: [number, number, number] = [0, BIKE.saddleY - 0.07, BIKE.saddleZ - 0.02];
  const head: [number, number, number] = [0, 0.78, BIKE.frontZ + 0.12];
  if (lod === 'near') {
    b.wheel(BIKE.frontZ, 10, F.frontWheel, true);
    b.wheel(BIKE.rearZ, 10, F.rearWheel, true);
    // Two spokes per wheel so turning wheels read.
    for (const [z, part] of [[BIKE.frontZ, F.frontWheel], [BIKE.rearZ, F.rearWheel]] as const) {
      b.rod([0, ax + BIKE.wheelR - 0.03, z], [0, ax - BIKE.wheelR + 0.03, z], 0.006, 3, part, 2);
    }
    const r = 0.017;
    b.rod(bb, seatTop, r, 4, F.frame, 0); // seat tube
    b.rod(bb, head, r * 1.15, 4, F.frame, 0); // down tube
    b.rod(seatTop, [0, 0.74, head[2] + 0.02], r, 4, F.frame, 0); // top tube
    b.rod(bb, rear, r * 0.7, 3, F.frame, 0); // chain stay
    b.rod(seatTop, rear, r * 0.7, 3, F.frame, 0); // seat stay
    b.rod([0, 0.86, head[2]], front, r * 0.8, 4, F.frame, 0); // fork
    b.rod([0, BIKE.saddleY - 0.08, BIKE.saddleZ - 0.02], seatTop, 0.012, 3, F.frame, 2); // seat post
    b.rod([0, 0.86, head[2]], [0, BIKE.barY - 0.02, BIKE.barZ], 0.014, 3, F.frame, 1); // stem
    b.rod([-BIKE.barX, BIKE.barY, BIKE.barZ], [BIKE.barX, BIKE.barY, BIKE.barZ], 0.013, 4, F.frame, 1); // bars
    // Saddle.
    b.rod([0, BIKE.saddleY - 0.02, BIKE.saddleZ + 0.08], [0, BIKE.saddleY - 0.02, BIKE.saddleZ - 0.13], 0.045, 4, F.frame, 1);
    // Cranks and pedals (turn about the bottom bracket).
    // Left crank up, right crank down at crank angle 0 (as the rider pose in anim.ts).
    b.rod([-0.07, bb[1], bb[2]], [-0.07, bb[1] + BIKE.crank, bb[2]], 0.012, 3, F.crank, 2);
    b.rod([0.07, bb[1], bb[2]], [0.07, bb[1] - BIKE.crank, bb[2]], 0.012, 3, F.crank, 2);
    b.rod([-0.07, bb[1] + BIKE.crank, bb[2]], [-0.15, bb[1] + BIKE.crank, bb[2]], 0.02, 3, F.crank, 1);
    b.rod([0.07, bb[1] - BIKE.crank, bb[2]], [0.15, bb[1] - BIKE.crank, bb[2]], 0.02, 3, F.crank, 1);
  } else {
    b.wheel(BIKE.frontZ, 7, F.frontWheel, false);
    b.wheel(BIKE.rearZ, 7, F.rearWheel, false);
    b.rod(bb, head, 0.03, 2, F.frame, 0);
    b.rod(bb, [0, BIKE.saddleY, BIKE.saddleZ], 0.03, 2, F.frame, 0);
    b.rod([-BIKE.barX, BIKE.barY, BIKE.barZ], [BIKE.barX, BIKE.barY, BIKE.barZ], 0.02, 2, F.frame, 1);
  }
  const g = b.build();
  g.name = `crowd-bike-${lod}`;
  return g;
}

export function triangleCount(g: THREE.BufferGeometry): number {
  return g.index ? g.index.count / 3 : g.getAttribute('position').count / 3;
}
