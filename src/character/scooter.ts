/**
 * The electric kick scooter for Scooter Chaos, and the rider standing on it: a generic stand-up e-scooter
 * (black deck with grip tape, a bright stem, small solid wheels, a headlight, no branding), and a pose that
 * overrides the student's bones after the normal animator has run, so the walking animation code is untouched.
 *
 * Rider: feet staggered on the deck (left in front), knees soft, leaning forward with speed, hands on the grips
 * (two-bone IK), the body and scooter leaning into turns, tucking in the air, squashing on landings, arms
 * windmilling after a bump.
 *
 * Body space as everywhere: metres, ground y = 0, facing -z, right = +x.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { B, DIM } from './skeleton';
import { rod } from './shapes';

export const DECK = {
  /** Top of the deck (where the shoes stand). */
  top: 0.135,
  front: -0.34,
  back: 0.36,
  width: 0.17,
  wheelR: 0.105,
  frontAxle: new THREE.Vector3(0, 0.105, -0.5),
  rearAxle: new THREE.Vector3(0, 0.105, 0.47),
  /** Steering column: bottom (fork crown) and top (bar clamp). */
  stemLo: new THREE.Vector3(0, 0.2, -0.47),
  stemHi: new THREE.Vector3(0, 1.04, -0.38),
  barHalf: 0.27,
} as const;

const COL = {
  deck: '#1f2125',
  tape: '#2c2f35',
  stem: '#f05a28',
  stripe: '#f4efe6',
  tyre: '#17181b',
  hub: '#9aa0a8',
  grip: '#26272b',
  light: '#fff4c8',
  metal: '#7d838b',
};

function paint(g: THREE.BufferGeometry, hex: string): THREE.BufferGeometry {
  const c = new THREE.Color(hex);
  const n = g.getAttribute('position').count;
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  if (g.getAttribute('uv')) g.deleteAttribute('uv');
  return g.index ? g.toNonIndexed() : g;
}

function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const m = mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g)), false);
  if (!m) throw new Error('scooter: merge failed');
  for (const g of parts) g.dispose();
  return m;
}

function box(w: number, h: number, d: number, x: number, y: number, z: number, hex: string, bevel = 0): THREE.BufferGeometry {
  const g = bevel > 0 ? roundedBox(w, h, d, bevel) : new THREE.BoxGeometry(w, h, d);
  g.translate(x, y, z);
  return paint(g, hex);
}

/** A box with chamfered vertical edges (deck): an extruded rounded rectangle. */
function roundedBox(w: number, h: number, d: number, r: number): THREE.BufferGeometry {
  const s = new THREE.Shape();
  const x0 = -w / 2, x1 = w / 2, z0 = -d / 2, z1 = d / 2;
  s.moveTo(x0 + r, z0);
  s.lineTo(x1 - r, z0); s.quadraticCurveTo(x1, z0, x1, z0 + r);
  s.lineTo(x1, z1 - r); s.quadraticCurveTo(x1, z1, x1 - r, z1);
  s.lineTo(x0 + r, z1); s.quadraticCurveTo(x0, z1, x0, z1 - r);
  s.lineTo(x0, z0 + r); s.quadraticCurveTo(x0, z0, x0 + r, z0);
  const g = new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false, curveSegments: 3 });
  g.rotateX(Math.PI / 2);
  g.translate(0, h / 2, 0);
  return g;
}

function wheelGeo(): THREE.BufferGeometry {
  const R = DECK.wheelR;
  const tyre = new THREE.TorusGeometry(R - 0.03, 0.03, 8, 20);
  tyre.rotateY(Math.PI / 2);
  const hub = new THREE.CylinderGeometry(R - 0.045, R - 0.045, 0.05, 14);
  hub.rotateZ(Math.PI / 2);
  // Spokes so the spin reads.
  const parts = [paint(tyre, COL.tyre), paint(hub, COL.hub)];
  for (let k = 0; k < 3; k++) {
    const sp = new THREE.BoxGeometry(0.056, 0.012, (R - 0.04) * 2);
    sp.rotateX((k * Math.PI) / 3);
    parts.push(paint(sp, COL.metal));
  }
  return merge(parts);
}

export interface ScooterModel {
  group: THREE.Group;
  /** Leans with the rider (child of group). */
  lean: THREE.Group;
  frontWheel: THREE.Object3D;
  rearWheel: THREE.Object3D;
  /** Turns about the steering column. */
  steer: THREE.Object3D;
  steerAxis: THREE.Vector3;
  triangles: number;
  dispose(): void;
}

