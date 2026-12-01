/**
 * Terrain: the lidar core as tile-aligned chunks (four per ground-map tile) whose mesh step follows the
 * camera distance, and the outer ring (hills, the Bay floor, Marin, San Francisco) as one mesh with the core
 * cut out. Ground colour: the baked ground map, with soft detail and variation added in the shader; the
 * outer ring is coloured procedurally (golden hills, oak woodland on north slopes, the city on the flats).
 */
import * as THREE from 'three';
import type { GroundTile, World } from '../data/types';
import type { Engine } from '../engine/types';
import { makeRenderHeights, gridRect, type Rect, type RenderHeights } from './heights';
import { chunkGeometry, quadChunkGeometry, ringGeometry } from './terrainGeometry';
import { distToBox, pickLod, TERRAIN_STEPS } from './lod';
import { HAZE_FOG_FRAGMENT, HAZE_GLSL, NOISE_GLSL, ROUGH_IBL_FRAGMENT } from './glsl';
import { noiseLatticeTexture, TEX_NOISE_GLSL, TEX_NOISE_SWAP_GLSL } from './noiseTex';
import type { WorldTier } from './settings';
import type { SharedUniforms } from './uniforms';

interface Chunk {
  x0: number; z0: number; size: number;
  minY: number; maxY: number;
  mesh: THREE.Mesh;
  /** LOD state (drives hysteresis). */
  level: number;
  want: number;
  /** Finest level only: which quadrants get the 1 m step (bits 1, 2, 4, 8 as in quadChunkGeometry). */
  mask: number;
  /** Geometry key on the mesh / wanted (see geoKey). */
  shown: number;
  wantKey: number;
  geos: Map<number, THREE.BufferGeometry>;
}

/** All four quadrants at 1 m. */
const FULL = 15;
/** Geometry cache key: the level, or for the finest level 100 + the quadrant mask. */
const geoKey = (level: number, mask: number) => (level === 0 ? 100 + mask : level);

/** A ground-map tile: its four chunks, or one merged mesh when all four are far away (fewer draw calls). */
interface TileRec {
  x0: number; z0: number; size: number;
  chunks: Chunk[];
  mesh: THREE.Mesh;
  geos: Map<number, THREE.BufferGeometry>;
  merged: boolean;
}

/** Levels at or beyond this index can be drawn as one mesh per tile. */
const MERGE_LEVEL = 3;

/**
 * Opaque draw order of the ground: after everything standing on it (buildings, landmarks, trees, props, people,
 * street surfaces), so the depth test skips the ground shader wherever something covers it. Drawn first, the
 * ground shader ran under every wall and crown as well (the GPU's own hidden-surface removal didn't catch it):
 * 5-8 ms a frame at player height and from the hill. The Bay goes after the ground; the sky last of all.
 */
export const GROUND_RENDER_ORDER = 500_000;

export interface Terrain {
  group: THREE.Group;
  heights: RenderHeights;
  /** The rectangle covered by core chunks (the outer ring's hole). */
  coreRect: Rect;
  tiles: GroundTile[];
  update(camera: THREE.Camera, tier: WorldTier, budgetMs: number): void;
  /** Builds every chunk at the level the camera needs right now (no gradual streaming). */
  settle(camera: THREE.Camera, tier: WorldTier): void;
  setDetail(on: boolean): void;
  setAnisotropy(a: number): void;
  stats(): { chunks: number; levels: number[]; mergedTiles: number };
  dispose(): void;
}

// ------------------------------------------------------------------------------------------------
// Ground-map shader (core chunks).

