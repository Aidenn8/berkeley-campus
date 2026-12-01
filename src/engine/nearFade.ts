/**
 * Foliage near the camera dissolves instead of blocking the view: a screen-door (ordered dither) fade by
 * distance from the camera, injected into the tree and plant materials. The camera rig sets the range for its
 * mode (follow, photo, scripted title shots). No transparency, no sorting: fragments are just discarded.
 */
import * as THREE from 'three';

/** Fade range in metres from the camera: x fully gone, y fully solid. */
export const nearFadeUniform = { value: new THREE.Vector2(0.7, 1.9) };

/** Ranges per camera mode, metres (gone, solid). */
export const NEAR_FADE = {
  // Short bands: only what is right at the lens dissolves (a bush the follow camera backs into, a canopy a
  // title shot grazes), and it goes fully within a metre, so the dither pattern is seldom on screen.
  follow: [0.7, 1.9],
  free: [0.5, 1.5],
  scripted: [1.0, 2.4],
} as const satisfies Record<string, readonly [number, number]>;

export function setNearFade(mode: keyof typeof NEAR_FADE): void {
  const [a, b] = NEAR_FADE[mode];
  nearFadeUniform.value.set(a, b);
  if (mode !== 'follow') occluderUniform.value.w = 0;
}

/**
 * Foliage between the follow camera and the player dissolves too, so a shrub, hedge or low crown the camera
 * backs behind never hides the player or fills the frame with leaves: a cone from the lens (OCC_R0 wide) to
 * the player's middle (OCC_R1 wide), in view space. xyz = the player's middle in view space, w = 1 when on.
 */
export const occluderUniform = { value: new THREE.Vector4(0, 0, -5, 0) };
/** Cone radius at the lens and at the player, m. */
export const OCC_R0 = 1.4;
export const OCC_R1 = 1.0;
/** Leaves this close in front of the player (m) stay: the player can still stand in a bed of shrubs. */
export const OCC_KEEP = 0.5;

/** Sets the player's middle in view space (follow camera), or turns the cone off (null). */
export function setOccluder(view: { x: number; y: number; z: number } | null): void {
  const u = occluderUniform.value;
  if (!view || !(view.z < -1)) { u.w = 0; return; }
  u.set(view.x, view.y, view.z, 1);
}

/**
 * How solid a leaf at view-space point p is under the occluder cone (0 = gone, 1 = solid): the same formula as
 * the shader, for tests.
 */
export function occluderSolid(p: { x: number; y: number; z: number }, P: { x: number; y: number; z: number }): number {
  const pp = P.x * P.x + P.y * P.y + P.z * P.z;
  if (pp < 1e-6) return 1;
  const t = (p.x * P.x + p.y * P.y + p.z * P.z) / pp;
  const len = Math.sqrt(pp);
  if (t <= 0 || t * len > len - OCC_KEEP) return 1;
  const dx = p.x - P.x * t, dy = p.y - P.y * t, dz = p.z - P.z * t;
  const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
  const r = OCC_R0 + (OCC_R1 - OCC_R0) * t;
  const e = Math.min(1, Math.max(0, (d - r * 0.6) / (r * 0.7)));
  return e * e * (3 - 2 * e);
}

/** 4x4 ordered-dither threshold (0..15/16) for a pixel, the same formula the shader uses. */
export function bayer4(x: number, y: number): number {
  const b2 = (ax: number, ay: number) => {
    const fx = Math.floor(ax), fy = Math.floor(ay);
    const v = fx / 2 + fy * fy * 0.75;
    return v - Math.floor(v);
  };
  return b2(x * 0.5, y * 0.5) * 0.25 + b2(x, y);
}

const PARS = /* glsl */ `
uniform vec2 uNearFade;
uniform vec4 uOccluder;
float nfBayer2(vec2 a) { a = floor(a); return fract(a.x / 2.0 + a.y * a.y * 0.75); }
`;

const FRAG = /* glsl */ `
{
  float nfK = smoothstep(uNearFade.x, uNearFade.y, length(vViewPosition));
  if (uOccluder.w > 0.5 && NF_OCC_LEAF) {
    vec3 nfP3 = -vViewPosition;
    float nfLen = length(uOccluder.xyz);
    float nfT = dot(nfP3, uOccluder.xyz) / (nfLen * nfLen);
    if (nfT > 0.0 && nfT * nfLen < nfLen - ${OCC_KEEP.toFixed(2)}) {
      float nfR = mix(${OCC_R0.toFixed(2)}, ${OCC_R1.toFixed(2)}, nfT);
      nfK = min(nfK, smoothstep(nfR * 0.6, nfR * 1.3, length(nfP3 - uOccluder.xyz * nfT)));
    }
  }
  if (nfK < 0.999) {
    vec2 nfP = mod(gl_FragCoord.xy, 4.0);
    float nfB = nfBayer2(0.5 * nfP) * 0.25 + nfBayer2(nfP);
    if (nfK <= nfB) discard;
  }
}
`;

/** Adds the near fade to a MeshStandardMaterial shader in onBeforeCompile (needs vViewPosition). */
export function injectNearFade(s: { uniforms: Record<string, THREE.IUniform>; fragmentShader: string }): void {
  s.uniforms.uNearFade = nearFadeUniform;
  s.uniforms.uOccluder = occluderUniform;
  // Trees draw trunks and leaves in one material: only leaves (vLeaf) dissolve for the player, trunks are solid.
  const leaf = /varying float vLeaf;/.test(s.fragmentShader) ? '(vLeaf > 0.5)' : 'true';
  s.fragmentShader = s.fragmentShader
    .replace('#include <common>', `#include <common>\n${PARS}\n#define NF_OCC_LEAF ${leaf}`)
    .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\n${FRAG}`);
}
