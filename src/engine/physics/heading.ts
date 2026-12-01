/**
 * How the body turns on foot. The heading eases toward the move direction with a top turn rate that falls with
 * speed (a quick pivot standing, a carve at a sprint) and a limited angular acceleration, so mouse-look noise and
 * key taps don't snap the body round in a frame. The run slows while the heading is far off the move direction,
 * and a near-reversal at speed brakes along the current line before the body turns (plant and turn).
 */
import { angleDiff, wrapAngle } from './geom';

/** Top turn rate (rad/s) standing / at a full sprint. */
export const TURN_RATE_STILL = 12;
export const TURN_RATE_SPRINT = 5;
/** Angular acceleration limit (rad/s²) standing / at a full sprint. */
const TURN_ACCEL_STILL = 100;
const TURN_ACCEL_SPRINT = 45;
/** Turn rate per radian of heading error (1/s): small errors close smoothly instead of at the top rate. */
const HEADING_K = 14;
/** Heading error (rad) and speed (m/s) above which a turn is a reversal: brake first, then pivot. */
export const REVERSAL_ANGLE = 2.2;
export const REVERSAL_SPEED = 3;

const ramp = (x: number, a: number, b: number) => Math.min(1, Math.max(0, (x - a) / (b - a)));

export function turnLimits(speed: number): { maxRate: number; maxAccel: number } {
  const k = ramp(speed, 1.5, 8.5);
  return { maxRate: TURN_RATE_STILL + (TURN_RATE_SPRINT - TURN_RATE_STILL) * k, maxAccel: TURN_ACCEL_STILL + (TURN_ACCEL_SPRINT - TURN_ACCEL_STILL) * k };
}

/** Fraction of the wanted speed kept while the heading is `absErr` radians off the move direction. */
export function cornerFactor(absErr: number): number {
  const t = ramp(absErr, 0.6, 2.6);
  return 1 - t * t * (3 - 2 * t);
}

export function isReversal(absErr: number, speed: number): boolean {
  return absErr > REVERSAL_ANGLE && speed > REVERSAL_SPEED;
}

export interface Heading {
  yaw: number;
  /** Current turn rate, rad/s (positive = turning left, yaw increasing). */
  rate: number;
}

/** Moves `h` toward `target` for one step at `speed` m/s. */
export function steerHeading(h: Heading, target: number, speed: number, dt: number): void {
  const { maxRate, maxAccel } = turnLimits(speed);
  const err = angleDiff(h.yaw, target);
  const a = Math.abs(err);
  // No faster than would let it stop on the target at the acceleration limit, so it never overshoots.
  const want = Math.sign(err) * Math.min(maxRate, HEADING_K * a, Math.sqrt(2 * maxAccel * a));
  const dr = maxAccel * dt;
  h.rate = h.rate < want ? Math.min(want, h.rate + dr) : Math.max(want, h.rate - dr);
  let step = h.rate * dt;
  if (step * err > 0 && Math.abs(step) >= a) {
    step = err;
    h.rate = 0;
  }
  h.yaw = wrapAngle(h.yaw + step);
  if (a < 1e-5 && Math.abs(h.rate) < 1e-3) {
    h.yaw = wrapAngle(target);
    h.rate = 0;
  }
}

/** Rotates the horizontal vector (x, z) by `angle` about +y (the yaw convention: forward = (-sin, -cos)). */
export function rotateXZ(v: { x: number; z: number }, angle: number): void {
  const c = Math.cos(angle), s = Math.sin(angle);
  const x = v.x * c + v.z * s;
  v.z = -v.x * s + v.z * c;
  v.x = x;
}