const GROUND_PARS = /* glsl */ `
uniform sampler2D uGround;
uniform vec4 uTile;          // x0, z0, width, depth of this tile
uniform sampler2D uLampMap;  // night light pools from street lamps
uniform vec4 uLampRect;      // x0, z0, width, depth
uniform float uNight;
uniform float uTimeW;
uniform vec4 uCore;          // lidar core minX, minZ, maxX, maxZ
uniform sampler2D uLitter;   // leaf-litter mask (Eucalyptus Grove)
uniform vec4 uLitterRect;    // x0, z0, width, depth
varying vec3 vWPos;
${NOISE_GLSL}
${TEX_NOISE_GLSL}
// The ground calls noise dozens of times per pixel: read it from the lattice table (one fetch, not four hashes).
#define wNoise gNoise
#define wFbm3 gFbm3
// Palette references (linear) of the ground map, see pipeline/palette.json.
const vec3 P_PLAZA = vec3(0.723, 0.651, 0.533);
const vec3 P_DEFAULT = vec3(0.597, 0.558, 0.468);
const vec3 P_LAWN = vec3(0.238, 0.462, 0.084);
const vec3 P_YARD = vec3(0.397, 0.434, 0.212);
const vec3 P_PLANT = vec3(0.115, 0.254, 0.050);
const vec3 P_FOOT = vec3(0.791, 0.716, 0.597);
const vec3 P_FOOT_EDGE = vec3(0.521, 0.445, 0.332);
const vec3 P_PLAZA_EDGE = vec3(0.578, 0.509, 0.391);
const vec3 P_WOOD = vec3(0.109, 0.147, 0.045);   // woodland floor (creek corridors, groves)
const vec3 P_BANK = vec3(0.091, 0.120, 0.050);   // creek bank
const vec3 P_BED = vec3(0.153, 0.202, 0.188);    // creek bed
const vec3 P_DIRT = vec3(0.485, 0.323, 0.150);   // dirt paths
// Lawn edge: the map's green excess where lawn turns to anything else (lawn ~0.22, paving ~-0.07).
const float LAWN_T = 0.075;
// Pale paving: the smallest linear channel (paving ~0.45+, natural ground and road under ~0.2).
const float PALE_T = 0.28;
float greenEx(vec3 c) { return c.g - max(c.r, c.b); }
/** Paving or lawn? The bake leaves pale-green blend texels along lawn edges; each goes to the closer side. */
bool paleSide(vec3 c) { return (min(c.r, min(c.g, c.b)) - 0.084) / 0.45 > greenEx(c) / 0.22 && min(c.r, min(c.g, c.b)) > 0.2; }
/** A pale blend texel as clean paving: its brightness in the warm grey of the plazas. */
vec3 paveTone(vec3 c) {
  if (greenEx(c) < -0.03) return c;
  vec3 n = dot(c, vec3(0.3, 0.55, 0.15)) * vec3(1.1, 0.99, 0.81);
  return mix(c, n, smoothstep(-0.03, 0.0, greenEx(c)));
}
// Relief of the ground near the camera (grass grain, slab joints), for the shading normal.
float gGroundH = 0.0;
float gGroundBump = 0.0;
vec2 rot2(vec2 p, float a) { float c = cos(a), s = sin(a); return vec2(c * p.x - s * p.y, s * p.x + c * p.y); }
/**
 * The bake shades ground under lidar tree canopy toward the planting green, which leaves green smudges on paved
 * plazas. Texels on the plaza-to-planting blend line go back to paving (the real trees cast real shadows).
 */
vec3 unshadePaving(vec3 g) {
  vec3 ab = P_PLANT - P_PLAZA;
  float t = clamp(dot(g - P_PLAZA, ab) / dot(ab, ab), 0.0, 1.0);
  float res = length(g - (P_PLAZA + ab * t));
  float hit = (1.0 - smoothstep(0.02, 0.06, res)) * smoothstep(0.02, 0.08, t) * (1.0 - smoothstep(0.75, 0.92, t));
  return mix(g, P_PLAZA * (1.0 - 0.15 * t), hit);
}
/**
 * The untagged ground comes from lidar intensity as soft blends of paving and grass. Where a texel lies on the
 * line between two palette colours, push it to one side with a noisy threshold: crisp, organic patches.
 * The threshold noise n is only needed on such blend texels (most of the ground is a pure palette colour), so
 * it is evaluated there, once (n < 0: not yet).
 */
vec3 sharpenPair(vec3 g, vec3 A, vec3 B, inout float n, vec2 p) {
  vec3 ab = B - A;
  float t = clamp(dot(g - A, ab) / dot(ab, ab), 0.0, 1.0);
  float res = length(g - (A + ab * t));
  float hit = (1.0 - smoothstep(0.02, 0.06, res)) * smoothstep(0.03, 0.1, t) * (1.0 - smoothstep(0.9, 0.97, t));
  if (hit <= 0.0) return g;
  if (n < 0.0) n = 0.5 + (wFbm3(p * 0.35) - 0.5) * 0.7;
  float t2 = smoothstep(n - 0.08, n + 0.08, t);
  return g + ab * (t2 - t) * hit;
}
/** Ground-map colour at a world position; sharp > 0 narrows each texel-to-texel blend (jittered by noise). */
vec3 groundSample(vec2 p, float sharp, float jn) {
  vec2 uv = vec2((p.x - uTile.x) / uTile.z, 1.0 - (p.y - uTile.y) / uTile.w);
  if (sharp > 0.0) {
    vec2 ts = vec2(textureSize(uGround, 0));
    vec2 tp = uv * ts - 0.5;
    vec2 i = floor(tp), f = fract(tp);
    float k = 0.5 - 0.14 * sharp;
    float j = (jn - 0.5) * 0.25 * sharp;
    f = smoothstep(vec2(0.5 - k + j), vec2(0.5 + k + j), f);
    uv = (i + f + 0.5) / ts;
  }
  return texture2D(uGround, uv).rgb;
}
/** Ground-map colour averaged over ~2 m (mip level), for evening out the raster's blotches near the camera. */
vec3 groundLod(vec2 p, float lod) {
  vec2 uv = vec2((p.x - uTile.x) / uTile.z, 1.0 - (p.y - uTile.y) / uTile.w);
  return textureLod(uGround, uv, lod).rgb;
}
vec3 groundLow(vec2 p) { return groundLod(p, 2.5); }
/**
 * Short crisp strokes lying every which way, one or two per cell (blades, straw): returns (dark, light)
 * coverage. aa = metres per pixel; the stroke width never drops under about a pixel.
 */
vec2 strokes(vec2 p, float aa, float cell, float split, float spread) {
  vec2 r = vec2(0.0);
  for (int k = 0; k < 2; k++) {
    vec2 q = p / cell + float(k) * vec2(0.5, 0.37);
    vec2 c = floor(q);
    vec2 h = wHash22(c + float(k) * 19.0);
    float a = 0.6 + (h.x - 0.5) * spread;
    vec2 d = vec2(cos(a), sin(a));
    vec2 f = fract(q) - 0.5 - (wHash22(c + 41.0) - 0.5) * 0.6;
    float along = dot(f, d), across = dot(f, vec2(-d.y, d.x));
    float w = aa / cell * 0.8 + 0.035;
    float s = (1.0 - smoothstep(w * 0.5, w, abs(across))) * (1.0 - smoothstep(0.32, 0.45, abs(along)));
    if (wHash12(c + 7.0 + float(k)) > split) r.y = max(r.y, s); else r.x = max(r.x, s);
  }
  return r;
}
/**
 * Dry grass detail at one projection: straw strokes (short bright stalks lying every which way, one per small
 * cell, drawn crisp), dark gaps between tufts, and fine seed-head speckle. Returns (multiplier, highlight).
 * aa = metres per pixel; everything fades once a stroke is under a couple of pixels.
 */
vec2 dryDetail(vec2 p, float aa) {
  float fadeS = 1.0 - smoothstep(0.005, 0.014, aa);
  float fadeT = 1.0 - smoothstep(0.03, 0.08, aa);
  float m = 1.0, hi = 0.0;
  if (fadeT > 0.0) {
    // Tufts ~0.5 m: clumps with darker gaps (crisp-edged, not a blur).
    float t = wNoise(p * 2.1) * 0.65 + wNoise(p * 4.7 + 3.0) * 0.35;
    m *= 1.0 - 0.12 * smoothstep(0.4, 0.28, t) * fadeT;
    hi += smoothstep(0.6, 0.72, t) * 0.18 * fadeT;
  }
  if (fadeS > 0.0) {
    // Straw strokes: a thin stalk in each 0.14 m cell, random angle and length.
    vec2 st = strokes(p, aa, 0.085, 0.5, 2.6);
    hi += st.y * 0.24 * fadeS;
    m *= 1.0 - st.x * 0.15 * fadeS;
  }
  return vec2(m, hi);
}
/**
 * Woodland floor at one projection (creek banks, groves under trees): ivy drifts and leaf litter on dark soil.
 * Patches read from a distance; near the camera every leaf is a crisp little ellipse, each its own shade.
 * aa = metres per pixel along the surface. Returns linear colour.
 */
vec3 woodFloor(vec2 p, float aa, vec2 pw) {
  // patches and tones from the world xz (once per pixel), the leaves in the surface projection p
  float pn = wNoise(pw * 0.32 + 4.0) * 0.65 + wNoise(pw * 1.3 + 9.0) * 0.35;
  float ivy = smoothstep(0.34, 0.48, pn);
  float tn = wNoise(pw * 2.3);
  vec3 ivyC = mix(vec3(0.042, 0.082, 0.026), vec3(0.07, 0.12, 0.035), tn);
  vec3 litC = mix(vec3(0.12, 0.085, 0.05), vec3(0.17, 0.125, 0.07), 1.0 - tn);
  vec3 soil = mix(vec3(0.075, 0.058, 0.04), vec3(0.05, 0.04, 0.03), smoothstep(0.35, 0.8, pn) * (1.0 - ivy));
  // Far: the patch colours, a little of the soil showing through.
  vec3 col = mix(mix(litC, soil, 0.3), mix(ivyC, soil, 0.15), ivy);
  float fadeL = 1.0 - smoothstep(0.01, 0.025, aa);
  if (fadeL > 0.0) {
    // Two staggered layers of leaves, one candidate per 0.1 m cell each.
    vec3 near = soil;
    // the second, staggered layer only right at the camera
    int layers = aa < 0.006 ? 2 : 1;
    for (int k = 0; k < 2; k++) {
      if (k >= layers) break;
      float cell = k == 0 ? 0.1 : 0.085;
      vec2 q = p / cell + float(k) * vec2(0.5, 0.31);
      vec2 c = floor(q);
      vec2 h = wHash22(c + float(k) * 17.0);
      float a = h.x * 6.2832;
      vec2 d = fract(q) - 0.5 - (h - 0.5) * 0.4;
      vec2 r = vec2(dot(d, vec2(cos(a), sin(a))), dot(d, vec2(-sin(a), cos(a))));
      float isIvy = step(wHash12(c + 5.0 + float(k)), ivy);
      vec2 rad = isIvy > 0.5 ? vec2(0.34, 0.3) : vec2(0.38, 0.17);
      float e = length(r / rad);
      float w = aa / cell / min(rad.x, rad.y) * 1.2;
      float leaf = (1.0 - smoothstep(1.0 - w, 1.0 + w, e)) * step(0.18, h.y);
      float hv = wHash12(c + 11.0 + float(k));
      vec3 lc = isIvy > 0.5 ? ivyC * (0.75 + 0.6 * hv) : mix(litC, vec3(0.22, 0.16, 0.09), hv * 0.5) * (0.8 + 0.3 * hv);
      // a darker rim and a pale midrib
      lc *= 1.0 - 0.25 * smoothstep(0.6, 1.0, e);
      lc *= 1.0 + 0.18 * (1.0 - smoothstep(0.0, 0.06 + w * 0.3, abs(r.y))) * step(e, 0.85) * (1.0 - smoothstep(0.004, 0.012, aa));
      near = mix(near, lc, leaf);
    }
    col = mix(col, near, fadeL);
  }
  return col;
}
/** Creek bed: gravel with scattered rounded cobbles of mixed size and colour, silt and damp dark hollows. */
vec3 creekBed(vec2 p, float aa) {
  float silt = smoothstep(0.45, 0.7, wNoise(p * 0.6 + 3.0));
  vec3 col = mix(vec3(0.095, 0.1, 0.085), vec3(0.14, 0.13, 0.105), wNoise(p * 1.7));
  col = mix(col, vec3(0.12, 0.11, 0.08), silt * 0.6);
  float fadeS = 1.0 - smoothstep(0.012, 0.03, aa);
  if (fadeS > 0.0) {
    // gravel grain
    col *= 0.88 + 0.24 * wNoise(p * 22.0);
    vec3 near = col;
    for (int k = 0; k < 2; k++) {
      float cell = k == 0 ? 0.34 : 0.17;
      vec2 q = p / cell + float(k) * vec2(0.37, 0.71);
      vec2 c = floor(q);
      vec2 h = wHash22(c + 2.0 + float(k) * 13.0);
      float keep = step(k == 0 ? 0.72 : 0.58, wHash12(c + 7.0 + float(k)) + (1.0 - silt) * 0.2);
      float a = h.x * 6.2832;
      vec2 d = fract(q) - 0.5 - (h - 0.5) * 0.35;
      vec2 r = vec2(dot(d, vec2(cos(a), sin(a))), dot(d, vec2(-sin(a), cos(a))));
      vec2 rad = vec2(0.3 + 0.12 * h.y, 0.22 + 0.1 * fract(h.y * 7.1));
      float e = length(r / rad);
      float w = aa / cell / rad.y * 1.2;
      float stone = (1.0 - smoothstep(1.0 - w, 1.0 + w, e)) * keep;
      float hv = wHash12(c + 19.0 + float(k));
      vec3 sc = hv < 0.4 ? vec3(0.2, 0.19, 0.17) : hv < 0.7 ? vec3(0.24, 0.2, 0.15) : vec3(0.15, 0.17, 0.15);
      sc *= (0.85 + 0.3 * fract(hv * 13.7)) * 0.75;
      // lit top, dark wet rim at the waterline
      sc *= 1.08 - 0.4 * smoothstep(0.55, 1.0, e);
      near = mix(near * (1.0 - 0.25 * smoothstep(1.0, 1.25, e) * keep * (1.0 - stone)), sc, stone);
    }
    col = mix(col, near, fadeS);
  }
  return col;
}
// Low-frequency variation, evaluated only by the surfaces that use it (v < 0: not yet).
float bigAt(inout float v, vec2 p) { if (v < 0.0) v = wFbm3(p * 0.045); return v; }
float midAt(inout float v, vec2 p) { if (v < 0.0) v = wNoise(p * 0.55); return v; }
`;

