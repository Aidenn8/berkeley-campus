/**
 * Crowd poses, solved on the CPU per visible person and handed to the vertex shader as 16 joint values
 * (no skinning: the shader turns each limb part about its joint). Walking plants the stance foot (two-bone
 * leg IK on a foot path that moves back at exactly the walking speed), runs lift and lean, standing people
 * shift their weight, chat with their hands or look at their phones, sitters rest their hands on their
 * knees, cyclists reach the pedals and the bars. A shove from the player adds a short stagger on top.
 *
 * Body space matches the player character (src/character/skeleton.ts): metres, feet at y = 0, facing -z.
 */
import { DIM } from '../../character/skeleton';

/** Floats per pose. */
export const POSE = 16;
/**
 * Pose layout: 0 hipL, 1 kneeL, 2 hipR, 3 kneeR, 4 shoulderL, 5 elbowL, 6 shoulderR, 7 elbowR,
 * 8 torso pitch, 9 torso twist, 10 head yaw, 11 head pitch, 12 body dy, 13 body dz, 14 arms out, 15 roll.
 * Limb angles turn about +x: positive swings a hanging limb forward.
 */
export const P = {
  hipL: 0, kneeL: 1, hipR: 2, kneeR: 3, shL: 4, elL: 5, shR: 6, elR: 7,
  pitch: 8, twist: 9, headYaw: 10, headPitch: 11, dy: 12, dz: 13, armOut: 14, roll: 15,
} as const;

export const MODE = { walk: 0, stand: 1, chat: 2, sit: 3, bike: 4 } as const;

/** Joints shared with the shader. */
export const J = {
  hipY: DIM.hipJointY,
  hipX: DIM.hipX,
  thigh: DIM.thigh,
  shin: DIM.shin,
  ankleY: DIM.ankleY,
  armX: DIM.armX,
  shoulderY: DIM.armY,
  upperArm: DIM.upperArm,
  forearm: DIM.forearm,
  waistY: DIM.spineY,
  neckY: 1.42,
};

/** Bike geometry the rider pose is solved against (body space, before the rider offset). */
export const BIKE = {
  wheelR: 0.34,
  frontZ: -0.52,
  rearZ: 0.52,
  bbY: 0.3,
  bbZ: 0.02,
  crank: 0.17,
  saddleY: 0.86,
  saddleZ: 0.24,
  barY: 1.05,
  barZ: -0.36,
  barX: 0.24,
};
/** Rider hip joint on the saddle. */
const RIDER_HIP_Y = 0.92, RIDER_HIP_Z = 0.22;
const BIKE_PITCH = -0.55;

export interface PoseInput {
  mode: number;
  /** Gait cycle, 0..1 (left foot strikes at 0). */
  phase: number;
  speed: number;
  /** Weights 0..1: locomotion, sitting, riding. */
  walk: number;
  sit: number;
  bike: number;
  /** Crank angle, radians. */
  crank: number;
  /** Talking (hand gestures), 0..1. */
  talk: number;
  /** Looking at a phone, 0..1. */
  phone: number;
  /** Holding a coffee cup in the left hand, 0..1. */
  cup: number;
  /** Seconds, for idle motion. */
  t: number;
  /** Per person, 0..1. */
  seed: number;
  /** Look direction relative to the body. */
  headYaw: number;
  headPitch: number;
  /** Stagger, 0..1 (peaks right after the bump). */
  stagger: number;
  /** Side lean (cyclists in turns), radians. */
  lean: number;
  /** Body height scale (stride scales with leg length). */
  scale: number;
}

export function makePoseInput(): PoseInput {
  return {
    mode: MODE.stand, phase: 0, speed: 0, walk: 0, sit: 0, bike: 0, crank: 0, talk: 0, phone: 0, cup: 0, t: 0, seed: 0.5,
    headYaw: 0, headPitch: 0, stagger: 0, lean: 0, scale: 1,
  };
}

const TAU = Math.PI * 2;
const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

