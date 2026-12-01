/**
 * Camera rig: third-person follow (orbit, pitch limits, smoothing, pull-in so it never ends up inside a
 * building), a free fly camera for photo mode, and scripted shots for the title flyover.
 */
import * as THREE from 'three';
import type { CameraRig } from './types';
import type { PhysicsWorld } from './physics';

export const ZOOM_MIN = 2.5;
export const ZOOM_MAX = 12;
export const PITCH_MIN = -0.55; // looking up from below the shoulder
export const PITCH_MAX = 1.3; // looking down steeply
const PIVOT_HEIGHT = 1.55;
const MARGIN = 0.3;
/** How close the free (photo) camera may come to a wall or roof, m. */
const FREE_MARGIN = 0.35;

export interface RigInput {
  /** Look delta in radians (sensitivity + invert already applied): +x turns right, +y looks down. */
  lookX: number;
  lookY: number;
  /** Zoom change: > 0 zooms out (wheel pixels). */
  zoom: number;
  /** Free-cam movement: x right, y forward, z up, each in [-1, 1]. */
  moveX: number;
  moveY: number;
  moveZ: number;
  fast: boolean;
}

export interface FollowTarget {
  position: THREE.Vector3;
  yaw: number;
  speed: number;
  onBike: boolean;
}

export interface CameraRigImpl extends CameraRig {
  update(dt: number, inp: RigInput, target: FollowTarget, autoFollow: boolean): void;
  /** Orbit yaw (rotation.y convention), which the player uses for camera-relative movement. */
  readonly yaw: number;
  readonly pitch: number;
  readonly distance: number;
  /** Snap behind the target immediately (after a teleport). */
  snap(target: FollowTarget): void;
  setOrbit(yaw: number, pitch: number, distance?: number): void;
}

