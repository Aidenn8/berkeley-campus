/**
 * The electric kick scooter (Scooter Chaos). A small kinematic ride of its own that drives the player
 * controller's position, yaw and CharacterState from outside, so the walking controller is left as it is:
 * the mode swaps the player's step for `ScooterRide.step` while it runs and hands back on exit.
 *
 * Fast and twitchy: quick to speed, sharp steering that loosens with speed, hard brakes, a drift (Shift while
 * steering: the scooter slides, its heading leading the direction of travel), a hop (Space), and it flies
 * off kerbs and steps. Walls bounce it back (the rider wobbles, nobody gets hurt); `bounce` does the same for a car.
 */
import type { ControlInput } from './controller';
import type { PlayerController } from './controller';
import { makeContact, type Contact } from './world';
import { angleDiff, wrapAngle } from './geom';
import { GRAVITY, MAX_DT, STEP_UP, SWIM_DEPTH } from './constants';

export const SCOOTER = {
  /** Cruising top speed, m/s (a fast e-scooter). */
  top: 10,
  /** Shift on a straight: a little more. */
  turbo: 12.5,
  accel: 7.5,
  brake: 18,
  coast: 1.3,
  /** Steering rate at a standstill and at top speed, rad/s. */
  turnSlow: 4.2,
  turnFast: 2.3,
  /** Drifting: steering rate and how quickly the travel direction catches up with the heading (1/s). */
  turnDrift: 3.6,
  grip: 14,
  gripDrift: 2.2,
  hop: 5.4,
  /** Rider + scooter footprint radius, m. */
  radius: 0.42,
  height: 1.8,
} as const;

const SUBSTEP = 0.25;
const SNAP_DOWN = 0.3;

function approach(v: number, target: number, maxDelta: number): number {
  return v < target ? Math.min(target, v + maxDelta) : Math.max(target, v - maxDelta);
}

export interface RideEvents {
  /** Landed this step after this many seconds in the air. */
  landed: number;
  /** Hit a wall this step at this speed into it (m/s). */
  bonk: number;
  /** Left the ground this step (hop or off an edge). */
  launched: boolean;
}

export class ScooterRide {
  /** Ground speed, m/s (never negative). */
  speed = 0;
  /** Direction of travel (yaw convention); differs from the heading while drifting. */
  travel = 0;
  vy = 0;
  air = false;
  airTime = 0;
  drifting = false;
  /** Wobble after a bump, seconds left. */
  wobble = 0;
  /** Lean into turns, radians (+ = right). */
  lean = 0;
  /** Bounce velocity from a wall or car (m/s), dying away. */
  private shoveX = 0;
  private shoveZ = 0;
  readonly events: RideEvents = { landed: 0, bonk: 0, launched: false };
  private readonly contact: Contact = makeContact();

  constructor(readonly pc: PlayerController) {
    this.travel = pc.yaw;
  }

  /** Starts riding from the controller's current state (keeps the speed it was moving at). */
  begin(): void {
    const v = this.pc.velocity;
    const fx = -Math.sin(this.pc.yaw), fz = -Math.cos(this.pc.yaw);
    this.speed = Math.max(0, v.x * fx + v.z * fz);
    this.travel = this.pc.yaw;
    this.vy = 0;
    this.air = false;
    this.airTime = 0;
    this.shoveX = this.shoveZ = 0;
    this.wobble = 0;
  }

  /** Knocked back (a car, a wall): a push of `strength` m/s along (nx, nz), most speed lost, a wobble. */
  bounce(nx: number, nz: number, strength: number): void {
    const l = Math.hypot(nx, nz) || 1;
    this.shoveX = (nx / l) * strength;
    this.shoveZ = (nz / l) * strength;
    this.speed *= 0.25;
    this.wobble = 0.9;
  }

