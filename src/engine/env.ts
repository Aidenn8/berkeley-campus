/**
 * Time of day: sun + moon from the Berkeley instant, the sky palette, the key light (sun by day, moon at
 * night), ambient hemisphere light, aerial-perspective fog and the shared uniforms other materials reuse.
 */
import * as THREE from 'three';
import type { Env, EnvUniforms } from './types';
import { localSidereal, moonPosition, sunPosition } from './astro';
import { berkeleyHours } from './time';
import { createSky, type Sky } from './sky';
import { type TierSettings } from './quality';

/** EnvUniforms plus extras the engine also keeps in sync. */
export interface EngineEnvUniforms extends EnvUniforms {
  /** Unit vector toward the current key light (the sun by day, the moon or night sky light at night). */
  uLightDir: { value: THREE.Vector3 };
}

// ------------------------------------------------------------------------------------------------
// Palette keyframes, by sun elevation (degrees). Colours are sRGB hex, blended in linear space.

interface Key {
  e: number;
  zen: number; hSun: number; hAway: number; ground: number; glow: number;
  cloudLit: number; cloudShade: number;
  light: number; lightI: number;
  hemiSky: number; hemiGnd: number; hemiI: number;
  hExp: number; fogFar: number; disc: number;
}

const KEYS: Key[] = [
  // Ambient (hemi) is kept low against the key light so sun and shade read apart; its sky colour is a soft
  // grey-blue by day (lavender-grey at golden hour) and the ground bounce warm, so shade is never cobalt.
  { e: -90, zen: 0x08132e, hSun: 0x1e2b52, hAway: 0x1b274c, ground: 0x0e1019, glow: 0x000000, cloudLit: 0x283046, cloudShade: 0x151a2a, light: 0x000000, lightI: 0, hemiSky: 0x56648e, hemiGnd: 0x3a3430, hemiI: 0.68, hExp: 3.0, fogFar: 5500, disc: 0 },
  { e: -18, zen: 0x08132e, hSun: 0x1f2c54, hAway: 0x1c284e, ground: 0x0f111b, glow: 0x000000, cloudLit: 0x2a3248, cloudShade: 0x161b2c, light: 0x000000, lightI: 0, hemiSky: 0x56648e, hemiGnd: 0x3a3430, hemiI: 0.68, hExp: 3.0, fogFar: 5500, disc: 0 },
  { e: -11, zen: 0x0b1c42, hSun: 0x2e3a68, hAway: 0x1d3a5c, ground: 0x12162a, glow: 0x1c1224, cloudLit: 0x323c56, cloudShade: 0x1a2036, light: 0x000000, lightI: 0, hemiSky: 0x5c6a96, hemiGnd: 0x3c3430, hemiI: 0.72, hExp: 3.2, fogFar: 6500, disc: 0 },
  { e: -6, zen: 0x143a70, hSun: 0xb0745a, hAway: 0x2e6a82, ground: 0x1e2a3c, glow: 0x6a3a2a, cloudLit: 0x6a7894, cloudShade: 0x2c3a58, light: 0x000000, lightI: 0, hemiSky: 0x7480b0, hemiGnd: 0x40383c, hemiI: 0.8, hExp: 3.6, fogFar: 9000, disc: 0 },
  { e: -2.5, zen: 0x22508c, hSun: 0xe68c58, hAway: 0x6a98a8, ground: 0x3e4450, glow: 0xb85a2c, cloudLit: 0xf2a482, cloudShade: 0x56607e, light: 0xff7a40, lightI: 0.12, hemiSky: 0x9a98b8, hemiGnd: 0x584a46, hemiI: 1.05, hExp: 4.0, fogFar: 11000, disc: 6 },
  { e: 0, zen: 0x345e9c, hSun: 0xffa458, hAway: 0xdca69a, ground: 0x6a5852, glow: 0xff8c3c, cloudLit: 0xffbc8a, cloudShade: 0x8a7894, light: 0xff9550, lightI: 1.1, hemiSky: 0xa8a2b8, hemiGnd: 0x6a5848, hemiI: 1.0, hExp: 4.2, fogFar: 13000, disc: 10 },
  { e: 3, zen: 0x4270b0, hSun: 0xffbc72, hAway: 0xdcbcb4, ground: 0x84786c, glow: 0xffa04a, cloudLit: 0xffd4a4, cloudShade: 0x9a8eb0, light: 0xffa85e, lightI: 2.3, hemiSky: 0x9ea2cc, hemiGnd: 0x7a6450, hemiI: 1.05, hExp: 4.0, fogFar: 14000, disc: 16 },
  { e: 8, zen: 0x4678c0, hSun: 0xf8d2a2, hAway: 0xdcc6b6, ground: 0x96948e, glow: 0xffb870, cloudLit: 0xffe6c8, cloudShade: 0xa4a2c4, light: 0xffc68a, lightI: 3.0, hemiSky: 0xa8acd0, hemiGnd: 0x86705a, hemiI: 1.05, hExp: 4.2, fogFar: 15000, disc: 22 },
  { e: 20, zen: 0x306ecc, hSun: 0xd4e2ee, hAway: 0xc2d4e6, ground: 0xa4b0b8, glow: 0xffe6c0, cloudLit: 0xffffff, cloudShade: 0xb2b0c8, light: 0xfff0dc, lightI: 3.5, hemiSky: 0xb4c0d0, hemiGnd: 0x8c7c62, hemiI: 0.95, hExp: 4.4, fogFar: 19000, disc: 30 },
  { e: 90, zen: 0x2a68ce, hSun: 0xcadef0, hAway: 0xbed6ee, ground: 0xa4b6c4, glow: 0xfff4de, cloudLit: 0xffffff, cloudShade: 0xb6b6cc, light: 0xfff6ea, lightI: 3.7, hemiSky: 0xb6c4d6, hemiGnd: 0x8e7e64, hemiI: 1.0, hExp: 5.0, fogFar: 20000, disc: 34 },
];

