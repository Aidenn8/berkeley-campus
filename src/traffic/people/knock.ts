/**
 * Slapstick knockdowns for the crowd (Scooter Chaos only). A bump plays out as a short, always-finite
 * timeline that ends with the person back on their feet:
 *
 *   light bump  (severity < 0.28): stumble (windmilling arms, half spin)          → react
 *   medium bump (< 0.55):          hop back and land on the bottom → sit dazed → rise → brush off → react
 *   hard hit:                      fly and tumble (back flips on the hardest) → slide → lie dazed
 *                                  → sit up dazed → rise → brush off → react
 *
 * "React" is a shaken fist, a "what?!" shrug or a pointed finger, with a shouted word over their head. Nothing
 * here hurts anyone: people land, sit a moment seeing stars, get up and walk on.
 *
 * Pure (no three.js): the simulation moves people by `knockMotion`, the renderer draws `knockBody` (a whole-body
 * tilt on the instance transform) and `knockPose` (the 16 joint values of anim.ts), so a knockdown costs no extra
 * draw calls.
 */
import { J, P, POSE } from './anim';

/** Knockdown phases, in order of a full tumble. */
export const KP = { stumble: 0, fly: 1, slide: 2, down: 3, sit: 4, rise: 5, brush: 6, react: 7, done: 8 } as const;
export type KnockPhase = (typeof KP)[keyof typeof KP];

/** Severity thresholds: below LIGHT a stumble, below HARD a fall onto the bottom, else a tumble. */
export const LIGHT = 0.28;
export const HARD = 0.55;
/** The longest knockdown (severity 1, slowest seed), seconds. Everyone is up and walking by then. */
export const MAX_KNOCK = 6.2;

export interface KnockSample {
  phase: KnockPhase;
  /** Progress through the phase, 0..1. */
  u: number;
  /** Seconds into the phase. */
  t: number;
}

/** Phase lengths (s) for a severity and a per-person seed (0..1). */
export function knockTimeline(sev: number, seed: number): [KnockPhase, number][] {
  const s = clamp(sev, 0, 1), r = clamp(seed, 0, 1);
  if (s < LIGHT) return [[KP.stumble, 0.75 + 0.35 * s / LIGHT], [KP.react, 1.3]];
  if (s < HARD) return [[KP.fly, 0.36], [KP.sit, 1.2 + 0.4 * r], [KP.rise, 0.55], [KP.brush, 0.6], [KP.react, 1.3]];
  return [
    [KP.fly, 0.42 + 0.38 * s], [KP.slide, 0.35], [KP.down, 0.85 + 0.55 * r], [KP.sit, 0.85],
    [KP.rise, 0.6], [KP.brush, 0.55], [KP.react, 1.3],
  ];
}

/** Total seconds the knockdown lasts. */
export function knockLength(sev: number, seed: number): number {
  let t = 0;
  for (const [, d] of knockTimeline(sev, seed)) t += d;
  return t;
}

/** Where in the timeline `t` seconds after the hit falls (phase done after the end). */
export function knockAt(sev: number, seed: number, t: number, out: KnockSample = { phase: KP.done, u: 1, t: 0 }): KnockSample {
  let acc = 0;
  const tl = knockTimeline(sev, seed);
  const tt = Number.isFinite(t) ? Math.max(0, t) : Infinity;
  for (const [ph, d] of tl) {
    if (tt < acc + d) { out.phase = ph; out.t = tt - acc; out.u = (tt - acc) / d; return out; }
    acc += d;
  }
  out.phase = KP.done; out.u = 1; out.t = tt - acc;
  return out;
}

/** Launch speed (m/s, along the hit) and how fast it dies away (1/s) by severity. */
export function launchSpeed(sev: number): number {
  const s = clamp(sev, 0, 1);
  return s < LIGHT ? 1.4 + 3 * s : s < HARD ? 2.2 + 4 * s : 2.5 + 8.5 * s;
}

/**
 * Ground speed multiplier for this moment (1 = the launch speed): flying keeps most of it, sliding loses it
 * fast, a stumble skids to a stop, everything after stands still.
 */
export function knockMotion(sev: number, smp: KnockSample): number {
  switch (smp.phase) {
    case KP.stumble: return Math.exp(-3.2 * smp.t);
    case KP.fly: return sev < HARD ? Math.exp(-3 * smp.t) : Math.exp(-0.7 * smp.t);
    case KP.slide: return Math.exp(-0.7 * 0.8) * Math.exp(-7 * smp.t) * (1 - smp.u);
    default: return 0;
  }
}