/** Builds the scooter: one vertex-coloured material, four meshes (body, steering, two wheels). */
export function buildScooter(material: THREE.Material): ScooterModel {
  const group = new THREE.Group();
  group.name = 'scooter';
  const lean = new THREE.Group();
  group.add(lean);
  const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

  // Frame: deck with grip tape and a stripe, battery underneath, rear fender, kickstand.
  const deckLen = DECK.back - DECK.front, deckZ = (DECK.back + DECK.front) / 2;
  const body = merge([
    box(DECK.width, 0.05, deckLen, 0, DECK.top - 0.035, deckZ, COL.deck, 0.05),
    box(DECK.width - 0.03, 0.008, deckLen - 0.08, 0, DECK.top - 0.006, deckZ, COL.tape, 0.035),
    box(0.012, 0.03, deckLen - 0.05, DECK.width / 2 + 0.001, DECK.top - 0.035, deckZ, COL.stem),
    box(0.012, 0.03, deckLen - 0.05, -DECK.width / 2 - 0.001, DECK.top - 0.035, deckZ, COL.stem),
    box(DECK.width - 0.05, 0.04, deckLen - 0.16, 0, DECK.top - 0.075, deckZ, COL.deck),
    // Neck from the deck up to the steering column.
    paint(rod(v(0, DECK.top - 0.02, DECK.front + 0.02), v(0, DECK.stemLo.y + 0.02, DECK.stemLo.z + 0.02), 0.028, 8), COL.deck),
    // Rear: swingarm and fender.
    paint(rod(v(0.03, DECK.top - 0.04, DECK.back - 0.02), v(0.03, DECK.rearAxle.y, DECK.rearAxle.z), 0.012, 6), COL.metal),
    paint(rod(v(-0.03, DECK.top - 0.04, DECK.back - 0.02), v(-0.03, DECK.rearAxle.y, DECK.rearAxle.z), 0.012, 6), COL.metal),
    (() => {
      const f = new THREE.CylinderGeometry(DECK.wheelR + 0.025, DECK.wheelR + 0.025, 0.07, 12, 1, true, -0.2, Math.PI * 0.75);
      f.rotateZ(Math.PI / 2);
      f.translate(DECK.rearAxle.x, DECK.rearAxle.y, DECK.rearAxle.z);
      return paint(f, COL.deck);
    })(),
    box(0.035, 0.012, 0.05, 0, DECK.rearAxle.y + DECK.wheelR + 0.03, DECK.rearAxle.z + 0.07, '#c62a1e'),
  ]);

  // Steering: column, bar, grips, headlight, fork, all turning about the column.
  const axis = new THREE.Vector3().subVectors(DECK.stemHi, DECK.stemLo).normalize();
  const steer = new THREE.Group();
  steer.position.copy(DECK.stemLo);
  const lo = v(0, 0, 0), hi = new THREE.Vector3().subVectors(DECK.stemHi, DECK.stemLo);
  const fa = new THREE.Vector3().subVectors(DECK.frontAxle, DECK.stemLo);
  const bh = DECK.barHalf;
  const steerGeo = merge([
    paint(rod(lo, hi, 0.024, 10), COL.stem),
    paint(rod(lo.clone().addScaledVector(axis, 0.42), lo.clone().addScaledVector(axis, 0.5), 0.027, 10), COL.stripe),
    paint(rod(v(-bh, hi.y, hi.z), v(bh, hi.y, hi.z), 0.014, 8), COL.metal),
    paint(rod(v(-bh, hi.y, hi.z), v(-bh + 0.11, hi.y, hi.z), 0.021, 8), COL.grip),
    paint(rod(v(bh - 0.11, hi.y, hi.z), v(bh, hi.y, hi.z), 0.021, 8), COL.grip),
    // Little display on the bar clamp.
    box(0.07, 0.02, 0.05, 0, hi.y + 0.015, hi.z + 0.01, '#111316'),
    box(0.05, 0.004, 0.03, 0, hi.y + 0.026, hi.z + 0.012, '#5ad1c0'),
    // Headlight.
    paint(rod(v(0, hi.y - 0.2, hi.z - 0.03), v(0, hi.y - 0.2, hi.z - 0.075), 0.03, 10), COL.deck),
    paint(rod(v(0, hi.y - 0.2, hi.z - 0.076), v(0, hi.y - 0.2, hi.z - 0.08), 0.024, 10), COL.light),
    // Fork down to the front axle.
    paint(rod(v(0.035, 0, 0), v(0.035, fa.y, fa.z), 0.012, 6), COL.metal),
    paint(rod(v(-0.035, 0, 0), v(-0.035, fa.y, fa.z), 0.012, 6), COL.metal),
    (() => {
      const f = new THREE.CylinderGeometry(DECK.wheelR + 0.022, DECK.wheelR + 0.022, 0.06, 12, 1, true, Math.PI * 1.1, Math.PI * 0.7);
      f.rotateZ(Math.PI / 2);
      f.translate(0, fa.y, fa.z);
      return paint(f, COL.deck);
    })(),
  ]);
  const steerMesh = new THREE.Mesh(steerGeo, material);
  steer.add(steerMesh);

  const wg = wheelGeo();
  const frontWheel = new THREE.Mesh(wg, material);
  frontWheel.position.copy(fa);
  steer.add(frontWheel);
  const rearWheel = new THREE.Mesh(wg, material);
  rearWheel.position.copy(DECK.rearAxle);

  const bodyMesh = new THREE.Mesh(body, material);
  lean.add(bodyMesh, steer, rearWheel);
  for (const m of [bodyMesh, steerMesh, frontWheel, rearWheel]) { m.castShadow = true; m.receiveShadow = true; }

  const tri = (g: THREE.BufferGeometry) => (g.index ? g.index.count : g.getAttribute('position').count) / 3;
  return {
    group, lean, frontWheel, rearWheel, steer, steerAxis: axis,
    triangles: tri(body) + tri(steerGeo) + 2 * tri(wg),
    dispose() { body.dispose(); steerGeo.dispose(); wg.dispose(); group.removeFromParent(); },
  };
}

