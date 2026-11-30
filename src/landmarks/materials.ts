/**
 * Shared landmark materials, styled to match the world renderer's buildings (src/world/buildings.ts): standard
 * lit materials (sun, sky, shadows, fog) with a little world-space detail added in the shader:
 * - stone (granite, concrete, stucco, wood): soft weathering variation;
 * - redTile: clay tile courses running across the slope (from the surface normal), like the baked roofs;
 * - brick: mortar coursing that fades out with distance;
 * - glass: dark reflective panes by day; at night a share of panes (the same evening curve as the buildings)
 *   glows a dim warm orange, picked per ~2.4 m cell;
 * - lampGlow: warm HDR glow at night (above the bloom threshold), never flashing;
 * - every detailed material except glass takes the street-lamp light pools at night (plazas, steps, terraces and
 *   the lower walls near a lamp), from the world's shared lamp map;
 * - water: the world's water shader (ripples, sky reflections, sparkle).
 * Night-dependent values follow engine.env.night every frame. Keys and types are the SharedMaterials contract.
 */
import * as THREE from 'three';
import type { Engine } from '../engine/types';
import type { SharedMaterials } from './types';
import { NOISE_GLSL } from '../world/glsl';
import { createSharedUniforms, litFraction, type SharedUniforms } from '../world/uniforms';
import { waterMaterial } from '../world/water';
import { LAMP_GLOW } from '../world/props';

type Detail = 'stone' | 'tile' | 'brick' | 'glass' | 'grass' | 'none';

const VERT_PARS = /* glsl */ `
varying vec3 vLmPos;
varying vec3 vLmNormal;
`;
const VERT = /* glsl */ `
#include <project_vertex>
{
  vec4 lmp = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
    lmp = instanceMatrix * lmp;
  #endif
  vLmPos = (modelMatrix * lmp).xyz;
  vLmNormal = normalize(mat3(modelMatrix) * objectNormal);
}
`;

const FRAG_PARS = /* glsl */ `
uniform float uLmNight;
uniform float uLmLit;
uniform sampler2D uLmLampMap;
uniform vec4 uLmLampRect;
uniform vec2 uLmLampRange;
varying vec3 vLmPos;
varying vec3 vLmNormal;
${NOISE_GLSL}
float lmGlass = 0.0;
`;

const DETAIL: Record<Exclude<Detail, 'none'>, string> = {
  stone: /* glsl */ `
    float w = wFbm3(vLmPos.xz * 0.21 + vLmPos.y * 0.13);
    diffuseColor.rgb *= 0.93 + 0.12 * w;
  `,
  tile: /* glsl */ `
    vec3 n = normalize(vLmNormal);
    if (n.y < 0.97 && n.y > 0.05) {
      vec2 down = normalize(n.xz + vec2(1e-5));
      float s = dot(vLmPos.xz, down) / max(n.y, 0.2);
      float t = dot(vLmPos.xz, vec2(-down.y, down.x));
      float fs = fwidth(s);
      float rowFade = 1.0 - smoothstep(0.04, 0.14, fs / 0.34);
      float course = 1.0 - smoothstep(0.0, 0.2, fract(s / 0.34));
      diffuseColor.rgb *= 1.0 - 0.22 * course * rowFade;
      diffuseColor.rgb *= 1.0 - 0.12 * (0.5 + 0.5 * sin(t / 0.27 * 6.2831)) * rowFade;
      diffuseColor.rgb *= 0.9 + 0.2 * wHash12(vec2(floor(s / 0.34), floor(t / 0.27)));
    }
    diffuseColor.rgb *= 0.9 + 0.12 * wFbm3(vLmPos.xz * 0.15);
  `,
  brick: /* glsl */ `
    float fy = fwidth(vLmPos.y / 0.077);
    float course = abs(fract(vLmPos.y / 0.077) - 0.5);
    diffuseColor.rgb *= 1.0 - 0.14 * (1.0 - smoothstep(0.32, 0.48, course)) * (1.0 - smoothstep(0.2, 0.6, fy));
    diffuseColor.rgb *= 0.92 + 0.14 * wFbm3(vLmPos.xz * 0.3 + vLmPos.y * 0.2);
  `,
  glass: /* glsl */ `
    vec3 cellId = floor(vLmPos / vec3(2.4, 3.6, 2.4));
    float h = wHash13(cellId + 0.37);
    lmGlass = smoothstep(h - 0.02, h + 0.02, uLmLit) * (0.7 + 0.6 * wHash13(cellId + 9.1));
  `,
  grass: /* glsl */ `
    float big = wFbm3(vLmPos.xz * 0.045);
    float fine = wNoise(vLmPos.xz * 3.1);
    diffuseColor.rgb *= (0.86 + 0.26 * big) * (1.0 + (fine - 0.5) * 0.25);
  `,
};

