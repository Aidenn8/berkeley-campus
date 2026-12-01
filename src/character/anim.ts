import * as THREE from 'three';
import type { CharacterState, MoveMode } from './types';
import { B, DIM } from './skeleton';
import { Pose, blendPoses, orientEnd, rot, toBody, twoBoneIK } from './pose';
import { BIKE, pedalPositions } from './bike';
import { ramp } from './shapes';

export const MODES: readonly MoveMode[] = ['idle', 'walk', 'run', 'jump', 'fall', 'climb', 'mantle', 'swim', 'bike'];

/** Assumptions about the controller that the engine can override (see StudentRig.configure). */
export interface AnimConfig {
  /** Climb: distance from the root (capsule centre) to the wall face in front, m. */
  wallDistance: number;
  /** Swim: water surface height above the root, m. */
  swimWaterline: number;
  /** Mantle: how long the pull-up takes, s. */
  mantleTime: number;
  /** Mantle: ledge top height above the feet when the mantle starts, m. */
  mantleReach: number;
}

/** Defaults match the engine controller (radius 0.35 + 0.02 gap, SWIM_FLOAT 1.25, MANTLE_TIME 0.45, hands at 0.75 height). */
export const DEFAULT_ANIM_CONFIG: AnimConfig = { wallDistance: 0.37, swimWaterline: 1.25, mantleTime: 0.45, mantleReach: 1.25 };

/** Hip-joint-to-ankle reach with a little bend left over. */
const LEG = DIM.thigh + DIM.shin;

/** Seconds to blend into each mode, and the least time to blend out of it. */
const BLEND_IN: Record<MoveMode, number> = {
  idle: 0.22, walk: 0.18, run: 0.22, jump: 0.1, fall: 0.3, climb: 0.18, mantle: 0.12, swim: 0.3, bike: 0.25,
};
const BLEND_OUT: Record<MoveMode, number> = {
  idle: 0.15, walk: 0.15, run: 0.18, jump: 0.12, fall: 0.15, climb: 0.22, mantle: 0.22, swim: 0.38, bike: 0.28,
};

const TAU = Math.PI * 2;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const frac = (x: number) => x - Math.floor(x);
const fin = (x: number, d = 0) => (Number.isFinite(x) ? x : d);

function interp(table: readonly (readonly [number, number])[], x: number): number {
  if (x <= table[0][0]) return table[0][1];
  for (let i = 1; i < table.length; i++) {
    if (x <= table[i][0]) {
      const [x0, y0] = table[i - 1];
      const [x1, y1] = table[i];
      return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
    }
  }
  return table[table.length - 1][1];
}

/** Steps per second by speed. */
const CADENCE = [[0, 1.5], [1, 1.8], [2, 2.15], [3, 2.5], [4.5, 2.95], [6.5, 3.4], [8.5, 3.8], [12, 4.3]] as const;
/** Preferred fraction of the cycle a foot spends on the ground. */
const DUTY = [[0, 0.62], [1.5, 0.6], [2.5, 0.46], [4.5, 0.34], [8.5, 0.26]] as const;
/** Peak foot lift in swing. */
const LIFT = [[0, 0], [0.5, 0.05], [1.5, 0.1], [3, 0.2], [4.5, 0.3], [8.5, 0.46], [12, 0.5]] as const;

export interface Gait {
  /** Steps per second. */
  f: number;
  /** Stance fraction of the cycle. */
  beta: number;
  /** Ball-of-foot travel during stance, m. */
  A: number;
  /** Stance centre (ball of foot) relative to the hips, z. */
  c: number;
  lift: number;
}

/** Stride for a speed. The planted foot moves back at exactly `v`: A / (beta * cycle) = v. */
export function gaitFor(v: number): Gait {
  const f = interp(CADENCE, v);
  const stepLen = Math.max(v / f, 1e-5);
  const bn = interp(DUTY, v);
  const Amax = lerp(0.8, 0.92, ramp(v, 1.5, 4.5)) * lerp(1, 0.92, ramp(v, 5, 9)) * LEG;
  const A = Math.min(Amax, bn * 2 * stepLen);
  const beta = v > 1e-3 ? A / (2 * stepLen) : bn;
  return { f, beta, A, c: lerp(-0.045, -0.01, ramp(v, 1.5, 6)), lift: interp(LIFT, v) };
}

/** Running swing key times, heights (x lift) and foot pitch (x heel lift); z keys are filled per stride. */
const RUN_S = [0, 0.3, 0.6, 0.86, 1];
const RUN_Y = [0, 1, 0.78, 0.22, 0];
const RUN_P = [-1, -0.75, -0.35, 0.05, 0];
const RUN_Z = [0, 0, 0, 0, 0];

/** Piecewise cubic Hermite through keys with finite-difference tangents. */
function hermite(ks: readonly number[], vs: readonly number[], s: number): number {
  const n = ks.length;
  if (s <= ks[0]) return vs[0];
  if (s >= ks[n - 1]) return vs[n - 1];
  let i = 0;
  while (s > ks[i + 1]) i++;
  const h = ks[i + 1] - ks[i];
  const t = (s - ks[i]) / h;
  const m = (k: number) =>
    k === 0 ? (vs[1] - vs[0]) / (ks[1] - ks[0]) : k === n - 1 ? (vs[n - 1] - vs[n - 2]) / (ks[n - 1] - ks[n - 2]) : (vs[k + 1] - vs[k - 1]) / (ks[k + 1] - ks[k - 1]);
  const t2 = t * t;
  const t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * vs[i] + (t3 - 2 * t2 + t) * h * m(i) + (-2 * t3 + 3 * t2) * vs[i + 1] + (t3 - t2) * h * m(i + 1);
}

/** Ankle position from the ball of the foot and foot pitch (negative = heel up). */
function ankleFromBall(ballZ: number, ballY: number, pitch: number, out: THREE.Vector3, x: number): THREE.Vector3 {
  const c = Math.cos(pitch);
  const s = Math.sin(pitch);
  const hy = DIM.ankleY;
  const dz = 0.1;
  return out.set(x, ballY + hy * c - dz * s, ballZ + hy * s + dz * c);
}

/** Small deterministic RNG so animation is repeatable. */
class Rng {
  private s: number;
  constructor(seed: number) {
    this.s = seed >>> 0;
  }
  next(): number {
    this.s = (Math.imul(this.s, 1664525) + 1013904223) >>> 0;
    return this.s / 4294967296;
  }
}

