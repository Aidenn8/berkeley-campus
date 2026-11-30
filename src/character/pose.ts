import * as THREE from 'three';
import { BONES, BONE_COUNT, B, DIM, boneOffset } from './skeleton';

/** Bone offsets from their parents (bind pose, all bind rotations identity). */
export const OFF: THREE.Vector3[] = BONES.map((_, i) => new THREE.Vector3(...boneOffset(i)));

/** For each bone: the bones from just below the hips down to it (hips excluded). */
const CHAIN: number[][] = BONES.map((_, i) => {
  const c: number[] = [];
  for (let k = i; k > 0; k = BONES[k].parent) c.unshift(k);
  return c;
});

/** A full pose: local bone rotations, hips position and the body group's transform under the root. */
export class Pose {
  readonly q: THREE.Quaternion[] = Array.from({ length: BONE_COUNT }, () => new THREE.Quaternion());
  readonly hips = new THREE.Vector3(0, DIM.hipsY, 0);
  readonly bodyPos = new THREE.Vector3();
  readonly bodyQ = new THREE.Quaternion();

  reset(): this {
    for (const q of this.q) q.identity();
    this.hips.set(0, DIM.hipsY, 0);
    this.bodyPos.set(0, 0, 0);
    this.bodyQ.identity();
    return this;
  }

  copy(o: Pose): this {
    for (let i = 0; i < BONE_COUNT; i++) this.q[i].copy(o.q[i]);
    this.hips.copy(o.hips);
    this.bodyPos.copy(o.bodyPos);
    this.bodyQ.copy(o.bodyQ);
    return this;
  }
}

const _e = new THREE.Euler();
const _q = new THREE.Quaternion();
const _v = new THREE.Vector3();

/** Sets q from Euler angles (radians). Limb convention: +x swings a hanging limb forward. */
export function rot(q: THREE.Quaternion, x: number, y = 0, z = 0, order: THREE.EulerOrder = 'XYZ'): THREE.Quaternion {
  return q.setFromEuler(_e.set(x, y, z, order));
}

/** Multiplies q by an extra local rotation. */
export function addRot(q: THREE.Quaternion, x: number, y = 0, z = 0, order: THREE.EulerOrder = 'XYZ'): THREE.Quaternion {
  return q.multiply(_q.setFromEuler(_e.set(x, y, z, order)));
}

/** Body-space position and orientation of a bone's frame in a pose. */
export function fk(p: Pose, bone: number, outP: THREE.Vector3, outQ: THREE.Quaternion): void {
  outP.copy(p.hips);
  outQ.copy(p.q[B.hips]);
  const c = CHAIN[bone];
  for (let k = 0; k < c.length; k++) {
    const i = c[k];
    outP.add(_v.copy(OFF[i]).applyQuaternion(outQ));
    outQ.multiply(p.q[i]);
  }
}

/** Root space → body space for a pose (inverse of the body group's transform). */
export function toBody(p: Pose, v: THREE.Vector3): THREE.Vector3 {
  return v.sub(p.bodyPos).applyQuaternion(_q.copy(p.bodyQ).invert());
}

const A = new THREE.Vector3();
const Pp = new THREE.Vector3();
const Pq = new THREE.Quaternion();
const dir = new THREE.Vector3();
const perp = new THREE.Vector3();
const M = new THREE.Vector3();
const E = new THREE.Vector3();
const u = new THREE.Vector3();
const xb = new THREE.Vector3();
const yb = new THREE.Vector3();
const zb = new THREE.Vector3();
const Qu = new THREE.Quaternion();
const Ql = new THREE.Quaternion();
const mat = new THREE.Matrix4();

function basisQuat(aim: THREE.Vector3, side: THREE.Vector3, sideIsPlusZ: boolean, out: THREE.Quaternion): void {
  // Local -y points along `aim`; local -z (legs) or +z (arms) points along `side` made perpendicular to aim.
  yb.copy(aim).negate();
  zb.copy(side).addScaledVector(aim, -side.dot(aim));
  if (zb.lengthSq() < 1e-10) zb.set(0, 0, 1).addScaledVector(aim, -aim.z);
  if (zb.lengthSq() < 1e-10) zb.set(1, 0, 0);
  zb.normalize();
  if (!sideIsPlusZ) zb.negate();
  xb.crossVectors(yb, zb).normalize();
  zb.crossVectors(xb, yb).normalize();
  mat.makeBasis(xb, yb, zb);
  out.setFromRotationMatrix(mat);
}

