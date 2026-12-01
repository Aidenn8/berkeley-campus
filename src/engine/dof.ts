/**
 * Photo-mode depth of field (high tier only: it needs the scene depth the occlusion pass already resolves).
 * Cheap gather in the final pass: 16 taps on a golden-angle disc scaled by this pixel's blur, focus on whatever
 * sits at the centre of the frame. A tap nearer than the pixel only counts when it is itself blurred that far,
 * so a sharp subject never smears a halo into the blurred background behind it.
 *
 * The final pass compiles this only where depth exists (the DOF define); everywhere else it costs nothing.
 */
import * as THREE from 'three';

/** x: aperture (blur of the far background as a share of the max radius, 0 = off), y: max radius in render pixels. */
export const dofUniform = { value: new THREE.Vector2(0, 0) };
/** One render pixel in uv. */
export const dofTexel = { value: new THREE.Vector2(1, 1) };
/** Max blur radius, CSS pixels. */
export const DOF_RADIUS = 7;
/** Aperture when on. */
export const DOF_APERTURE = 0.9;

let available = false;
let on = false;
let dpr = 1;

/** Whether the current post chain can do depth of field (set by the post chain). */
export function dofAvailable(): boolean { return available; }

/** Post chain: depth is (not) there, and the render pixel ratio. */
export function dofSetup(hasDepth: boolean, pixelRatio: number, w: number, h: number): void {
  available = hasDepth;
  dpr = pixelRatio > 0 ? pixelRatio : 1;
  dofTexel.value.set(1 / Math.max(1, w), 1 / Math.max(1, h));
  apply();
}

export function setDof(enabled: boolean): void { on = enabled; apply(); }
export function dofOn(): boolean { return on && available; }

function apply(): void {
  if (on && available) dofUniform.value.set(DOF_APERTURE, DOF_RADIUS * dpr);
  else dofUniform.value.set(0, 0);
}

/**
 * Blur of a point `z` m away with focus at `f` m (0..1 of the max radius): grows with |z - f| / z, the thin
 * lens circle of confusion for a fixed aperture. Same formula as the shader, for tests.
 */
export function dofCoc(z: number, f: number, aperture = DOF_APERTURE): number {
  if (!(z > 0) || !(f > 0)) return 0;
  return Math.min(1, Math.max(0, (Math.abs(z - f) / z) * aperture));
}

/** GLSL ES 1.0 for the final pass (expects tDiffuse, tDepth, uNearFar, vUv). */
export const DOF_GLSL = /* glsl */ `
#ifdef DOF
uniform vec2 uDof;
uniform vec2 uDofTexel;
float dofZ(vec2 uv) {
  float d = texture2D(tDepth, uv).x;
  return uNearFar.x * uNearFar.y / (uNearFar.y - d * (uNearFar.y - uNearFar.x));
}
vec3 dofGather(vec3 base) {
  if (uDof.x <= 0.0) return base;
  float f = dofZ(vec2(0.5, 0.5));
  float z0 = dofZ(vUv);
  float c0 = clamp(abs(z0 - f) / max(z0, 0.01) * uDof.x, 0.0, 1.0);
  float rad = c0 * uDof.y;
  if (rad < 0.5) return base;
  vec3 sum = base;
  float wsum = 1.0;
  for (int i = 0; i < 16; i++) {
    float fi = float(i);
    float r = sqrt((fi + 0.5) / 16.0);
    float a = fi * 2.39996;
    vec2 uv = vUv + vec2(cos(a), sin(a)) * r * rad * uDofTexel;
    float z = dofZ(uv);
    float c = clamp(abs(z - f) / max(z, 0.01) * uDof.x, 0.0, 1.0);
    float w = z < z0 - 0.5 ? step(r * c0, c) : 1.0;
    vec3 t = texture2D(tDiffuse, uv).rgb;
    if (any(notEqual(t, t)) || any(greaterThan(abs(t), vec3(1e30)))) w = 0.0;
    sum += t * w;
    wsum += w;
  }
  return sum / wsum;
}
#endif
`;