export interface KnockBody {
  /** Whole-body tilt about the hips (+ falls backward, head toward +z body space), radians. */
  tilt: number;
  /** Sideways roll, radians. */
  roll: number;
  /** Height of the hips' arc above their usual path (airborne), m. */
  air: number;
  /** Extra yaw on top of the person's facing (spinning while knocked), radians. */
  spin: number;
  /**
   * Squash and stretch along the body (1 = none): squashed on the hit and on landing, stretched in the air,
   * springing back. The renderer scales the body's length by `stretch` and its width by 1 / sqrt(stretch), so
   * the volume reads the same. Optional for older callers (treated as 1).
   */
  stretch?: number;
}

/**
 * A damped squash-and-stretch spring `t` seconds after an impact of amplitude `a` (0..1): squashed at once
 * (1 - a), overshooting into a stretch about 0.1 s later, settled by about 0.4 s. Pure, for tests.
 */
export function squashSpring(a: number, t: number): number {
  if (!(t >= 0) || !(a > 0)) return 1;
  return 1 - a * Math.exp(-t * 8.5) * Math.cos(t * 24);
}

const ease = (u: number) => 1 - (1 - u) * (1 - u);
const smooth = (u: number) => u * u * (3 - 2 * u);
function clamp(x: number, a: number, b: number): number { return x < a ? a : x > b ? b : x; }

/**
 * Whole-body motion for the renderer. `spin0` is the yaw offset the spin starts from (the person's facing at
 * the hit minus the facing they end up with), so the body turns continuously from where it was.
 */
export function knockBody(sev: number, seed: number, smp: KnockSample, spin0: number, out: KnockBody): KnockBody {
  const s = clamp(sev, 0, 1), u = smp.u, side = seed < 0.5 ? -1 : 1;
  out.tilt = 0; out.roll = 0; out.air = 0; out.spin = 0; out.stretch = 1;
  switch (smp.phase) {
    case KP.stumble: {
      // The bump: squash, then spring back.
      out.stretch = squashSpring(0.16 + 0.3 * s, smp.t);
      out.tilt = 0.38 * Math.sin(Math.PI * Math.min(1, u * 1.6)) * (1 - u * 0.6);
      out.roll = side * 0.22 * Math.sin(Math.PI * 3 * u) * (1 - u);
      out.spin = spin0 * (1 - ease(u));
      break;
    }
    case KP.fly: {
      if (s < HARD) {
        // A hop back and down onto the bottom.
        out.tilt = 0.35 * Math.sin(Math.PI * u);
        out.air = 0.22 * 4 * u * (1 - u);
        out.stretch = squashSpring(0.3 + 0.2 * s, smp.t);
      } else {
        const flips = s > 0.86 ? 1 : 0;
        out.tilt = (Math.PI / 2 + flips * Math.PI * 2) * ease(u);
        out.air = (0.3 + 1.0 * s) * 4 * u * (1 - u);
        out.roll = side * 0.35 * Math.sin(Math.PI * u);
        // Squashed by the hit, then stretched out along the flight as it springs back.
        out.stretch = squashSpring(0.32 + 0.12 * s, smp.t) + 0.1 * Math.sin(Math.PI * u) * smooth(Math.min(1, smp.t / 0.15));
      }
      out.spin = spin0 * (1 - ease(u));
      break;
    }
    case KP.slide:
      // Landing flat: a squash along the body that springs back while sliding.
      out.stretch = squashSpring(0.22, smp.t);
      out.tilt = Math.PI / 2;
      out.air = 0.06 * Math.sin(Math.PI * Math.min(1, u * 2)) * (1 - u);
      out.roll = side * 0.12 * (1 - u);
      break;
    case KP.down:
      out.tilt = Math.PI / 2;
      break;
    case KP.sit:
      // From lying, sit up in the first part (a fall onto the bottom is already sitting).
      out.tilt = s < HARD ? 0 : (Math.PI / 2) * (1 - smooth(Math.min(1, u / 0.45)));
      // Bump onto the bottom: squash on landing.
      if (s < HARD) out.stretch = squashSpring(0.28, smp.t);
      break;
    default:
      break;
  }
  return out;
}

const SPEECH: readonly string[] = ['HEY!', 'OI!', 'RUDE!', 'WATCH IT!', 'SERIOUSLY?!', 'MY LATTE!', 'DUDE!', 'UNBELIEVABLE', 'REALLY?!', 'I HAD A MIDTERM!', 'NOT COOL!', 'BRUH'];
const ONLOOKER: readonly string[] = ['WHOA!', 'OOF!', 'YIKES', 'OH NO', 'LOOK OUT!', 'HAHA', 'SCOOTER!'];