function interp(table: readonly (readonly [number, number])[], x: number): number {
  if (x <= table[0][0]) return table[0][1];
  for (let i = 1; i < table.length; i++) {
    if (x <= table[i][0]) {
      const [x0, y0] = table[i - 1], [x1, y1] = table[i];
      return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
    }
  }
  return table[table.length - 1][1];
}

/** Steps per second by speed (same curve as the player character). */
const CADENCE = [[0, 1.5], [1, 1.8], [2, 2.15], [3, 2.5], [4.5, 2.95], [6.5, 3.4]] as const;
const DUTY = [[0, 0.62], [1.5, 0.6], [2.5, 0.46], [4.5, 0.34]] as const;
const LIFT = [[0, 0.02], [0.5, 0.05], [1.5, 0.09], [3, 0.2], [4.5, 0.28]] as const;
const LEG = DIM.thigh + DIM.shin;

export function cadence(speed: number): number { return interp(CADENCE, speed); }

/** Gait cycles per second (two steps per cycle); taller people take slightly longer strides. */
export function cycleRate(speed: number, scale = 1): number {
  return cadence(speed / scale) / 2;
}

// Two-bone IK in the y-z plane. Target (ty, tz) relative to the root joint; writes angles into ik.
const ik = { a: 0, b: 0 };
function solve2(ty: number, tz: number, l1: number, l2: number, kneeForward: boolean): void {
  let L = Math.hypot(ty, tz);
  L = clamp(L, Math.abs(l1 - l2) + 1e-3, l1 + l2 - 1e-4);
  const alpha = Math.atan2(-tz, -ty);
  const b1 = Math.acos(clamp((l1 * l1 + L * L - l2 * l2) / (2 * l1 * L), -1, 1));
  const inner = Math.acos(clamp((l1 * l1 + l2 * l2 - L * L) / (2 * l1 * l2), -1, 1));
  const bend = Math.PI - inner;
  if (kneeForward) { ik.a = alpha + b1; ik.b = -bend; } else { ik.a = alpha - b1; ik.b = bend; }
}

const tmp = new Float32Array(POSE);
const acc = new Float32Array(POSE);

function standPose(o: Float32Array, inp: PoseInput): void {
  const t = inp.t, s = inp.seed;
  // Weight on one leg, shifting smoothly now and then (+1: the right knee relaxes).
  const shift = clamp(Math.sin(t * 0.23 + s * 40) * 3, -1, 1);
  const relax = 0.09 + 0.05 * s;
  const rL = Math.max(0, -shift), rR = Math.max(0, shift);
  o[P.hipL] = 0.02 + 0.06 * rL; o[P.kneeL] = -0.03 - (relax - 0.03) * rL;
  o[P.hipR] = 0.02 + 0.06 * rR; o[P.kneeR] = -0.03 - (relax - 0.03) * rR;
  const breathe = Math.sin(t * 1.7 + s * 9);
  o[P.shL] = 0.05 + 0.01 * breathe; o[P.elL] = 0.16 + 0.04 * s;
  o[P.shR] = 0.05 + 0.01 * breathe; o[P.elR] = 0.16 + 0.04 * (1 - s);
  o[P.pitch] = 0.012 * breathe; o[P.twist] = 0.04 * shift;
  o[P.headYaw] = 0.35 * Math.sin(t * 0.31 + s * 21) * Math.sin(t * 0.13 + s * 5);
  o[P.headPitch] = 0.04 * Math.sin(t * 0.4 + s * 3);
  o[P.dy] = -0.012 * (1 + shift * 0.2) * relax / 0.1;
  o[P.dz] = 0; o[P.armOut] = 0.08; o[P.roll] = 0.035 * shift;
  // Idle business now and then: a look round, a glance at the watch, hitching the bag straps, a stretch.
  if (inp.mode !== MODE.chat) idleGesture(o, inp, 1 - inp.talk);
  else if (inp.talk < 0.5) {
    // Listening: nods along, and now and then a laugh (head back, shoulders up).
    const k = 1 - inp.talk * 2;
    o[P.headPitch] += 0.06 * Math.max(0, Math.sin(t * 2.2 + s * 13)) * k;
    const laugh = gestureEnvelope(t * 0.11 + s * 3.7) * (hash01(Math.floor(t * 0.11 + s * 3.7) + s * 91) < 0.3 ? 1 : 0) * k;
    if (laugh > 0) {
      o[P.headPitch] -= 0.22 * laugh * (0.8 + 0.2 * Math.sin(t * 14));
      o[P.pitch] -= 0.05 * laugh;
      o[P.shL] += 0.08 * laugh; o[P.shR] += 0.08 * laugh;
      o[P.dy] += 0.01 * laugh * Math.abs(Math.sin(t * 11));
    }
  }
  if (inp.talk > 0) {
    // Talking with the hands: one forearm comes up and moves with the words, a little nodding; the more
    // animated talkers use both hands.
    const k = inp.talk, side = s < 0.5 ? P.elR : P.elL, sh = s < 0.5 ? P.shR : P.shL;
    o[side] = lerp(o[side], 1.25 + 0.45 * Math.sin(t * 3.1 + s * 7), k);
    o[sh] = lerp(o[sh], 0.32 + 0.12 * Math.sin(t * 1.9 + s * 4), k);
    if (s > 0.3 && s < 0.75) {
      const side2 = s < 0.5 ? P.elL : P.elR, sh2 = s < 0.5 ? P.shL : P.shR;
      const k2 = k * Math.max(0, Math.sin(t * 0.9 + s * 17));
      o[side2] = lerp(o[side2], 1.1 + 0.35 * Math.sin(t * 2.7 + s * 3), k2);
      o[sh2] = lerp(o[sh2], 0.25 + 0.1 * Math.sin(t * 2.3 + s * 8), k2);
    }
    o[P.headPitch] += 0.07 * Math.sin(t * 2.6 + s * 11) * k;
    o[P.headYaw] *= 1 - 0.6 * k;
  }
}