const SIDES = [-1, 1] as const;
type Side = -1 | 1;
const TH = { [-1]: B.thighL, 1: B.thighR } as Record<Side, number>;
const SH = { [-1]: B.shinL, 1: B.shinR } as Record<Side, number>;
const FT = { [-1]: B.footL, 1: B.footR } as Record<Side, number>;
const UA = { [-1]: B.upperArmL, 1: B.upperArmR } as Record<Side, number>;
const FA = { [-1]: B.forearmL, 1: B.forearmR } as Record<Side, number>;
const HD = { [-1]: B.handL, 1: B.handR } as Record<Side, number>;
const SHD = { [-1]: B.shoulderL, 1: B.shoulderR } as Record<Side, number>;

const tv = new THREE.Vector3();
const tv2 = new THREE.Vector3();
const tq = new THREE.Quaternion();
const tq2 = new THREE.Quaternion();
const lowQ = new THREE.Quaternion();
const pole = new THREE.Vector3();
const mtx = new THREE.Matrix4();
const ax = new THREE.Vector3();
const ay = new THREE.Vector3();
const az = new THREE.Vector3();
const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);
const fqTmp = new THREE.Quaternion();
const steerQ = new THREE.Quaternion();
const FEET = [new THREE.Vector3(), new THREE.Vector3()];
// Scratch objects so per-frame pose code allocates nothing.
const tv3 = new THREE.Vector3();
const tv4 = new THREE.Vector3();
const tv5 = new THREE.Vector3();
const pv = new THREE.Vector3();
const fq1 = new THREE.Quaternion();
const fq2 = new THREE.Quaternion();
const hq1 = new THREE.Quaternion();
const PED_L = new THREE.Vector3();
const PED_R = new THREE.Vector3();
const FEETQ = [new THREE.Quaternion(), new THREE.Quaternion()];

/** Body-space hand orientation from finger direction and palm normal. */
function handQuat(side: Side, fingers: THREE.Vector3, palm: THREE.Vector3, out: THREE.Quaternion): THREE.Quaternion {
  ay.copy(fingers).normalize().negate();
  ax.copy(palm).multiplyScalar(side < 0 ? 1 : -1);
  ax.addScaledVector(ay, -ax.dot(ay)).normalize();
  az.crossVectors(ax, ay).normalize();
  mtx.makeBasis(ax, ay, az);
  return out.setFromRotationMatrix(mtx);
}

function footQuat(yaw: number, pitch: number, out: THREE.Quaternion): THREE.Quaternion {
  return out.setFromAxisAngle(Y, yaw).multiply(fqTmp.setFromAxisAngle(X, pitch));
}

/** Body roll into a turn (positive = leaning left, the way a left turn's positive turn rate goes), radians. */
export function turnRoll(speed: number, turnRate: number): number {
  const v = Math.max(0, speed);
  return 0.24 * Math.tanh((v * turnRate) / 22) * lerp(0.5, 1, ramp(v, 3, 7));
}

/** A foot held where it landed (world space) while it bears weight. */
interface FootLock {
  on: boolean;
  /** World position of the ball of the foot and the foot's world yaw. */
  wx: number;
  wz: number;
  wyaw: number;
  /** Root-space offset from the procedural foot, carried into the swing and eased out there. */
  ox: number;
  oz: number;
  oyaw: number;
}
const newLock = (): FootLock => ({ on: false, wx: 0, wz: 0, wyaw: 0, ox: 0, oz: 0, oyaw: 0 });
/** A held foot this far (m) from where the stride puts it is let go (teleport, mode change). */
const LOCK_MAX = 0.35;
const wrapA = (a: number) => a - TAU * Math.round(a / TAU);
/** Seconds for both feet to step round when turning on the spot. */
const IDLE_STEP_TIME = 0.32;

export class Animator {
  readonly out = new Pose();
  readonly weights: Record<MoveMode, number> = { idle: 1, walk: 0, run: 0, jump: 0, fall: 0, climb: 0, mantle: 0, swim: 0, bike: 0 };
  mode: MoveMode = 'idle';
  cfg: AnimConfig = { ...DEFAULT_ANIM_CONFIG };
  t = 0;
  // Shared motion trackers.
  speedS = 0;
  accel = 0;
  turnS = 0;
  leanS = 0;
  /** Smoothed body roll into turns (see turnRoll). */
  roll = 0;
  vy = 0;
  climbSpeed = 0;
  gait: Gait = gaitFor(0);
  /** Locomotion cycle phase; left foot lands at 0, right at 0.5. */
  phase = 0;
  climbPhase = 0.1;
  swimPhase = 0;
  /** Bike crank angle (right pedal at the top at 0) and wheel spin. */
  crank = 0;
  wheel = 0;
  steer = 0;
  // Timers.
  private jumpT = 0;
  private mantleT = 0;
  private airMinVy = 0;
  private wasAir = false;
  private landT = 10;
  private landAmt = 0;
  private ledgeY = 0;
  private rootY = 0;
  private readonly rootPos = new THREE.Vector3();
  private rootYaw = 0;
  private readonly mantleStart = new THREE.Vector3();
  private mantleFwd = 0;
  private mantlePrevVy = 0;
  private mantleRefined = false;
  // Idle life.
  private look = { yaw: 0, pitch: 0, tyaw: 0, tpitch: 0, timer: 2.5 };
  private blinkTimer = 2.2;
  private blinkT = -1;
  eyeOpen = 1;
  // Secondary motion springs.
  pack = { a: 0, v: 0 };
  hair = { a: 0, v: 0, yaw: 0, yv: 0 };
  private prevVy = 0;
  private prevHipsY = DIM.hipsY;
  private prevSpeed = 0;
  // Foot planting: stance feet stay where they landed while the root turns and moves.
  readonly locks: [FootLock, FootLock] = [newLock(), newLock()];
  private frame = 0;
  private locoFrame = -10;
  private readonly prevRootPos = new THREE.Vector3();
  private rootInit = false;
  private rootSpeedS = 0;
  /** True when the root really travels at the reported speed (the game), false on a turntable bench. */
  lockable = false;
  /** This frame's clamped dt. */
  private dt = 0;
  // Idle: each foot's planted world yaw and the step-turn in progress.
  readonly idleFeet = { yaw: [0, 0], from: [0, 0], stepT: -1, lead: -1 as Side, frame: -10 };

  private readonly rng = new Rng(20261129);
  private readonly poses: Record<MoveMode, Pose> = {
    idle: new Pose(), walk: new Pose(), run: new Pose(), jump: new Pose(), fall: new Pose(),
    climb: new Pose(), mantle: new Pose(), swim: new Pose(), bike: new Pose(),
  };
  private readonly list: Pose[] = [];
  private readonly wl: number[] = [];
  private blendTime = 0.2;