/** What a knocked person shouts when they get up (picked by seed). */
export function shoutFor(seed: number): string {
  return SPEECH[Math.floor(clamp(seed, 0, 0.9999) * SPEECH.length * 7) % SPEECH.length];
}

/** What a bystander says (picked by a 0..1 value). */
export function onlookerWord(r: number): string {
  return ONLOOKER[Math.floor(clamp(r, 0, 0.9999) * ONLOOKER.length)];
}

/** Which react a person does: 0 shaken fist, 1 "what?!" shrug, 2 pointing. */
export function reactKind(seed: number): number {
  return Math.floor((seed * 13.7) % 1 * 3);
}

/** Dazed (seeing stars): lying or sitting on the ground after a fall. */
export function dazed(smp: KnockSample): boolean {
  return smp.phase === KP.down || smp.phase === KP.sit;
}

// Poses ---------------------------------------------------------------------------------------------------

const A = new Float32Array(POSE);
const Bp = new Float32Array(POSE);

function stand(o: Float32Array): void {
  o.fill(0);
  o[P.hipL] = 0.02; o[P.kneeL] = -0.04; o[P.hipR] = 0.02; o[P.kneeR] = -0.04;
  o[P.shL] = 0.05; o[P.elL] = 0.18; o[P.shR] = 0.05; o[P.elR] = 0.18;
  o[P.armOut] = 0.08;
}

/** Sitting on the ground, legs out (one knee up), propped on the hands behind, head wobbling. */
function groundSit(o: Float32Array, t: number, seed: number): void {
  o.fill(0);
  o[P.hipL] = Math.PI / 2 - 0.12; o[P.kneeL] = -0.3;
  o[P.hipR] = Math.PI / 2 - 0.35 + 0.1 * seed; o[P.kneeR] = -1.05;
  o[P.shL] = -0.55; o[P.elL] = 0.05; o[P.shR] = -0.5; o[P.elR] = 0.1;
  o[P.armOut] = 0.28;
  o[P.pitch] = 0.22;
  // Dizzy: the head circles.
  o[P.headYaw] = 0.42 * Math.sin(t * 3.1 + seed * 9);
  o[P.headPitch] = 0.16 * Math.cos(t * 3.1 + seed * 9) - 0.05;
  o[P.dy] = 0.12 - J.hipY;
  o[P.dz] = 0.06;
  o[P.roll] = 0.06 * Math.sin(t * 1.7 + seed * 5);
}

/** Flat on the back, arms flung out, one knee up, a twitch of the legs now and then. */
function lying(o: Float32Array, t: number, seed: number): void {
  o.fill(0);
  const tw = Math.max(0, Math.sin(t * 5 + seed * 11)) ** 6;
  o[P.hipL] = 0.08 + 0.25 * tw; o[P.kneeL] = -0.12 - 0.3 * tw;
  o[P.hipR] = 0.55; o[P.kneeR] = -1.1;
  o[P.shL] = 0.15; o[P.elL] = 0.35; o[P.shR] = 0.25; o[P.elR] = 0.2;
  o[P.armOut] = 1.25;
  o[P.headYaw] = 0.5 * Math.sin(t * 1.3 + seed * 7);
  o[P.headPitch] = -0.1;
}

/** Arms windmilling, legs kicking (flying or stumbling). */
function flail(o: Float32Array, t: number, seed: number, k: number): void {
  const w = 15 + 4 * seed;
  o[P.shL] = 2.3 + 0.75 * Math.sin(t * w);
  o[P.shR] = 2.3 + 0.75 * Math.sin(t * w + 2.4);
  o[P.elL] = 0.45 + 0.3 * Math.sin(t * w * 0.7);
  o[P.elR] = 0.45 + 0.3 * Math.sin(t * w * 0.7 + 1);
  o[P.armOut] = 0.65;
  o[P.hipL] = 0.35 + 0.55 * Math.sin(t * 11 + seed * 4) * k;
  o[P.hipR] = 0.35 - 0.55 * Math.sin(t * 11 + seed * 4) * k;
  o[P.kneeL] = -0.75; o[P.kneeR] = -0.6;
  o[P.headPitch] = -0.35;
  o[P.headYaw] = 0.3 * Math.sin(t * 7);
}

function mix(into: Float32Array, from: Float32Array, k: number): void {
  if (k <= 0) return;
  for (let i = 0; i < POSE; i++) into[i] += (from[i] - into[i]) * Math.min(1, k);
}

/**
 * Writes the knocked person's pose into out[o .. o + 16). `time` is a running clock (s) for wobbles,
 * `seed` the person's seed.
 */