const GROUND_MAP = /* glsl */ `
  vec2 gp = vWPos.xz;
  #ifdef DETAIL
    // Near the camera the 1 m map is read with sharpened texel blends (crisp kerbs and lawn edges instead of a
    // metre-wide smear), fading back to plain filtering once a texel is under a few pixels (no stair aliasing).
    float gMpp = length(fwidth(gp));
    float gSharp = 1.0 - smoothstep(0.12, 0.45, gMpp);
    // Near the camera every edge in the map is cut cleanly instead (below); the texel sharpening is for the
    // middle distance only.
    float eNear = 1.0 - smoothstep(0.035, 0.07, gMpp);
    float jn = gSharp > 0.0 ? wNoise(gp * 2.7) : 0.5;
    vec3 g = groundSample(gp, gSharp * (1.0 - eNear), jn);
    // Edges near the camera. Every texel round the pixel is sorted into paving, lawn or other ground, and each
    // class becomes a smooth field (quadratic B-spline over the 3 x 3 texels), cut at one half and antialiased
    // in screen space: straight kerbs come out straight, diagonals without stair steps, corners gently rounded.
    // Each side takes a clean colour of its class (the bake's ring of half-blended texels along every edge
    // showed as a pale-green halo; the old edge warp made the lawns look like spilled paint).
    float lawnD = 1e3;
    float lawnEdge = 0.0;
    {
      vec2 eTs = vec2(textureSize(uGround, 0));
      vec2 tp = vec2((gp.x - uTile.x) / uTile.z, 1.0 - (gp.y - uTile.y) / uTile.w) * eTs - 0.5;
      vec2 tpx = dFdx(tp), tpy = dFdy(tp);
      // Early out: the map averaged over ~4 x 4 texels round here is plainly one surface (clean paving, a lawn,
      // or road): no edge to cut, only the blend clean-up (most of the near ground; saves the 9-texel pass).
      vec3 eAvg = eNear > 0.0 ? textureLod(uGround, (tp + 0.5) / eTs, 1.3).rgb : vec3(0.0);
      float eG = greenEx(eAvg), eMax = max(eAvg.r, max(eAvg.g, eAvg.b));
      bool purePave = paleSide(eAvg) && eG < -0.045;
      bool pureLawn = eG > 0.08 && eG > 0.4 * eMax && min(eAvg.r, min(eAvg.g, eAvg.b)) < 0.1;
      bool pureRoad = eMax < 0.16 && abs(eG) < 0.025 && eMax - min(eAvg.r, min(eAvg.g, eAvg.b)) < 0.03;
      // natural ground with no lawn or paving anywhere near (woodland, banks, beds, planting): soft blends only
      // no paving anywhere round here (lawn, woodland, planting, banks): their meeting edges stay soft blends,
      // only paving makes a hard edge, so the 9-texel pass is skipped (any pale texel lifts the darkest channel)
      bool pureOther = min(eAvg.r, min(eAvg.g, eAvg.b)) < 0.11;
      if (eNear > 0.0 && purePave) {
        g = mix(g, paveTone(g), eNear);
      } else if (eNear > 0.0 && (pureLawn || pureRoad || pureOther)) {
        // nothing to do
      } else if (eNear > 0.0) {
        vec2 c = floor(tp + 0.5);
        vec2 x = tp - c;
        vec3 wu = vec3(0.5 * (0.5 - x.x) * (0.5 - x.x), 0.75 - x.x * x.x, 0.5 * (0.5 + x.x) * (0.5 + x.x));
        vec3 wv = vec3(0.5 * (0.5 - x.y) * (0.5 - x.y), 0.75 - x.y * x.y, 0.5 * (0.5 + x.y) * (0.5 + x.y));
        ivec2 ic = ivec2(c);
        ivec2 mx = ivec2(eTs) - 1;
        float fP = 0.0, fL = 0.0;
        vec3 cP = vec3(0.0), cL = vec3(0.0), cO = vec3(0.0);
        float nP = 0.0, nL = 0.0, nO = 0.0;
        for (int j = 0; j < 3; j++) {
          for (int i = 0; i < 3; i++) {
            vec3 t = texelFetch(uGround, clamp(ic + ivec2(i - 1, j - 1), ivec2(0), mx), 0).rgb;
            float w = wu[i] * wv[j];
            float tG = greenEx(t);
            if (paleSide(t)) {
              fP += w; nP += 1.0; cP += paveTone(t) * w;
            } else if (tG > 0.33 * max(t.r, max(t.g, t.b)) && tG > 0.025) {
              fL += w; nL += 1.0; cL += mix(t, P_LAWN, smoothstep(0.15, 0.06, tG) * smoothstep(0.1, 0.18, min(t.r, min(t.g, t.b)))) * w;
            } else { nO += 1.0; cO += t * w; }
          }
        }
        float fO = 1.0 - fP - fL;
        // Each class's colour: the spline-weighted mean of its own texels (continuous as the pixel moves).
        cP /= max(fP, 1e-4); cL /= max(fL, 1e-4); cO /= max(fO, 1e-4);
        // Across an edge a class field changes by about one per texel, so its screen gradient is about the
        // texel's screen size (no per-texel gradient sums needed).
        float tpw = max(length(vec2(tpx.x, tpy.x)), length(vec2(tpx.y, tpy.y))) * 1.4;
        float sP = tpw;
        float mP = nP > 0.0 ? (nP < 9.0 ? clamp((fP - 0.5) / max(sP, 1e-6) + 0.5, 0.0, 1.0) : 1.0) : 0.0;
        // lawn against other ground (other = 1 - paving - lawn): a soft half-metre blend, lawn into rough grass,
        // planting or woodland is a gradual change, not a kerb
        float fLO = fL - fO;
        float mL = nL > 0.0 ? (nO > 0.0 ? smoothstep(-0.3, 0.3, fLO / max(2.0 * tpw, 1e-6) * gMpp) : 1.0) : 0.0;
        vec3 nat = nL + nO > 0.0 ? mix(cO, cL, mL) : cP;
        g = mix(g, mix(nat, cP, mP), eNear);
        if (nP > 0.0 && nL > 0.0) {
          lawnEdge = eNear * mL;
          lawnD = -(fP - 0.5) / max(sP, 1e-6) * gMpp;
        }
      }
    }
  #else
    vec2 gUv = vec2((gp.x - uTile.x) / uTile.z, 1.0 - (gp.y - uTile.y) / uTile.w);
    vec3 g = texture2D(uGround, gUv).rgb;
  #endif
  #ifdef DETAIL
    g = unshadePaving(g);
    // The wavy blend threshold only shows while a map texel spans pixels; far off it stays at the middle.
    float th = gMpp > 1.5 ? 0.5 : -1.0;
    g = sharpenPair(g, P_DEFAULT, P_YARD, th, vWPos.xz);
    // Lawn-to-paving texel blends far from the camera (near it the lawn edge above has already cut them).
    if (lawnEdge <= 0.0) {
      g = sharpenPair(g, P_PLAZA, P_LAWN, th, vWPos.xz);
      g = sharpenPair(g, P_FOOT, P_LAWN, th, vWPos.xz);
      g = sharpenPair(g, P_DEFAULT, P_LAWN, th, vWPos.xz);
    }
    // Near the camera the 0.5 m raster's own blotches (lidar intensity) magnify into a smeared photo. Within one
    // surface, pull each texel toward its ~2 m average; across edges (big colour steps) nothing changes.
    float camD = length(vWPos - cameraPosition);
    float nearEven = 1.0 - smoothstep(20.0, 70.0, camD);
    if (nearEven > 0.0) {
      vec3 gL = groundLow(gp);
      vec3 dg = g - gL;
      // (near the camera only within a surface: the class edges above are already clean)
      float same = 1.0 - smoothstep(mix(0.1, 0.03, eNear), mix(0.22, 0.07, eNear), length(dg));
      g = gL + dg * (1.0 - 0.75 * same * nearEven);
    }
    // A road-coloured scrap a few metres across with paving all round (a mapped service stub or vault the
    // street layer doesn't draw) showed as a dark square hole in the path: paint it as the paving round it.
    // Only grey (road) texels: the dark natural palette colours (woodland, creek bank and bed) are tinted and never
    // a road scrap, and they skip the twelve lookups (the whole of a creek corridor).
    if (camD < 150.0 && max(g.r, max(g.g, g.b)) < 0.16 && max(g.r, max(g.g, g.b)) - min(g.r, min(g.g, g.b)) < 0.04) {
      // Each of the four directions must reach pale paving within 7 m (a road runs on in at least one).
      vec3 acc = vec3(0.0);
      float ok = 1.0;
      for (int k = 0; k < 4; k++) {
        vec2 dir = k == 0 ? vec2(1.0, 0.0) : k == 1 ? vec2(-1.0, 0.0) : k == 2 ? vec2(0.0, 1.0) : vec2(0.0, -1.0);
        vec3 best = vec3(0.0);
        for (int m = 0; m < 3; m++) {
          vec3 sm = groundLod(gp + dir * (3.0 + 2.0 * float(m)), 0.0);
          if (min(sm.r, sm.b) > min(best.r, best.b)) best = sm;
        }
        ok *= step(0.3, min(best.r, best.b)) * step(best.g - max(best.r, best.b), 0.02);
        acc += best;
      }
      if (ok > 0.5) g = acc * 0.25;
    }
  #endif
  #ifdef DETAIL
  {
    // Outside the lidar core the map has no ground data: untagged texels are the flat default colour.
    // Paint those as yards with trees and garden paths instead of a bare grey strip.
    vec2 o = max(uCore.xy - vWPos.xz, vWPos.xz - uCore.zw);
    float outside = smoothstep(0.0, 12.0, max(o.x, o.y));
    float isDefault = 1.0 - smoothstep(0.02, 0.05, length(g - P_DEFAULT));
    if (outside * isDefault > 0.0) {
      float yn = wNoise(vWPos.xz * 0.11), yt = wNoise(vWPos.xz * 0.045 + 5.0);
      vec3 yard = mix(P_YARD * 0.85, vec3(0.08, 0.13, 0.05), smoothstep(0.45, 0.75, yt) * 0.8);
      yard = mix(yard, P_DEFAULT * 0.85, smoothstep(0.62, 0.8, yn) * 0.6);
      g = mix(g, yard, outside * isDefault);
    }
  }
  #endif
  float gMax = max(g.r, max(g.g, g.b)), gMin = min(g.r, min(g.g, g.b));
  float green = smoothstep(0.02, 0.10, g.g - max(g.r, g.b));
  float gold = smoothstep(0.10, 0.25, g.r - g.b) * smoothstep(0.30, 0.45, g.r) * (1.0 - green);
  #ifdef DETAIL
    // Pale warm paving (footways, plazas) is paving, not dry grass: it gets slabs, joints and aggregate.
    gold *= 1.0 - smoothstep(0.32, 0.45, gMin);
  #endif
  float pave = smoothstep(0.30, 0.50, gMin) * (1.0 - green);
  float dark = smoothstep(0.16, 0.08, gMax) * (1.0 - green);
  #ifdef DETAIL
    // Only what a pixel can show is computed: a surface type with zero weight here is skipped, and detail
    // that fades out with distance (fine grain, blades) isn't evaluated past its fade. Same result, fewer
    // noise calls. Screen-space derivatives stay outside the branches.
    float dist = length(vWPos - cameraPosition);
    float near = 1.0 - smoothstep(25.0, 110.0, dist);
    float big = -1.0, mid = -1.0;
    float fine = 0.5;
    if (near > 0.0) fine = wNoise(vWPos.xz * 3.1) * 0.6 + wNoise(vWPos.xz * 7.3) * 0.4;
    vec2 bp = vWPos.xz;
    float mpp = length(fwidth(bp));
    float fadeA = 1.0 - smoothstep(0.012, 0.03, mpp), fadeB = 1.0 - smoothstep(0.03, 0.075, mpp);
    vec2 jq = vWPos.xz / 1.5;
    vec2 jd = abs(fract(jq) - 0.5);
    vec2 jw = fwidth(jq);
    float jline = max(smoothstep(0.5 - jw.x - 0.015, 0.5, jd.x), smoothstep(0.5 - jw.y - 0.015, 0.5, jd.y));
    float jointFade = 1.0 - smoothstep(0.06, 0.18, max(jw.x, jw.y));
    // Facet normal of the ground (world space) for slope-aware detail on the hills.
    vec3 wn = normalize(cross(dFdx(vWPos), dFdy(vWPos)));
    wn *= sign(wn.y + 1e-4);
    // Near-camera calm: big-scale stains and mottling fade toward the camera (they read as smears magnified),
    // crisp fine detail takes over.
    float calm = smoothstep(6.0, 30.0, dist);
    // Mowing-stripe coordinate (its derivative is taken here, outside the surface branches).
    float mowU = dot(bp, vec2(0.8, 0.6)) / 4.8;
    float mowW = fwidth(mowU);
    // Weights of each surface in the final mix (other → paved → asphalt → dry → lawn, each over the last).
    float wLawn = green;
    float wDry = gold * (1.0 - green);
    float wAsph = dark * (1.0 - gold) * (1.0 - green);
    float wPave = pave * (1.0 - dark) * (1.0 - gold) * (1.0 - green);
    float wOther = (1.0 - pave) * (1.0 - dark) * (1.0 - gold) * (1.0 - green);
    // Woodland floor, creek bed and dirt paths: palette colours of their own (the generic weights above smeared
    // them into half asphalt, half dry grass). Their share is taken from the others.
    float wWood = (1.0 - smoothstep(0.04, 0.09, min(length(g - P_WOOD), length(g - P_BANK)))) * (1.0 - smoothstep(0.06, 0.12, greenEx(g)));
    float wBed = 1.0 - smoothstep(0.03, 0.07, length(g - P_BED));
    float wDirt = 1.0 - smoothstep(0.05, 0.1, length(g - P_DIRT));
    float wSpec = wWood + wBed + wDirt;
    if (wSpec > 1.0) { wWood /= wSpec; wBed /= wSpec; wDirt /= wSpec; wSpec = 1.0; }
    float keep = 1.0 - wSpec;
    wLawn *= keep; wDry *= keep; wAsph *= keep; wPave *= keep; wOther *= keep;
    vec3 col = vec3(0.0);
    float bladeA = 0.0, bladeB = 0.0;
    float woodH = 0.0;
    // Slope-aware projection weights (biplanar on the banks and hills) and the along-surface pixel size.
    float slopeAA = mpp / max(wn.y, 0.35);
    vec3 bw3 = pow(abs(wn), vec3(4.0));
    bw3 /= bw3.x + bw3.y + bw3.z;
    // Bake shading (darker under canopy) carried over as a brightness ratio.
    float bakeK = clamp(dot(g, vec3(0.3, 0.55, 0.15)) / 0.12, 0.6, 1.4);
    if (wWood > 0.0) {
      vec3 wf = woodFloor(vWPos.xz, slopeAA, vWPos.xz) * bw3.y;
      if (bw3.y < 0.95) wf += woodFloor(bw3.x > bw3.z ? vWPos.zy : vWPos.xy, slopeAA, vWPos.xz) * (1.0 - bw3.y);
      col += wf * bakeK * 1.15 * wWood;
      woodH = dot(wf, vec3(0.3, 0.6, 0.1)) * 6.0;
    }
    if (wBed > 0.0) col += creekBed(vWPos.xz, slopeAA) * wBed;
    if (wDirt > 0.0) {
      // Packed earth: tone drifts, scuffed paler tracks, grit and small pebbles near the camera.
      vec3 dirtC = g * 0.62 * (0.88 + 0.24 * midAt(mid, vWPos.xz)) * (1.0 + (fine - 0.5) * 0.12 * near);
      dirtC = mix(dirtC, dirtC * vec3(1.12, 1.08, 1.02), smoothstep(0.55, 0.8, wNoise(vWPos.xz * vec2(0.9, 0.3) + 7.0)) * 0.6);
      if (fadeA > 0.0) {
        vec2 aq = vWPos.xz * 18.0;
        vec2 ai = floor(aq);
        vec2 ah = wHash22(ai + 5.0);
        float ad = length(fract(aq) - 0.5 - (ah - 0.5) * 0.5);
        float aw = mpp * 18.0;
        float peb = (1.0 - smoothstep(0.2 + 0.15 * ah.y - aw, 0.2 + 0.15 * ah.y + aw, ad)) * step(0.6, ah.x);
        dirtC *= 1.0 + peb * (ah.x > 0.85 ? 0.22 : -0.18) * fadeA;
      }
      col += dirtC * wDirt;
    }
    if (wLawn > 0.0) {
      // Lawns: mown patches, clover-dark spots, fine grain near the camera.
      vec3 lawn = g * vec3(0.68, 0.64, 0.7) * (0.86 + 0.26 * bigAt(big, vWPos.xz));
      float md = midAt(mid, vWPos.xz);
      lawn *= vec3(1.0 + 0.12 * (md - 0.5), 1.0, 1.0 - 0.2 * (md - 0.5));
      lawn *= 1.0 + (fine - 0.5) * 0.1 * near;
      // Mottling at a few metres: clover-dark patches and paler, drier ones (softer right at the camera).
      float mot = wNoise(vWPos.xz * 0.28 + 17.0);
      float motA = 0.45 + 0.55 * calm;
      lawn = mix(lawn, lawn * vec3(0.82, 0.88, 0.78), smoothstep(0.58, 0.8, mot) * 0.6 * motA);
      lawn = mix(lawn, lawn * vec3(1.14, 1.08, 0.84), smoothstep(0.38, 0.2, mot) * 0.5 * motA);
      // Clover in the darker patches: small round trefoil leaves, crisp, deeper blue-green, near the camera.
      if (fadeB > 0.0) {
        float cl = smoothstep(0.5, 0.75, mot);
        if (cl > 0.0) {
          vec2 cq = bp / 0.07;
          vec2 ci = floor(cq);
          vec2 ch = wHash22(ci + 3.0);
          float leafR = 0.22 + 0.12 * ch.y;
          float cd = length(fract(cq) - 0.5 - (ch - 0.5) * 0.35);
          float cw = mpp / 0.07;
          float leafM = (1.0 - smoothstep(leafR - cw, leafR + cw, cd)) * step(0.35, ch.x);
          lawn = mix(lawn, lawn * vec3(0.78, 0.98, 0.86), leafM * cl * fadeB * 0.8);
        }
      }
      // Grass grain at blade scale: two streaky octaves turned different ways, each faded out once a pixel
      // covers more than a few streaks (no shimmer), plus soft mowing stripes on the big lawns.
      if (fadeB > 0.0) {
        // Fixed orientations (a position-dependent angle would spin far-off coordinates into moire); a gentle
        // additive warp keeps the streaks from looking combed.
        vec2 bw = bp + (vec2(wNoise(bp * 0.7), wNoise(bp * 0.7 + 13.0)) - 0.5) * 0.5;
        if (fadeA > 0.0) bladeA = wNoise(rot2(bw, 0.5) * vec2(40.0, 24.0)) * 0.6 + wNoise(rot2(bw, 2.1) * vec2(34.0, 21.0) + 3.0) * 0.4;
        bladeB = wNoise(bw * 8.0 + 7.0);
      }
      float grain = (bladeA - 0.5) * fadeA * 0.3 + (bladeB - 0.5) * fadeB * 0.6;
      lawn *= 1.0 + grain * 0.4;
      // Individual blades near the camera: short crisp strokes, dark gaps and sunlit tips.
      float fadeL = 1.0 - smoothstep(0.006, 0.016, mpp);
      if (fadeL > 0.0) {
        vec2 bl = strokes(bp, mpp, 0.055, 0.5, 3.1416);
        lawn *= 1.0 - bl.x * 0.22 * fadeL;
        lawn = mix(lawn, lawn * vec3(1.16, 1.14, 0.9), bl.y * 0.45 * fadeL);
      }
      lawn = mix(lawn, lawn * vec3(1.12, 1.06, 0.8), smoothstep(0.62, 0.85, bladeB) * fadeB * 0.35);
      // Mowing stripes on the big lawns: alternate 2.4 m passes, light and dark (the mower lays the grass one way
      // then the other), with a slightly wavy edge; strongest on bright, clearly lawn texels.
      float mowV = mowU + (mowW < 0.3 ? (wNoise(bp * 0.25) - 0.5) * 0.08 : 0.0);
      float mow = smoothstep(0.25 - mowW, 0.25 + mowW, abs(fract(mowV) - 0.5));
      float mowA = smoothstep(0.03, 0.1, g.g - max(g.r, g.b) - 0.06) * (1.0 - smoothstep(0.08, 0.3, mowW));
      lawn *= mix(vec3(1.0), mix(vec3(0.9, 0.93, 0.9), vec3(1.08, 1.06, 1.02), mow), mowA);
      col += lawn * wLawn;
    }
    if (wDry > 0.0) {
      // Dry grass: streaky gold with olive hollows, bleached straw patches, and tufts at blade scale near the
      // camera (two crossing streak octaves like the lawns, with dark gaps between the tufts).
      vec3 dry = g * 0.72 * (0.86 + 0.26 * wFbm3(vWPos.xz * 0.12));
      dry = mix(dry, dry * vec3(0.74, 0.84, 0.56), smoothstep(0.52, 0.8, bigAt(big, vWPos.xz)) * 0.7);
      dry = mix(dry, dry * vec3(1.15, 1.1, 0.96), smoothstep(0.6, 0.85, midAt(mid, vWPos.xz)) * 0.55);
      dry *= 1.0 + (fine - 0.5) * 0.08 * near;
      if (near > 0.0) {
        // Straw and tufts projected on the slope (biplanar: the ground plane, plus the steep side planes on
        // hillsides), so the strokes keep their size on a 35 degree slope instead of stretching down it.
        vec2 dd = dryDetail(vWPos.xz, slopeAA) * bw3.y;
        if (bw3.x > 0.05) dd += dryDetail(vWPos.zy, slopeAA) * bw3.x;
        if (bw3.z > 0.05) dd += dryDetail(vWPos.xy, slopeAA) * bw3.z;
        // Straw only on real dry grass (pale paths share some of the gold weight).
        dd = mix(vec2(1.0, 0.0), dd, 1.0 - smoothstep(0.25, 0.45, gMin));
        dry *= dd.x;
        dry = mix(dry, dry * vec3(1.3, 1.22, 0.98), clamp(dd.y, 0.0, 1.0));
        bladeA = dd.y; bladeB = 1.0 - dd.x;
      }
      col += dry * wDry;
    }
    if (wPave > 0.0) {
      // Paving: concrete albedo, stains, aggregate and square slab joints near the camera.
      // Paving: concrete slabs, each its own shade; grime along the joints, broad damp/wear stains, a crack
      // across the odd slab, aggregate grain and gum spots near the camera.
      vec2 sid = floor(jq);
      float slab = wHash12(sid);
      // Broad tone and stains: full strength from mid distance, eased off near the camera where they would
      // magnify into blurry smudges (the slab-to-slab tone and fine aggregate carry the near detail instead).
      float broadA = 0.4 + 0.6 * calm;
      vec3 paved = g * vec3(0.6, 0.57, 0.52) * (1.0 + (wFbm3(vWPos.xz * 0.21) - 0.5) * 0.2 * broadA) * (1.0 + (fine - 0.5) * 0.05 * near);
      float stain = smoothstep(0.6, 0.9, wNoise(vWPos.xz * 0.37 + 9.0));
      paved *= (1.0 - 0.13 * stain * broadA) * (1.0 + (bigAt(big, vWPos.xz) - 0.5) * 0.16 * broadA);
      paved *= 1.0 + (slab - 0.5) * 0.14 * jointFade;
      vec2 jf = (0.5 - jd) * 1.5;
      float jEdge = min(jf.x, jf.y);
      paved *= 1.0 - 0.07 * (1.0 - smoothstep(0.0, 0.14, jEdge)) * jointFade;
      if (slab > 0.82 && jointFade > 0.0) {
        // A hairline crack from edge to edge, wandering a little.
        vec2 sl = fract(jq) - 0.5;
        float ang = wHash12(sid + 4.1) * 3.1416;
        float cd = dot(sl, vec2(cos(ang), sin(ang))) + (wNoise(vWPos.xz * 6.0) - 0.5) * 0.08;
        float cw = max(jw.x, jw.y);
        paved *= 1.0 - 0.3 * (1.0 - smoothstep(0.004, 0.004 + cw * 1.5, abs(cd))) * jointFade;
      }
      if (near > 0.0) {
        // Exposed aggregate: crisp pale and dark stones a few millimetres to a centimetre across, sparse, in
        // place of smooth grit noise (which read as sandpaper).
        if (fadeA > 0.0) {
          vec2 aq = vWPos.xz * 26.0;
          vec2 ai = floor(aq);
          vec2 ah = wHash22(ai + 11.0);
          float ar = 0.12 + 0.16 * ah.y;
          float ad = length(fract(aq) - 0.5 - (ah - 0.5) * 0.5);
          float aw = mpp * 26.0;
          float stone = (1.0 - smoothstep(ar - aw, ar + aw, ad)) * step(0.55, ah.x);
          paved *= 1.0 + stone * (ah.x > 0.8 ? 0.13 : -0.1) * fadeA;
        }
        vec2 gc = floor(vWPos.xz / 0.4);
        float gum = step(0.975, wHash12(gc + 2.0)) * (1.0 - smoothstep(0.02, 0.045, length(fract(vWPos.xz / 0.4) - 0.5) * 0.4));
        paved *= 1.0 - 0.3 * gum * fadeB;
      }
      paved *= 1.0 - 0.24 * jline * jointFade;
      col += paved * wPave;
    }
    // Asphalt: speckle, a little lighter and warmer than the map.
    if (wAsph > 0.0) {
      // Asphalt: aggregate speckle, patched repairs, oil drips, a crack network that fades with distance.
      vec3 asph = g * vec3(1.18, 1.15, 1.08) * (0.88 + 0.24 * midAt(mid, vWPos.xz)) * (1.0 + (fine - 0.5) * 0.18 * near);
      vec2 ap = vWPos.xz;
      float patchN = wNoise(floor(ap / 2.5) * 0.37 + 5.0);
      asph *= 1.0 - 0.12 * step(0.8, patchN) * (1.0 - 0.6 * (1.0 - jointFade));
      float oil = smoothstep(0.75, 0.95, wNoise(ap * 0.6 + 21.0));
      asph *= 1.0 - 0.22 * oil;
      if (mpp < 0.06) {
        float cn = wNoise(ap * 1.3 + vec2(wNoise(ap * 3.1), wNoise(ap * 3.1 + 7.0)) * 0.45);
        float cdist = abs(cn - 0.5);
        float cwid = mpp * 2.0; // derivative-free (branch): noise slope ~1.5 per unit at 0.9 / m
        float crack = (1.0 - smoothstep(0.003, 0.003 + cwid * 1.5, cdist)) * smoothstep(0.55, 0.75, wNoise(ap * 0.13 + 3.0)) * smoothstep(0.3, 0.6, wNoise(ap * 0.8 + 9.0));
        asph *= 1.0 - 0.25 * crack * (1.0 - smoothstep(0.02, 0.06, mpp));
      }
      col += asph * wAsph;
    }
    if (wOther > 0.0) {
      vec3 oc = g * 0.78 * (0.9 + 0.2 * bigAt(big, vWPos.xz)) * (1.0 + (fine - 0.5) * 0.15 * near);
      // Olive lidar blends of grass and planting (banks, edges of beds): rough grass near the camera, blades
      // projected on the slope so a bank doesn't smear into a blur.
      float olive = smoothstep(-0.01, 0.03, greenEx(g)) * (1.0 - smoothstep(0.3, 0.45, gMin));
      float fadeO = 1.0 - smoothstep(0.008, 0.02, slopeAA);
      if (olive * fadeO > 0.0) {
        vec2 bl = strokes(vWPos.xz, slopeAA, 0.06, 0.55, 3.1416) * bw3.y;
        if (bw3.y < 0.95) bl += strokes(bw3.x > bw3.z ? vWPos.zy : vWPos.xy, slopeAA, 0.06, 0.55, 3.1416) * (1.0 - bw3.y);
        float tuftN = wNoise(vWPos.xz * 1.7 + 2.0);
        vec3 rough = oc * (0.92 + 0.2 * tuftN);
        rough *= 1.0 - bl.x * 0.3;
        rough = mix(rough, rough * vec3(1.2, 1.18, 0.9), bl.y * 0.5);
        oc = mix(oc, rough, olive * fadeO);
        bladeA = max(bladeA, bl.y * olive);
      }
      col += oc * wOther;
    }
    // Relief for the shading normal: blades on grass, sunken joints on paving.
    gGroundH = mix(-jline * jointFade * 0.6 + (fine - 0.5) * 0.1, bladeA * fadeA * 0.5 + bladeB * fadeB * 0.7, max(green, gold) * keep);
    gGroundH = mix(gGroundH, woodH, wWood);
    gGroundBump = near * ((green * 0.55 + gold * 0.5 + pave * 0.35) * keep + wWood * 0.6 + wBed * 0.5);
    // Lawn kerb: a thin shadowed lip of grass along the edge and a clean, slightly paler concrete margin.
    if (lawnEdge > 0.0) {
      float kA = lawnEdge * (1.0 - smoothstep(0.02, 0.06, gMpp));
      float aaK = gMpp;
      // grass edge: darker toward the kerb (blades lean over and shade it), fading in over 12 cm
      float lip = smoothstep(-aaK, aaK, lawnD) * (1.0 - smoothstep(0.0, 0.12 + aaK, lawnD));
      // concrete margin: a clean, slightly paler 10 cm strip, then a soft grime line where the slabs start
      float margin = smoothstep(-0.1 - aaK, -0.1 + aaK, lawnD) * (1.0 - smoothstep(-aaK, aaK, lawnD));
      float grime = (1.0 - smoothstep(0.0, 0.05 + aaK * 2.0, abs(lawnD + 0.12)));
      col *= 1.0 - 0.3 * lip * kA;
      col *= 1.0 + 0.08 * margin * kA;
      col *= 1.0 - 0.1 * grime * kA;
    }
    {
      // Woodland floor: blue gum leaf litter, curls of shed bark, damp dark hollows; paths stay paths.
      vec2 lq = (vWPos.xz - uLitterRect.xy) / uLitterRect.zw;
      if (lq.x > 0.0 && lq.y > 0.0 && lq.x < 1.0 && lq.y < 1.0) {
        float lm = texture2D(uLitter, lq).r * (1.0 - 0.85 * pave) * (1.0 - dark);
        if (lm > 0.001) {
          vec2 p = vWPos.xz;
          vec3 litter = vec3(0.17, 0.12, 0.068) * (0.8 + 0.4 * bigAt(big, vWPos.xz)) * (0.85 + 0.3 * midAt(mid, vWPos.xz));
          litter = mix(litter, vec3(0.075, 0.058, 0.04), smoothstep(0.55, 0.85, wFbm3(p * 0.16 + 3.0)) * 0.7);
          float speck = wNoise(p * 8.5) * 0.6 + wNoise(p * 17.0 + 4.0) * 0.4;
          litter *= 1.0 + (speck - 0.5) * 0.5 * near;
          // Bark strips: thin elongated pale curls lying every which way (three orientations).
          float strips = 0.0;
          for (int k = 0; k < 3; k++) {
            float a = float(k) * 1.13 + 0.4;
            vec2 d = vec2(cos(a), sin(a));
            vec2 q = vec2(dot(p, d) * 2.2, dot(p, vec2(-d.y, d.x)) * 12.0) + float(k) * 17.0;
            strips = max(strips, smoothstep(0.78, 0.86, wNoise(q)) * smoothstep(0.45, 0.7, wNoise(q * vec2(0.6, 0.1) + 9.0)));
          }
          float stripFade = 1.0 - smoothstep(0.2, 0.5, length(fwidth(p * 12.0)));
          litter = mix(litter, vec3(0.27, 0.21, 0.14) * (0.8 + 0.4 * speck), strips * 0.75 * stripFade);
          litter = mix(litter, vec3(0.22, 0.17, 0.11), 0.25 * (1.0 - stripFade));
          col = mix(col, litter, lm);
        }
      }
    }
  #else
    vec3 col = g * mix(0.75, 0.5, smoothstep(0.30, 0.50, gMin));
  #endif
  diffuseColor.rgb *= col;
`;