  /** `root` is the rig root (feet); its position and yaw are used to keep hands planted while mantling. */
  update(dtIn: number, s: CharacterState, root: { position: THREE.Vector3; rotation: { y: number } }): void {
    const dt = clamp(fin(dtIn), 0, 0.1);
    const mode: MoveMode = MODES.includes(s.mode) ? s.mode : 'idle';
    const speed = Math.max(0, fin(s.speed));
    this.vy = fin(s.vy);
    this.climbSpeed = fin(s.climbSpeed);
    const prevRootY = this.rootY;
    this.rootPos.set(fin(root.position.x), fin(root.position.y), fin(root.position.z));
    this.rootY = this.rootPos.y;
    this.rootYaw = fin(root.rotation.y);
    this.t += dt;
    this.dt = dt;
    this.frame++;
    if (dt > 0) {
      const moved = this.rootInit ? Math.hypot(this.rootPos.x - this.prevRootPos.x, this.rootPos.z - this.prevRootPos.z) : 0;
      if (moved > 2) {
        // Teleported: let go of everything planted.
        this.locks[0].on = this.locks[1].on = false;
        this.idleFeet.frame = -10;
        this.rootSpeedS = speed;
      } else this.rootSpeedS += (moved / dt - this.rootSpeedS) * (1 - Math.exp(-dt / 0.1));
      this.prevRootPos.copy(this.rootPos);
      this.rootInit = true;
      this.lockable = Math.abs(this.rootSpeedS - speed) < 0.6 + 0.15 * speed;
    }

    if (mode !== this.mode) {
      this.blendTime = Math.max(BLEND_IN[mode], BLEND_OUT[this.mode]);
      this.enter(mode);
    }
    this.mode = mode;

    // Weights: the current mode fades in; the others share what is left. Poses blend with eased weights.
    const w = this.weights;
    const wc = Math.min(1, w[mode] + dt / this.blendTime);
    let rest = 0;
    for (const m of MODES) if (m !== mode) rest += w[m];
    for (const m of MODES) {
      if (m === mode) w[m] = wc;
      else w[m] = rest > 1e-6 ? (w[m] / rest) * (1 - wc) : 0;
      if (w[m] < 1e-4) w[m] = 0;
    }

    // Smoothed inputs.
    const k = 1 - Math.exp(-dt / 0.1);
    this.speedS += (speed - this.speedS) * k;
    const a = dt > 0 ? (this.speedS - this.prevSpeed) / dt : 0;
    this.prevSpeed = this.speedS;
    this.accel += (clamp(a, -20, 20) - this.accel) * (1 - Math.exp(-dt / 0.2));
    this.turnS += (clamp(fin(s.turnRate), -6, 6) - this.turnS) * (1 - Math.exp(-dt / 0.15));
    this.roll += (turnRoll(this.speedS, this.turnS) - this.roll) * (1 - Math.exp(-dt / 0.12));
    // Lean only matters on the bike; off it, ease back to upright whatever the input does.
    const leanIn = mode === 'bike' ? clamp(fin(s.lean), -0.8, 0.8) : 0;
    this.leanS += (leanIn - this.leanS) * (1 - Math.exp(-dt / (mode === 'bike' ? 0.08 : 0.3)));

    // Clocks.
    this.gait = gaitFor(this.speedS);
    this.phase = frac(this.phase + (dt * this.gait.f) / 2);
    this.jumpT += dt;
    this.mantleT += dt;
    this.landT += dt;
    this.advanceClimb(dt);
    this.swimPhase = frac(this.swimPhase + dt * (0.5 + 0.28 * Math.min(this.speedS, 3)) * ramp(this.speedS, 0.05, 0.4));
    if (mode === 'bike' || w.bike > 0) {
      const wv = this.speedS / BIKE.wheelR;
      this.wheel = (this.wheel + wv * dt) % TAU;
      this.crank = (this.crank + (wv / BIKE.gear) * dt) % TAU;
      const want = clamp((1.02 * this.turnS) / Math.max(this.speedS, 1.5), -0.45, 0.45);
      this.steer += (want - this.steer) * (1 - Math.exp(-dt / 0.12));
    }
    if (mode === 'mantle') {
      // The ledge is at least as high as the feet get; once the rise slows past its midpoint, the rise so far
      // is about half the total, which pins the ledge down early.
      const vyRoot = dt > 0 ? (this.rootY - prevRootY) / dt : 0;
      if (!this.mantleRefined && this.mantleT > 0.03 && vyRoot < this.mantlePrevVy && this.mantlePrevVy > 0.5) {
        this.ledgeY = this.mantleStart.y + 2 * (prevRootY - this.mantleStart.y);
        this.mantleRefined = true;
      }
      this.mantlePrevVy = vyRoot;
      this.ledgeY = Math.max(this.ledgeY, this.rootY);
      const dx = this.rootPos.x - this.mantleStart.x;
      const dz = this.rootPos.z - this.mantleStart.z;
      this.mantleFwd = Math.max(0, -Math.sin(this.rootYaw) * dx - Math.cos(this.rootYaw) * dz);
    }

    // Landing squash.
    const air = mode === 'jump' || mode === 'fall';
    if (air) this.airMinVy = Math.min(this.airMinVy, this.vy);
    if (this.wasAir && (mode === 'idle' || mode === 'walk' || mode === 'run')) {
      this.landT = 0;
      this.landAmt = clamp(-this.airMinVy / 9, 0.25, 1);
    }
    if (!air) this.airMinVy = 0;
    this.wasAir = air;

    this.updateLife(dt);

    // Build and blend the active poses.
    this.list.length = 0;
    this.wl.length = 0;
    const loco = w.walk + w.run;
    if (w.idle > 0) this.push(this.idle(this.poses.idle), w.idle);
    if (loco > 0) this.push(this.loco(this.poses.walk, w.run / loco), loco);
    if (w.jump > 0) this.push(this.jump(this.poses.jump), w.jump);
    if (w.fall > 0) this.push(this.fall(this.poses.fall), w.fall);
    if (w.climb > 0) this.push(this.climb(this.poses.climb), w.climb);
    if (w.mantle > 0) this.push(this.mantle(this.poses.mantle), w.mantle);
    if (w.swim > 0) this.push(this.swim(this.poses.swim), w.swim);
    if (w.bike > 0) this.push(this.bike(this.poses.bike), w.bike);
    if (this.list.length === 1) this.out.copy(this.list[0]);
    else blendPoses(this.out, this.list, this.wl);

    this.updateSprings(dt);
  }