/** A repeatable 0..1 hash. */
function hash01(x: number): number {
  const v = Math.sin(x * 127.1 + 311.7) * 43758.5453;
  return v - Math.floor(v);
}

/** 0..1 bump over one unit of `u`: eases in, holds, eases out (a gesture inside its slot). */
function gestureEnvelope(u: number): number {
  const f = u - Math.floor(u);
  if (f < 0.15 || f > 0.75) return 0;
  const a = clamp((f - 0.15) / 0.12, 0, 1), b = clamp((0.75 - f) / 0.12, 0, 1);
  const e = Math.min(a, b);
  return e * e * (3 - 2 * e);
}

export const IDLE = { none: 0, lookRound: 1, watch: 2, straps: 3, stretch: 4, pockets: 5 } as const;

/** The idle gesture a standing person is doing at time t (slots of ~7 s, one gesture or none per slot). */
export function idleAt(t: number, seed: number): { kind: number; k: number } {
  const u = t / (6 + 3 * seed) + seed * 7.3;
  const slot = Math.floor(u);
  const r = hash01(slot + seed * 53);
  const kind = r < 0.3 ? IDLE.none : r < 0.5 ? IDLE.lookRound : r < 0.64 ? IDLE.watch : r < 0.78 ? IDLE.straps : r < 0.88 ? IDLE.stretch : IDLE.pockets;
  return { kind, k: kind === IDLE.none ? 0 : gestureEnvelope(u) };
}

