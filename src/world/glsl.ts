/**
 * GLSL helpers shared by the world shaders: hashes, value noise, fbm and the distant-haze fog curve.
 * All noise is value noise on a hash (no textures), cheap enough for every fragment.
 */

export const NOISE_GLSL = /* glsl */ `
float wHash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float wHash13(vec3 p3) {
  p3 = fract(p3 * 0.1031);
  p3 += dot(p3, p3.zyx + 31.32);
  return fract((p3.x + p3.y) * p3.z);
}
vec2 wHash22(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}
float wNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = wHash12(i), b = wHash12(i + vec2(1.0, 0.0));
  float c = wHash12(i + vec2(0.0, 1.0)), d = wHash12(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
float wFbm(vec2 p) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) { s += a * wNoise(p); p = p * 2.03 + vec2(17.1, 9.7); a *= 0.5; }
  return s / 0.9375;
}
float wFbm3(vec2 p) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 3; i++) { s += a * wNoise(p); p = p * 2.07 + vec2(11.3, 5.1); a *= 0.5; }
  return s / 0.875;
}
`;

/**
 * Distant haze: the engine's exponential fog near the player, but capped so far hills, the Bay and the
 * San Francisco skyline stay as soft silhouettes instead of vanishing. Beyond 3 km, distance counts 1/stretch.
 */
export const HAZE_GLSL = /* glsl */ `
uniform float uHazeCap;
uniform float uHazeCapFar;
uniform float uHazeStretch;
float hazeFactor(float depth, float fNear, float fFar) {
  // Same as the engine fog out to 3 km (where the outer ring meets the core chunks), thinner beyond.
  float d = depth < 3000.0 ? depth : 3000.0 + (depth - 3000.0) / uHazeStretch;
  float f = 1.0 - exp(-3.0 * pow(max(d - fNear, 0.0) / max(fFar - fNear, 1.0), 1.3)); // engine FOG_POWER
  // The cap eases from uHazeCap (up to ~6 km) to uHazeCapFar (beyond ~13 km), so distant set pieces can read as
  // silhouettes while nearer ones match the land around them.
  return min(f, mix(uHazeCap, uHazeCapFar, smoothstep(6000.0, 13000.0, depth)));
}
`;

/** Replacement for <fog_fragment> in materials that use the distant haze curve. */
export const HAZE_FOG_FRAGMENT = /* glsl */ `
#ifdef USE_FOG
  float fogFactor = hazeFactor(vFogDepth, fogNear, fogFar);
  gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, fogFactor);
#endif
`;

/** sRGB hex to linear RGB floats (as three's Color does with colour management on). */
/**
 * Image-based light for very rough, non-metal foliage (leaf cards, shrubs): the reflection of the sky is taken from
 * the irradiance lookup the diffuse term already makes (the blurred sky along the normal) instead of a second,
 * prefiltered lookup along the reflection. At roughness ~0.9 the two are the same soft sky colour (side by side the
 * crowns match to half a level of 255), and it saves a cube-UV fetch with its mip maths on every leaf fragment.
 * Replaces three's lights_fragment_maps chunk (no light maps on these materials).
 */
export const ROUGH_IBL_FRAGMENT = /* glsl */ `
#if defined( USE_ENVMAP ) && defined( ENVMAP_TYPE_PMREM )
  iblIrradiance += getIBLIrradiance( geometryNormal );
  radiance += iblIrradiance * RECIPROCAL_PI;
#endif
`;

export function linearRGB(hex: number): [number, number, number] {
  const f = (c: number) => {
    const v = c / 255;
    return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  };
  return [f((hex >> 16) & 255), f((hex >> 8) & 255), f(hex & 255)];
}

/** Deterministic hash in [0, 1) of an integer (same family as the GLSL hashes, for CPU-side variation). */
export function hash1(n: number): number {
  let x = Math.imul((n | 0) ^ 0x9e3779b9, 0x85ebca6b);
  x ^= x >>> 13;
  x = Math.imul(x, 0xc2b2ae35);
  x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
}

/** Hash in [0, 1) of a 2D position (metres), stable across runs. */
export function hashXZ(x: number, z: number): number {
  return hash1(Math.round(x * 10) * 73856093 ^ Math.round(z * 10) * 19349663);
}