  private push(p: Pose, weight: number): void {
    this.list.push(p);
    this.wl.push(weight * weight * (3 - 2 * weight));
  }

  private enter(mode: MoveMode): void {
    if (mode === 'jump') this.jumpT = 0;
    if (mode === 'mantle') {
      this.mantleT = 0;
      this.ledgeY = this.rootY + this.cfg.mantleReach;
      this.mantleStart.copy(this.rootPos);
      this.mantleFwd = 0;
      this.mantlePrevVy = 0;
      this.mantleRefined = false;
    }
    if (mode === 'climb' && this.weights.climb < 0.05) this.climbPhase = 0.1;
  }

  private advanceClimb(dt: number): void {
    const beta = 0.7;
    const reach = 0.52;
    const cs = this.climbSpeed;
    if (Math.abs(cs) > 0.02) this.climbPhase = frac(this.climbPhase + (dt * cs * beta) / reach);
    else {
      // Hanging still: settle to a phase where both hands grip.
      const targets = [0.1, 0.6];
      let best = targets[0];
      let bd = 9;
      for (const tg of targets) {
        const d = Math.abs(frac(tg - this.climbPhase + 0.5) - 0.5);
        if (d < bd) { bd = d; best = tg; }
      }
      const diff = frac(best - this.climbPhase + 0.5) - 0.5;
      this.climbPhase = frac(this.climbPhase + diff * (1 - Math.exp(-dt / 0.25)));
    }
  }

  private updateLife(dt: number): void {
    const L = this.look;
    L.timer -= dt;
    if (L.timer <= 0) {
      const r = this.rng.next();
      if (r < 0.45) { L.tyaw = 0; L.tpitch = 0; }
      else { L.tyaw = (this.rng.next() * 2 - 1) * 0.65; L.tpitch = (this.rng.next() * 2 - 1) * 0.12 - 0.02; }
      L.timer = 2.2 + this.rng.next() * 4.5;
    }
    const idleW = this.weights.idle;
    const ky = 1 - Math.exp(-dt / 0.35);
    L.yaw += (L.tyaw * idleW - L.yaw) * ky;
    L.pitch += (L.tpitch * idleW - L.pitch) * ky;

    this.blinkTimer -= dt;
    if (this.blinkTimer <= 0) {
      this.blinkT = 0;
      this.blinkTimer = 1.8 + this.rng.next() * 3.8;
      if (this.rng.next() < 0.15) this.blinkTimer = 0.32;
    }
    if (this.blinkT >= 0) {
      this.blinkT += dt;
      const bt = this.blinkT / 0.14;
      this.eyeOpen = bt >= 1 ? 1 : 1 - 0.9 * Math.sin(Math.PI * bt);
      if (bt >= 1) this.blinkT = -1;
    } else this.eyeOpen = 1;
  }

  private landCrouch(): number {
    const t = this.landT;
    if (t > 1) return 0;
    const env = t < 0.06 ? t / 0.06 : Math.exp(-(t - 0.06) / 0.13);
    return this.landAmt * env;
  }

  private updateSprings(dt: number): void {
    if (dt <= 0) return;
    const hipsVy = (this.out.hips.y - this.prevHipsY) / dt;
    this.prevHipsY = this.out.hips.y;
    const air = this.weights.jump + this.weights.fall;
    const vyTot = clamp(hipsVy + this.vy * air, -30, 30);
    const dv = clamp(vyTot - this.prevVy, -12, 12);
    this.prevVy = vyTot;
    const dSpeed = this.accel * dt;
    // Backpack: swings away from the back on bumps and when slowing down.
    const P = this.pack;
    P.v += -0.12 * dv - 0.05 * dSpeed;
    P.v += (-130 * P.a - 9 * P.v) * dt;
    P.a = clamp(P.a + P.v * dt, -0.35, 0.12);
    // Long hair: flows back with speed, lags turns.
    const H = this.hair;
    const flow = -0.35 * ramp(this.speedS, 1, 8) * (this.weights.walk + this.weights.run + this.weights.bike);
    H.v += -0.2 * dv - 0.06 * dSpeed;
    H.v += (-90 * (H.a - flow) - 8 * H.v) * dt;
    H.a = clamp(H.a + H.v * dt, -0.8, 0.25);
    H.yv += (-80 * (H.yaw + 0.12 * this.turnS) - 7 * H.yv) * dt;
    H.yaw = clamp(H.yaw + H.yv * dt, -0.5, 0.5);
  }

  // ---------------------------------------------------------------- limb helpers

  private legIK(p: Pose, side: Side, ankle: THREE.Vector3, footQ: THREE.Quaternion, rootSpace: boolean, poleV: THREE.Vector3): void {
    tv2.copy(ankle);
    if (rootSpace) {
      toBody(p, tv2);
      tq.copy(p.bodyQ).invert().multiply(footQ);
    } else tq.copy(footQ);
    twoBoneIK(p, TH[side], SH[side], FT[side], tv2, poleV, false, lowQ);
    orientEnd(p, FT[side], lowQ, tq);
  }

  private armIK(p: Pose, side: Side, wrist: THREE.Vector3, handQ: THREE.Quaternion | null, rootSpace: boolean, poleV: THREE.Vector3): void {
    tv2.copy(wrist);
    if (rootSpace) toBody(p, tv2);
    twoBoneIK(p, UA[side], FA[side], HD[side], tv2, poleV, true, lowQ);
    if (handQ) {
      if (rootSpace) tq.copy(p.bodyQ).invert().multiply(handQ);
      else tq.copy(handQ);
      orientEnd(p, HD[side], lowQ, tq);
    }
  }

  // ---------------------------------------------------------------- modes