const GROUND_EMISSIVE = /* glsl */ `
  #include <emissivemap_fragment>
  {
    vec2 lUv = vec2((vWPos.x - uLampRect.x) / uLampRect.z, 1.0 - (vWPos.z - uLampRect.y) / uLampRect.w);
    float lamp = texture2D(uLampMap, lUv).r;
    // Warm lamp light reads less saturated than daylight (grass goes olive under it).
    vec3 lit = mix(vec3(dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15))), diffuseColor.rgb, 0.6);
    totalEmissiveRadiance += lit * vec3(1.0, 0.63, 0.32) * lamp * lamp * 2.0 * uNight;
  }
`;

/** Ground relief near the camera: bend the shading normal along gGroundH (bump from screen derivatives). */
const GROUND_NORMAL = /* glsl */ `
#include <normal_fragment_maps>
#ifdef DETAIL
{
  vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition);
  vec3 r1 = cross(sy, normal), r2 = cross(normal, sx);
  float det = dot(sx, r1);
  vec3 grad = sign(det) * (dFdx(gGroundH) * r1 + dFdy(gGroundH) * r2);
  // det can be 0 on tiny or edge-on triangles: keep the plain normal instead of normalising a zero vector
  // (a NaN here turns into hard black blocks once the bloom spreads it).
  vec3 nb = abs(det) * normal - grad * 0.025 * gGroundBump;
  float nl = dot(nb, nb);
  if (nl > 1e-20) normal = nb * inversesqrt(nl);
}
#endif
`;