function idleGesture(o: Float32Array, inp: PoseInput, amount: number): void {
  if (amount <= 0) return;
  const { kind, k: k0 } = idleAt(inp.t, inp.seed);
  const k = k0 * amount, t = inp.t, s = inp.seed;
  if (k <= 0) return;
  if (kind === IDLE.lookRound) {
    // A proper look round: head and a little of the chest turn one way, then the other.
    const a = Math.sin(t * 0.9 + s * 6);
    o[P.headYaw] = lerp(o[P.headYaw], 0.95 * a, k);
    o[P.twist] += 0.08 * a * k;
    o[P.headPitch] += 0.05 * k;
  } else if (kind === IDLE.watch) {
    // Glance at the watch (or the phone in the left hand): forearm up across the body, head down.
    o[P.shL] = lerp(o[P.shL], 0.42, k);
    o[P.elL] = lerp(o[P.elL], 1.55, k);
    o[P.headPitch] = lerp(o[P.headPitch], 0.45, k);
    o[P.headYaw] = lerp(o[P.headYaw], 0.2, k);
  } else if (kind === IDLE.straps) {
    // Thumbs under the bag straps, hitching them up once.
    const hitch = Math.max(0, Math.sin(t * 5 + s)) * 0.5;
    o[P.shL] = lerp(o[P.shL], 0.12, k); o[P.shR] = lerp(o[P.shR], 0.12, k);
    o[P.elL] = lerp(o[P.elL], 1.75 + 0.1 * hitch, k); o[P.elR] = lerp(o[P.elR], 1.75 + 0.1 * hitch, k);
    o[P.armOut] = lerp(o[P.armOut], 0.2, k);
    o[P.dy] += 0.008 * hitch * k;
  } else if (kind === IDLE.stretch) {
    // Rolling the neck and leaning back a touch.
    o[P.headPitch] -= 0.25 * k;
    o[P.roll] += 0.05 * Math.sin(t * 1.3 + s * 4) * k;
    o[P.pitch] -= 0.05 * k;
    o[P.shL] -= 0.12 * k; o[P.shR] -= 0.12 * k;
  } else if (kind === IDLE.pockets) {
    // Hands in the pockets: arms in and slightly back, elbows soft.
    o[P.shL] = lerp(o[P.shL], -0.08, k); o[P.shR] = lerp(o[P.shR], -0.08, k);
    o[P.elL] = lerp(o[P.elL], 0.42, k); o[P.elR] = lerp(o[P.elR], 0.42, k);
    o[P.armOut] = lerp(o[P.armOut], 0.16, k);
  }
}

function phonePose(o: Float32Array, k: number): void {
  if (k <= 0) return;
  // Phone held in front of the chest in the right hand, forearm level (PHONE_ARM in body.ts), head down.
  o[P.shR] = lerp(o[P.shR], 0.3, k);
  o[P.elR] = lerp(o[P.elR], 1.4, k);
  o[P.headPitch] = lerp(o[P.headPitch], 0.42, k);
  o[P.headYaw] *= 1 - k;
}

/** Coffee in the left hand: forearm level and steady (CUP_ARM in body.ts), only a little swing left. */
function cupPose(o: Float32Array, k: number): void {
  if (k <= 0) return;
  const sh = 0.12 + 0.15 * clamp(o[P.shL], -0.6, 0.6);
  o[P.shL] = lerp(o[P.shL], sh, k);
  o[P.elL] = lerp(o[P.elL], 1.5 - sh, k);
}