  private idle(p: Pose): Pose {
    p.reset();
    const t = this.t;
    const br = Math.sin(t * 1.6);
    const shift = Math.tanh(2.4 * Math.sin(t * 0.55 + 0.4)) / Math.tanh(2.4);
    const land = this.landCrouch();
    const rel = this.idleStepTurn();
    const relMid = (rel[0] + rel[1]) / 2;
    p.hips.set(0.02 * shift, DIM.hipsY - 0.016 - 0.1 * land + 0.002 * br, 0.008 + 0.02 * land);
    // Turning on the spot: the hips stay between the planted feet, the chest turns with the root.
    rot(p.q[B.hips], -0.02 - 0.2 * land, 0.05 * shift + 0.45 * relMid, 0.04 * shift);
    rot(p.q[B.spine], 0.01 * br - 0.005 - 0.12 * land, -0.03 * shift - 0.45 * relMid, -0.05 * shift);
    rot(p.q[B.chest], -0.012 * br - 0.08 * land, -0.02 * shift, -0.015 * shift);
    rot(p.q[B.neck], this.look.pitch * 0.4 + 0.03 + 0.15 * land, this.look.yaw * 0.4, 0.015 * shift);
    rot(p.q[B.head], this.look.pitch * 0.6 + 0.1 * land, this.look.yaw * 0.6, 0.03 * shift, 'YXZ');
    for (const s of SIDES) {
      rot(p.q[SHD[s]], 0, 0, s * 0.016 * br - s * 0.04 * land);
      rot(p.q[UA[s]], 0.04 + 0.012 * br + 0.2 * land, 0, s * (0.11 + 0.008 * br + 0.15 * land));
      rot(p.q[FA[s]], 0.2 + 0.25 * land, -s * 0.3, 0);
      rot(p.q[HD[s]], 0.14, 0, -s * 0.06);
      const z = s < 0 ? -0.025 + 0.03 * Math.max(0, -shift) : 0.02 - 0.03 * Math.max(0, shift);
      const fi = s < 0 ? 0 : 1;
      const r = rel[fi];
      const cr = Math.cos(r), sr = Math.sin(r);
      const x0 = s * 0.105;
      tv.set(x0 * cr + z * sr, DIM.ankleY + this.idleLift[fi], -x0 * sr + z * cr);
      this.legIK(p, s, tv, footQuat(-s * 0.13 + r, 0, tq2), true, pole.set(s * 0.2, 0, -1));
    }
    return p;
  }

  private readonly idleRel = [0, 0];
  private readonly idleLift = [0, 0];

  /**
   * Turning in place: the feet stay planted (world yaw) while the root turns, and step round to catch up
   * once they are 20° behind or the turn has finished, the foot on the turn's side first.
   * Returns each foot's yaw relative to the root.
   */
  private idleStepTurn(): number[] {
    const F = this.idleFeet;
    const ry = this.rootYaw;
    if (F.frame !== this.frame - 1 && F.frame !== this.frame) {
      F.yaw[0] = F.yaw[1] = ry;
      F.stepT = -1;
    }
    F.frame = this.frame;
    const rel = this.idleRel;
    rel[0] = wrapA(F.yaw[0] - ry);
    rel[1] = wrapA(F.yaw[1] - ry);
    if (F.stepT < 0) {
      const big = Math.max(Math.abs(rel[0]), Math.abs(rel[1]));
      if (big > 0.35 || (big > 0.06 && Math.abs(this.turnS) < 0.3)) {
        F.stepT = 0;
        F.from[0] = F.yaw[0];
        F.from[1] = F.yaw[1];
        F.lead = rel[0] + rel[1] < 0 ? -1 : 1;
      }
    }
    this.idleLift[0] = this.idleLift[1] = 0;
    if (F.stepT >= 0) {
      F.stepT = Math.min(1, F.stepT + this.dt / IDLE_STEP_TIME);
      for (let i = 0; i < 2; i++) {
        const lead = (i === 0 ? -1 : 1) === F.lead;
        const u = clamp(lead ? F.stepT / 0.6 : (F.stepT - 0.4) / 0.6, 0, 1);
        const e = u * u * (3 - 2 * u);
        F.yaw[i] = F.from[i] + wrapA(ry - F.from[i]) * e;
        rel[i] = wrapA(F.yaw[i] - ry);
        this.idleLift[i] = 0.06 * Math.sin(Math.PI * u);
      }
      if (F.stepT >= 1) F.stepT = -1;
    }
    return rel;
  }