const WPOS_VERTEX = /* glsl */ `
#include <project_vertex>
vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
`;

function groundMaterial(tex: THREE.Texture | null, tile: GroundTile, shared: SharedUniforms, detail: boolean): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.97, metalness: 0 });
  mat.name = 'ground';
  const uniforms = {
    uGround: { value: tex ?? shared.whiteTex },
    uTile: { value: new THREE.Vector4(tile.x0, tile.z0, tile.x1 - tile.x0, tile.z1 - tile.z0) },
    uLampMap: shared.uLampMap,
    uLampRect: shared.uLampRect,
    uNight: shared.env.uNight,
    uTimeW: shared.env.uTime,
    uCore: shared.uCoreRect,
    uLitter: shared.uLitterMap,
    uLitterRect: shared.uLitterRect,
    uNoiseLat: { value: noiseLatticeTexture() },
  };
  mat.defines = detail ? { DETAIL: '' } : {};
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;')
      .replace('#include <project_vertex>', WPOS_VERTEX);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${GROUND_PARS}`)
      .replace('#include <map_fragment>', GROUND_MAP)
      .replace('#include <normal_fragment_maps>', GROUND_NORMAL)
      .replace('#include <emissivemap_fragment>', GROUND_EMISSIVE)
      // roughness 0.97: the sky reflection from the irradiance lookup (see ROUGH_IBL_FRAGMENT)
      .replace('#include <lights_fragment_maps>', ROUGH_IBL_FRAGMENT);
  };
  mat.customProgramCacheKey = () => `ground-v10|${detail ? 1 : 0}`;
  return mat;
}

// ------------------------------------------------------------------------------------------------
// Outer ring shader: colour from height, slope, aspect and noise.

const OUTER_PARS = /* glsl */ `
uniform float uNightO;
varying vec3 vWPos;
varying vec3 vWNormal;
float gCity = 0.0;
float gGrid = 0.0;
${NOISE_GLSL}
${TEX_NOISE_SWAP_GLSL}
${HAZE_GLSL}
`;

const OUTER_MAP = /* glsl */ `
  {
    vec3 n = normalize(vWNormal);
    float h = vWPos.y;
    float slope = 1.0 - n.y;
    vec2 p = vWPos.xz;
    float big = wFbm3(p * 0.0011);
    float mid = wFbm3(p * 0.006);
    float fine = wNoise(p * 0.035);
    float speck = wNoise(p * 0.09);
    // Regions (world metres): San Francisco south of the Golden Gate strait, Marin + Angel Island north of it,
    // the East Bay the rest. The Berkeley Hills ridge runs ~2.6 km east of the campus.
    float sf = smoothstep(-10600.0, -11600.0, p.x) * smoothstep(6300.0, 7100.0, p.y);
    float marin = smoothstep(-12200.0, -13200.0, p.x) * smoothstep(6500.0, 5700.0, p.y);
    float beyond = smoothstep(2300.0, 3300.0, p.x) * (1.0 - smoothstep(6000.0, 7500.0, p.x) * smoothstep(230.0, 170.0, h));
    // Parks in San Francisco: Golden Gate Park and the Presidio.
    float ggp = smoothstep(-22300.0, -22000.0, p.x) * smoothstep(-17100.0, -17400.0, p.x) * smoothstep(10850.0, 11000.0, p.y) * smoothstep(11800.0, 11650.0, p.y);
    float presidio = smoothstep(-19700.0, -19300.0, p.x) * smoothstep(-16300.0, -16700.0, p.x) * smoothstep(6800.0, 7200.0, p.y) * smoothstep(9200.0, 8900.0, p.y);
    vec3 gold = vec3(0.50, 0.36, 0.14);
    vec3 grassG = vec3(0.24, 0.27, 0.10);
    vec3 oak = vec3(0.065, 0.095, 0.035);
    vec3 roofs = vec3(0.30, 0.28, 0.24);
    vec3 roofsSF = vec3(0.46, 0.44, 0.40);
    vec3 trees = vec3(0.07, 0.10, 0.04);
    vec3 mud = vec3(0.30, 0.28, 0.21);
    vec3 seabed = vec3(0.08, 0.11, 0.10);
    // Wild hills: golden grass, olive where damper, oak/bay woodland on north-facing slopes and in hollows.
    vec3 hill = mix(gold, grassG, smoothstep(0.45, 0.8, big) * 0.6);
    hill *= 0.88 + 0.24 * mid;
    float north = smoothstep(0.05, -0.35, n.z) * smoothstep(0.05, 0.18, slope);
    float wood = clamp(north * 0.95 + smoothstep(0.58, 0.82, mid + 0.25 * big) * 0.8, 0.0, 1.0);
    hill = mix(hill, oak * (0.8 + 0.4 * fine), wood * 0.85);
    // Street grid (East Bay grid runs roughly north-south).
    float gx = abs(fract(p.x / 115.0) - 0.5), gz = abs(fract(p.y / 95.0) - 0.5);
    float fw = max(fwidth(p.x / 115.0), fwidth(p.y / 95.0));
    float grid = (1.0 - smoothstep(0.0, 0.03 + fw, min(gx, gz))) * (1.0 - smoothstep(0.15, 0.4, fw));
    // Flats: roofs and streets with street trees.
    float house = wNoise(p * 0.11);
    vec3 flats = mix(roofs * (0.85 + 0.3 * speck), trees * (0.85 + 0.3 * mid), clamp(smoothstep(0.35, 0.75, house) * 0.7 + smoothstep(0.5, 0.8, fine) * 0.3, 0.0, 1.0));
    flats *= 0.88 + 0.24 * mid;
    flats = mix(flats, vec3(0.16, 0.16, 0.17), grid * 0.4);
    // Hill neighbourhoods: houses under a heavy tree canopy.
    vec3 wooded = mix(trees * (0.8 + 0.4 * mid), roofs * (0.9 + 0.2 * speck), smoothstep(0.62, 0.9, house) * 0.5);
    // San Francisco: pale stucco city, fewer trees.
    vec3 city = mix(roofsSF * (0.85 + 0.3 * speck), trees, smoothstep(0.62, 0.9, fine) * 0.4);
    city = mix(city, vec3(0.2, 0.2, 0.21), grid * 0.3);
    float eastBay = (1.0 - sf) * (1.0 - marin);
    float town = eastBay * (1.0 - beyond) * smoothstep(300.0, 240.0, h) * smoothstep(0.45, 0.3, slope);
    float hillTown = smoothstep(55.0, 110.0, h);
    vec3 col = hill;
    col = mix(col, mix(flats, wooded, hillTown), town * smoothstep(1.0, 3.0, h));
    float sfTown = sf * smoothstep(300.0, 240.0, h) * (1.0 - ggp) * (1.0 - presidio);
    col = mix(col, city, sfTown * smoothstep(1.0, 3.0, h));
    col = mix(col, mix(trees, grassG, 0.3) * (0.85 + 0.3 * fine), sf * max(ggp, presidio) * smoothstep(1.0, 3.0, h));
    col = mix(col, flats, marin * smoothstep(30.0, 15.0, h) * smoothstep(1.0, 3.0, h) * smoothstep(0.4, 0.6, big));
    gCity = clamp(town * (1.0 - 0.45 * hillTown) + sfTown + marin * smoothstep(30.0, 15.0, h) * 0.5, 0.0, 1.0) * smoothstep(1.0, 3.0, h);
    gGrid = grid;
    col = mix(col, mud, smoothstep(2.5, 0.6, h));
    col = mix(col, seabed, smoothstep(0.3, -1.2, h));
    diffuseColor.rgb *= col;
  }
