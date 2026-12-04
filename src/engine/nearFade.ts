/**
 * Foliage near the camera gives way instead of blocking the view, by distance from the camera: leaf cards shrink to
 * nothing, solid parts are cut open. Injected into the tree and plant materials. The camera rig sets the range for its
 * mode (follow, photo, scripted title shots). No transparency, no sorting, no pattern on the screen.
 */
import * as THREE from 'three';

/** Fade range in metres from the camera: x fully gone, y fully solid. */
export const nearFadeUniform = { value: new THREE.Vector2(0.7, 1.9) };

/** Ranges per camera mode, metres (gone, solid). */
export const NEAR_FADE = {
  // Short bands: only what is right at the lens dissolves (a bush the follow camera backs into, a canopy a
  // title shot grazes), and it goes fully within a metre.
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

const PARS = /* glsl */ `
uniform vec2 uNearFade;
uniform vec4 uOccluder;
/** How solid foliage at view-space point p is: 0 gone, 1 solid. */
float nfSolid(vec3 p) {
  float k = smoothstep(uNearFade.x, uNearFade.y, length(p));
  if (uOccluder.w > 0.5) {
    float len = length(uOccluder.xyz), t = dot(p, uOccluder.xyz) / (len * len);
    if (t > 0.0 && t * len < len - ${OCC_KEEP.toFixed(2)}) {
      float r = mix(${OCC_R0.toFixed(2)}, ${OCC_R1.toFixed(2)}, t);
      k = min(k, smoothstep(r * 0.6, r * 1.3, length(p - uOccluder.xyz * t)));
    }
  }
  return k;
}
`;

/**
 * Leaf cards shrink into their middle, whole leaves at a time. (A screen-door pattern over them showed as dots, and the
 * occlusion pass, which reads the depth behind the gaps, drew streaks and rings over the crown.)
 */
const VERT = /* glsl */ `
#ifndef FAR_TREES
if (aLeaf > 1.5) {
  vec3 nfC = (modelViewMatrix * instanceMatrix * vec4(position, 1.0)).xyz;
  if (nfC.z > uOccluder.z - 2.0 || dot(nfC, nfC) < 16.0) {
    float nfK = nfSolid(nfC);
    if (nfK < 0.999) {
      mvPosition.xyz = mix(nfC, mvPosition.xyz, nfK);
      gl_Position = projectionMatrix * mvPosition;
    }
  }
}
#endif
`;

/**
 * The other foliage (the dark middles of crowns, clipped hedges) opens along a soft, uneven line. Wood stays whole until it
 * touches the lens: the camera keeps clear of trunks, and a trunk with holes in it looks broken.
 */
const FRAG = /* glsl */ `
if (NF_WOOD) {
  if (dot(vViewPosition, vViewPosition) < uNearFade.x * uNearFade.x * 0.25) discard;
} else if (!(NF_LEAF > 1.5)) {
  float nfK = nfSolid(-vViewPosition);
  if (nfK < 0.999) {
    vec3 nfP = (transpose(mat3(viewMatrix)) * -vViewPosition + cameraPosition) * 2.6;
    vec3 nfI = floor(nfP), nfF = fract(nfP);
    nfF = nfF * nfF * (3.0 - 2.0 * nfF);
    vec4 nfX = vec4(nfI.x, nfI.x + 1.0, nfI.x, nfI.x + 1.0), nfZ = vec4(nfI.z, nfI.z, nfI.z + 1.0, nfI.z + 1.0);
    vec4 nfA = fract(sin(nfX * 12.71 + nfZ * 31.17 + nfI.y * 7.43) * 4375.85), nfB = fract(sin(nfX * 12.71 + nfZ * 31.17 + (nfI.y + 1.0) * 7.43) * 4375.85);
    vec4 nfH = mix(nfA, nfB, nfF.y);
    vec2 nfV = mix(nfH.xz, nfH.yw, nfF.x);
    if (nfK <= 0.35 + 0.3 * mix(nfV.x, nfV.y, nfF.z)) discard;
  }
}
`;

/** Adds the near fade to a MeshStandardMaterial shader of instanced foliage in onBeforeCompile (aLeaf: above 1.5 a leaf card round `position`). */
export function injectNearFade(s: { uniforms: Record<string, THREE.IUniform>; vertexShader: string; fragmentShader: string }): void {
  s.uniforms.uNearFade = nearFadeUniform;
  s.uniforms.uOccluder = occluderUniform;
  // Trees draw trunks and leaves in one material.
  const tree = /varying float vLeaf;/.test(s.fragmentShader);
  s.vertexShader = s.vertexShader
    .replace('#include <common>', `#include <common>\n${PARS}`)
    .replace('#include <project_vertex>', `#include <project_vertex>\n${VERT}`);
  s.fragmentShader = s.fragmentShader
    .replace('#include <common>', `#include <common>\n${PARS}\n#define NF_LEAF ${tree ? 'vLeaf' : 'vLeafP'}\n#define NF_WOOD ${tree ? '(vLeaf < 0.5)' : 'false'}`)
    .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\n${FRAG}`);
}