function angleDiff(a: number, b: number): number {
  let d = (a - b) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export function createCameraRig(camera: THREE.PerspectiveCamera, physics: PhysicsWorld, heightAt: (x: number, z: number) => number): CameraRigImpl {
  let mode: 'follow' | 'free' | 'scripted' = 'follow';
  let yaw = 0, pitch = 0.28, dist = 5.5, curDist = 5.5;
  let script: ((t: number, c: THREE.PerspectiveCamera) => void) | null = null;
  let scriptT = 0;
  let freeYaw = 0, freePitch = 0;
  const freeVel = new THREE.Vector3();
  const pivot = new THREE.Vector3();
  const pivotGoal = new THREE.Vector3();
  let pivotInit = false;
  const dir = new THREE.Vector3();
  const side = new THREE.Vector3();
  const origin = new THREE.Vector3();
  const tmp = new THREE.Vector3();
  const euler = new THREE.Euler(0, 0, 0, 'YXZ');

  function lookDir(y: number, p: number, out: THREE.Vector3) {
    // Direction the camera looks: forward rotated down by pitch.
    return out.set(-Math.sin(y) * Math.cos(p), -Math.sin(p), -Math.cos(y) * Math.cos(p));
  }

  /** Allowed camera distance along -dir from the pivot, considering walls, roofs and terrain. */
  function clearance(want: number): number {
    let best = want;
    // Centre ray plus two shoulder rays approximate a sphere sweep for the near plane.
    side.set(Math.cos(yaw), 0, -Math.sin(yaw));
    for (let i = -1; i <= 1; i++) {
      origin.copy(pivot).addScaledVector(side, i * 0.22);
      tmp.copy(dir).negate();
      const hit = physics.raycast(origin, tmp, want + MARGIN);
      if (hit !== null) best = Math.min(best, Math.max(0.35, hit - MARGIN));
    }
    return best;
  }

  /**
   * Free camera step that stops short of walls and roofs and slides along them (each axis on its own), so
   * photo mode never flies into a building: shells are single-sided, and from inside one the walls vanish.
   */
  function moveFree(dt: number) {
    const p = camera.position;
    for (let axis = 0; axis < 3; axis++) {
      const d = freeVel.getComponent(axis) * dt;
      if (d === 0) continue;
      tmp.set(0, 0, 0).setComponent(axis, Math.sign(d));
      const hit = physics.raycast(p, tmp, Math.abs(d) + FREE_MARGIN);
      const allowed = hit === null ? Math.abs(d) : Math.max(0, hit - FREE_MARGIN);
      if (allowed < Math.abs(d)) freeVel.setComponent(axis, 0);
      p.setComponent(axis, p.getComponent(axis) + Math.sign(d) * Math.min(Math.abs(d), allowed));
    }
  }

  function placeFollow() {
    lookDir(yaw, pitch, dir);
    camera.position.copy(pivot).addScaledVector(dir, -curDist);
    const g = heightAt(camera.position.x, camera.position.z) + 0.35;
    if (camera.position.y < g) camera.position.y = g;
    euler.set(-pitch, yaw, 0, 'YXZ');
    camera.quaternion.setFromEuler(euler);
  }

  const rig: CameraRigImpl = {
    get mode() { return mode; },
    get yaw() { return mode === 'free' ? freeYaw : yaw; },
    get pitch() { return pitch; },
    get distance() { return curDist; },
    follow() {
      mode = 'follow';
      script = null;
      pivotInit = false;
    },
    free() {
      if (mode !== 'free') {
        euler.setFromQuaternion(camera.quaternion, 'YXZ');
        freeYaw = euler.y; freePitch = -euler.x;
        freeVel.set(0, 0, 0);
      }
      mode = 'free';
      script = null;
    },
    scripted(fn) {
      mode = 'scripted';
      script = fn;
      scriptT = 0;
    },
    setOrbit(y, p, d) {
      yaw = y;
      pitch = Math.min(PITCH_MAX, Math.max(PITCH_MIN, p));
      if (d !== undefined) dist = curDist = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, d));
    },
    snap(target) {
      yaw = target.yaw;
      pivot.copy(target.position).y += PIVOT_HEIGHT;
      pivotInit = true;
      lookDir(yaw, pitch, dir);
      curDist = clearance(dist);
      placeFollow();
    },
    update(dt, inp, target, autoFollow) {
      if (mode === 'scripted') {
        scriptT += dt;
        script?.(scriptT, camera);
        return;
      }
      if (mode === 'free') {
        freeYaw -= inp.lookX;
        freePitch = Math.min(1.5, Math.max(-1.5, freePitch + inp.lookY));
        euler.set(-freePitch, freeYaw, 0, 'YXZ');
        camera.quaternion.setFromEuler(euler);
        const speed = inp.fast ? 40 : 9;
        lookDir(freeYaw, freePitch, dir);
        side.set(Math.cos(freeYaw), 0, -Math.sin(freeYaw));
        tmp.set(0, 0, 0).addScaledVector(dir, inp.moveY).addScaledVector(side, inp.moveX);
        tmp.y += inp.moveZ;
        if (tmp.lengthSq() > 1) tmp.normalize();
        tmp.multiplyScalar(speed);
        freeVel.lerp(tmp, 1 - Math.exp(-dt * 8));
        moveFree(dt);
        const g = heightAt(camera.position.x, camera.position.z) + 0.4;
        if (camera.position.y < g) camera.position.y = g;
        return;
      }

      // Follow.
      yaw -= inp.lookX;
      pitch = Math.min(PITCH_MAX, Math.max(PITCH_MIN, pitch + inp.lookY));
      if (inp.zoom !== 0) dist = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, dist * Math.exp(inp.zoom * 0.0012)));
      if (autoFollow && target.speed > 1.5) {
        // Swing gently behind the player while moving (bike, or touch without recent look input).
        const k = target.onBike ? 1.4 : 0.6;
        yaw += angleDiff(target.yaw, yaw) * (1 - Math.exp(-dt * k)) * Math.min(1, target.speed / 6);
      }
      pivotGoal.copy(target.position).y += PIVOT_HEIGHT;
      if (!pivotInit || pivot.distanceToSquared(pivotGoal) > 400) { pivot.copy(pivotGoal); pivotInit = true; }
      // Horizontal follow is tight (fast bike), vertical a little softer (steps, landing).
      const kh = 1 - Math.exp(-dt * 18), kv = 1 - Math.exp(-dt * 10);
      pivot.x += (pivotGoal.x - pivot.x) * kh;
      pivot.z += (pivotGoal.z - pivot.z) * kh;
      pivot.y += (pivotGoal.y - pivot.y) * kv;
      lookDir(yaw, pitch, dir);
      const allowed = clearance(dist);
      // Pull in at once (never show the inside of a wall), ease back out.
      curDist = allowed < curDist ? allowed : curDist + (allowed - curDist) * (1 - Math.exp(-dt * 3.5));
      placeFollow();
    },
  };
  return rig;
}