`;

// City lights at night: street grid lines and scattered windows/lamps, averaged smoothly with distance so they
// glow rather than sparkle.
const OUTER_EMIT = /* glsl */ `
#include <emissivemap_fragment>
{
  vec2 cell = floor(vWPos.xz / 14.0);
  float fwc = fwidth(vWPos.x / 14.0);
  float far = smoothstep(0.25, 0.8, fwc);
  // Round lights at a random spot in each 14 m cell (no square pixels from the air).
  vec2 spot = (cell + 0.2 + 0.6 * wHash22(cell)) * 14.0;
  float dl = length(vWPos.xz - spot);
  float dots = step(0.55, wHash12(cell)) * (1.0 - smoothstep(0.6, 3.2, dl)) * (0.6 + wHash12(cell + 3.1));
  // Streets: only some blocks' edges are lit, unevenly, so the grid never reads as a waffle.
  vec2 block = floor(vWPos.xz / vec2(115.0, 95.0));
  float street = gGrid * step(0.45, wHash12(block * 1.7 + 11.0)) * (0.4 + 0.6 * wNoise(vWPos.xz * 0.02));
  float lights = mix(dots * 1.4 + street * 0.7, 0.09, far);
  vec3 sodium = vec3(1.0, 0.6, 0.28), led = vec3(0.95, 0.9, 0.85);
  vec3 lc = mix(sodium, led, step(0.65, wHash12(cell + 7.0)) * 0.6);
  totalEmissiveRadiance += lc * lights * gCity * uNightO * 0.5 * (0.6 + 0.8 * wNoise(vWPos.xz * 0.003));
}
`;

function outerMaterial(shared: SharedUniforms): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0 });
  mat.name = 'outer terrain';
  mat.onBeforeCompile = (s) => {
    s.uniforms.uNightO = shared.env.uNight;
    s.uniforms.uNoiseLat = { value: noiseLatticeTexture() };
    s.uniforms.uHazeCap = shared.uHazeCap;
    s.uniforms.uHazeCapFar = shared.uHazeCap;
    s.uniforms.uHazeStretch = shared.uHazeStretch;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;\nvarying vec3 vWNormal;')
      .replace('#include <project_vertex>', `${WPOS_VERTEX}\nvWNormal = normalize(mat3(modelMatrix) * objectNormal);`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${OUTER_PARS}`)
      .replace('#include <map_fragment>', OUTER_MAP)
      .replace('#include <emissivemap_fragment>', OUTER_EMIT)
      .replace('#include <fog_fragment>', HAZE_FOG_FRAGMENT);
  };
  mat.customProgramCacheKey = () => 'outer-terrain-v2';
  return mat;
}