/** Street-lamp pools on landmark surfaces within a few metres above the lamps' ground, strongest facing up. */
const LAMP_EMIT = /* glsl */ `
#include <emissivemap_fragment>
if (uLmNight > 0.01) {
  vec2 lUv = vec2((vLmPos.x - uLmLampRect.x) / uLmLampRect.z, 1.0 - (vLmPos.z - uLmLampRect.y) / uLmLampRect.w);
  vec2 lm = texture2D(uLmLampMap, lUv).rg;
  float baseY = mix(uLmLampRange.x, uLmLampRange.y, lm.g);
  float reach = 1.0 - smoothstep(5.0, 9.0, vLmPos.y - baseY);
  float up = 0.5 + 0.5 * clamp(normalize(vLmNormal).y, 0.0, 1.0);
  vec3 lit = mix(vec3(dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15))), diffuseColor.rgb, 0.6);
  totalEmissiveRadiance += lit * vec3(1.0, 0.7, 0.4) * lm.r * lm.r * reach * up * 1.8 * uLmNight;
}
`;

const GLASS_EMIT = /* glsl */ `
#include <emissivemap_fragment>
totalEmissiveRadiance *= lmGlass;
`;

function keepDetailOnClone<T extends THREE.MeshStandardMaterial>(mat: T): T {
  const proto = Object.getPrototypeOf(mat) as { clone(this: T): T };
  mat.clone = function (this: T) {
    const c = proto.clone.call(this);
    c.onBeforeCompile = this.onBeforeCompile;
    c.customProgramCacheKey = this.customProgramCacheKey;
    return keepDetailOnClone(c);
  };
  return mat;
}

/** Adds world-space detail to a standard material. */
function detailed(mat: THREE.MeshStandardMaterial, kind: Detail, u: { night: { value: number }; lit: { value: number } },
  lamps: Pick<SharedUniforms, 'uLampMap' | 'uLampRect' | 'uLampRange'>) {
  if (kind === 'none') return mat;
  mat.onBeforeCompile = (s) => {
    s.uniforms.uLmNight = u.night;
    s.uniforms.uLmLit = u.lit;
    s.uniforms.uLmLampMap = lamps.uLampMap;
    s.uniforms.uLmLampRect = lamps.uLampRect;
    s.uniforms.uLmLampRange = lamps.uLampRange;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\n${VERT_PARS}`)
      .replace('#include <project_vertex>', VERT);
    let f = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${FRAG_PARS}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n{${DETAIL[kind]}}`);
    f = f.replace('#include <emissivemap_fragment>', kind === 'glass' ? GLASS_EMIT : LAMP_EMIT);
    s.fragmentShader = f;
  };
  mat.customProgramCacheKey = () => `lm2-${kind}`;
  // three's Material.clone() drops onBeforeCompile; landmarks clone shared materials to tweak colour or turn on
  // vertex colours, and should keep the detail and night lamp light.
  return keepDetailOnClone(mat);
}

const std = (color: number, roughness = 0.85, metalness = 0, extra: THREE.MeshStandardMaterialParameters = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });

export function createSharedMaterials(engine: Engine): SharedMaterials {
  const u = { night: { value: 0 }, lit: { value: 0.5 } };
  const shared = createSharedUniforms(engine);
  const d = (m: THREE.MeshStandardMaterial, k: Detail) => detailed(m, k, u, shared);
  const water = waterMaterial(shared, 'pond');
  const mats: SharedMaterials = {
    granite: d(std(0xd9d3c5, 0.86), 'stone'),
    graniteDark: d(std(0xa59f91, 0.9), 'stone'),
    redTile: d(std(0xb0533a, 0.78), 'tile'),
    brick: d(std(0x98503a, 0.88), 'brick'),
    concrete: d(std(0xb9b4a9, 0.92), 'stone'),
    stucco: d(std(0xe0d4bd, 0.9), 'stone'),
    bronze: std(0x6e5434, 0.45, 0.75),
    copper: std(0x6f9b88, 0.6, 0.35),
    glass: d(std(0x27313b, 0.12, 0.35, { emissive: new THREE.Color(0xffa860), emissiveIntensity: 0 }), 'glass'),
    wood: d(std(0x7a5a3c, 0.8), 'stone'),
    gold: std(0xd9a72e, 0.4, 0.55),
    paintWhite: std(0xf1eee7, 0.75),
    metalDark: std(0x3b3e42, 0.5, 0.6),
    grass: d(std(0x5f8a3f, 0.95), 'grass'),
    water,
    lampGlow: new THREE.MeshStandardMaterial({ color: 0xfff1d8, emissive: new THREE.Color(1.0, 0.74, 0.44), emissiveIntensity: 0.0, roughness: 0.4 }),
  };
  for (const [k, m] of Object.entries(mats)) if (!m.name) m.name = `landmark ${k}`;
  const glass = mats.glass as THREE.MeshStandardMaterial;
  const lamp = mats.lampGlow as THREE.MeshStandardMaterial;
  engine.onUpdate(() => {
    const n = engine.env.night;
    u.night.value = n;
    u.lit.value = litFraction(engine.env.hours);
    glass.emissiveIntensity = 1.0 * THREE.MathUtils.smoothstep(n, 0.2, 0.75); // warm and dim: lamps and landmarks stay the focus
    lamp.emissiveIntensity = LAMP_GLOW * THREE.MathUtils.smoothstep(n, 0.15, 0.6); // same as the street lamps
  });
  return mats;
}
