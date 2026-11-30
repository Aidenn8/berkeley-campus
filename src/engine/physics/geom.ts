/** Small 2D (x, z) geometry helpers for the physics. Polygons are flat arrays of x and z. */

/** Even-odd point-in-polygon test. */
export function pointInPolygon(px: number, pz: number, xs: ArrayLike<number>, zs: ArrayLike<number>, n: number): boolean {
  let inside = false;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const zi = zs[i], zj = zs[j];
    if ((zi > pz) !== (zj > pz)) {
      const xi = xs[i], xj = xs[j];
      if (px < ((xj - xi) * (pz - zi)) / (zj - zi) + xi) inside = !inside;
    }
  }
  return inside;
}

/** Signed area in the (x, z) plane (positive = counter-clockwise with x right and z up on paper). */
export function signedArea(xs: ArrayLike<number>, zs: ArrayLike<number>, n: number): number {
  let a = 0;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    a += xs[i] * zs[j] - xs[j] * zs[i];
  }
  return a / 2;
}

/** Scratch output for closest-point queries. */
export interface ClosestOut {
  x: number;
  z: number;
  /** Squared distance from the query point. */
  d2: number;
  /** Parameter along the segment in [0, 1]. */
  t: number;
}

export function closestOnSegment(px: number, pz: number, ax: number, az: number, bx: number, bz: number, out: ClosestOut): ClosestOut {
  const dx = bx - ax, dz = bz - az;
  const len2 = dx * dx + dz * dz;
  let t = len2 > 0 ? ((px - ax) * dx + (pz - az) * dz) / len2 : 0;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  const x = ax + t * dx, z = az + t * dz;
  out.x = x;
  out.z = z;
  out.t = t;
  out.d2 = (px - x) * (px - x) + (pz - z) * (pz - z);
  return out;
}

/**
 * 2D ray against segment AB. The ray is O + t * D (D need not be unit; t is in the units of D).
 * Returns t >= 0 of the hit, or -1.
 */
export function raySegment2D(ox: number, oz: number, dx: number, dz: number, ax: number, az: number, bx: number, bz: number): number {
  const ex = bx - ax, ez = bz - az;
  const den = dx * ez - dz * ex;
  if (Math.abs(den) < 1e-12) return -1;
  const wx = ax - ox, wz = az - oz;
  const t = (wx * ez - wz * ex) / den;
  const s = (wx * dz - wz * dx) / den;
  if (t < 0 || s < 0 || s > 1) return -1;
  return t;
}

/** 2D ray against a circle. Returns the smallest t >= 0, or -1. */
export function rayCircle2D(ox: number, oz: number, dx: number, dz: number, cx: number, cz: number, r: number): number {
  const fx = ox - cx, fz = oz - cz;
  const a = dx * dx + dz * dz;
  if (a < 1e-12) return -1;
  const b = 2 * (fx * dx + fz * dz);
  const c = fx * fx + fz * fz - r * r;
  const disc = b * b - 4 * a * c;
  if (disc < 0) return -1;
  const s = Math.sqrt(disc);
  const t0 = (-b - s) / (2 * a), t1 = (-b + s) / (2 * a);
  if (t0 >= 0) return t0;
  if (t1 >= 0) return t1;
  return -1;
}

/** Shortest signed angle from a to b, in (-PI, PI]. */
export function angleDiff(a: number, b: number): number {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  else if (d <= -Math.PI) d += Math.PI * 2;
  return d;
}

export function wrapAngle(a: number): number {
  return angleDiff(0, a);
}