function walkPose(o: Float32Array, inp: PoseInput): void {
  const scale = inp.scale || 1;
  const v = Math.max(0.05, inp.speed / scale);
  const f = cadence(v);
  const stepLen = v / f;
  const run = clamp((v - 2.1) / 0.9, 0, 1);
  const bn = interp(DUTY, v);
  // Foot travel while planted is capped by the leg reach; the stance fraction shrinks to keep it planted.
  const Amax = lerp(0.74, 0.92, clamp((v - 1.5) / 3, 0, 1)) * LEG;
  const A = Math.min(Amax, bn * 2 * stepLen);
  const beta = A / (2 * stepLen);
  const lift = interp(LIFT, v);
  const c = lerp(0.05, 0.0, run);
  const ph = inp.phase - Math.floor(inp.phase);
  // Hips: walkers are lowest at heel strike (both feet down) and highest mid-stance; runners the other way.
  const bob = lerp(0.045, 0.05, run);
  const cw = Math.cos(ph * 2 * TAU);
  const hipY = J.hipY - bob * lerp(0.5 + 0.5 * cw, 0.5 - 0.5 * cw, run) - lerp(0.016, 0.06, run);
  for (let side = 0; side < 2; side++) {
    const u = side === 0 ? ph : (ph + 0.5) % 1;
    let az: number, ay: number;
    if (u < beta) {
      const s = u / beta;
      az = -A / 2 + A * s + c;
      // Heel lifts late in stance (rolling onto the toes).
      ay = J.ankleY + 0.05 * Math.max(0, (s - 0.7) / 0.3) ** 2;
    } else {
      const s = (u - beta) / (1 - beta);
      const e = 0.5 - 0.5 * Math.cos(Math.PI * s);
      az = A / 2 + c - A * e;
      ay = J.ankleY + 0.05 * (1 - s) ** 3 + lift * Math.sin(Math.PI * s);
    }
    solve2(ay - hipY, az, J.thigh, J.shin, true);
    o[side === 0 ? P.hipL : P.hipR] = ik.a;
    o[side === 0 ? P.kneeL : P.kneeR] = ik.b;
    // Arm swings against the same-side leg, a beat behind it (the arm hangs from the shoulder and follows),
    // the forearm bending more on the way forward.
    const armAmp = lerp(0.3 + 0.14 * clamp(v - 1, 0, 1.2), 0.66, run);
    const sw = -Math.cos(TAU * (u - 0.045));
    const sh = armAmp * sw;
    o[side === 0 ? P.shL : P.shR] = sh;
    o[side === 0 ? P.elL : P.elR] = lerp(0.24 + 0.34 * Math.max(0, Math.sin(TAU * (u - 0.3))), 1.45, run);
  }
  o[P.pitch] = lerp(-0.03 - 0.02 * v, -0.17, run);
  o[P.twist] = lerp(0.07, 0.12, run) * Math.sin(ph * TAU);
  o[P.headYaw] = -0.6 * o[P.twist];
  // Landing on each step: the body settles a little more and the head nods after it (secondary motion).
  const sinceStrike = (ph * 2) % 1;
  const land = Math.exp(-sinceStrike / 0.07) * (1 - run * 0.5);
  o[P.headPitch] = lerp(0.02, 0.12, run) + 0.035 * Math.exp(-((sinceStrike - 0.12) ** 2) / 0.006);
  o[P.dy] = hipY - J.hipY - 0.01 * land;
  o[P.dz] = 0;
  o[P.armOut] = lerp(0.07, 0.12, run);
  o[P.roll] = 0.025 * Math.sin(ph * TAU);
}

function sitPose(o: Float32Array, inp: PoseInput): void {
  const s = inp.seed, t = inp.t;
  const spread = 0.05 + 0.05 * s;
  o[P.hipL] = Math.PI / 2 - 0.06; o[P.kneeL] = -(Math.PI / 2 - 0.22 - spread);
  o[P.hipR] = Math.PI / 2 - 0.1; o[P.kneeR] = -(Math.PI / 2 - 0.3 + spread);
  o[P.shL] = 0.42; o[P.elL] = 0.75; o[P.shR] = 0.42; o[P.elR] = 0.8;
  o[P.pitch] = 0.05 + 0.02 * Math.sin(t * 0.9 + s * 7);
  o[P.twist] = 0;
  o[P.headYaw] = 0.4 * Math.sin(t * 0.21 + s * 13) * Math.sin(t * 0.07 + s * 3);
  o[P.headPitch] = 0.05;
  // Pelvis on the seat (top ~0.47 m): hip joint ~0.08 above it.
  o[P.dy] = 0.55 - J.hipY;
  o[P.dz] = 0.04;
  o[P.armOut] = 0.12;
  o[P.roll] = 0;
}