  private loco(p: Pose, run: number): Pose {
    p.reset();
    const v = this.speedS;
    const g = this.gait;
    const amp = ramp(v, 0.04, 0.6);
    const ph = this.phase;
    const walkish = ramp(g.beta, 0.38, 0.55);
    const runish = 1 - walkish;
    const land = this.landCrouch();

    const roll = this.roll;
    rot(p.bodyQ, 0, 0, roll);
    const lockOk = this.lockable && this.locoFrame === this.frame - 1;
    this.locoFrame = this.frame;
    const cy = Math.cos(this.rootYaw), sy = Math.sin(this.rootYaw);
    const decay = Math.exp(-Math.max(0, this.dt) / 0.07);
    const lean = (0.04 + 0.02 * v + 0.07 * run) * amp + clamp(this.accel * 0.025, -0.08, 0.12);

    const mid = Math.cos(2 * TAU * (ph - g.beta / 2));
    const bob = (walkish * 0.016 - runish * (0.018 + 0.0025 * v)) * mid * amp;
    const crouch = (0.01 + 0.018 * runish + 0.0015 * v) * amp + 0.1 * land;
    let hipsY = DIM.hipsY - crouch + bob;
    const sway = -0.016 * walkish * amp * Math.cos(TAU * (ph - g.beta / 2));

    // Feet: the ball of each stance foot moves back at exactly the body speed.
    const heelMax = lerp(0.55, 0.85, runish);
    for (const side of SIDES) {
      const u = frac(ph + (side < 0 ? 0 : 0.5));
      let ballZ: number;
      let ballY = 0;
      let pitch: number;
      const stance = u < g.beta;
      if (stance) {
        const st = u / g.beta;
        ballZ = g.c - g.A / 2 + g.A * st;
        pitch = -heelMax * ramp(st, 0.45, 1);
      } else {
        const st = (u - g.beta) / (1 - g.beta);
        const zb = g.c + g.A / 2;
        const zf = g.c - g.A / 2;
        // Walking: a low arc. Running: heel tucks up behind, knee drives through, leg reaches out to land.
        const wz = zb + (zf - zb) * ramp(st, 0, 1);
        const wy = Math.sin(Math.PI * st);
        RUN_Z[0] = zb; RUN_Z[1] = 0.45 * zb + 0.03; RUN_Z[2] = 0.3 * zf; RUN_Z[3] = 1.04 * zf; RUN_Z[4] = zf;
        ballZ = lerp(wz, hermite(RUN_S, RUN_Z, st), runish);
        ballY = g.lift * amp * lerp(wy, hermite(RUN_S, RUN_Y, st), runish);
        const wp = st < 0.7 ? lerp(-heelMax, 0.12, ramp(st, 0, 0.7)) : lerp(0.12, 0, ramp(st, 0.7, 1));
        pitch = lerp(wp, hermite(RUN_S, RUN_P, st) * heelMax, runish);
      }
      let x = side * (0.105 - 0.035 * runish * amp);
      const fi = side < 0 ? 0 : 1;
      const baseYaw = -side * 0.08;
      let fy = baseYaw;
      const L = this.locks[fi];
      if (stance && lockOk) {
        if (!L.on) {
          // Touchdown: hold the ball of the foot where it lands, in world space.
          const lx = x + L.ox, lz = ballZ + L.oz;
          L.wx = this.rootPos.x + lx * cy + lz * sy;
          L.wz = this.rootPos.z - lx * sy + lz * cy;
          L.wyaw = this.rootYaw + baseYaw + L.oyaw;
          L.on = true;
        }
        const dx = L.wx - this.rootPos.x, dz = L.wz - this.rootPos.z;
        const lx = dx * cy - dz * sy, lz = dx * sy + dz * cy;
        const ox = lx - x, oz = lz - ballZ;
        if (ox * ox + oz * oz > LOCK_MAX * LOCK_MAX) {
          L.on = false;
          L.ox = L.oz = L.oyaw = 0;
        } else {
          x = lx;
          ballZ = lz;
          fy = wrapA(L.wyaw - this.rootYaw);
          L.ox = ox;
          L.oz = oz;
          L.oyaw = wrapA(fy - baseYaw);
        }
      } else {
        // Swing (or nothing to hold): ease the offset left at lift-off back into the stride.
        L.on = false;
        const k = lockOk ? decay : 0;
        L.ox *= k; L.oz *= k; L.oyaw *= k;
        x += L.ox;
        ballZ += L.oz;
        fy += L.oyaw;
      }
      const ankle = ankleFromBall(0, ballY, pitch, FEET[fi], 0);
      const ext = fy - baseYaw;
      const oz = ankle.z;
      ankle.x = x + oz * Math.sin(ext);
      ankle.z = ballZ + oz * Math.cos(ext);
      footQuat(fy, pitch, FEETQ[fi]);
      if (stance) {
        // Lower the hips if a planted foot would be out of reach.
        const hx = side * DIM.hipX + sway - ankle.x;
        const dz = ankle.z;
        const L = LEG - 0.015;
        const dyMax = Math.sqrt(Math.max(0, L * L - hx * hx - dz * dz));
        hipsY = Math.min(hipsY, ankle.y + dyMax + (DIM.hipsY - DIM.hipJointY));
      }
    }
    p.hips.set(sway, hipsY, 0);

    const c1 = Math.cos(TAU * ph - 0.3);
    const kH = (0.1 + 0.08 * run) * amp;
    rot(p.q[B.hips], -0.35 * lean - 0.2 * land, -kH * c1, 0.035 * walkish * amp * Math.sin(TAU * ph), 'YXZ');
    rot(p.q[B.spine], -0.35 * lean - 0.1 * land, 0.9 * kH * c1, -0.3 * roll);
    const twist = clamp(0.035 * this.turnS, -0.14, 0.14);
    rot(p.q[B.chest], -0.3 * lean, 0.9 * kH * c1 + twist, 0);
    const look = clamp(this.turnS, -4, 4);
    rot(p.q[B.neck], 0.4 * lean + 0.1 * land, -0.35 * kH * c1 + 0.08 * look, 0);
    rot(p.q[B.head], 0.4 * lean, -0.35 * kH * c1 + 0.1 * look, -0.4 * roll, 'YXZ');

    const armAmp = Math.min(0.95, 0.2 + 0.07 * v + 0.25 * run) * amp;
    const lagA = 0.25;
    const elbow = lerp(0.2, 1.25, runish * amp) + 0.3 * run * amp;
    for (const s of SIDES) {
      const a = armAmp * Math.cos(TAU * (s < 0 ? ph - 0.5 : ph) - lagA);
      rot(p.q[SHD[s]], 0, s * 0.09 * a, 0);
      rot(p.q[UA[s]], a - 0.1 * runish * amp, 0, s * (0.11 + 0.05 * runish * amp));
      rot(p.q[FA[s]], elbow + Math.max(0, a) * (0.25 * runish + 0.35 * walkish), -s * 0.25, 0);
      rot(p.q[HD[s]], 0.12 + 0.25 * runish * amp, 0, 0);
    }
    for (const side of SIDES) {
      const fi = side < 0 ? 0 : 1;
      this.legIK(p, side, FEET[fi], FEETQ[fi], true, pole.set(side * 0.12, 0, -1));
    }
    return p;
  }

  private jump(p: Pose): Pose {
    p.reset();
    const vy = this.vy;
    const t = this.jumpT;
    // Three key poses: stretched takeoff, tucked apex, reaching down for the landing.
    const a = 1 - ramp(t, 0.06, 0.26);
    const fallK = vy < 0 ? ramp(-vy, 1, 7) : 0;
    const b = (1 - a) * (1 - fallK);
    const c = (1 - a) * fallK;
    const mix = (x: number, y: number, z: number) => a * x + b * y + c * z;
    p.hips.set(0, DIM.hipsY + mix(0.02, -0.02, 0), 0);
    rot(p.q[B.hips], mix(0.05, -0.12, 0.02), 0, 0);
    rot(p.q[B.spine], mix(0.08, -0.12, 0.04), 0, 0);
    rot(p.q[B.chest], mix(0.06, -0.06, 0.02), 0, 0);
    rot(p.q[B.neck], mix(-0.02, 0.12, -0.1), 0, 0);
    rot(p.q[B.head], mix(0.1, 0.06, -0.12), 0, 0);
    for (const s of SIDES) {
      const lead = s < 0;
      rot(p.q[SHD[s]], 0, 0, -s * mix(0.12, 0.02, 0.08));
      rot(p.q[UA[s]], mix(2.3, 0.45, 0.55), 0, s * mix(0.35, 1.0, 1.2), 'XYZ');
      rot(p.q[FA[s]], mix(0.25, 0.95, 0.55), -s * 0.25, 0);
      rot(p.q[HD[s]], mix(0.1, 0.25, 0.1), 0, -s * 0.12);
      // Legs (root space): pointed toes at takeoff; lead knee up, trail heel back at the top; reach down to land.
      tv.set(s * 0.09, lead ? 0.1 : 0.12, lead ? 0.06 : 0.12).multiplyScalar(a);
      tv.addScaledVector(tv2.set(s * 0.1, lead ? 0.52 : 0.36, lead ? -0.2 : 0.17), b);
      tv.addScaledVector(tv2.set(s * 0.11, lead ? 0.12 : 0.2, lead ? -0.1 : 0.08), c);
      const pitch = mix(-0.95, lead ? -0.15 : -0.6, lead ? 0.1 : -0.2);
      this.legIK(p, s, tv, footQuat(-s * 0.08, pitch, fq1), true, pole.set(s * 0.15, 0, -1));
    }
    return p;
  }