// The rider ---------------------------------------------------------------------------------------------

export interface RiderInput {
  /** Ground speed, m/s. */
  speed: number;
  /** Lean into the turn (+ right), radians. */
  lean: number;
  /** Yaw rate, rad/s. */
  turnRate: number;
  air: boolean;
  /** Seconds since landing (squash), large when settled. */
  sinceLand: number;
  /** Hardness of the last landing, 0..1. */
  landHard: number;
  /** Bump wobble left, 0..1. */
  wobble: number;
  braking: boolean;
  drifting: boolean;
  /** Seconds, for idle motion. */
  t: number;
}

const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
const ik = { a: 0, b: 0 };
/** Two-bone IK in the y-z plane (target relative to the root joint): writes root and joint angles about +x. */
export function solve2(ty: number, tz: number, l1: number, l2: number, kneeForward: boolean): { a: number; b: number } {
  let L = Math.hypot(ty, tz);
  L = clamp(L, Math.abs(l1 - l2) + 1e-3, l1 + l2 - 1e-4);
  const alpha = Math.atan2(-tz, -ty);
  const b1 = Math.acos(clamp((l1 * l1 + L * L - l2 * l2) / (2 * l1 * L), -1, 1));
  const inner = Math.acos(clamp((l1 * l1 + l2 * l2 - L * L) / (2 * l1 * l2), -1, 1));
  const bend = Math.PI - inner;
  if (kneeForward) { ik.a = alpha + b1; ik.b = -bend; } else { ik.a = alpha - b1; ik.b = bend; }
  return ik;
}

const rotX = (y: number, z: number, a: number): [number, number] => [y * Math.cos(a) - z * Math.sin(a), y * Math.sin(a) + z * Math.cos(a)];

export interface RiderPose {
  /** Local rotations about x (forward swing +) for the listed bones, plus small extras. */
  spine: number; chest: number; neck: number; head: number; headYaw: number;
  thighL: number; shinL: number; thighR: number; shinR: number;
  armL: number; elbowL: number; armR: number; elbowR: number;
  /** Arm abduction (out to the side), radians. */
  armOut: number;
  /** Hips offset from bind (y down negative, z back positive). */
  hipsDy: number; hipsDz: number;
  /** Body height above the ground (the deck) and roll (lean), radians. */
  bodyY: number; roll: number;
  /** Feet z on the deck (left, right). */
  footL: number; footR: number;
}

export function makeRiderPose(): RiderPose {
  return {
    spine: 0, chest: 0, neck: 0, head: 0, headYaw: 0, thighL: 0, shinL: 0, thighR: 0, shinR: 0,
    armL: 0, elbowL: 0, armR: 0, elbowR: 0, armOut: 0, hipsDy: 0, hipsDz: 0, bodyY: 0, roll: 0, footL: 0, footR: 0,
  };
}