function bikePose(o: Float32Array, inp: PoseInput): void {
  const dy = RIDER_HIP_Y - J.hipY, dz = RIDER_HIP_Z;
  for (let side = 0; side < 2; side++) {
    const c = inp.crank + (side === 0 ? 0 : Math.PI);
    const py = BIKE.bbY + BIKE.crank * Math.cos(c), pz = BIKE.bbZ - BIKE.crank * Math.sin(c);
    // Ankle a little above and behind the pedal (ball of the foot on the pedal).
    solve2(py + 0.08 - RIDER_HIP_Y, pz + 0.06 - RIDER_HIP_Z, J.thigh, J.shin, true);
    o[side === 0 ? P.hipL : P.hipR] = ik.a;
    o[side === 0 ? P.kneeL : P.kneeR] = ik.b;
  }
  // Arms to the bars, solved in the leaning torso's frame.
  const p = BIKE_PITCH;
  const wy = J.waistY + dy, wz = dz;
  const sy0 = J.shoulderY - J.waistY;
  const shY = wy + sy0 * Math.cos(p), shZ = wz + sy0 * Math.sin(p);
  const ty = BIKE.barY - shY, tz = BIKE.barZ - shZ;
  // Rotate the target by -p into the torso frame.
  const cy = ty * Math.cos(-p) - tz * Math.sin(-p), cz = ty * Math.sin(-p) + tz * Math.cos(-p);
  solve2(cy, cz, J.upperArm, J.forearm + 0.06, false);
  o[P.shL] = ik.a; o[P.elL] = ik.b; o[P.shR] = ik.a; o[P.elR] = ik.b;
  o[P.pitch] = p;
  o[P.twist] = 0.03 * Math.sin(inp.crank);
  o[P.headYaw] = 0;
  o[P.headPitch] = -p * 0.85;
  o[P.dy] = dy; o[P.dz] = dz;
  o[P.armOut] = 0.1;
  o[P.roll] = inp.lean;
}

function blend(into: Float32Array, from: Float32Array, k: number): void {
  if (k <= 0) return;
  if (k >= 1) { into.set(from); return; }
  for (let i = 0; i < POSE; i++) into[i] += (from[i] - into[i]) * k;
}

/** Writes the pose for one person into out[o .. o + 16). */
export function writePose(out: Float32Array, o: number, inp: PoseInput): void {
  if (inp.walk >= 1) walkPose(acc, inp);
  else {
    standPose(acc, inp);
    if (inp.walk > 0) { walkPose(tmp, inp); blend(acc, tmp, inp.walk); }
  }
  phonePose(acc, inp.phone * (1 - inp.bike) * (1 - inp.sit * 0.4));
  cupPose(acc, inp.cup * (1 - inp.bike));
  if (inp.sit > 0) {
    sitPose(tmp, inp);
    phonePose(tmp, inp.phone);
    cupPose(tmp, inp.cup);
    blend(acc, tmp, inp.sit);
  }
  if (inp.bike > 0) { bikePose(tmp, inp); blend(acc, tmp, inp.bike); }
  // Looking at something (the player, a friend) turns the head on top of the gait.
  acc[P.headYaw] = clamp(acc[P.headYaw] * (1 - Math.min(1, Math.abs(inp.headYaw) * 2)) + inp.headYaw, -1.2, 1.2);
  acc[P.headPitch] += inp.headPitch;
  if (inp.stagger > 0) {
    const k = inp.stagger;
    acc[P.pitch] += 0.32 * k;
    acc[P.armOut] += 0.55 * k;
    acc[P.shL] += 0.5 * k; acc[P.shR] += 0.35 * k;
    acc[P.elL] += 0.5 * k; acc[P.elR] += 0.6 * k;
    acc[P.hipL] -= 0.28 * k; acc[P.kneeL] -= 0.3 * k;
    acc[P.headPitch] -= 0.2 * k;
    acc[P.roll] += 0.08 * k * (inp.seed < 0.5 ? 1 : -1);
  }
  out.set(acc, o);
}

/** Left (-1) or right (+1) ankle (y up, z back) from a pose, by forward kinematics (for tests and checks). */
export function ankleOf(pose: Float32Array, o: number, side: -1 | 1): { y: number; z: number } {
  const hip = pose[o + (side < 0 ? P.hipL : P.hipR)], knee = pose[o + (side < 0 ? P.kneeL : P.kneeR)];
  const y0 = J.hipY + pose[o + P.dy], z0 = pose[o + P.dz];
  const ky = y0 - J.thigh * Math.cos(hip), kz = z0 - J.thigh * Math.sin(hip);
  return { y: ky - J.shin * Math.cos(hip + knee), z: kz - J.shin * Math.sin(hip + knee) };
}