  private fall(p: Pose): Pose {
    p.reset();
    const t = this.t;
    const hard = ramp(-this.vy, 4, 14);
    p.hips.set(0, DIM.hipsY - 0.02, 0);
    rot(p.q[B.hips], 0.05, 0, 0.04 * Math.sin(t * 2.1));
    rot(p.q[B.spine], 0.05 + 0.05 * hard, 0, 0.03 * Math.sin(t * 2.3));
    rot(p.q[B.chest], 0.04, 0, 0);
    rot(p.q[B.neck], -0.12 - 0.08 * hard, 0, 0);
    rot(p.q[B.head], -0.1, 0, 0);
    for (const s of SIDES) {
      const w1 = t * 5.2 + s;
      rot(p.q[SHD[s]], 0, 0, -s * 0.08);
      rot(p.q[UA[s]], 0.25 + 0.25 * Math.sin(w1), 0, s * (1.35 + 0.2 * hard + 0.15 * Math.sin(t * 6.1 + 2 * s)));
      rot(p.q[FA[s]], 0.55 + 0.2 * Math.sin(w1 + 1), -s * 0.2, 0);
      rot(p.q[HD[s]], 0.1, 0, s * 0.2);
      const lp = t * 4.3 + (s < 0 ? 0 : Math.PI);
      tv.set(s * 0.13, 0.24 + 0.09 * Math.sin(lp), (s < 0 ? -0.1 : 0.1) + 0.05 * Math.cos(lp));
      this.legIK(p, s, tv, footQuat(-s * 0.1, -0.3, fq1), true, pole.set(s * 0.15, 0, -1));
    }
    return p;
  }

  private climb(p: Pose): Pose {
    p.reset();
    const W = this.cfg.wallDistance;
    const ph = this.climbPhase;
    const beta = 0.7;
    const R = 0.52;
    const moving = ramp(Math.abs(this.climbSpeed), 0.02, 0.3);
    const sw = Math.sin(TAU * ph);
    p.hips.set(0.03 * sw * moving, DIM.hipsY - 0.06, -(W - 0.25));
    rot(p.q[B.hips], -0.04, 0.06 * sw * moving, 0.05 * sw * moving);
    rot(p.q[B.spine], -0.08, -0.04 * sw * moving, -0.04 * sw * moving);
    rot(p.q[B.chest], -0.06, 0, 0);
    rot(p.q[B.neck], 0.18, 0.1 * sw * moving, 0);
    rot(p.q[B.head], 0.18 + 0.03 * Math.sin(this.t * 1.5), 0.12 * sw * moving, 0, 'YXZ');
    for (const s of SIDES) {
      // Hands.
      const u = frac(ph + (s < 0 ? 0 : 0.5));
      let y: number;
      let out = 0;
      const top = 1.78;
      if (u < beta) y = top - (R * u) / beta;
      else {
        const st = (u - beta) / (1 - beta);
        y = top - R + R * ramp(st, 0, 1);
        out = 0.12 * Math.sin(Math.PI * st);
      }
      rot(p.q[SHD[s]], 0, 0, -s * 0.3 * ramp(y, 1.4, 1.78));
      tv.set(s * 0.21, y, -(W - 0.07) + out);
      const hq = handQuat(s, tv2.set(s * 0.25, 1, 0), pv.set(0, 0, -1), hq1);
      this.armIK(p, s, tv, hq, true, pole.set(s * 0.8, -0.6, 0.25));
      // Feet: diagonal to the hands.
      const uf = frac(ph + (s < 0 ? 0.5 : 0));
      let yf: number;
      let outF = 0;
      const fTop = 0.58;
      if (uf < beta) yf = fTop - (R * uf) / beta;
      else {
        const st = (uf - beta) / (1 - beta);
        yf = fTop - R + R * ramp(st, 0, 1);
        outF = 0.1 * Math.sin(Math.PI * st);
      }
      tv.set(s * 0.14, yf, -(W - 0.17) + outF);
      this.legIK(p, s, tv, footQuat(-s * 0.15, 0.1, fq1), true, pole.set(s * 0.6, 0.2, -1));
    }
    return p;
  }

  private mantle(p: Pose): Pose {
    p.reset();
    const W = this.cfg.wallDistance;
    const pm = clamp(this.mantleT / this.cfg.mantleTime, 0, 1);
    const ledge = clamp(this.ledgeY - this.rootY, -0.2, 2.2);
    // The wall face, in root space, slides back as the root moves over the top.
    const face = -W + this.mantleFwd;
    const over = ramp(pm, 0.2, 0.62);
    const stand = ramp(pm, 0.58, 1);
    const bend = over * (1 - stand);
    p.hips.set(0, DIM.hipsY - 0.05 * (1 - stand) - 0.1 * bend, lerp(-(W - 0.25), -0.06, over) * (1 - stand));
    rot(p.q[B.hips], -0.24 * bend - 0.04 * (1 - stand), 0, 0);
    rot(p.q[B.spine], -0.2 * bend - 0.05 * (1 - stand), 0, 0);
    rot(p.q[B.chest], -0.1 * bend, 0, 0);
    rot(p.q[B.neck], 0.22 * (1 - over) + 0.32 * bend, 0, 0);
    rot(p.q[B.head], 0.15 * (1 - over) + 0.2 * bend, 0, 0);
    const handsOn = 1 - ramp(pm, 0.62, 0.92);
    for (const s of SIDES) {
      // Palms flat on the top, just past the edge.
      tv.set(s * 0.21, Math.max(ledge, 0.45) + 0.05, Math.min(face - 0.09, 0.1));
      const hq = handQuat(s, tv2.set(s * 0.15, -0.25, -1), pv.set(0, -1, 0.1), hq1);
      if (handsOn > 0.01) this.armIK(p, s, tv, hq, true, pole.set(s * 0.7, 0, 1));
      if (handsOn < 1) {
        // Arms swing back to hanging as the hands leave the ledge.
        const k = 1 - handsOn;
        p.q[UA[s]].slerp(rot(tq2, 0.1, 0, s * 0.13), k);
        p.q[FA[s]].slerp(rot(tq2, 0.28, -s * 0.25, 0), k);
        p.q[HD[s]].slerp(rot(tq2, 0.12, 0, 0), k);
      }
      // Lead (right) foot steps onto the top first, the other follows; both on the wall before that.
      const lead = s > 0;
      const wallFoot = tv.set(s * 0.13, Math.max(ledge - (lead ? 0.95 : 1.1), 0.08), face + 0.17);
      const onTop = ramp(pm, lead ? 0.25 : 0.5, lead ? 0.6 : 0.9);
      const step = tv2.set(s * 0.11, Math.max(ledge, 0) + DIM.ankleY + (lead ? 0 : 0.03), Math.min(face - 0.12, 0.02));
      const pos = tv3.lerpVectors(wallFoot, step, onTop);
      pos.lerp(tv.set(s * 0.105, DIM.ankleY, 0), stand);
      this.legIK(p, s, pos, footQuat(-s * 0.1, 0, fq1), true, pole.set(s * 0.25, 0.3, -1));
    }
    return p;
  }