export function knockPose(out: Float32Array, o: number, sev: number, seed: number, smp: KnockSample, time: number): void {
  const s = clamp(sev, 0, 1), u = smp.u, t = time;
  const o2 = A;
  switch (smp.phase) {
    case KP.stumble: {
      stand(o2);
      flail(o2, t, seed, 1);
      // Staggering steps.
      const st = Math.sin(t * 13 + seed * 3);
      o2[P.hipL] = 0.4 * st; o2[P.hipR] = -0.4 * st;
      o2[P.kneeL] = -0.25 - 0.35 * Math.max(0, st); o2[P.kneeR] = -0.25 - 0.35 * Math.max(0, -st);
      o2[P.dy] = -0.05;
      o2[P.pitch] = 0.15;
      // Arms come down as they find their feet.
      stand(Bp);
      mix(o2, Bp, smooth(Math.max(0, (u - 0.55) / 0.45)));
      break;
    }
    case KP.fly: {
      stand(o2);
      flail(o2, t, seed, 1);
      if (s < HARD) {
        // Dropping onto the bottom.
        groundSit(Bp, t, seed);
        mix(o2, Bp, smooth(Math.min(1, u * 1.3)));
      }
      break;
    }
    case KP.slide: {
      stand(o2);
      flail(o2, t, seed, 1 - u);
      lying(Bp, t, seed);
      mix(o2, Bp, smooth(u));
      break;
    }
    case KP.down:
      lying(o2, t, seed);
      break;
    case KP.sit: {
      groundSit(o2, t, seed);
      if (s >= HARD) { lying(Bp, t, seed); mix(o2, Bp, 1 - smooth(Math.min(1, u / 0.45))); }
      break;
    }
    case KP.rise: {
      // Roll forward onto the feet and push up.
      groundSit(o2, t, seed);
      stand(Bp);
      const k = smooth(u);
      mix(o2, Bp, k);
      o2[P.pitch] += -0.75 * Math.sin(Math.PI * u);
      o2[P.shL] += 0.6 * Math.sin(Math.PI * u); o2[P.shR] += 0.6 * Math.sin(Math.PI * u);
      o2[P.headYaw] *= 1 - k;
      break;
    }
    case KP.brush: {
      // Patting the dust off, head down.
      stand(o2);
      const pat = Math.sin(t * 14);
      o2[P.shL] = 0.35 + 0.18 * pat; o2[P.shR] = 0.35 - 0.18 * pat;
      o2[P.elL] = 1.35 + 0.25 * pat; o2[P.elR] = 1.35 - 0.25 * pat;
      o2[P.armOut] = 0.25;
      o2[P.pitch] = -0.22;
      o2[P.headPitch] = 0.38;
      break;
    }
    case KP.react: {
      stand(o2);
      const kind = reactKind(seed);
      const inK = smooth(Math.min(1, u / 0.15)) * (1 - smooth(Math.max(0, (u - 0.8) / 0.2)));
      stand(Bp);
      if (kind === 0) {
        // Shaking a fist.
        Bp[P.shR] = 2.65; Bp[P.elR] = 0.95 + 0.4 * Math.sin(t * 17);
        Bp[P.shL] = 0.1; Bp[P.elL] = 0.5;
        Bp[P.pitch] = 0.05; Bp[P.headPitch] = -0.12;
        Bp[P.dy] = 0.015 * Math.sin(t * 17);
      } else if (kind === 1) {
        // "What?!": palms up, shoulders up.
        Bp[P.shL] = 0.35; Bp[P.shR] = 0.35; Bp[P.elL] = 1.45; Bp[P.elR] = 1.45;
        Bp[P.armOut] = 0.85;
        Bp[P.headPitch] = -0.08; Bp[P.headYaw] = 0.18 * Math.sin(t * 4);
        Bp[P.roll] = 0.06;
      } else {
        // Pointing at the culprit.
        Bp[P.shR] = 1.6; Bp[P.elR] = 0.04;
        Bp[P.shL] = 0.12; Bp[P.elL] = 1.2;
        Bp[P.pitch] = -0.04;
        Bp[P.twist] = 0.15;
      }
      mix(o2, Bp, inK);
      break;
    }
    default:
      stand(o2);
  }
  for (let i = 0; i < POSE; i++) out[o + i] = Number.isFinite(o2[i]) ? o2[i] : 0;
}

/** A bystander pointing at the commotion (blended over their own pose by `k`, 0..1). */
export function pointOver(out: Float32Array, o: number, k: number): void {
  if (k <= 0) return;
  const kk = Math.min(1, k);
  out[o + P.shR] += (1.55 - out[o + P.shR]) * kk;
  out[o + P.elR] += (0.06 - out[o + P.elR]) * kk;
}
