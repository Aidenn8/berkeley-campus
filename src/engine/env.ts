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
  { e: -90, zen: 0x08132e, hSun: 0x1e2b52, hAway: 0x1b274c, ground: 0x0e1019, glow: 0x000000, cloudLit: 0x2e2c3c, cloudShade: 0x17182a, light: 0x000000, lightI: 0, hemiSky: 0x6a80c4, hemiGnd: 0x4a3a2c, hemiI: 0.9, hExp: 3.0, fogFar: 5500, disc: 0 },
  { e: -18, zen: 0x08132e, hSun: 0x1f2c54, hAway: 0x1c284e, ground: 0x0f111b, glow: 0x000000, cloudLit: 0x302e3e, cloudShade: 0x18192c, light: 0x000000, lightI: 0, hemiSky: 0x6a80c4, hemiGnd: 0x4a3a2c, hemiI: 0.9, hExp: 3.0, fogFar: 5500, disc: 0 },
  { e: -11, zen: 0x0c1a40, hSun: 0x2e3a68, hAway: 0x22305a, ground: 0x12162a, glow: 0x1c1224, cloudLit: 0x3c3e5e, cloudShade: 0x1c2038, light: 0x000000, lightI: 0, hemiSky: 0x6e86c8, hemiGnd: 0x46392e, hemiI: 0.98, hExp: 3.2, fogFar: 6500, disc: 0 },
  { e: -6, zen: 0x152c66, hSun: 0x9a6a62, hAway: 0x34467e, ground: 0x24263c, glow: 0x5c3036, cloudLit: 0x8a6c8c, cloudShade: 0x2e3458, light: 0x000000, lightI: 0, hemiSky: 0x7888c8, hemiGnd: 0x3e3640, hemiI: 1.2, hExp: 3.8, fogFar: 9000, disc: 0 },
  { e: -2.5, zen: 0x24447e, hSun: 0xe68c58, hAway: 0x6a76a6, ground: 0x4a3e4a, glow: 0xb85a2c, cloudLit: 0xf2a482, cloudShade: 0x585684, light: 0xff7a40, lightI: 0.12, hemiSky: 0x8a96cc, hemiGnd: 0x4e4244, hemiI: 1.9, hExp: 5.0, fogFar: 11000, disc: 6 },
  { e: 0, zen: 0x2c5896, hSun: 0xffa458, hAway: 0xae9cb6, ground: 0x6a5852, glow: 0xff8c3c, cloudLit: 0xffc08a, cloudShade: 0x7e7696, light: 0xff9550, lightI: 1.0, hemiSky: 0x92a0d0, hemiGnd: 0x5e4e44, hemiI: 1.7, hExp: 5.5, fogFar: 13000, disc: 10 },
  { e: 3, zen: 0x3468ac, hSun: 0xffc27a, hAway: 0xb8b6c6, ground: 0x84786c, glow: 0xffa450, cloudLit: 0xffdcae, cloudShade: 0x968fa8, light: 0xffb06a, lightI: 2.0, hemiSky: 0x98acd8, hemiGnd: 0x6e5c4c, hemiI: 1.5, hExp: 5.2, fogFar: 14000, disc: 16 },
  { e: 8, zen: 0x3570bf, hSun: 0xf2dab4, hAway: 0xb6cadf, ground: 0x96948e, glow: 0xffc07c, cloudLit: 0xfff2de, cloudShade: 0xa6aec4, light: 0xffd2a0, lightI: 2.6, hemiSky: 0xa0b8e2, hemiGnd: 0x7c6c58, hemiI: 1.65, hExp: 5.0, fogFar: 15000, disc: 22 },
  { e: 20, zen: 0x2d6dc8, hSun: 0xcfe1ef, hAway: 0xb4cfea, ground: 0xa4b0b8, glow: 0xffe6c0, cloudLit: 0xffffff, cloudShade: 0xb0bfd6, light: 0xfff0dc, lightI: 3.0, hemiSky: 0xa6c4ee, hemiGnd: 0x86785e, hemiI: 1.8, hExp: 5.6, fogFar: 19000, disc: 30 },
  { e: 90, zen: 0x2464c8, hSun: 0xc6ddf1, hAway: 0xb2cff0, ground: 0xa4b6c4, glow: 0xfff4de, cloudLit: 0xffffff, cloudShade: 0xb4c4dc, light: 0xfff6ea, lightI: 3.2, hemiSky: 0xaac8f2, hemiGnd: 0x8a7a60, hemiI: 1.9, hExp: 6.2, fogFar: 20000, disc: 34 },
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
// Aerial-perspective fog. Replaces three's linear fog curve with an exponential one driven by the same
// fogNear / fogFar (95% at fogFar), so built-in and custom materials agree. Custom shaders can include
// ENV_FOG_GLSL and call envFogFactor(viewDepth, uFogNear, uFogFar).

export const ENV_FOG_GLSL = /* glsl */ `
float envFogFactor(float depth, float fogNear, float fogFar) {
  return 1.0 - exp(-3.0 * max(depth - fogNear, 0.0) / max(fogFar - fogNear, 1.0));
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
    float fogFactor = 1.0 - exp( -3.0 * max( vFogDepth - fogNear, 0.0 ) / max( fogFar - fogNear, 1.0 ) );
  #endif
  gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );
#endif
`;
}

// ------------------------------------------------------------------------------------------------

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

export function createEnv(scene: THREE.Scene, origin: { lat: number; lon: number }): EnvSystem {
  patchFogChunk();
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

    hemi.color.copy(pal.hemiSky);
    hemi.groundColor.copy(pal.hemiGnd);
    hemi.intensity = pal.hemiI;
    uniforms.uAmbient.value.copy(pal.hemiSky).multiplyScalar(pal.hemiI);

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

    // Shadow box follows the focus point, snapped to shadow-map texels so edges don't shimmer.
    if (tier && tier.shadows) {
      const ext = tier.shadowExtent;
      const texel = ext / tier.shadowMapSize;
      right.crossVectors(Y, lightDir);
      if (right.lengthSq() < 1e-6) right.set(1, 0, 0);
      right.normalize();
      up2.crossVectors(lightDir, right);
      const cx = focus.dot(right), cy = focus.dot(up2);
      centre.copy(focus)
        .addScaledVector(right, Math.round(cx / texel) * texel - cx)
        .addScaledVector(up2, Math.round(cy / texel) * texel - cy);
      sun.target.position.copy(centre);
      sun.position.copy(centre).addScaledVector(lightDir, 600);
    } else {
      sun.target.position.copy(focus);
      sun.position.copy(focus).addScaledVector(lightDir, 600);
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
      if (sun.shadow.mapSize.x !== t.shadowMapSize) {
        sun.shadow.mapSize.set(t.shadowMapSize, t.shadowMapSize);
        sun.shadow.map?.dispose();
        sun.shadow.map = null;
      }
      sun.shadow.bias = -0.0004;
      sun.shadow.normalBias = 0.9 * (t.shadowExtent / t.shadowMapSize);
      sun.shadow.radius = 1;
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
    invalidateEnvMap() { envKey.fill(NaN); envAt = -1e9; },
    get moonElevation() { return moonElevation; },
    dispose() {
      envTarget?.dispose();
      pmrem?.dispose();
      if (envTarget && scene.environment === envTarget.texture) scene.environment = null;
      sky.dispose();
      sun.shadow.map?.dispose();
      scene.remove(sun, sun.target, hemi, sky.mesh);
      if (scene.fog === fog) scene.fog = null;
    },
  };
}