  private swim(p: Pose): Pose {
    p.reset();
    const t = this.t;
    const go = ramp(this.speedS, 0.15, 1.3);
    const pitch = 1.18 * go;
    const ps = this.swimPhase;
    const WL = this.cfg.swimWaterline;
    // Pivot the body about the shoulder line, which sits just under the surface.
    const pivot = tv.set(0, DIM.shoulderY + 0.01, 0);
    rot(p.bodyQ, -pitch, 0, 0);
    const bob = 0.022 * Math.sin(TAU * ps + 0.6) * go + 0.015 * Math.sin(t * 2.2) * (1 - go);
    p.bodyPos.set(0, WL - 0.05 + bob, 0.18 * go).sub(tv2.copy(pivot).applyQuaternion(p.bodyQ));
    rot(p.q[B.hips], 0.05 * go, 0, 0);
    rot(p.q[B.spine], 0.08 * go, 0, 0);
    rot(p.q[B.chest], 0.1 * go, 0, 0);
    rot(p.q[B.neck], 0.5 * pitch - 0.05 * go, 0, 0);
    rot(p.q[B.head], 0.32 * pitch, 0, 0);
    // Breaststroke key poses: [upper-arm forward, out, elbow].
    const keys = [[2.6, 0.14, 0.05], [2.6, 0.14, 0.05], [1.75, 1.1, 0.8], [1.3, 0.5, 1.9], [2.6, 0.14, 0.05]];
    const kt = [0, 0.22, 0.52, 0.74, 1];
    let ki = 0;
    while (ki < 3 && ps > kt[ki + 1]) ki++;
    const f = ramp(ps, kt[ki], kt[ki + 1]);
    const ka = keys[ki];
    const kb = keys[ki + 1];
    const kick = ps < 0.45 ? 0 : ps < 0.75 ? ramp(ps, 0.45, 0.75) : 1 - ramp(ps, 0.75, 1);
    for (const s of SIDES) {
      const tw = t * 3.1 + (s < 0 ? 0 : 1.2);
      const ux = lerp(0.3 + 0.3 * Math.sin(tw), lerp(ka[0], kb[0], f), go);
      const uz = lerp(0.8 + 0.12 * Math.sin(tw), lerp(ka[1], kb[1], f), go);
      const el = lerp(0.7, lerp(ka[2], kb[2], f), go);
      rot(p.q[UA[s]], ux, 0, s * uz);
      rot(p.q[FA[s]], el, -s * 0.3, 0);
      rot(p.q[HD[s]], 0.15, 0, -s * lerp(0.4, 0.2, go));
      // Legs: eggbeater when treading, frog kick when swimming.
      const lt = t * 3 + (s < 0 ? 0 : Math.PI);
      const thX = lerp(0.45 + 0.28 * Math.sin(lt), 0.55 * kick, go);
      const thZ = lerp(0.18, 0.32 * kick + 0.04, go);
      const shX = lerp(-0.95 + 0.35 * Math.sin(lt + 1), -1.9 * kick, go);
      rot(p.q[TH[s]], thX, 0, s * thZ);
      rot(p.q[SH[s]], shX, 0, 0);
      rot(p.q[FT[s]], lerp(-0.3, lerp(-0.9, 0.35, kick), go), -s * 0.2 * kick, 0);
    }
    return p;
  }

  private bike(p: Pose): Pose {
    p.reset();
    const stopW = 1 - ramp(this.speedS, 0.15, 0.9);
    rot(p.bodyQ, 0, 0, -this.leanS + 0.11 * stopW);
    const c = this.crank;
    p.hips.set(-0.015 * stopW, BIKE.saddle.y + 0.115, BIKE.saddle.z - 0.01);
    const pedalSway = Math.sin(c) * (1 - stopW);
    rot(p.q[B.hips], -0.2, 0, 0.035 * pedalSway);
    rot(p.q[B.spine], -0.12, 0.02 * pedalSway, -0.03 * pedalSway);
    rot(p.q[B.chest], -0.08, 0, 0);
    rot(p.q[B.neck], 0.2, 0.08 * this.turnS, 0);
    rot(p.q[B.head], 0.16, 0.1 * this.turnS, 0.6 * this.leanS * 0.5, 'YXZ');
    // Grips follow the steering.
    steerQ.setFromAxisAngle(tv.subVectors(BIKE.headHi, BIKE.headLo).normalize(), this.steer);
    const pedL = PED_L;
    const pedR = PED_R;
    pedalPositions(c, pedL, pedR);
    for (const s of SIDES) {
      const grip = tv3.set(s * BIKE.grip.x, BIKE.grip.y, BIKE.grip.z).sub(BIKE.headLo).applyQuaternion(steerQ).add(BIKE.headLo);
      const wrist = tv4.copy(grip).add(tv2.set(-s * 0.005, 0.035, 0.05));
      const hq = handQuat(s, tv2.set(s * 0.12, -0.55, -0.85), pv.set(0, -1, 0.35), hq1);
      hq.premultiply(steerQ);
      rot(p.q[SHD[s]], 0, -s * 0.05, 0);
      this.armIK(p, s, wrist, hq, false, pole.set(s * 0.9, -0.45, 0.55));
      // Feet on the pedals; ankles bob a little through the stroke.
      const ped = s < 0 ? pedL : pedR;
      const ang = c + (s < 0 ? Math.PI : 0);
      const pitch = -0.12 + 0.12 * Math.sin(ang);
      const ankle = ankleFromBall(ped.z, ped.y + 0.014, pitch, tv5, s * 0.118);
      let fq = footQuat(0, pitch, fq1);
      if (s < 0 && stopW > 0.001) {
        // Stopped: left foot down on the ground beside the bike.
        const ground = toBody(p, tv.set(-0.3, DIM.ankleY, -0.02));
        ankle.lerp(ground, ramp(stopW, 0, 1));
        const down = footQuat(0.1, 0, fq2).premultiply(tq2.copy(p.bodyQ).invert());
        fq = down.slerp(fq, 1 - stopW);
      }
      this.legIK(p, s, ankle, fq, false, pole.set(s * 0.14, 0.35, -1));
    }
    return p;
  }
}