/** Solves the rider pose for a moment of the ride. */
export function riderPose(inp: RiderInput, out: RiderPose): RiderPose {
  const v = Math.max(0, inp.speed);
  const k = clamp(v / 10, 0, 1);
  const land = inp.sinceLand < 0.35 ? (1 - inp.sinceLand / 0.35) * clamp(inp.landHard, 0.2, 1) : 0;
  const w = clamp(inp.wobble, 0, 1);
  // Crouch: a bit with speed, more in the air (tuck) and on a landing.
  const crouch = 0.035 + 0.04 * k + (inp.air ? 0.13 : 0) + 0.11 * land + (inp.braking ? 0.03 : 0);
  const bob = 0.006 * Math.sin(inp.t * 9) * k;
  out.hipsDy = -crouch + bob;
  out.hipsDz = 0.03 + (inp.braking ? 0.06 : 0) - 0.02 * k;
  out.bodyY = DECK.top;
  out.footL = -0.13;
  out.footR = 0.19;
  // Legs to the deck.
  const hipY = DIM.hipJointY + out.hipsDy, hipZ = out.hipsDz;
  solve2(DIM.ankleY - hipY, out.footL - hipZ, DIM.thigh, DIM.shin, true);
  out.thighL = ik.a; out.shinL = ik.b;
  solve2(DIM.ankleY - hipY, out.footR - hipZ, DIM.thigh, DIM.shin, true);
  out.thighR = ik.a; out.shinR = ik.b;
  // Torso: forward with speed, back when braking, curled in the air.
  out.spine = -0.12 - 0.16 * k + (inp.braking ? 0.18 : 0) - (inp.air ? 0.12 : 0) - 0.1 * land;
  out.chest = -0.06 - 0.05 * k;
  // Head up to the horizon and into the turn.
  out.neck = -0.45 * (out.spine + out.chest);
  out.head = -0.35 * (out.spine + out.chest);
  out.headYaw = clamp(inp.turnRate * 0.16, -0.5, 0.5);
  // Arms to the grips, in the leaning torso.
  const spineY = DIM.spineY + out.hipsDy, spineZ = out.hipsDz;
  const chestY = DIM.chestY + out.hipsDy, chestZ = out.hipsDz;
  let [ry, rz] = rotX(DIM.armY - DIM.chestY, 0, out.chest);
  let sy = chestY + ry, sz = chestZ + rz;
  [ry, rz] = rotX(sy - spineY, sz - spineZ, out.spine);
  sy = spineY + ry; sz = spineZ + rz;
  const gy = DECK.stemHi.y - out.bodyY, gz = DECK.stemHi.z + 0.01;
  solve2(gy - sy, gz - sz, DIM.upperArm, DIM.forearm + 0.05, false);
  const torso = out.spine + out.chest;
  out.armL = ik.a - torso; out.elbowL = ik.b;
  out.armR = ik.a - torso; out.elbowR = ik.b;
  out.armOut = 0.2;
  // A bump: arms windmill, a wobble.
  if (w > 0) {
    const f = inp.t * 17;
    out.armL += w * (1.6 + 0.9 * Math.sin(f));
    out.armR += w * (1.6 + 0.9 * Math.sin(f + 2.3));
    out.elbowL *= 1 - w * 0.6; out.elbowR *= 1 - w * 0.6;
    out.armOut += 0.6 * w;
    out.spine += 0.25 * w;
    out.neck -= 0.2 * w;
  }
  out.roll = -inp.lean - w * 0.18 * Math.sin(inp.t * 11);
  return out;
}

const q = new THREE.Quaternion();
const e = new THREE.Euler();

/**
 * Writes the rider pose into the student's bones (after the animator has run), lifts the body onto the deck,
 * leans body and scooter together and hides the bike. `body` is the rig's body group.
 */
export function applyRider(bones: THREE.Bone[], body: THREE.Object3D, scooter: ScooterModel, pose: RiderPose): void {
  const set = (i: number, x: number, y = 0, z = 0) => bones[i].quaternion.setFromEuler(e.set(x, y, z, 'YXZ'));
  bones[B.hips].position.set(0, DIM.hipsY + pose.hipsDy, pose.hipsDz);
  set(B.hips, 0, 0, 0);
  set(B.spine, pose.spine, 0.05, 0);
  set(B.chest, pose.chest, 0.03, 0);
  set(B.neck, pose.neck, pose.headYaw * 0.4);
  set(B.head, pose.head, pose.headYaw * 0.6);
  set(B.shoulderL, 0); set(B.shoulderR, 0);
  // Arm abduction: left arm out is -z rotation for the left (it hangs at -x), +z... the left side mirrors.
  set(B.upperArmL, pose.armL, 0, -pose.armOut);
  set(B.upperArmR, pose.armR, 0, pose.armOut);
  set(B.forearmL, pose.elbowL);
  set(B.forearmR, pose.elbowR);
  set(B.handL, -0.2, 0, 0.3);
  set(B.handR, -0.2, 0, -0.3);
  set(B.thighL, pose.thighL, -0.12);
  set(B.shinL, pose.shinL);
  set(B.footL, -(pose.thighL + pose.shinL));
  set(B.thighR, pose.thighR, 0.35);
  set(B.shinR, pose.shinR);
  set(B.footR, -(pose.thighR + pose.shinR));
  body.position.set(0, pose.bodyY, 0);
  body.quaternion.copy(q.setFromEuler(e.set(0, 0, pose.roll)));
  scooter.lean.quaternion.copy(body.quaternion);
  const bike = body.getObjectByName('bike');
  if (bike) bike.visible = false;
}
