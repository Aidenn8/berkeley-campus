/**
 * View-cone culling for instanced things (trees, lamps, benches): instances outside a padded cone around the
 * camera's view are left out of the instance buffers. Pure maths on plain numbers so it can be unit-tested.
 */

export interface ViewCone {
  /** Apex (camera position). */
  x: number; y: number; z: number;
  /** Unit forward. */
  fx: number; fy: number; fz: number;
  /** cos / sin of the half-angle (frustum half-diagonal + padding). */
  cos: number; sin: number;
}

export function makeCone(): ViewCone {
  return { x: 0, y: 0, z: 0, fx: 0, fy: 0, fz: -1, cos: 0, sin: 1 };
}

/**
 * Half-angle (radians) of the cone that just holds a perspective frustum: its half-diagonal.
 * vfovDeg: vertical field of view; aspect: width / height.
 */
export function frustumHalfAngle(vfovDeg: number, aspect: number): number {
  const t = Math.tan((vfovDeg * Math.PI) / 360);
  return Math.atan(t * Math.sqrt(1 + aspect * aspect));
}

/** Sets the cone from a camera position, unit forward and half-angle (clamped below 180°). */
export function setCone(c: ViewCone, x: number, y: number, z: number, fx: number, fy: number, fz: number, halfAngle: number): ViewCone {
  const a = Math.min(Math.PI * 0.999, Math.max(0, halfAngle));
  c.x = x; c.y = y; c.z = z;
  c.fx = fx; c.fy = fy; c.fz = fz;
  c.cos = Math.cos(a); c.sin = Math.sin(a);
  return c;
}

/** Does a sphere (centre, radius) touch the cone? Conservative (never drops a visible sphere). */
export function sphereInCone(c: ViewCone, px: number, py: number, pz: number, r: number): boolean {
  const vx = px - c.x, vy = py - c.y, vz = pz - c.z;
  const d2 = vx * vx + vy * vy + vz * vz;
  if (d2 <= r * r) return true;
  const d = Math.sqrt(d2);
  const dot = vx * c.fx + vy * c.fy + vz * c.fz;
  // Inside when the angle to the axis is at most halfAngle + asin(r / d).
  const s = r / d, cs = Math.sqrt(1 - s * s);
  // Widened past 180°: everything is inside.
  if (c.sin * cs + c.cos * s < 0) return true;
  return dot >= d * (c.cos * cs - c.sin * s);
}

/** Distance (m) from (px, pz) to an axis-aligned rectangle in x/z (0 inside). */
export function distToRect(px: number, pz: number, minX: number, minZ: number, maxX: number, maxZ: number): number {
  const dx = Math.max(minX - px, 0, px - maxX);
  const dz = Math.max(minZ - pz, 0, pz - maxZ);
  return Math.hypot(dx, dz);
}
