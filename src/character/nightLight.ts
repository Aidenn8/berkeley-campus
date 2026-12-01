/**
 * Night light on the player character: the street-lamp pools (the same shared lamp map and term the crowd and the
 * world use, so the player is lit in a pool like everyone around them) and a soft cool rim plus a small ambient
 * lift, so between pools the character still reads as a shape instead of a black cut-out.
 *
 * The rig has no engine access, so the lamp map is bound later (bindCharacterNightLight, once the world's shared
 * uniforms exist); the material reads it through getters, so binding before or after compile both work.
 */
import * as THREE from 'three';

/** What the night term reads: the world's shared uniform objects (lamp map, its rectangle, night 0..1). */
export interface NightLightSource {
  uLampMap: { value: THREE.Texture };
  uLampRect: { value: THREE.Vector4 };
  env: { uNight: { value: number } };
}

let source: NightLightSource | null = null;
let black: THREE.DataTexture | null = null;
const noRect = new THREE.Vector4(0, 0, 1, 1);

/** Points the character's night lighting at the world's lamp map and night value. */
export function bindCharacterNightLight(src: NightLightSource | null): void {
  source = src;
}

/** Strength of the night rim at a facing value rimF = 1 - n.v (0 facing the camera, 1 at the silhouette). */
export function nightRim(rimF: number): number {
  const r = Math.min(1, Math.max(0, rimF));
  return r * r * (0.35 + 0.65 * r);
}

export const NIGHT_PARS_GLSL = /* glsl */ `
uniform sampler2D uCharLampMap;
uniform vec4 uCharLampRect;
uniform float uCharNight;
varying vec3 vCharW;
`;

/**
 * After <emissivemap_fragment>: lamp pools from above, then (needs geometryNormal / geometryViewDir, so placed
 * after <lights_fragment_end>) the night rim. Values are linear HDR before tone mapping.
 */
export const NIGHT_LAMP_GLSL = /* glsl */ `
#include <emissivemap_fragment>
if (uCharNight > 0.01) {
  vec2 lUv = vec2((vCharW.x - uCharLampRect.x) / uCharLampRect.z, 1.0 - (vCharW.z - uCharLampRect.y) / uCharLampRect.w);
  float lamp = texture2D(uCharLampMap, lUv).r;
  float lampUp = dot(normal, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz));
  float lampShade = 0.3 + 0.7 * clamp(0.55 + 0.6 * lampUp, 0.0, 1.0);
  totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.7, 0.4) * lamp * lamp * 1.45 * lampShade * uCharNight;
}
`;

export const NIGHT_RIM_GLSL = /* glsl */ `
if (uCharNight > 0.01) {
  float nr = 1.0 - saturate(dot(geometryNormal, geometryViewDir));
  nr = nr * nr * (0.35 + 0.65 * nr);
  // Cool sky-lit edge tinted by the surface, and a small lift so dark clothes keep their shape.
  vec3 edge = diffuseColor.rgb * 0.55 + vec3(0.045, 0.06, 0.09);
  totalEmissiveRadiance += (edge * vec3(0.55, 0.68, 1.0) * nr * 0.32 + diffuseColor.rgb * vec3(0.05, 0.058, 0.075)) * uCharNight;
}
`;

export const NIGHT_WORLD_POS_GLSL = /* glsl */ `
#include <project_vertex>
vCharW = (modelMatrix * vec4(transformed, 1.0)).xyz;
`;

/** Adds the night terms to a MeshStandardMaterial shader in onBeforeCompile. */
export function applyCharacterNightLight(shader: Parameters<THREE.Material['onBeforeCompile']>[0]): void {
  black ??= (() => {
    const t = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
    t.needsUpdate = true;
    return t;
  })();
  const b = black;
  shader.uniforms.uCharLampMap = { get value() { return source ? source.uLampMap.value : b; } };
  shader.uniforms.uCharLampRect = { get value() { return source ? source.uLampRect.value : noRect; } };
  shader.uniforms.uCharNight = { get value() { return source ? source.env.uNight.value : 0; } };
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vCharW;')
    .replace('#include <project_vertex>', NIGHT_WORLD_POS_GLSL);
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>\n${NIGHT_PARS_GLSL}`)
    .replace('#include <emissivemap_fragment>', NIGHT_LAMP_GLSL)
    .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n${NIGHT_RIM_GLSL}`);
}
