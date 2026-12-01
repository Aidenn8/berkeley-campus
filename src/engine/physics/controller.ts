/**
 * Kinematic player controller: walk / sprint / jump / climb / mantle / swim / bike against a PhysicsWorld.
 * Fills a CharacterState every step for the character rig.
 */
import * as THREE from 'three';
import type { CharacterState } from '../../character/types';
import { makeContact, makeWallHit, type Contact, type PhysicsWorld, type WallHit } from './world';
import { angleDiff, wrapAngle } from './geom';
import { cornerFactor, isReversal, rotateXZ, steerHeading, type Heading } from './heading';
import {
  BIKE_HOP, GRAVITY, JUMP_SPEED, MAX_DT, PLAYER_HEIGHT, PLAYER_RADIUS, SPEED, STEP_UP, SWIM_DEPTH,
} from './constants';

export interface ControlInput {
  /** Desired move relative to the camera: x = right, y = forward; vector length ≤ 1 (joystick may be partial). */
  moveX: number;
  moveY: number;
  sprint: boolean;
  jumpHeld: boolean;
  /** Jump pressed this frame (edge). */
  jumpPressed: boolean;
  /** Camera yaw, three.js rotation.y convention: forward = (-sin yaw, 0, -cos yaw). */
  camYaw: number;
}

export type Phase = 'ground' | 'air' | 'climb' | 'mantle' | 'swim';

const ACCEL = 30;
const DECEL = 25;
const AIR_ACCEL = 6;
const SWIM_ACCEL = 8;
const TURN_RATE = 12;
const SNAP_DOWN = 0.5;
const SUBSTEP = 0.3;
const BIKE_ACCEL = 6;
const BIKE_BRAKE = 12;
const BIKE_COAST = 1.5;
const BIKE_TURN_SLOW = 2.4;
const BIKE_TURN_FAST = 1.1;
const MANTLE_TIME = 0.45;
const CLIMB_REACH = 0.2;
const CLIMB_HOLD = 0.35;
const CLIMB_GAP = 0.02;
const HAND = 0.75;
const SWIM_FLOAT = 1.25;

function approach(v: number, target: number, maxDelta: number): number {
  return v < target ? Math.min(target, v + maxDelta) : Math.max(target, v - maxDelta);
}