  step(dtIn: number, input: ControlInput): void {
    const dt = Math.min(MAX_DT, dtIn);
    const ev = this.events;
    ev.landed = 0; ev.bonk = 0; ev.launched = false;
    if (!(dt > 0)) return;
    const pc = this.pc, p = pc.position, ph = pc.physics;
    if (!Number.isFinite(pc.yaw)) pc.yaw = 0;
    if (!Number.isFinite(p.x + p.y + p.z) || p.y < ph.source.heightAt(p.x, p.z) - 2) this.respawn();
    const prevYaw = pc.yaw;

    // Wish direction relative to the camera (as on the bike).
    let mx = Number.isFinite(input.moveX) ? input.moveX : 0;
    let my = Number.isFinite(input.moveY) ? input.moveY : 0;
    const m0 = Math.hypot(mx, my);
    if (m0 > 1) { mx /= m0; my /= m0; }
    const mag = Math.min(1, m0);
    const cy = Number.isFinite(input.camYaw) ? input.camYaw : pc.yaw;
    const s = Math.sin(cy), c = Math.cos(cy);
    const wx = -s * my + c * mx, wz = -c * my - s * mx;
    const braking = my < -0.3 && Math.abs(mx) < 0.3;

    let steerD = 0;
    if (!this.air) {
      if (mag > 0.05 && !braking) {
        const target = Math.atan2(-wx, -wz);
        const d = angleDiff(pc.yaw, target);
        steerD = d;
        this.drifting = input.sprint && Math.abs(d) > 0.35 && this.speed > 5;
        const k = Math.min(1, this.speed / SCOOTER.top);
        const rate = this.drifting ? SCOOTER.turnDrift : SCOOTER.turnSlow + (SCOOTER.turnFast - SCOOTER.turnSlow) * k;
        const maxTurn = rate * dt;
        pc.yaw = wrapAngle(pc.yaw + Math.max(-maxTurn, Math.min(maxTurn, d)));
        const dot = Math.cos(angleDiff(pc.yaw, target));
        const top = input.sprint && !this.drifting && Math.abs(d) < 0.3 ? SCOOTER.turbo : SCOOTER.top;
        const want = top * mag * Math.max(0.3, dot);
        this.speed = approach(this.speed, want, (want > this.speed ? SCOOTER.accel : SCOOTER.brake * 0.35) * dt);
        // A drift scrubs a little speed.
        if (this.drifting) this.speed = Math.max(0, this.speed - 1.2 * dt);
      } else if (braking) {
        this.drifting = false;
        this.speed = approach(this.speed, 0, SCOOTER.brake * dt);
      } else {
        this.drifting = false;
        this.speed = approach(this.speed, 0, SCOOTER.coast * dt);
      }
      // Travel direction follows the heading: tight with grip, loose in a drift.
      const grip = this.drifting ? SCOOTER.gripDrift : SCOOTER.grip;
      this.travel = wrapAngle(this.travel + angleDiff(this.travel, pc.yaw) * (1 - Math.exp(-grip * dt)));
      if (input.jumpPressed) {
        this.vy = SCOOTER.hop;
        this.air = true;
        this.airTime = 0;
        ev.launched = true;
      }
    } else {
      this.drifting = false;
      // A little air control.
      if (mag > 0.05) {
        const target = Math.atan2(-wx, -wz);
        const d = angleDiff(pc.yaw, target);
        pc.yaw = wrapAngle(pc.yaw + Math.max(-1.2 * dt, Math.min(1.2 * dt, d)));
      }
    }

    // Shove from a bump dies away fast.
    const sk = Math.exp(-5 * dt);
    this.shoveX *= sk; this.shoveZ *= sk;
    if (this.wobble > 0) this.wobble = Math.max(0, this.wobble - dt);

    const v = pc.velocity;
    v.x = -Math.sin(this.travel) * this.speed + this.shoveX;
    v.z = -Math.cos(this.travel) * this.speed + this.shoveZ;

    const y0 = p.y;
    // Horizontal move in substeps with wall push-out.
    const dist = Math.hypot(v.x, v.z) * dt;
    const n = Math.max(1, Math.ceil(dist / SUBSTEP));
    const sub = dt / n;
    let follow = !this.air;
    for (let i = 0; i < n; i++) {
      const px = p.x, pz = p.z;
      p.x += v.x * sub;
      p.z += v.z * sub;
      if (ph.pushOut(p, SCOOTER.radius, SCOOTER.height, this.contact)) {
        const ct = this.contact;
        const vn = v.x * ct.nx + v.z * ct.nz;
        if (vn < 0) {
          if (-vn > 3) {
            // Bonk: bounce back off the wall.
            ev.bonk = Math.max(ev.bonk, -vn);
            this.bounce(ct.nx, ct.nz, Math.min(6, -vn * 0.45));
            v.x = this.shoveX; v.z = this.shoveZ;
          } else {
            v.x -= vn * ct.nx; v.z -= vn * ct.nz;
            // Keep scraping along the wall at the remaining speed.
            const along = Math.hypot(v.x, v.z);
            if (along > 0.1) this.travel = Math.atan2(-v.x, -v.z);
            this.speed = Math.min(this.speed, along);
          }
        }
      }
      // Deep water is a wall too (no swimming on a scooter).
      const surface = ph.waterAt(p.x, p.z);
      if (surface !== null && surface - ph.groundAt(p.x, p.z, surface) > SWIM_DEPTH * 0.6) {
        p.x = px; p.z = pz;
        ev.bonk = Math.max(ev.bonk, this.speed);
        this.bounce(-v.x, -v.z, Math.min(5, this.speed * 0.4));
        break;
      }
      this.clampBounds();
      if (follow) {
        const ground = ph.groundAt(p.x, p.z, p.y + STEP_UP);
        if (ground >= p.y - SNAP_DOWN) p.y = ground;
        else {
          // Off a kerb or a step: fly.
          follow = false;
          this.air = true;
          this.airTime = 0;
          this.vy = Math.min(1.2, this.speed * 0.08);
          ev.launched = true;
        }
      }
    }

    if (this.air) {
      this.airTime += dt;
      this.vy -= GRAVITY * 0.92 * dt;
      p.y += this.vy * dt;
      if (this.vy <= 0) {
        const ground = ph.groundAt(p.x, p.z, Math.max(y0, p.y) + STEP_UP);
        if (p.y <= ground) {
          p.y = ground;
          ev.landed = this.airTime;
          this.vy = 0;
          this.air = false;
        }
      }
    } else this.vy = 0;
    v.y = this.vy;

    if (!Number.isFinite(p.x + p.y + p.z)) this.respawn();
    // Remember safe ground now and then (respawn spot for a fall through the world).
    if (!this.air && ph.capsuleFree(p.x, p.y, p.z, SCOOTER.radius, SCOOTER.height)) pc.lastSafe.copy(p);

    // State for the rig and the camera.
    const st = pc.state;
    const raw = angleDiff(prevYaw, pc.yaw) / dt;
    st.turnRate += (raw - st.turnRate) * (1 - Math.exp(-dt * 10));
    const hs = Math.hypot(v.x, v.z);
    const leanTarget = Math.max(-0.42, Math.min(0.42, (-st.turnRate * hs) / 9.81 * 0.9 + (this.drifting ? -Math.sign(steerD) * 0.12 : 0)));
    this.lean += (leanTarget - this.lean) * (1 - Math.exp(-dt * 8));
    st.lean = this.lean;
    st.speed = hs;
    st.vy = this.vy;
    st.grounded = !this.air;
    st.climbSpeed = 0;
    st.mode = 'bike';
  }

  private clampBounds(): void {
    const b = this.pc.physics.source.meta.bounds, r = SCOOTER.radius, p = this.pc.position;
    if (p.x < b.minX + r) p.x = b.minX + r; else if (p.x > b.maxX - r) p.x = b.maxX - r;
    if (p.z < b.minZ + r) p.z = b.minZ + r; else if (p.z > b.maxZ - r) p.z = b.maxZ - r;
  }

  private respawn(): void {
    const s = this.pc.lastSafe;
    if (Number.isFinite(s.x + s.y + s.z)) this.pc.position.copy(s);
    else { const sp = this.pc.physics.source.meta.spawn; this.pc.teleport(sp.x, sp.z, this.pc.yaw); }
    this.speed = 0; this.vy = 0; this.air = false; this.shoveX = this.shoveZ = 0;
  }
}