type ColorField = 'zen' | 'hSun' | 'hAway' | 'ground' | 'glow' | 'cloudLit' | 'cloudShade' | 'light' | 'hemiSky' | 'hemiGnd';
const COLOR_FIELDS: ColorField[] = ['zen', 'hSun', 'hAway', 'ground', 'glow', 'cloudLit', 'cloudShade', 'light', 'hemiSky', 'hemiGnd'];
const LINEAR: Record<ColorField, THREE.Color>[] = KEYS.map((k) => {
  const o = {} as Record<ColorField, THREE.Color>;
  for (const f of COLOR_FIELDS) o[f] = new THREE.Color().setHex(k[f]);
  return o;
});

export interface Palette {
  zen: THREE.Color; hSun: THREE.Color; hAway: THREE.Color; ground: THREE.Color; glow: THREE.Color;
  cloudLit: THREE.Color; cloudShade: THREE.Color; light: THREE.Color; hemiSky: THREE.Color; hemiGnd: THREE.Color;
  lightI: number; hemiI: number; hExp: number; fogFar: number; disc: number;
}

export function makePalette(): Palette {
  return {
    zen: new THREE.Color(), hSun: new THREE.Color(), hAway: new THREE.Color(), ground: new THREE.Color(), glow: new THREE.Color(),
    cloudLit: new THREE.Color(), cloudShade: new THREE.Color(), light: new THREE.Color(), hemiSky: new THREE.Color(), hemiGnd: new THREE.Color(),
    lightI: 0, hemiI: 0, hExp: 4, fogFar: 10000, disc: 0,
  };
}

/** Smoothly blended palette for a sun elevation (degrees). Continuous in e, so time changes never pop. */
export function paletteAt(e: number, out: Palette): Palette {
  let i = 0;
  while (i < KEYS.length - 2 && e > KEYS[i + 1].e) i++;
  const a = KEYS[i], b = KEYS[i + 1];
  let t = (e - a.e) / (b.e - a.e);
  t = Math.min(1, Math.max(0, t));
  t = t * t * (3 - 2 * t);
  const la = LINEAR[i], lb = LINEAR[i + 1];
  for (const f of COLOR_FIELDS) out[f].copy(la[f]).lerp(lb[f], t);
  out.lightI = a.lightI + (b.lightI - a.lightI) * t;
  out.hemiI = a.hemiI + (b.hemiI - a.hemiI) * t;
  out.hExp = a.hExp + (b.hExp - a.hExp) * t;
  out.fogFar = a.fogFar + (b.fogFar - a.fogFar) * t;
  out.disc = a.disc + (b.disc - a.disc) * t;
  return out;
}