function smoothstep(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

export class PlayerController {
  /** Feet position. */
  readonly position = new THREE.Vector3();
  /** three.js rotation.y; 0 faces -z (north). */
  yaw = 0;
  readonly velocity = new THREE.Vector3();
  readonly state: CharacterState = { mode: 'idle', speed: 0, vy: 0, grounded: true, climbSpeed: 0, lean: 0, turnRate: 0 };
  readonly lastSafe = new THREE.Vector3();
  readonly radius: number;
  readonly height: number;

  private phase: Phase = 'ground';
  private bike = false;
  private bikeSpeed = 0;
  private readonly normal = new THREE.Vector3();
  private readonly mantleFrom = new THREE.Vector3();
  private readonly mantleTo = new THREE.Vector3();
  private mantleT = 0;
  private regrab = 0;
  private safeTimer = 0;
  private groundedTime = 0;
  private climbSpeed = 0;
  private lean = 0;
  private sprinting = false;
  /** On-foot heading and its turn rate (see heading.ts). */
  private readonly heading: Heading = { yaw: 0, rate: 0 };
  private readonly contact: Contact = makeContact();
  private readonly frameContact: Contact = makeContact();
  private readonly wall: WallHit = makeWallHit();
  private readonly wall2: WallHit = makeWallHit();

  constructor(readonly physics: PhysicsWorld, opts: { radius?: number; height?: number } = {}) {
    this.radius = opts.radius ?? PLAYER_RADIUS;
    this.height = opts.height ?? PLAYER_HEIGHT;
    const sp = physics.source.meta.spawn;
    this.teleport(sp.x, sp.z, sp.yaw);
  }

  get onBike(): boolean {
    return this.bike;
  }

  /** Wall normal while climbing (unit, horizontal), else null. */
  get climbNormal(): THREE.Vector3 | null {
    return this.phase === 'climb' ? this.normal : null;
  }

  /** Internal movement phase (ground / air / climb / mantle / swim). */
  get currentPhase(): Phase {
    return this.phase;
  }

  teleport(x: number, z: number, yaw?: number): void {
    const p = this.physics.resolveTeleport(x, z, this.radius, this.height);
    this.position.copy(p);
    this.velocity.set(0, 0, 0);
    this.phase = 'ground';
    this.bikeSpeed = 0;
    this.mantleT = 0;
    this.climbSpeed = 0;
    if (yaw !== undefined && Number.isFinite(yaw)) this.yaw = wrapAngle(yaw);
    this.lastSafe.copy(p);
    this.safeTimer = 0;
    this.groundedTime = 0;
    this.fillState(0, this.yaw);
  }

  setBike(on: boolean): void {
    if (on && (this.phase === 'climb' || this.phase === 'mantle' || this.phase === 'swim')) return;
    if (on === this.bike) return;
    this.bike = on;
    if (on) {
      const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
      this.bikeSpeed = Math.max(0, this.velocity.x * fx + this.velocity.z * fz);
    }
  }

  step(dtIn: number, input: ControlInput): void {
    const dt = Math.min(MAX_DT, dtIn);
    if (!(dt > 0)) return;
    const p = this.position;
    if (!Number.isFinite(this.yaw)) this.yaw = 0;
    // Fell through the world (or was moved there): back to the last safe point before anything else.
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(p.z) || p.y < this.physics.source.heightAt(p.x, p.z) - 2) {
      this.respawn();
    }
    const prevYaw = this.yaw;
    this.regrab = Math.max(0, this.regrab - dt);
    this.sprinting = input.sprint;

    // Camera-relative wish direction (length = stick magnitude, ≤ 1).
    let mx = Number.isFinite(input.moveX) ? input.moveX : 0;
    let my = Number.isFinite(input.moveY) ? input.moveY : 0;
    const m0 = Math.hypot(mx, my);
    if (m0 > 1) {
      mx /= m0;
      my /= m0;
    }
    const mag = Math.min(1, m0);
    const cy = Number.isFinite(input.camYaw) ? input.camYaw : this.yaw;
    const s = Math.sin(cy), c = Math.cos(cy);
    const wx = -s * my + c * mx;
    const wz = -c * my - s * mx;

    switch (this.phase) {
      case 'ground':
        if (this.bike) this.stepBikeGround(dt, wx, wz, mag, input);
        else this.stepGround(dt, wx, wz, mag, input);
        break;
      case 'air':
        this.stepAir(dt, wx, wz, mag, input);
        break;
      case 'climb':
        this.stepClimb(dt, mx, my, input);
        break;
      case 'mantle':
        this.stepMantle(dt);
        break;
      case 'swim':
        this.stepSwim(dt, wx, wz, mag, input);
        break;
    }

    if (this.phase === 'ground' || this.phase === 'air') this.checkEnterWater();
    this.clampBounds();

    const terrain = this.physics.source.heightAt(p.x, p.z);
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(p.z) || p.y < terrain - 2) this.respawn();

    if (this.phase === 'ground') {
      this.groundedTime += dt;
      this.safeTimer += dt;
      if (this.safeTimer >= 0.5 && this.groundedTime >= 0.25) {
        this.safeTimer = 0;
        if (this.physics.capsuleFree(p.x, p.y, p.z, this.radius, this.height)) this.lastSafe.copy(p);
      }
    } else {
      this.groundedTime = 0;
    }
    this.fillState(dt, prevYaw);
  }

  // ---- phases ----

  private stepGround(dt: number, wx: number, wz: number, mag: number, input: ControlInput): void {
    this.steerGround(dt, wx, wz, mag, input.sprint ? SPEED.sprint : SPEED.walk);
    if (input.jumpPressed) {
      if (this.tryStartClimb(wx, wz, mag)) return;
      this.velocity.y = JUMP_SPEED;
      this.phase = 'air';
      this.stepAirMotion(dt, input);
      return;
    }
    this.velocity.y = 0;
    this.moveHorizontal(dt, true);
  }

  /**
   * On-foot steering: the body turns toward the move direction at a speed-limited rate and the run follows the
   * body (the velocity turns with it, so the feet don't skate sideways). Far off the move direction the run
   * slows; a near-reversal at speed brakes along the current line first and pivots once slow.
   */
  private steerGround(dt: number, wx: number, wz: number, mag: number, speed: number): void {
    const v = this.velocity;
    const hs = Math.hypot(v.x, v.z);
    const h = this.heading;
    if (h.yaw !== this.yaw) { h.yaw = this.yaw; h.rate = 0; }
    if (mag <= 0.05) {
      h.rate = 0;
      this.accelerate(0, 0, DECEL * dt);
      return;
    }
    const target = Math.atan2(-wx, -wz);
    if (isReversal(Math.abs(angleDiff(this.yaw, target)), hs)) {
      h.rate = 0;
      this.accelerate(0, 0, DECEL * dt);
      return;
    }
    const prevYaw = this.yaw;
    steerHeading(h, target, hs, dt);
    this.yaw = h.yaw;
    // Grip: a run already heading the way the body faced turns with the body.
    if (hs > 0.1 && Math.abs(angleDiff(prevYaw, Math.atan2(-v.x, -v.z))) < 0.6) rotateXZ(v, angleDiff(prevYaw, this.yaw));
    const want = speed * mag * cornerFactor(Math.abs(angleDiff(this.yaw, target)));
    this.accelerate(-Math.sin(this.yaw) * want, -Math.cos(this.yaw) * want, ACCEL * dt);
  }

  private stepBikeGround(dt: number, wx: number, wz: number, mag: number, input: ControlInput): void {
    const braking = input.moveY < -0.3 && Math.abs(input.moveX) < 0.3;
    if (mag > 0.05 && !braking) {
      const target = Math.atan2(-wx, -wz);
      const k = Math.min(1, this.bikeSpeed / SPEED.bike);
      const maxTurn = (BIKE_TURN_SLOW + (BIKE_TURN_FAST - BIKE_TURN_SLOW) * k) * dt;
      const d = angleDiff(this.yaw, target);
      this.yaw = wrapAngle(this.yaw + Math.max(-maxTurn, Math.min(maxTurn, d)));
      const dot = Math.cos(angleDiff(this.yaw, target));
      const want = SPEED.bike * mag * Math.max(0.25, dot);
      this.bikeSpeed = approach(this.bikeSpeed, want, (want > this.bikeSpeed ? BIKE_ACCEL : BIKE_BRAKE * 0.5) * dt);
    } else if (braking) {
      this.bikeSpeed = approach(this.bikeSpeed, 0, BIKE_BRAKE * dt);
    } else {
      this.bikeSpeed = approach(this.bikeSpeed, 0, BIKE_COAST * dt);
    }
    const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
    this.velocity.x = fx * this.bikeSpeed;
    this.velocity.z = fz * this.bikeSpeed;
    if (input.jumpPressed) {
      this.velocity.y = BIKE_HOP;
      this.phase = 'air';
      this.stepAirMotion(dt, input);
      return;
    }
    this.velocity.y = 0;
    this.moveHorizontal(dt, true);
    this.bikeSpeed = Math.max(0, this.velocity.x * fx + this.velocity.z * fz);
  }

  private stepAir(dt: number, wx: number, wz: number, mag: number, input: ControlInput): void {
    if (!this.bike) {
      this.turnToward(wx, wz, mag, TURN_RATE * 0.5 * dt);
      if (mag > 0.05) {
        const speed = Math.max(input.sprint ? SPEED.sprint : SPEED.walk, 0);
        this.accelerate(wx * speed, wz * speed, AIR_ACCEL * dt);
      }
      if (input.jumpPressed && this.tryStartClimb(wx, wz, mag)) return;
    }
    this.stepAirMotion(dt, input, wx, wz, mag);
  }

  /** Gravity, horizontal move, auto-grab of climbable walls, landing. */
  private stepAirMotion(dt: number, input: ControlInput, wx = 0, wz = 0, mag = 0): void {
    const p = this.position;
    const v = this.velocity;
    const g = v.y > 0 && !input.jumpHeld && !this.bike ? GRAVITY * 1.6 : GRAVITY;
    v.y -= g * dt;
    const prevY = p.y;
    this.moveHorizontal(dt, false);
    const fc = this.frameContact;
    if (!this.bike && this.regrab === 0 && fc.hit && fc.climbable && mag > 0.1 && fc.yMax > p.y + STEP_UP) {
      const into = (wx * -fc.nx + wz * -fc.nz) / mag;
      if (into > 0.6 && this.physics.nearestWall(p.x, p.z, p.y + STEP_UP + 0.05, p.y + this.height, this.radius + CLIMB_REACH, true, this.wall)) {
        this.startClimb(this.wall);
        return;
      }
    }
    p.y += v.y * dt;
    if (v.y <= 0) {
      const ground = this.physics.groundAt(p.x, p.z, Math.max(prevY, p.y) + STEP_UP);
      if (p.y <= ground) {
        p.y = ground;
        v.y = 0;
        this.phase = 'ground';
        if (this.bike) {
          const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
          this.bikeSpeed = Math.max(0, v.x * fx + v.z * fz);
        }
      }
    }
  }

  private stepClimb(dt: number, mx: number, my: number, input: ControlInput): void {
    const p = this.position;
    const v = this.velocity;
    const n = this.normal;
    if (input.jumpPressed) {
      // Let go with a small push away from the wall.
      v.set(n.x * 2.5, 4, n.z * 2.5);
      this.phase = 'air';
      this.regrab = 0.4;
      this.climbSpeed = 0;
      return;
    }
    let vyc = my * SPEED.climb, lat = mx * SPEED.climb;
    const sp = Math.hypot(vyc, lat);
    if (sp > SPEED.climb) {
      vyc *= SPEED.climb / sp;
      lat *= SPEED.climb / sp;
    }
    // Sideways along the wall: right of the facing direction (-n) is (n.z, -n.x).
    p.x += n.z * lat * dt;
    p.z += -n.x * lat * dt;
    const w = this.wall;
    if (!this.physics.nearestWall(p.x, p.z, p.y + 0.1, p.y + this.height, this.radius + CLIMB_HOLD, true, w)) {
      this.phase = 'air';
      v.set(0, 0, 0);
      this.climbSpeed = 0;
      return;
    }
    this.attachTo(w);
    this.physics.pushOut(p, this.radius, this.height);
    let newY = p.y + vyc * dt;
    if (vyc > 0) {
      const hand = newY + HAND * this.height;
      if (!this.physics.nearestWall(p.x, p.z, hand, hand + 0.05, this.radius + CLIMB_HOLD, true, this.wall2)) {
        const top = w.yMax;
        if (this.tryMantle(w, top)) return;
        const maxY = top - HAND * this.height;
        if (newY > maxY) {
          newY = Math.max(p.y, maxY);
          vyc = 0;
        }
      }
    } else if (vyc < 0) {
      const ground = this.physics.groundAt(p.x, p.z, p.y + 0.05);
      if (newY <= ground) {
        p.y = ground;
        v.set(0, 0, 0);
        this.phase = 'ground';
        this.climbSpeed = 0;
        return;
      }
    }
    p.y = newY;
    v.set(n.z * lat, vyc, -n.x * lat);
    this.climbSpeed = (vyc < 0 ? -1 : 1) * Math.hypot(vyc, lat);
  }

  private stepMantle(dt: number): void {
    this.mantleT += dt / MANTLE_TIME;
    const k = Math.min(1, this.mantleT);
    const a = this.mantleFrom, b = this.mantleTo;
    const ky = smoothstep(0, 0.6, k), kxz = smoothstep(0.45, 1, k);
    this.position.set(a.x + (b.x - a.x) * kxz, a.y + (b.y - a.y) * ky, a.z + (b.z - a.z) * kxz);
    this.velocity.set(0, 0, 0);
    if (k >= 1) {
      this.position.copy(b);
      this.phase = 'ground';
      this.mantleT = 0;
    }
  }

  private stepSwim(dt: number, wx: number, wz: number, mag: number, input: ControlInput): void {
    const p = this.position;
    const v = this.velocity;
    const surface = this.physics.waterAt(p.x, p.z);
    const bottom = surface !== null ? this.physics.groundAt(p.x, p.z, surface) : -Infinity;
    if (surface === null || surface - bottom < SWIM_DEPTH - 0.1) {
      this.leaveWater();
      return;
    }
    const target = surface - SWIM_FLOAT;
    p.y += (target - p.y) * Math.min(1, dt * 5);
    v.y = 0;
    this.turnToward(wx, wz, mag, TURN_RATE * 0.6 * dt);
    const speed = input.sprint ? SPEED.swimSprint : SPEED.swim;
    this.accelerate(wx * speed, wz * speed, SWIM_ACCEL * dt);
    this.moveHorizontal(dt, false);
    // Climb out onto a low edge (pool / pond wall) when swimming into it.
    const fc = this.frameContact;
    if (fc.hit && fc.climbable && mag > 0.1 && fc.yMax <= surface + 1.2) {
      const into = (wx * -fc.nx + wz * -fc.nz) / mag;
      if (into > 0.6 && this.physics.nearestWall(p.x, p.z, p.y, p.y + this.height + 1.5, this.radius + CLIMB_REACH, true, this.wall)) {
        this.attachTo(this.wall);
        if (this.tryMantle(this.wall, this.wall.yMax)) return;
        this.phase = 'swim';
      }
    }
  }

  // ---- helpers ----

  private leaveWater(): void {
    const p = this.position;
    const ground = this.physics.groundAt(p.x, p.z, p.y + STEP_UP);
    if (ground >= p.y - SNAP_DOWN) {
      p.y = ground;
      this.phase = 'ground';
    } else {
      this.phase = 'air';
    }
    this.velocity.y = 0;
  }

  private checkEnterWater(): void {
    const p = this.position;
    const surface = this.physics.waterAt(p.x, p.z);
    if (surface === null || p.y >= surface - 1.0) return;
    const bottom = this.physics.groundAt(p.x, p.z, surface);
    if (surface - bottom <= SWIM_DEPTH) return;
    if (this.bike) this.bike = false;
    this.bikeSpeed = 0;
    this.phase = 'swim';
    this.velocity.y = 0;
    this.velocity.x *= 0.5;
    this.velocity.z *= 0.5;
  }

  private tryStartClimb(wx: number, wz: number, mag: number): boolean {
    if (this.bike) return false;
    const p = this.position;
    let fx: number, fz: number;
    if (mag > 0.1) {
      fx = wx / mag;
      fz = wz / mag;
    } else {
      fx = -Math.sin(this.yaw);
      fz = -Math.cos(this.yaw);
    }
    const w = this.wall;
    if (!this.physics.nearestWall(p.x, p.z, p.y + STEP_UP + 0.05, p.y + this.height, this.radius + CLIMB_REACH, true, w)) return false;
    if (fx * -w.nx + fz * -w.nz < 0.5) return false;
    this.startClimb(w);
    return true;
  }

  private startClimb(w: WallHit): void {
    this.phase = 'climb';
    this.velocity.set(0, 0, 0);
    this.climbSpeed = 0;
    this.attachTo(w);
    // A low ledge: the hands are already above its top, so pull up straight away.
    const p = this.position;
    if (p.y + HAND * this.height >= w.yMax) {
      const hand = p.y + HAND * this.height;
      if (!this.physics.nearestWall(p.x, p.z, hand, hand + 0.05, this.radius + CLIMB_HOLD, true, this.wall2)) this.tryMantle(w, w.yMax);
    }
  }

  /** Faces the wall and holds the capsule just off its surface. */
  private attachTo(w: WallHit): void {
    this.normal.set(w.nx, 0, w.nz);
    this.position.x = w.px + w.nx * (this.radius + CLIMB_GAP);
    this.position.z = w.pz + w.nz * (this.radius + CLIMB_GAP);
    this.yaw = Math.atan2(w.nx, w.nz);
  }

  private tryMantle(w: WallHit, top: number): boolean {
    const tx = w.px - w.nx * (this.radius + 0.45);
    const tz = w.pz - w.nz * (this.radius + 0.45);
    const gy = this.physics.groundAt(tx, tz, top + 0.5);
    if (gy < top - 0.3 || gy > top + 0.5) return false;
    if (!this.physics.capsuleFree(tx, gy, tz, this.radius, this.height)) return false;
    this.mantleFrom.copy(this.position);
    this.mantleTo.set(tx, gy, tz);
    this.mantleT = 0;
    this.phase = 'mantle';
    this.velocity.set(0, 0, 0);
    this.climbSpeed = 0;
    return true;
  }

  private turnToward(wx: number, wz: number, mag: number, maxStep: number): void {
    if (mag <= 0.05) return;
    const target = Math.atan2(-wx, -wz);
    const d = angleDiff(this.yaw, target);
    this.yaw = wrapAngle(this.yaw + Math.max(-maxStep, Math.min(maxStep, d)));
  }

  private accelerate(tx: number, tz: number, maxDelta: number): void {
    const v = this.velocity;
    const dx = tx - v.x, dz = tz - v.z;
    const d = Math.hypot(dx, dz);
    if (d <= maxDelta || d < 1e-9) {
      v.x = tx;
      v.z = tz;
    } else {
      v.x += (dx / d) * maxDelta;
      v.z += (dz / d) * maxDelta;
    }
  }

  /** Substepped horizontal move with wall push-out (and ground following when grounded). */
  private moveHorizontal(dt: number, follow: boolean): void {
    const p = this.position;
    const v = this.velocity;
    const fc = this.frameContact;
    fc.hit = false;
    fc.depth = 0;
    const dist = Math.hypot(v.x, v.z) * dt;
    const n = Math.max(1, Math.ceil(dist / SUBSTEP));
    const sub = dt / n;
    for (let i = 0; i < n; i++) {
      p.x += v.x * sub;
      p.z += v.z * sub;
      if (this.physics.pushOut(p, this.radius, this.height, this.contact)) {
        const c = this.contact;
        const vn = v.x * c.nx + v.z * c.nz;
        if (vn < 0) {
          v.x -= vn * c.nx;
          v.z -= vn * c.nz;
        }
        if (c.depth >= fc.depth) Object.assign(fc, c);
      }
      this.clampBounds();
      if (follow) {
        const ground = this.physics.groundAt(p.x, p.z, p.y + STEP_UP);
        if (ground >= p.y - SNAP_DOWN) {
          p.y = ground;
        } else {
          follow = false;
          this.phase = 'air';
          v.y = 0;
        }
      }
    }
  }

  private clampBounds(): void {
    const b = this.physics.source.meta.bounds;
    const r = this.radius;
    const p = this.position;
    if (p.x < b.minX + r) {
      p.x = b.minX + r;
      if (this.velocity.x < 0) this.velocity.x = 0;
    } else if (p.x > b.maxX - r) {
      p.x = b.maxX - r;
      if (this.velocity.x > 0) this.velocity.x = 0;
    }
    if (p.z < b.minZ + r) {
      p.z = b.minZ + r;
      if (this.velocity.z < 0) this.velocity.z = 0;
    } else if (p.z > b.maxZ - r) {
      p.z = b.maxZ - r;
      if (this.velocity.z > 0) this.velocity.z = 0;
    }
  }

  private respawn(): void {
    const s = this.lastSafe;
    const yaw = this.yaw;
    if (Number.isFinite(s.x) && Number.isFinite(s.y) && Number.isFinite(s.z) && this.physics.capsuleFree(s.x, s.y, s.z, this.radius, this.height) && s.y >= this.physics.source.heightAt(s.x, s.z) - 2) {
      this.position.copy(s);
      this.velocity.set(0, 0, 0);
      this.phase = 'ground';
      this.bikeSpeed = 0;
      this.mantleT = 0;
      this.climbSpeed = 0;
      return;
    }
    const sp = this.physics.source.meta.spawn;
    const tx = Number.isFinite(s.x) ? s.x : sp.x, tz = Number.isFinite(s.z) ? s.z : sp.z;
    this.teleport(tx, tz, yaw);
  }

  private fillState(dt: number, prevYaw: number): void {
    const st = this.state;
    const v = this.velocity;
    const hs = Math.hypot(v.x, v.z);
    const raw = dt > 0 ? angleDiff(prevYaw, this.yaw) / dt : 0;
    const k = dt > 0 ? 1 - Math.exp(-dt * 10) : 1;
    st.turnRate += (raw - st.turnRate) * k;
    if (dt === 0) st.turnRate = 0;
    const leanTarget = this.bike ? Math.max(-0.5, Math.min(0.5, (-st.turnRate * hs) / 9.81)) : 0;
    this.lean += (leanTarget - this.lean) * (dt > 0 ? 1 - Math.exp(-dt * 6) : 1);
    st.lean = this.lean;
    st.speed = hs;
    st.vy = v.y;
    st.climbSpeed = this.phase === 'climb' ? this.climbSpeed : 0;
    switch (this.phase) {
      case 'ground':
        st.grounded = true;
        st.mode = this.bike ? 'bike' : hs < 0.2 ? 'idle' : hs > 6 || (this.sprinting && hs > 5) ? 'run' : 'walk';
        break;
      case 'air':
        st.grounded = false;
        st.mode = this.bike ? 'bike' : v.y > 0 ? 'jump' : 'fall';
        break;
      case 'climb':
        st.grounded = false;
        st.mode = 'climb';
        st.speed = Math.abs(this.climbSpeed);
        break;
      case 'mantle':
        st.grounded = false;
        st.mode = 'mantle';
        break;
      case 'swim':
        st.grounded = false;
        st.mode = 'swim';
        break;
    }
  }
}