/**
 * Two-bone IK in body space. Sets the local rotations of `upper` and `lower` so the end joint reaches `target`
 * (as far as it can), bending toward `pole`. `bendBack` is true for arms (elbow points along local +z) and false
 * for legs (knee along local -z). Returns the body-space orientation of the lower bone in `outLowerQ`.
 */
export function twoBoneIK(
  p: Pose,
  upper: number,
  lower: number,
  end: number,
  target: THREE.Vector3,
  pole: THREE.Vector3,
  bendBack: boolean,
  outLowerQ?: THREE.Quaternion,
): void {
  fk(p, BONES[upper].parent, Pp, Pq);
  A.copy(OFF[upper]).applyQuaternion(Pq).add(Pp);
  const L1 = OFF[lower].length();
  const L2 = OFF[end].length();
  dir.subVectors(target, A);
  let dist = dir.length();
  if (dist < 1e-6 || !Number.isFinite(dist)) {
    dir.set(0, -1, 0);
    dist = L1 + L2;
  } else dir.divideScalar(dist);
  dist = Math.min(L1 + L2 - 1e-4, Math.max(Math.abs(L1 - L2) + 1e-4, dist));
  perp.copy(pole).addScaledVector(dir, -pole.dot(dir));
  if (perp.lengthSq() < 1e-10) perp.set(0, 0, bendBack ? 1 : -1).addScaledVector(dir, -dir.z * (bendBack ? 1 : -1));
  if (perp.lengthSq() < 1e-10) perp.set(1, 0, 0);
  perp.normalize();
  const cosA = Math.min(1, Math.max(-1, (L1 * L1 + dist * dist - L2 * L2) / (2 * L1 * dist)));
  const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
  M.copy(A).addScaledVector(dir, L1 * cosA).addScaledVector(perp, L1 * sinA);
  E.copy(A).addScaledVector(dir, dist);
  u.subVectors(M, A).normalize();
  basisQuat(u, perp, bendBack, Qu);
  u.subVectors(E, M).normalize();
  basisQuat(u, perp, bendBack, Ql);
  p.q[upper].copy(Pq).invert().multiply(Qu);
  p.q[lower].copy(Qu).invert().multiply(Ql);
  if (outLowerQ) outLowerQ.copy(Ql);
}

/** Sets an end bone's local rotation so its body-space orientation becomes `want`, given its parent's. */
export function orientEnd(p: Pose, end: number, parentBodyQ: THREE.Quaternion, want: THREE.Quaternion): void {
  p.q[end].copy(parentBodyQ).invert().multiply(want);
}

/** Weighted blend of poses (weights need not sum to 1; zero-weight poses are skipped). */
export function blendPoses(out: Pose, poses: Pose[], weights: number[]): void {
  let total = 0;
  for (const w of weights) total += Math.max(0, w);
  if (total <= 1e-9) return;
  let first = -1;
  for (let k = 0; k < poses.length; k++) if (weights[k] > 0) { first = k; break; }
  const ref = poses[first];
  for (let i = 0; i < BONE_COUNT; i++) {
    let x = 0, y = 0, z = 0, w = 0;
    const r = ref.q[i];
    for (let k = 0; k < poses.length; k++) {
      const wt = weights[k] / total;
      if (!(wt > 0)) continue;
      const q = poses[k].q[i];
      const s = q.x * r.x + q.y * r.y + q.z * r.z + q.w * r.w < 0 ? -wt : wt;
      x += q.x * s; y += q.y * s; z += q.z * s; w += q.w * s;
    }
    out.q[i].set(x, y, z, w).normalize();
  }
  out.hips.set(0, 0, 0);
  out.bodyPos.set(0, 0, 0);
  let bx = 0, by = 0, bz = 0, bw = 0;
  const rb = ref.bodyQ;
  for (let k = 0; k < poses.length; k++) {
    const wt = weights[k] / total;
    if (!(wt > 0)) continue;
    out.hips.addScaledVector(poses[k].hips, wt);
    out.bodyPos.addScaledVector(poses[k].bodyPos, wt);
    const q = poses[k].bodyQ;
    const s = q.x * rb.x + q.y * rb.y + q.z * rb.z + q.w * rb.w < 0 ? -wt : wt;
    bx += q.x * s; by += q.y * s; bz += q.z * s; bw += q.w * s;
  }
  out.bodyQ.set(bx, by, bz, bw).normalize();
}
