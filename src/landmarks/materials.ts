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
import { noiseLatticeTexture, TEX_NOISE_SWAP_GLSL } from '../world/noiseTex';
import { createSharedUniforms, litFraction, type SharedUniforms } from '../world/uniforms';
import { waterMaterial } from '../world/water';
import { LAMP_GLOW } from '../world/props';

type Detail = 'stone' | 'tile' | 'brick' | 'glass' | 'grass' | 'paving' | 'none';

/**
 * Per-material layout of the procedural paving (material.userData.pave): the frame bearing (world x/z of the
 * local u axis is (cos, -sin)), concrete slab size (m), and an optional circle (centre x, z, radius) laid as
 * rings and radial cuts instead of a square grid.
 */
export interface PaveLayout { bearing: number; slab?: number; circle?: [number, number, number] }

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
${TEX_NOISE_SWAP_GLSL}
float lmGlass = 0.0;
`;

const PAVE_PARS = /* glsl */ `
uniform vec2 uPaveRot;
uniform float uPaveSlab;
uniform vec4 uPaveCircle;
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
      diffuseColor.rgb *= mix(1.0, 0.9 + 0.2 * wHash12(vec2(floor(s / 0.34), floor(t / 0.27))), rowFade);
      // Further off: blocks of weathered / re-laid tiles and grime streaks down the slope (as on the world roofs).
      float blk = wHash12(vec2(floor(s / 1.02), floor(t / 0.81)));
      diffuseColor.rgb *= mix(1.0, 0.88 + 0.22 * blk, (1.0 - smoothstep(0.25, 0.6, fs / 1.02)) * (1.0 - rowFade * 0.5));
      diffuseColor.rgb *= 1.0 - 0.12 * smoothstep(0.55, 0.85, wNoise(vec2(t * 1.3, s * 0.12)));
    }
    diffuseColor.rgb *= 0.9 + 0.12 * wFbm3(vLmPos.xz * 0.15);
  `,
  brick: /* glsl */ `
    // Coursing fades out while a course still spans 3+ pixels: finer, it beats against the pixel grid (moire).
    float fy = max(fwidth(vLmPos.y / 0.077), length(fwidth(vLmPos.xz)) / 0.077);
    float course = abs(fract(vLmPos.y / 0.077) - 0.5);
    diffuseColor.rgb *= 1.0 - 0.13 * (1.0 - smoothstep(0.34, 0.47, course)) * (1.0 - smoothstep(0.28, 0.45, fy));
    diffuseColor.rgb *= 0.92 + 0.14 * wFbm3(vLmPos.xz * 0.3 + vLmPos.y * 0.2);
  `,
  glass: /* glsl */ `
    vec3 cellId = floor(vLmPos / vec3(2.4, 3.6, 2.4));
    float h = wHash13(cellId + 0.37);
    lmGlass = smoothstep(h - 0.02, h + 0.02, uLmLit) * (0.7 + 0.6 * wHash13(cellId + 9.1));
  `,
  paving: /* glsl */ `
    // Vertex colour picks the surface: warm saturated = clay brick laid in herringbone, the rest = concrete.
    // Every pattern fades to its own average once a pixel covers a few millimetres of it (no shimmer).
    vec3 base = diffuseColor.rgb;
    vec2 pw = vLmPos.xz;
    vec2 pl = vec2(pw.x * uPaveRot.x - pw.y * uPaveRot.y, pw.x * uPaveRot.y + pw.y * uPaveRot.x);
    float px = max(length(fwidth(pw)), 1e-4);
    float lum = dot(base, vec3(0.3, 0.59, 0.11));
    float big = wFbm3(pw * 0.09);
    float near = 1.0 - smoothstep(0.012, 0.05, px);
    if (base.r > base.g * 1.25 && base.r > base.b * 1.5 && lum > 0.12) {
      // Herringbone of 0.2 x 0.1 m pavers at 45 degrees to the frame: cell (x, y) belongs to a horizontal
      // brick where (x - y) mod 4 is 0 or 1, to a vertical one where it is 2 (upper half) or 3 (lower half).
      vec2 q = vec2(pl.x + pl.y, pl.y - pl.x) * (0.70710678 / 0.1);
      vec2 c = floor(q), f = fract(q);
      float d = mod(c.x - c.y, 4.0);
      vec2 lu, sz, id;
      if (d < 1.5) { lu = vec2(f.x + d, f.y); sz = vec2(2.0, 1.0); id = vec2(c.x - d, c.y); }
      else { float top = step(d, 2.5); lu = vec2(f.x, f.y + top); sz = vec2(1.0, 2.0); id = vec2(c.x, c.y - top) + 101.0; }
      float e = min(min(lu.x, sz.x - lu.x), min(lu.y, sz.y - lu.y));
      float pxu = px / 0.1;
      float fadeB = 1.0 - smoothstep(0.2, 0.6, pxu);
      float mort = mix(0.14, 1.0 - smoothstep(0.04, 0.04 + pxu, e), fadeB);
      float h = wHash12(id), h2 = wHash12(id + 7.3);
      vec3 bc = base * mix(1.0, 0.84 + 0.3 * h, fadeB);
      bc = mix(bc, bc * vec3(1.06, 0.93, 0.9), (h2 - 0.5) * 1.2 * fadeB);
      vec3 mc = mix(base * 0.64, vec3(0.34, 0.32, 0.30), 0.4);
      diffuseColor.rgb = mix(bc, mc, mort);
      // Weathering: darker grime in broad patches, lighter sun-bleached stretches.
      diffuseColor.rgb *= 0.88 + 0.22 * big;
      // Brick batches: a soft mottle at half-metre scale that stays when single bricks are too small to see.
      diffuseColor.rgb *= 0.94 + 0.12 * mix(0.5, wNoise(pl * 1.9 + 4.0), 1.0 - smoothstep(0.05, 0.15, px));
    } else {
      // Concrete: slabs with saw-cut joints (square grid, or rings and radial cuts in a circle).
      float slab = uPaveSlab;
      float e;
      vec2 sid;
      vec2 rc = pw - uPaveCircle.xy;
      float r = length(rc);
      if (uPaveCircle.w > 0.0 && r < uPaveCircle.z) {
        float ring = 1.4;
        float ri = floor(r / ring);
        float n = max(4.0, floor(6.2831853 * (ri + 0.5) * ring / slab));
        float a = (atan(rc.y, rc.x) / 6.2831853 + 0.5) * n;
        float eR = (0.5 - abs(fract(r / ring) - 0.5)) * ring;
        float eA = (0.5 - abs(fract(a) - 0.5)) * 6.2831853 * max(r, 0.3) / n;
        e = ri < 0.5 ? eR : min(eR, eA);
        sid = vec2(ri, floor(a));
      } else {
        vec2 sq = pl / slab;
        vec2 e2 = (0.5 - abs(fract(sq) - 0.5)) * slab;
        e = min(e2.x, e2.y);
        sid = floor(sq);
      }
      float jf = 1.0 - smoothstep(0.03, 0.09, px);
      float joint = (1.0 - smoothstep(0.006, 0.006 + px * 1.3, e)) * jf;
      float edgeDirt = (1.0 - smoothstep(0.0, 0.12, e)) * 0.08 * jf;
      float sh = wHash12(sid + 3.7);
      vec3 cc = base * (0.93 + 0.14 * sh * (0.4 + 0.6 * jf));
      // Stains: broad damp/grime patches, smaller drips; aggregate grain and the odd gum spot near the camera.
      float stain = smoothstep(0.6, 0.9, wNoise(pw * 0.33 + 5.0));
      cc *= (0.86 + 0.26 * big) * (1.0 - 0.16 * stain);
      float grain = wNoise(pw * 23.0) * 0.6 + wNoise(pw * 57.0) * 0.4;
      cc *= 1.0 + (grain - 0.5) * 0.12 * near;
      vec2 gc = floor(pw / 0.35);
      float gum = step(0.985, wHash12(gc)) * (1.0 - smoothstep(0.03, 0.06, length(fract(pw / 0.35) - 0.5) * 0.35)) * near;
      cc *= 1.0 - 0.35 * gum;
      cc *= 1.0 - edgeDirt;
      diffuseColor.rgb = mix(cc, base * 0.55, joint * 0.8);
    }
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
  // Pool light fades with height above the lamps' ground (walls and piers lit at the foot, dim higher up),
  // and vertical faces take much less of it than paving does.
  float hgt = vLmPos.y - baseY;
  float reach = (1.0 - smoothstep(0.5, 7.0, hgt)) * (1.0 - smoothstep(5.0, 9.0, hgt));
  float up = 0.3 + 0.7 * clamp(normalize(vLmNormal).y, 0.0, 1.0);
  vec3 lit = mix(vec3(dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15))), diffuseColor.rgb, 0.6);
  totalEmissiveRadiance += lit * vec3(1.0, 0.63, 0.32) * lm.r * lm.r * reach * up * 1.8 * uLmNight;
}
`;

const GLASS_EMIT = /* glsl */ `
#include <emissivemap_fragment>
totalEmissiveRadiance *= lmGlass;
#ifdef USE_ENVMAP
{
  // Sky reflection, stylised like the world facades' glass (buildings.ts): a strong Fresnel floor, each
  // ~2.4 m cell of panes tilted a hair differently.
  vec3 vV = normalize(vViewPosition);
  vec3 upV = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
  float hh = wHash13(floor(vLmPos / vec3(2.4, 3.6, 2.4)) + 4.2);
  vec3 nG = normalize(normal + upV * (hh - 0.5) * 0.18);
  float fres = 0.16 + 0.84 * pow(1.0 - clamp(dot(nG, vV), 0.0, 1.0), 4.0);
  totalEmissiveRadiance += getIBLRadiance(vV, nG, 0.04) * fres * 2.2;
}
#endif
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
  mat.onBeforeCompile = function (this: THREE.Material, s) {
    if (kind === 'paving') {
      const lay = (this.userData.pave ?? { bearing: 0 }) as PaveLayout;
      s.uniforms.uPaveRot = { value: new THREE.Vector2(Math.cos(lay.bearing), Math.sin(lay.bearing)) };
      s.uniforms.uPaveSlab = { value: lay.slab ?? 1.5 };
      const c = lay.circle;
      s.uniforms.uPaveCircle = { value: c ? new THREE.Vector4(c[0], c[1], c[2], 1) : new THREE.Vector4(0, 0, 0, 0) };
    }
    s.uniforms.uLmNight = u.night;
    s.uniforms.uNoiseLat = { value: noiseLatticeTexture() };
    s.uniforms.uLmLit = u.lit;
    s.uniforms.uLmLampMap = lamps.uLampMap;
    s.uniforms.uLmLampRect = lamps.uLampRect;
    s.uniforms.uLmLampRange = lamps.uLampRange;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\n${VERT_PARS}`)
      .replace('#include <project_vertex>', VERT);
    let f = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${FRAG_PARS}${kind === 'paving' ? PAVE_PARS : ''}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n{${DETAIL[kind]}}`);
    f = f.replace('#include <emissivemap_fragment>', kind === 'glass' ? GLASS_EMIT : LAMP_EMIT);
    s.fragmentShader = f;
  };
  mat.customProgramCacheKey = () => `lm4-${kind}`;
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
    paving: d(std(0xffffff, 0.93, 0, { vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), 'paving'),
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