// ------------------------------------------------------------------------------------------------

/** Tiles to chunk: the ground-map tiles, or a synthetic grid over the core when there is no ground map. */
function tilesFor(world: World): { tiles: GroundTile[]; synthetic: boolean } {
  if (world.ground.length) return { tiles: world.ground, synthetic: false };
  const r = gridRect(world.terrain);
  const size = 256;
  const tiles: GroundTile[] = [];
  for (let z = r.minZ; z < r.maxZ - 1; z += size) {
    for (let x = r.minX; x < r.maxX - 1; x += size) tiles.push({ url: '', x0: x, z0: z, x1: x + size, z1: z + size });
  }
  return { tiles, synthetic: true };
}

async function loadTexture(url: string, anisotropy: number): Promise<THREE.Texture | null> {
  try {
    const tex = await new THREE.TextureLoader().loadAsync(url);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = anisotropy;
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    return tex;
  } catch (err) {
    console.warn('ground tile failed to load', url, err);
    return null;
  }
}

export async function createTerrain(engine: Engine, world: World, shared: SharedUniforms, tier: WorldTier): Promise<Terrain> {
  const group = new THREE.Group();
  group.name = 'terrain';
  const heights = makeRenderHeights(world, 40);
  const { tiles, synthetic } = tilesFor(world);
  const maxAniso = engine.renderer.capabilities.getMaxAnisotropy?.() ?? 8;
  const aniso = Math.min(maxAniso, tier.anisotropy);
  const textures = synthetic ? tiles.map(() => null) : await Promise.all(tiles.map((t) => loadTexture(t.url, aniso)));
  // Decode and upload every ground tile now, behind the loading screen; otherwise each tile's first
  // appearance (in the flyover, or riding into a new area) stalls a frame on the image decode.
  for (const t of textures) if (t) engine.renderer.initTexture(t);

  let detail = tier.detail;
  const materials = tiles.map((t, i) => groundMaterial(textures[i], t, shared, detail));

  // Chunks: 2 x 2 per tile.
  const chunks: Chunk[] = [];
  const tileRecs: TileRec[] = [];
  const coreRect: Rect = { minX: Infinity, minZ: Infinity, maxX: -Infinity, maxZ: -Infinity };
  tiles.forEach((t, ti) => {
    const half = (t.x1 - t.x0) / 2;
    const rec: TileRec = { x0: t.x0, z0: t.z0, size: t.x1 - t.x0, chunks: [], mesh: new THREE.Mesh(undefined, materials[ti]), geos: new Map(), merged: false };
    rec.mesh.name = `terrain tile ${ti}`;
    rec.mesh.receiveShadow = true;
    rec.mesh.renderOrder = GROUND_RENDER_ORDER;
    rec.mesh.matrixAutoUpdate = false;
    rec.mesh.visible = false;
    group.add(rec.mesh);
    tileRecs.push(rec);
    coreRect.minX = Math.min(coreRect.minX, t.x0); coreRect.maxX = Math.max(coreRect.maxX, t.x1);
    coreRect.minZ = Math.min(coreRect.minZ, t.z0); coreRect.maxZ = Math.max(coreRect.maxZ, t.z1);
    for (let cz = 0; cz < 2; cz++) {
      for (let cx = 0; cx < 2; cx++) {
        const x0 = t.x0 + cx * half, z0 = t.z0 + cz * half;
        const coarse = chunkGeometry(heights.at, x0, z0, half, TERRAIN_STEPS[TERRAIN_STEPS.length - 1], 12);
        const bb = coarse.boundingBox!;
        const mesh = new THREE.Mesh(coarse, materials[ti]);
        mesh.name = `terrain ${ti}.${cz * 2 + cx}`;
        mesh.receiveShadow = true;
        mesh.renderOrder = GROUND_RENDER_ORDER;
        mesh.matrixAutoUpdate = false;
        group.add(mesh);
        const lvl = TERRAIN_STEPS.length - 1;
        const c: Chunk = { x0, z0, size: half, minY: bb.min.y + 12, maxY: bb.max.y, mesh, level: lvl, want: lvl, mask: FULL, shown: lvl, wantKey: lvl, geos: new Map([[lvl, coarse]]) };
        chunks.push(c);
        rec.chunks.push(c);
      }
    }
  });

  // Outer ring.
  const outerRect = gridRect(world.outer);
  const ring = ringGeometry(heights.at, outerRect, coreRect, [[1500, 60], [5000, 120], [12000, 240], [Infinity, 480]]);
  const outerMat = outerMaterial(shared);
  const outerMesh = new THREE.Mesh(ring, outerMat);
  outerMesh.name = 'outer terrain';
  outerMesh.renderOrder = GROUND_RENDER_ORDER;
  outerMesh.matrixAutoUpdate = false;
  group.add(outerMesh);

  const camPos = new THREE.Vector3();
  const desired = (c: Chunk, limits: number[]) => {
    const d = distToBox(camPos.x, camPos.y, camPos.z, c.x0, c.minY, c.z0, c.x0 + c.size, c.maxY, c.z0 + c.size);
    return pickLod(d, limits, c.level, 25);
  };
  /**
   * At the finest level only the quadrants within its distance get the 1 m step; the rest of the 256 m chunk
   * uses 2 m (far 1 m triangles are sub-pixel slivers that cost the ground shader several times over).
   */
  const fineMask = (c: Chunk, limit: number) => {
    const h = c.size / 2;
    const was = c.level === 0 ? c.mask : 0;
    let mask = 0;
    for (let q = 0; q < 4; q++) {
      const qx = c.x0 + (q & 1) * h, qz = c.z0 + (q >> 1) * h;
      const d = distToBox(camPos.x, camPos.y, camPos.z, qx, c.minY, qz, qx + h, c.maxY, qz + h);
      if (d < limit + ((was >> q) & 1 ? 25 : 0)) mask |= 1 << q;
    }
    return mask;
  };
  const geoFor = (c: Chunk, key: number) => {
    let g = c.geos.get(key);
    if (!g) {
      if (key >= 100 && key !== 100 + FULL) {
        const m = key - 100;
        const st = (q: number) => ((m >> q) & 1 ? TERRAIN_STEPS[0] : TERRAIN_STEPS[1]);
        g = quadChunkGeometry(heights.at, c.x0, c.z0, c.size, [st(0), st(1), st(2), st(3)]);
      } else {
        const step = TERRAIN_STEPS[key >= 100 ? 0 : key];
        g = chunkGeometry(heights.at, c.x0, c.z0, c.size, step, Math.max(2, step * 0.75));
      }
      c.geos.set(key, g);
    }
    return g;
  };
  const apply = (c: Chunk, key: number) => {
    const g = geoFor(c, key);
    c.mesh.geometry = g;
    c.shown = key;
    // Keep the coarsest and the current geometry; drop the rest (the finest ones are big).
    for (const [l, old] of c.geos) {
      if (l !== key && l !== TERRAIN_STEPS.length - 1) { old.dispose(); c.geos.delete(l); }
    }
  };

  const tileGeo = (r: TileRec, level: number) => {
    let g = r.geos.get(level);
    if (!g) {
      const step = TERRAIN_STEPS[level];
      g = chunkGeometry(heights.at, r.x0, r.z0, r.size, step, Math.max(4, step));
      r.geos.set(level, g);
    }
    return g;
  };

  /** Chooses merged/split per tile; returns chunks whose geometry still has to be built. */
  function plan(t: WorldTier): Chunk[] {
    const pending: Chunk[] = [];
    for (const r of tileRecs) {
      let lo = Infinity;
      for (const c of r.chunks) {
        c.want = desired(c, t.terrainLimits);
        lo = Math.min(lo, c.want);
        if (c.want === 0) {
          const m = fineMask(c, t.terrainLimits[0]);
          c.mask = m;
          c.wantKey = m === 0 ? 1 : geoKey(0, m);
        } else {
          c.wantKey = c.want;
        }
      }
      if (lo >= MERGE_LEVEL) {
        r.mesh.geometry = tileGeo(r, lo);
        r.mesh.visible = true;
        r.merged = true;
        for (const c of r.chunks) { c.mesh.visible = false; c.level = c.want; if (c.want !== 0) c.mask = FULL; }
        continue;
      }
      r.merged = false;
      r.mesh.visible = false;
      for (const c of r.chunks) {
        c.mesh.visible = true;
        c.level = c.want;
        if (c.want !== 0) c.mask = FULL;
        if (c.wantKey === c.shown) continue;
        if (c.geos.has(c.wantKey)) apply(c, c.wantKey);
        else pending.push(c);
      }
    }
    return pending;
  }

  const chunkDist = (c: Chunk) => distToBox(camPos.x, camPos.y, camPos.z, c.x0, c.minY, c.z0, c.x0 + c.size, c.maxY, c.z0 + c.size);

  function update(camera: THREE.Camera, t: WorldTier, budgetMs: number) {
    camera.getWorldPosition(camPos);
    const pending = plan(t);
    if (!pending.length) return;
    pending.sort((a, b) => chunkDist(a) - chunkDist(b));
    const t0 = performance.now();
    for (const c of pending) {
      apply(c, c.wantKey);
      if (performance.now() - t0 > budgetMs) break;
    }
  }

  function settle(camera: THREE.Camera, t: WorldTier) {
    camera.getWorldPosition(camPos);
    for (const c of chunks) c.level = -1;
    for (const c of plan(t)) apply(c, c.wantKey);
  }

  return {
    group,
    heights,
    coreRect,
    tiles,
    update,
    settle,
    setDetail(on: boolean) {
      if (on === detail) return;
      detail = on;
      materials.forEach((m, i) => {
        const fresh = groundMaterial(textures[i], tiles[i], shared, detail);
        for (const c of chunks) if (c.mesh.material === m) c.mesh.material = fresh;
        for (const r of tileRecs) if (r.mesh.material === m) r.mesh.material = fresh;
        m.dispose();
        materials[i] = fresh;
      });
    },
    setAnisotropy(a: number) {
      for (const t of textures) if (t) { t.anisotropy = Math.min(maxAniso, a); t.needsUpdate = true; }
    },
    stats() {
      const levels = TERRAIN_STEPS.map(() => 0);
      for (const c of chunks) levels[c.level]++;
      return { chunks: chunks.length, levels, mergedTiles: tileRecs.filter((r) => r.merged).length };
    },
    dispose() {
      for (const c of chunks) for (const g of c.geos.values()) g.dispose();
      for (const r of tileRecs) for (const g of r.geos.values()) g.dispose();
      ring.dispose();
      outerMat.dispose();
      materials.forEach((m) => m.dispose());
      textures.forEach((t) => t?.dispose());
    },
  };
}