function smoothstep(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/** Night value: 0 by day, 1 in full night; lamps and windows come on through sunset. */
export function nightFromElevation(e: number): number {
  return smoothstep(3, -10, e);
}

// ------------------------------------------------------------------------------------------------
// Colour script: the final grade per time of day (split toning in display space, applied by the post pass). Dark
// tones are multiplied by `shadow`, light ones by `high`; both are normalised to unit luminance so the grade
// moves hue, not exposure. Afternoon keys by sun elevation; mornings blend toward their own key above the horizon.

export interface Grade { shadow: [number, number, number]; high: [number, number, number]; sat: number; contrast: number }

interface GradeKey { e: number; shadow: [number, number, number]; high: [number, number, number]; sat: number; contrast: number }

const GRADE_KEYS: GradeKey[] = [
  // Night: moonlit blue darks, lamps and windows kept warm.
  { e: -12, shadow: [0.88, 0.97, 1.16], high: [1.04, 1.0, 0.95], sat: 1.04, contrast: 0.12 },
  // Blue hour: teal darks against sodium lamps.
  { e: -4, shadow: [0.85, 0.98, 1.15], high: [1.06, 0.99, 0.9], sat: 1.1, contrast: 0.12 },
  // Sunset and golden hour: amber key, blue-violet shade.
  { e: 0, shadow: [0.92, 0.93, 1.14], high: [1.08, 0.99, 0.86], sat: 1.12, contrast: 0.13 },
  { e: 5, shadow: [0.93, 0.94, 1.12], high: [1.08, 1.0, 0.86], sat: 1.14, contrast: 0.13 },
  // Afternoon, then a neutral, saturated noon.
  { e: 14, shadow: [0.99, 0.99, 1.03], high: [1.03, 1.0, 0.95], sat: 1.09, contrast: 0.12 },
  { e: 28, shadow: [1.0, 1.0, 1.0], high: [1.0, 1.0, 1.0], sat: 1.1, contrast: 0.12 },
];
/** Morning (sun in the east, above the horizon): cool mint shade, pale clean light. */
const GRADE_MORNING: GradeKey = { e: 0, shadow: [0.94, 1.04, 1.02], high: [1.03, 1.01, 0.95], sat: 1.06, contrast: 0.11 };

export function makeGrade(): Grade {
  return { shadow: [1, 1, 1], high: [1, 1, 1], sat: 1.06, contrast: 0.12 };
}

function unitLum(c: [number, number, number]): void {
  const l = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  c[0] /= l; c[1] /= l; c[2] /= l;
}

/**
 * The grade for a sun elevation (degrees); `morning` 0..1 (1 when the sun is in the eastern half of the sky).
 * Continuous in both, so time changes never pop.
 */
export function gradeAt(e: number, morning: number, out: Grade): Grade {
  const K = GRADE_KEYS;
  let i = 0;
  while (i < K.length - 2 && e > K[i + 1].e) i++;
  const a = K[i], b = K[i + 1];
  let t = Math.min(1, Math.max(0, (e - a.e) / (b.e - a.e)));
  t = t * t * (3 - 2 * t);
  // The morning key takes over once the sun clears the horizon, fully from 6 degrees up to late morning.
  const m = Math.min(1, Math.max(0, morning)) * smoothstep(0, 6, e) * (1 - smoothstep(24, 34, e));
  for (let k = 0; k < 3; k++) {
    out.shadow[k] = (a.shadow[k] + (b.shadow[k] - a.shadow[k]) * t) * (1 - m) + GRADE_MORNING.shadow[k] * m;
    out.high[k] = (a.high[k] + (b.high[k] - a.high[k]) * t) * (1 - m) + GRADE_MORNING.high[k] * m;
  }
  out.sat = (a.sat + (b.sat - a.sat) * t) * (1 - m) + GRADE_MORNING.sat * m;
  out.contrast = (a.contrast + (b.contrast - a.contrast) * t) * (1 - m) + GRADE_MORNING.contrast * m;
  unitLum(out.shadow);
  unitLum(out.high);
  return out;
}

/**
 * The grade for the current time, kept by the env system each frame and read by the post pass (one shared
 * object, so neither needs a handle on the other).
 */
export const currentGrade: Grade = makeGrade();

// ------------------------------------------------------------------------------------------------
// Aerial-perspective fog. Replaces three's linear fog curve with an exponential one driven by the same
// fogNear / fogFar (95% at fogFar), so built-in and custom materials agree. Custom shaders can include
// ENV_FOG_GLSL and call envFogFactor(viewDepth, uFogNear, uFogFar).

/**
 * The fog's distance term is raised to this power: haze builds slowly over the first kilometre or two (aerials and
 * long views keep their contrast) and still reaches 95% at fogFar, so the horizon keeps its soft haze.
 * src/world/glsl.ts (hazeFactor) and src/world/props.ts use the same curve.
 */
export const FOG_POWER = 1.3;

/** Fog amount (0..1) at view depth d, the curve every material uses. */
export function fogFactor(d: number, near: number, far: number): number {
  return 1 - Math.exp(-3 * Math.pow(Math.max(d - near, 0) / Math.max(far - near, 1), FOG_POWER));
}

export const ENV_FOG_GLSL = /* glsl */ `
float envFogFactor(float depth, float fogNear, float fogFar) {
  return 1.0 - exp(-3.0 * pow(max(depth - fogNear, 0.0) / max(fogFar - fogNear, 1.0), ${FOG_POWER.toFixed(2)}));
}
`;

let fogPatched = false;
export function patchFogChunk(): void {
  if (fogPatched) return;
  fogPatched = true;
  THREE.ShaderChunk.fog_fragment = /* glsl */ `
#ifdef USE_FOG
  #ifdef FOG_EXP2
    float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
  #else
    float fogFactor = 1.0 - exp( -3.0 * pow( max( vFogDepth - fogNear, 0.0 ) / max( fogFar - fogNear, 1.0 ), ${FOG_POWER.toFixed(2)} ) );
  #endif
  gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );
#endif
`;
}

// ------------------------------------------------------------------------------------------------
// Far shadow cascade. When two directional lights cast shadows, the second is the key light's far cascade: it
// adds no light of its own (black, and its BRDF is skipped: one lighting evaluation per fragment instead of two),
// and the key light reads its shadow map wherever a point is outside the near box (blending over the near box's
// last 8%). Patched into the shared chunk, so every lit material follows; with a
// single shadow-casting light (medium tier) the chunk compiles exactly as before.

export const FAR_SHADOW_FROM = `		#if defined( USE_SHADOWMAP ) && ( UNROLLED_LOOP_INDEX < NUM_DIR_LIGHT_SHADOWS )
		directionalLightShadow = directionalLightShadows[ i ];
		directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ] ) : 1.0;
		#endif
		RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );`;

export const FAR_SHADOW_TO = `		#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 1 && UNROLLED_LOOP_INDEX == 0
		if ( directLight.visible && receiveShadow ) {
			vec3 nearC = vDirectionalShadowCoord[ 0 ].xyz / vDirectionalShadowCoord[ 0 ].w;
			vec2 nearE = min( nearC.xy, 1.0 - nearC.xy );
			float inNear = smoothstep( 0.0, 0.08, min( nearE.x, nearE.y ) ) * step( 0.0, nearC.z ) * step( nearC.z, 1.0 );
			float shNear = inNear > 0.0 ? getShadow( directionalShadowMap[ 0 ], directionalLightShadows[ 0 ].shadowMapSize, directionalLightShadows[ 0 ].shadowIntensity, directionalLightShadows[ 0 ].shadowBias, directionalLightShadows[ 0 ].shadowRadius, vDirectionalShadowCoord[ 0 ] ) : 1.0;
			float shFar = inNear < 1.0 ? getShadow( directionalShadowMap[ 1 ], directionalLightShadows[ 1 ].shadowMapSize, directionalLightShadows[ 1 ].shadowIntensity, directionalLightShadows[ 1 ].shadowBias, directionalLightShadows[ 1 ].shadowRadius, vDirectionalShadowCoord[ 1 ] ) : 1.0;
			directLight.color *= mix( shFar, shNear, inNear );
		}
		RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
		#elif defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 1 && UNROLLED_LOOP_INDEX == 1
		// the far cascade's light is black: no light of its own, so no BRDF to evaluate for it
		#elif defined( USE_SHADOWMAP ) && ( UNROLLED_LOOP_INDEX < NUM_DIR_LIGHT_SHADOWS )
		directionalLightShadow = directionalLightShadows[ i ];
		directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ] ) : 1.0;
		RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
		#else
		RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
		#endif`;

/** How far ahead of the player the near shadow box is centred, as a share of its side: it reaches ~0.8 of it ahead, 0.2 behind. */
export const NEAR_SHADOW_AHEAD = 0.3;

let farPatched = false;
/** Installs the far-cascade lookup in three's lights chunk. Returns false if the chunk didn't match (three changed). */
export function patchFarShadowChunk(): boolean {
  if (farPatched) return true;
  const src = THREE.ShaderChunk.lights_fragment_begin;
  if (!src.includes(FAR_SHADOW_FROM)) return false;
  THREE.ShaderChunk.lights_fragment_begin = src.replace(FAR_SHADOW_FROM, FAR_SHADOW_TO);
  farPatched = true;
  return true;
}

// ------------------------------------------------------------------------------------------------
// Soft shadow taps. three's PCF lookup places its five taps on a Vogel disk turned per pixel, computing each tap's
// point with its own sqrt, cos and sin (five of each, per shadow lookup, on every lit fragment). The disk is fixed;
// only the turn varies, so the five points are constants here and the turn is one cos/sin pair: same taps, same
// shadows, a fraction of the arithmetic.

export const VOGEL_FROM = `				shadow = (
					texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( 0, 5, phi ) * radius, shadowCoord.z ) ) +
					texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( 1, 5, phi ) * radius, shadowCoord.z ) ) +
					texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( 2, 5, phi ) * radius, shadowCoord.z ) ) +
					texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( 3, 5, phi ) * radius, shadowCoord.z ) ) +
					texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( 4, 5, phi ) * radius, shadowCoord.z ) )
				) * 0.2;`;

/** The five Vogel disk points (index i of 5: radius sqrt((i + 0.5) / 5), angle i x the golden angle). */
const VOGEL5 = [
  'vec2(0.316227766, 0.000000000)',
  'vec2(-0.403873568, 0.369981272)',
  'vec2(0.061819323, -0.704399298)',
  'vec2(0.509056474, 0.663974026)',
  'vec2(-0.934181237, -0.165243507)',
];

export const VOGEL_TO = `				vec2 vgCS = vec2( cos( phi ), sin( phi ) );
				mat2 vgR = mat2( vgCS.x, vgCS.y, - vgCS.y, vgCS.x );
				shadow = (
					texture( shadowMap, vec3( shadowCoord.xy + ( vgR * ${VOGEL5[0]} ) * radius, shadowCoord.z ) ) +
					texture( shadowMap, vec3( shadowCoord.xy + ( vgR * ${VOGEL5[1]} ) * radius, shadowCoord.z ) ) +
					texture( shadowMap, vec3( shadowCoord.xy + ( vgR * ${VOGEL5[2]} ) * radius, shadowCoord.z ) ) +
					texture( shadowMap, vec3( shadowCoord.xy + ( vgR * ${VOGEL5[3]} ) * radius, shadowCoord.z ) ) +
					texture( shadowMap, vec3( shadowCoord.xy + ( vgR * ${VOGEL5[4]} ) * radius, shadowCoord.z ) )
				) * 0.2;`;

let vogelPatched = false;
/** Installs the constant-disk shadow taps in three's shadow chunk. Returns false if the chunk didn't match. */
export function patchShadowTaps(): boolean {
  if (vogelPatched) return true;
  const src = THREE.ShaderChunk.shadowmap_pars_fragment;
  if (!src.includes(VOGEL_FROM)) return false;
  THREE.ShaderChunk.shadowmap_pars_fragment = src.replace(VOGEL_FROM, VOGEL_TO);
  vogelPatched = true;
  return true;
}

/** True when the far cascade needs re-rendering: the centre moved over a tenth of the box, or the light turned. */
export function farShadowStale(last: { x: number; z: number; dx: number; dy: number; dz: number }, x: number, z: number,
  dir: { x: number; y: number; z: number }, extent: number): boolean {
  if (Math.hypot(x - last.x, z - last.z) > extent * 0.1) return true;
  return last.dx * dir.x + last.dy * dir.y + last.dz * dir.z < Math.cos(0.3 * Math.PI / 180);
}

/**
 * A shadow map target like the one three makes for PCF shadows (a depth texture read with hardware comparison),
 * but with a one-byte colour attachment instead of RGBA8: the colour is never read, yet three's own target makes
 * the GPU clear and store 4 bytes per texel every pass (38 MB a frame for the 3072 near map on high). Three keeps
 * a map it finds already set, so this one is used as is.
 */
export function makeShadowTarget(size: number, name: string): THREE.WebGLRenderTarget {
  const rt = new THREE.WebGLRenderTarget(size, size, {
    format: THREE.RedFormat, type: THREE.UnsignedByteType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter,
    generateMipmaps: false, depthBuffer: true, stencilBuffer: false,
  });
  rt.texture.name = `${name}.shadowColor`;
  const depth = new THREE.DepthTexture(size, size, THREE.UnsignedIntType);
  depth.format = THREE.DepthFormat;
  depth.name = `${name}.shadowMap`;
  depth.compareFunction = THREE.LessEqualCompare;
  depth.minFilter = THREE.LinearFilter;
  depth.magFilter = THREE.LinearFilter;
  rt.depthTexture = depth;
  return rt;
}

function disposeShadowMap(light: THREE.DirectionalLight): void {
  light.shadow.map?.depthTexture?.dispose();
  light.shadow.map?.dispose();
  light.shadow.map = null;
}

export interface EnvSystem {
  env: Env;
  uniforms: EngineEnvUniforms;
  sky: Sky;
  /** Per frame. focus = where shadows centre (the player); camera for the sky dome and fog tint. */
  update(instant: Date, camera: THREE.PerspectiveCamera, focus: THREE.Vector3, t: number, dt: number): void;
  applyTier(tier: TierSettings): void;
  /**
   * Keeps scene.environment (a prefiltered copy of the sky, for PBR reflections on metal and glass) in step
   * with the time of day. Regenerates only after a visible change, at most once a second.
   */
  updateEnvMap(renderer: THREE.WebGLRenderer, nowMs: number): void;
  /** Forces the next updateEnvMap to rebuild (e.g. after a lost WebGL context comes back). */
  invalidateEnvMap(): void;
  /** Sun + moon for the latest update (for debug overlays). */
  readonly moonElevation: number;
  dispose(): void;
}

const NIGHT_DIR = new THREE.Vector3(0.35, 0.82, -0.45).normalize();
const MOON_LIGHT = new THREE.Color().setHex(0xa8bcff);
const NIGHT_LIGHT = new THREE.Color().setHex(0x8494c8);
const MOON_TINT = new THREE.Color().setHex(0xe6ecff);
/** Sodium-orange skyglow over the Bay Area at night (linear). */
const CITY_GLOW = new THREE.Color().setRGB(0.05, 0.028, 0.016);
/** Morning sky light: a cool mint-grey (linear). */
const MORNING_SKY = new THREE.Color().setHex(0xa6c8c4);

export function createEnv(scene: THREE.Scene, origin: { lat: number; lon: number }): EnvSystem {
  patchFogChunk();
  patchFarShadowChunk();
  patchShadowTaps();
  const uniforms: EngineEnvUniforms = {
    uTime: { value: 0 },
    uSunDir: { value: new THREE.Vector3(0, 1, 0) },
    uSunColor: { value: new THREE.Color() },
    uAmbient: { value: new THREE.Color() },
    uFogColor: { value: new THREE.Color() },
    uFogNear: { value: 30 },
    uFogFar: { value: 15000 },
    uNight: { value: 0 },
    uWind: { value: new THREE.Vector2(0.5, -0.1) },
    uLightDir: { value: new THREE.Vector3(0, 1, 0) },
  };

  const sun = new THREE.DirectionalLight(0xffffff, 3);
  sun.name = 'key light';
  sun.target.name = 'key light target';
  scene.add(sun, sun.target);
  // Far cascade (high tier): shadow only, re-rendered on demand.
  const farSun = new THREE.DirectionalLight(0x000000, 0);
  farSun.name = 'key light far shadow';
  farSun.target.name = 'key light far shadow target';
  farSun.shadow.autoUpdate = false;
  scene.add(farSun, farSun.target);
  const farLast = { x: Infinity, z: Infinity, dx: 0, dy: 0, dz: 0 };
  const nearFocus = new THREE.Vector3();
  const farFocus = new THREE.Vector3();
  const hemi = new THREE.HemisphereLight(0xa8c6f0, 0x88785e, 1.5);
  hemi.name = 'sky light';
  scene.add(hemi);

  // Fog shares the uniform's Color object, so built-in materials and custom ones see the same value.
  const fog = new THREE.Fog(0xffffff, 30, 15000);
  fog.color = uniforms.uFogColor.value;
  scene.fog = fog;

  const sky = createSky();
  scene.add(sky.mesh);

  const pal = makePalette();
  const tmpColor = new THREE.Color();
  const lightDir = new THREE.Vector3();
  const moonDir = new THREE.Vector3();
  const starM4 = new THREE.Matrix4();
  const pole = new THREE.Vector3(0, Math.sin(origin.lat * Math.PI / 180), -Math.cos(origin.lat * Math.PI / 180)).normalize();
  const fwd = new THREE.Vector3();
  const right = new THREE.Vector3(), up2 = new THREE.Vector3(), centre = new THREE.Vector3();
  const Y = new THREE.Vector3(0, 1, 0);

  let tier: TierSettings | null = null;
  let moonElevation = -90;
  let lastAstroMs = Number.NaN;
  let sunElev = 45, sunAz = 180;
  const sunDirCached = new THREE.Vector3(0, 1, 0);
  let moonIllum = 0;
  let lst = 0;
  let cloudCover = 0.3;

  const env: Env = {
    uniforms,
    hours: 12,
    sunElevation: 45,
    night: 0,
    sun,
    hemi,
  };

  function updateAstro(instant: Date) {
    const ms = instant.getTime();
    // Sun/moon move ~0.25°/min; recomputing at most every 250 ms of Berkeley time is plenty.
    if (Math.abs(ms - lastAstroMs) < 250) return;
    lastAstroMs = ms;
    const s = sunPosition(instant, origin.lat, origin.lon);
    sunElev = s.elevation; sunAz = s.azimuth;
    sunDirCached.set(s.dir[0], s.dir[1], s.dir[2]);
    const m = moonPosition(instant, origin.lat, origin.lon);
    moonElevation = m.elevation;
    moonDir.set(m.dir[0], m.dir[1], m.dir[2]);
    moonIllum = m.illumination;
    lst = localSidereal(instant, origin.lon) * Math.PI / 180;
    env.hours = berkeleyHours(instant);
    // Cloud amount changes from day to day (Berkeley date), mostly fair weather.
    const day = Math.floor((ms - 8 * 3_600_000) / 86_400_000);
    const h = Math.sin(day * 12.9898) * 43758.5453;
    cloudCover = 0.18 + 0.32 * (h - Math.floor(h));
  }

  function update(instant: Date, camera: THREE.PerspectiveCamera, focus: THREE.Vector3, t: number, dt: number) {
    updateAstro(instant);
    const e = sunElev;
    env.sunElevation = e;
    paletteAt(e, pal);
    const night = nightFromElevation(e);
    env.night = night;
    uniforms.uNight.value = night;
    uniforms.uTime.value = t;
    uniforms.uSunDir.value.copy(sunDirCached);

    // Wind: westerly Bay breeze with slow gusts (no sudden changes).
    const gust = 0.55 + 0.25 * Math.sin(t * 0.13) + 0.12 * Math.sin(t * 0.41 + 1.3);
    const wa = -0.2 + 0.15 * Math.sin(t * 0.05);
    uniforms.uWind.value.set(Math.cos(wa) * gust, Math.sin(wa) * gust);

    // Key light: sun (kept a little above the horizon so it never lights from below), blending into the
    // moon (or a dim sky light when the moon is down) through dusk.
    const wSun = smoothstep(-4, 2, e);
    const sunLow = Math.max(e, 2) * Math.PI / 180;
    const sh = Math.hypot(sunDirCached.x, sunDirCached.z) || 1;
    const sunLx = (sunDirCached.x / sh) * Math.cos(sunLow), sunLz = (sunDirCached.z / sh) * Math.cos(sunLow), sunLy = Math.sin(sunLow);
    const moonUp = smoothstep(-1, 10, moonElevation);
    const moonI = (0.08 + 0.3 * moonIllum) * moonUp;
    const nightI = 0.12 * (1 - moonUp);
    // Night direction: moon when up, else fixed; never below 12°.
    const my = Math.max(moonDir.y, 0.2);
    const mh = Math.hypot(moonDir.x, moonDir.z) || 1;
    const ny = NIGHT_DIR.y * (1 - moonUp) + my * moonUp;
    const nx = NIGHT_DIR.x * (1 - moonUp) + (moonDir.x / mh) * Math.sqrt(1 - my * my) * moonUp;
    const nz = NIGHT_DIR.z * (1 - moonUp) + (moonDir.z / mh) * Math.sqrt(1 - my * my) * moonUp;
    lightDir.set(sunLx * wSun + nx * (1 - wSun), sunLy * wSun + ny * (1 - wSun), sunLz * wSun + nz * (1 - wSun)).normalize();
    uniforms.uLightDir.value.copy(lightDir);
    const keyColor = uniforms.uSunColor.value;
    keyColor.copy(pal.light).multiplyScalar(pal.lightI * wSun);
    tmpColor.copy(MOON_LIGHT).multiplyScalar(moonI * (1 - wSun));
    keyColor.add(tmpColor);
    tmpColor.copy(NIGHT_LIGHT).multiplyScalar(nightI * (1 - wSun));
    keyColor.add(tmpColor);
    const keyI = Math.max(keyColor.r, keyColor.g, keyColor.b);
    if (keyI > 1e-5) sun.color.copy(keyColor).multiplyScalar(1 / keyI); else sun.color.setRGB(1, 1, 1);
    sun.intensity = keyI;
    sun.shadow.intensity = 0.55 + 0.45 * wSun;

    // Colour script: the grade for this time, and in the morning a cooler, mint-leaning sky light.
    const morning = env.hours < 14 ? 1 - smoothstep(10.5, 12.5, env.hours) : 0;
    gradeAt(e, morning, currentGrade);
    hemi.color.copy(pal.hemiSky).lerp(MORNING_SKY, 0.45 * morning * smoothstep(1, 8, e) * (1 - smoothstep(22, 32, e)));
    hemi.groundColor.copy(pal.hemiGnd);
    hemi.intensity = pal.hemiI;
    uniforms.uAmbient.value.copy(hemi.color).multiplyScalar(pal.hemiI);

    // Sky uniforms.
    const su = sky.uniforms;
    su.uSunDir.value.copy(sunDirCached);
    su.uMoonDir.value.copy(moonDir);
    su.uZenith.value.copy(pal.zen);
    su.uHorizonSun.value.copy(pal.hSun);
    su.uHorizonAway.value.copy(pal.hAway);
    su.uGround.value.copy(pal.ground);
    su.uGlow.value.copy(pal.glow);
    su.uSunDisc.value.copy(pal.light).multiplyScalar(pal.disc);
    su.uCloudLit.value.copy(pal.cloudLit);
    su.uCloudShade.value.copy(pal.cloudShade);
    su.uHorizonExp.value = pal.hExp;
    su.uCloudCover.value = cloudCover;
    su.uStars.value = smoothstep(-5, -14, e);
    su.uCityGlow.value.copy(CITY_GLOW).multiplyScalar(night);
    su.uSunVis.value = smoothstep(-12, -1, e);
    su.uMoonVis.value = smoothstep(-0.02, 0.03, moonDir.y) * (0.3 + 0.7 * night) * smoothstep(0, 0.06, moonIllum);
    su.uMoonColor.value.copy(MOON_TINT).multiplyScalar(0.55 + 0.9 * night);
    su.uTime.value = t;
    su.uCloudOffset.value.x += uniforms.uWind.value.x * dt * 0.006;
    su.uCloudOffset.value.y += uniforms.uWind.value.y * dt * 0.006;
    starM4.makeRotationAxis(pole, -lst);
    su.uStarRot.value.setFromMatrix4(starM4);
    sky.mesh.position.copy(camera.position);

    // Fog: the horizon colour in the direction the camera looks, plus the sun's horizon glow.
    camera.getWorldDirection(fwd);
    const fh = Math.hypot(fwd.x, fwd.z);
    let az = 0.5;
    if (fh > 1e-4 && sh > 1e-4) az = ((fwd.x * sunDirCached.x + fwd.z * sunDirCached.z) / (fh * sh)) * 0.5 + 0.5;
    const w = az * az * (3 - 2 * az) * az;
    const fogC = uniforms.uFogColor.value;
    fogC.copy(pal.hAway).lerp(pal.hSun, w);
    const glowAmt = (0.22 * Math.pow(az, 10) + 0.35 * Math.pow(az, 6) * smoothstep(0.35, 0, Math.abs(sunDirCached.y))) * su.uSunVis.value;
    tmpColor.copy(pal.glow).multiplyScalar(glowAmt);
    fogC.add(tmpColor);
    uniforms.uFogNear.value = 30;
    uniforms.uFogFar.value = pal.fogFar;
    fog.near = 30;
    fog.far = pal.fogFar;

    // The shadow box lies ahead of the focus point (what's behind the camera needs no shadows), snapped to shadow-map
    // texels so edges don't shimmer.
    if (tier && tier.shadows) {
      const ext = tier.shadowExtent;
      nearFocus.set(focus.x + fwd.x * ext * NEAR_SHADOW_AHEAD, focus.y, focus.z + fwd.z * ext * NEAR_SHADOW_AHEAD);
      const texel = ext / tier.shadowMapSize;
      right.crossVectors(Y, lightDir);
      if (right.lengthSq() < 1e-6) right.set(1, 0, 0);
      right.normalize();
      up2.crossVectors(lightDir, right);
      const cx = nearFocus.dot(right), cy = nearFocus.dot(up2);
      centre.copy(nearFocus)
        .addScaledVector(right, Math.round(cx / texel) * texel - cx)
        .addScaledVector(up2, Math.round(cy / texel) * texel - cy);
      sun.target.position.copy(centre);
      sun.position.copy(centre).addScaledVector(lightDir, 600);
    } else {
      sun.target.position.copy(focus);
      sun.position.copy(focus).addScaledVector(lightDir, 600);
    }

    // Far cascade: centred ahead of the camera (it serves the distance), snapped to its texels, re-rendered only
    // when stale. It also stays put between updates, so a static view costs nothing.
    if (tier && tier.shadows && tier.farShadowMapSize > 0) {
      const ext = tier.farShadowExtent;
      farFocus.set(camera.position.x, focus.y, camera.position.z);
      if (fh > 1e-4) farFocus.x += (fwd.x / fh) * ext * 0.3, farFocus.z += (fwd.z / fh) * ext * 0.3;
      if (farShadowStale(farLast, farFocus.x, farFocus.z, lightDir, ext)) {
        const texel = ext / tier.farShadowMapSize;
        right.crossVectors(Y, lightDir);
        if (right.lengthSq() < 1e-6) right.set(1, 0, 0);
        right.normalize();
        up2.crossVectors(lightDir, right);
        const cx = farFocus.dot(right), cy = farFocus.dot(up2);
        centre.copy(farFocus)
          .addScaledVector(right, Math.round(cx / texel) * texel - cx)
          .addScaledVector(up2, Math.round(cy / texel) * texel - cy);
        farSun.target.position.copy(centre);
        farSun.position.copy(centre).addScaledVector(lightDir, 1500);
        farSun.target.updateMatrixWorld();
        farSun.updateMatrixWorld();
        farSun.shadow.needsUpdate = true;
        farLast.x = farFocus.x; farLast.z = farFocus.z;
        farLast.dx = lightDir.x; farLast.dy = lightDir.y; farLast.dz = lightDir.z;
      }
      farSun.shadow.intensity = sun.shadow.intensity;
    }
  }

  function applyTier(t: TierSettings) {
    tier = t;
    sun.castShadow = t.shadows;
    if (t.shadows) {
      const cam = sun.shadow.camera;
      const h = t.shadowExtent / 2;
      cam.left = -h; cam.right = h; cam.top = h; cam.bottom = -h;
      cam.near = 50; cam.far = 1300;
      cam.updateProjectionMatrix();
      if (sun.shadow.mapSize.x !== t.shadowMapSize || !sun.shadow.map) {
        sun.shadow.mapSize.set(t.shadowMapSize, t.shadowMapSize);
        disposeShadowMap(sun);
        sun.shadow.map = makeShadowTarget(t.shadowMapSize, sun.name);
      }
      sun.shadow.bias = -0.0004;
      sun.shadow.normalBias = 0.9 * (t.shadowExtent / t.shadowMapSize);
      sun.shadow.radius = 1;
    }
    const far = t.shadows && t.farShadowMapSize > 0;
    farSun.castShadow = far;
    farSun.visible = far;
    if (far) {
      const cam = farSun.shadow.camera;
      const h = t.farShadowExtent / 2;
      cam.left = -h; cam.right = h; cam.top = h; cam.bottom = -h;
      cam.near = 100; cam.far = 3200;
      cam.updateProjectionMatrix();
      if (farSun.shadow.mapSize.x !== t.farShadowMapSize || !farSun.shadow.map) {
        farSun.shadow.mapSize.set(t.farShadowMapSize, t.farShadowMapSize);
        disposeShadowMap(farSun);
        farSun.shadow.map = makeShadowTarget(t.farShadowMapSize, farSun.name);
        farSun.shadow.needsUpdate = true;
      }
      farSun.shadow.bias = -0.0006;
      farSun.shadow.normalBias = 1.2 * (t.farShadowExtent / t.farShadowMapSize);
      farSun.shadow.radius = 1;
      farLast.x = Infinity;
    }
    sky.setOctaves(t.cloudOctaves);
    sky.uniforms.uDither.value = t.post ? 0 : 1;
  }

  // Environment map: the sky alone in its own scene, rendered through the same material.
  const envScene = new THREE.Scene();
  const envSky = new THREE.Mesh(sky.mesh.geometry, sky.mesh.material);
  envSky.frustumCulled = false;
  envScene.add(envSky);
  let pmrem: THREE.PMREMGenerator | null = null;
  let envTarget: THREE.WebGLRenderTarget | null = null;
  // Quantised state of the last build (about 1° of sun, 5% of night, 5° of moon, 5° of sun azimuth), kept as
  // numbers so the per-frame check allocates nothing.
  const envKey = [NaN, NaN, NaN, NaN];
  let envAt = -1e9;
  function updateEnvMap(renderer: THREE.WebGLRenderer, nowMs: number) {
    sky.bakeClouds(renderer);
    const k0 = Math.round(sunElev), k1 = Math.round(env.night * 20), k2 = Math.round(moonElevation / 5), k3 = Math.round(sunAz / 5);
    if ((k0 === envKey[0] && k1 === envKey[1] && k2 === envKey[2] && k3 === envKey[3]) || nowMs - envAt < 1000) return;
    envKey[0] = k0; envKey[1] = k1; envKey[2] = k2; envKey[3] = k3;
    envAt = nowMs;
    pmrem ??= new THREE.PMREMGenerator(renderer);
    const dither = sky.uniforms.uDither.value;
    sky.uniforms.uDither.value = 0;
    const next = pmrem.fromScene(envScene, 0, 0.1, 2000, { size: 256 });
    sky.uniforms.uDither.value = dither;
    scene.environment = next.texture;
    envTarget?.dispose();
    envTarget = next;
  }
  scene.environmentIntensity = 0.3;

  return {
    env,
    uniforms,
    sky,
    update,
    applyTier,
    updateEnvMap,
    invalidateEnvMap() { envKey.fill(NaN); envAt = -1e9; sky.invalidateClouds(); },
    get moonElevation() { return moonElevation; },
    dispose() {
      envTarget?.dispose();
      pmrem?.dispose();
      if (envTarget && scene.environment === envTarget.texture) scene.environment = null;
      sky.dispose();
      disposeShadowMap(sun);
      disposeShadowMap(farSun);
      scene.remove(sun, sun.target, farSun, farSun.target, hemi, sky.mesh);
      if (scene.fog === fog) scene.fog = null;
    },
  };
}
