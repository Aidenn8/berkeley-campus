/**
 * Ground shader of the lidar core. The bake says what every half metre is made of, how far the next surface is and
 * which way the paving runs (src/world/surface.ts); here that becomes straight, antialiased edges and real materials:
 * worn asphalt, concrete scored in panels square to the walk, running-bond brick, unit paving,
 * lawn, dry grass, ivy, bark, leaf litter, courts and fields. Far off, and where a bake has no surface tiles, the
 * baked colour map takes over. LITE is the low tier's version: the same edges, joints and colours without the grain.
 */
import { NOISE_GLSL } from './glsl';
import { TEX_NOISE_GLSL } from './noiseTex';
import { SURFACE, SURFACE_REACH } from './surface';

const S = SURFACE;
const num = (v: number) => (Number.isInteger(v) ? `${v}.0` : String(v));

export const GROUND_PARS = /* glsl */ `
uniform sampler2D uGround;
uniform vec4 uTile;          // x0, z0, width, depth of this tile
uniform sampler2D uLampMap;  // night light pools from street lamps
uniform vec4 uLampRect;      // x0, z0, width, depth
uniform float uNight;
uniform float uTimeW;
uniform sampler2D uLitter;   // leaf-litter mask (Eucalyptus Grove)
uniform vec4 uLitterRect;    // x0, z0, width, depth
varying vec3 vWPos;
#ifdef SURFACE
uniform highp sampler2D uSurf;     // class, direction and edge distance (packTexel in surface.ts)
uniform sampler2D uTint;     // photo tint: brightness, parched plants, crown overhead
uniform vec4 uTintRect;
uniform vec3 uPal[32];
uniform vec2 uAxes[32];
#endif
${NOISE_GLSL}
${TEX_NOISE_GLSL}
// The ground calls noise dozens of times per pixel: read it from the lattice table (one fetch, not four hashes).
#define wNoise gNoise
#define wFbm3 gFbm3
// Relief of the ground near the camera (grass grain, joints), for the shading normal.
float gGroundH = 0.0;
float gGroundBump = 0.0;
vec2 rot2(vec2 p, float a) { float c = cos(a), s = sin(a); return vec2(c * p.x - s * p.y, s * p.x + c * p.y); }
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
vec3 woodFloor(vec2 p, float aa, vec2 pw, float green, vec3 base) {
  // patches and tones from the world xz (once per pixel), the leaves in the surface projection p
  float pn = wNoise(pw * 0.32 + 4.0) * 0.65 + wNoise(pw * 1.3 + 9.0) * 0.35;
  // green: how much of it is ivy or low cover (0 litter only, 1 all leaves; below 0 bark mulch); base: litter or bark
  float ivy = smoothstep(1.0 - green - 0.07, 1.0 - green + 0.07, pn * 0.6 + 0.2) * step(0.0, green);
  float tn = wNoise(pw * 2.3);
  vec3 ivyC = mix(vec3(0.042, 0.082, 0.026), vec3(0.07, 0.12, 0.035), tn);
  vec3 litC = base * mix(vec3(0.86, 0.85, 0.84), vec3(1.16, 1.15, 1.1), 1.0 - tn);
  vec3 soil = base * mix(0.72, 0.58, smoothstep(0.35, 0.8, pn) * (1.0 - ivy));
  // Far: the patch colours, a little of the soil showing through.
  vec3 col = mix(mix(litC, soil, 0.3), mix(ivyC, soil, 0.15), ivy);
  float fadeL = 1.0 - smoothstep(0.01, 0.025, aa);
  if (fadeL > 0.0) {
    // Two staggered layers of leaves, one candidate per 0.1 m cell each.
    vec3 near = soil;
    // the second, staggered layer only right at the camera
    int layers = aa < 0.006 ? 2 : 1;
    vec2 wander = vec2(wNoise(p * 2.9 + 2.0), wNoise(p * 2.9 + 31.0)) * 2.6;
    for (int k = 0; k < 2; k++) {
      if (k >= layers) break;
      float cell = k == 0 ? 0.1 : 0.085;
      // the rows of cells wander, so that the leaves do not line up
      vec2 q = rot2(p, 0.5 + 1.1 * float(k)) / cell + float(k) * vec2(0.5, 0.31) + wander;
      vec2 c = floor(q);
      vec2 h = wHash22(c + float(k) * 17.0);
      float a = h.x * 6.2832;
      vec2 d = fract(q) - 0.5 - (h - 0.5) * 0.5;
      vec2 r = vec2(dot(d, vec2(cos(a), sin(a))), dot(d, vec2(-sin(a), cos(a))));
      float isIvy = step(wHash12(c + 5.0 + float(k)), ivy);
      vec2 rad = isIvy > 0.5 ? vec2(0.34, 0.3) : vec2(0.38, 0.17);
      float e = length(r / rad);
      float w = aa / cell / min(rad.x, rad.y) * 1.2;
      float leaf = (1.0 - smoothstep(1.0 - w, 1.0 + w, e)) * step(0.18, h.y);
      float hv = wHash12(c + 11.0 + float(k));
      vec3 lc = isIvy > 0.5 ? ivyC * (0.75 + 0.6 * hv) : litC * (0.8 + 0.5 * hv) * mix(vec3(1.0), vec3(1.08, 1.0, 0.86), hv);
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

#ifdef SURFACE
// How steep the ground is here (rise over run). Treads are drawn where a flight climbs at least 5 cm per tread; on flatter ground
// the map's steps are a ledge or stand elsewhere, and lines across level paving would be no steps at all.
float gSteep;
const float TREADS = 0.14;
bool sPaved(int c) { return (c >= 1 && c <= 7) || c == ${S.steps} || c == ${S.court} || c == ${S.courtEdge}; }
bool sPlant(int c) { return (c >= 9 && c <= 13) || c == ${S.planting} || c == ${S.yard} || c == ${S.scrub} || c == ${S.field} || c == ${S.creekBank}; }

/** Joint lines of a grid with cells c (m), j wide: coverage, fading out before the cells turn to noise. */
float gridJoint(vec2 q, vec2 c, float j, float aa) {
  vec2 d = (0.5 - abs(fract(q / c) - 0.5)) * c;
  vec2 l = 1.0 - smoothstep(vec2(j * 0.5), vec2(j * 0.5 + aa), d);
  // a joint thinner than a pixel covers its share of it
  return max(l.x, l.y) * min(1.0, (j + aa * 0.5) / (aa * 1.5)) * (1.0 - smoothstep(0.1, 0.28, aa / min(c.x, c.y)));
}
/** Small crisp stones in a paving or soil surface: -1..1 (dark, light), one candidate per cell. */
float grit(vec2 p, float cell, float some, float aa) {
  vec2 q = p / cell, i = floor(q), h = wHash22(i + 11.0);
  float r = 0.12 + 0.2 * h.y, w = aa / cell;
  float d = length(fract(q) - 0.5 - (h - 0.5) * 0.45);
  return (1.0 - smoothstep(r - w, r + w, d)) * step(some, h.x) * (h.x > 0.5 + 0.5 * some ? 1.0 : -1.0);
}

#ifdef LITE
/** The low tier's surfaces: the same clean edges and joints, a little variation, no grain. Arguments as below. */
vec3 surfaceColor(int c, vec2 p, vec2 q, float e, float aa, float slopeAA, vec3 bw3, float near, vec3 tint, inout float big, inout float mid) {
  if (c == ${S.steps} && gSteep < TREADS) c = ${S.concrete};
  vec3 col = uPal[c];
  float md = midAt(mid, p);
  if (c == ${S.ivy} || c == ${S.planting} || c == ${S.woodland} || c == ${S.creekBank} || c == ${S.mulch}) {
    float green = c == ${S.ivy} ? 0.9 : c == ${S.planting} ? 0.75 : c == ${S.creekBank} ? 0.5 : c == ${S.woodland} ? 0.22 : -0.1;
    if (green > 0.4) col = uPal[${S.woodland}] * 0.9;
    float ivy = smoothstep(1.0 - green - 0.07, 1.0 - green + 0.07, (md * 0.65 + wNoise(p * 1.9) * 0.35) * 0.6 + 0.2) * step(0.0, green);
    return mix(col * (0.72 + 0.4 * md), mix(vec3(0.042, 0.082, 0.026), vec3(0.07, 0.12, 0.035), md), ivy);
  }
  float joint = 0.0;
  if (c == ${S.steps}) {
    float u = fract(q.x / 0.36) * 0.36;
    joint = (1.0 - smoothstep(0.05, 0.05 + aa, u)) * (1.0 - smoothstep(0.08, 0.2, aa)) * 1.2;
  } else if (c == ${S.concrete}) joint = gridJoint(q, vec2(1.524), 0.014, aa);
  else if (c == ${S.slab} || c == ${S.stone} || c == ${S.tile}) joint = gridJoint(q, c == ${S.slab} ? vec2(0.6) : c == ${S.stone} ? vec2(0.9, 0.45) : vec2(0.305), 0.01, aa);
  else if (c == ${S.brick}) {
    float row = floor(q.y / 0.102);
    vec2 r = vec2(q.x + 0.1015 * mod(row, 2.0), q.y);
    col *= 1.0 + (wHash12(floor(r / vec2(0.203, 0.102))) - 0.5) * 0.3 * (1.0 - smoothstep(0.012, 0.035, aa));
    joint = gridJoint(r, vec2(0.203, 0.102), 0.01, aa) * 0.9;
  }
  if (sPlant(c)) col *= 1.0 - 0.28 * (1.0 - smoothstep(0.0, 0.1 + aa, e)) * (1.0 - smoothstep(0.03, 0.075, aa));
  return col * (0.92 + 0.16 * md) * (1.0 - 0.34 * joint);
}
#else
/**
 * Colour of one surface at a point. p: world x, z; q: along and across the paving; e: distance to the surface's edge
 * (m, up to REACH); aa: metres per pixel; tint: the photo's (brightness, parched, crown).
 */
vec3 surfaceColor(int c, vec2 p, vec2 q, float e, float aa, float slopeAA, vec3 bw3, float near, vec3 tint, inout float big, inout float mid) {
  if (c == ${S.steps} && gSteep < TREADS) c = ${S.concrete};
  vec3 pal = uPal[c];
  float fadeA = 1.0 - smoothstep(0.012, 0.03, aa);   // grain, stones
  float fadeB = 1.0 - smoothstep(0.03, 0.075, aa);   // leaves, tufts
  vec3 col = pal;
  if (c == ${S.asphalt} || c == ${S.road}) {
    // Campus walks and drives: worn asphalt, greyed by the sun.
    bool walk = c == ${S.asphalt};
    col *= 0.93 + 0.14 * midAt(mid, p) + 0.1 * (bigAt(big, p) - 0.5);
    float patchN = wNoise(floor(p / 2.7) * 0.37 + 5.0);
    col *= 1.0 - 0.07 * step(0.84, patchN) * fadeB;
    col *= 1.0 - 0.16 * smoothstep(0.8, 0.95, wNoise(p * 0.6 + 21.0)) * (walk ? 0.4 : 1.0);
    if (fadeA > 0.0) col *= 1.0 + grit(p, 0.021, 0.35, aa) * 0.16 * fadeA + (wNoise(p * 31.0) - 0.5) * 0.12 * fadeA;
    if (aa < 0.05) {
      float cn = wNoise(p * 1.3 + vec2(wNoise(p * 3.1), wNoise(p * 3.1 + 7.0)) * 0.45);
      float crack = (1.0 - smoothstep(0.003, 0.003 + aa * 3.0, abs(cn - 0.5))) * smoothstep(0.58, 0.75, wNoise(p * 0.13 + 3.0)) * smoothstep(0.3, 0.6, wNoise(p * 0.8 + 9.0));
      col *= 1.0 - 0.28 * crack * (1.0 - smoothstep(0.015, 0.05, aa));
    }
    gGroundH = (wNoise(p * 31.0) - 0.5) * 0.18 * fadeA;
    gGroundBump = near * 0.3;
    // Campus walks lie flush in the lawns and beds, without a margin of concrete: the edge is worn and holds some soil.
    if (walk) col = mix(col, col * vec3(0.78, 0.75, 0.68), (1.0 - smoothstep(0.02, 0.1 + aa, e + (wNoise(p * 4.3) - 0.5) * 0.07)) * fadeB * 0.8);
  } else if (c == ${S.concrete} || c == ${S.steps}) {
    // Broom-finished concrete, scored in 5 ft panels square to the walk; steps are treads across it.
    vec2 cell = c == ${S.steps} ? vec2(0.36, 1e4) : vec2(1.524);
    vec2 id = floor(q / cell);
    float panel = 1.0 - smoothstep(0.15, 0.4, aa);
    col *= 1.0 + (wHash12(id) - 0.5) * 0.1 * panel;
    col *= 0.95 + 0.1 * bigAt(big, p) + 0.06 * (midAt(mid, p) - 0.5);
    col *= 1.0 - 0.1 * smoothstep(0.62, 0.9, wNoise(p * 0.37 + 9.0));
    if (c == ${S.steps}) {
      float u = fract(q.x / 0.36) * 0.36;
      float f = 1.0 - smoothstep(0.08, 0.2, aa);
      col *= 1.0 - f * 0.42 * (1.0 - smoothstep(0.05, 0.05 + aa, u)) + f * 0.1 * smoothstep(0.05, 0.06 + aa, u) * (1.0 - smoothstep(0.1, 0.12 + aa, u));
      gGroundH = -f * (1.0 - smoothstep(0.05, 0.05 + aa, u));
    } else {
      float j = gridJoint(q, cell, 0.012, aa);
      vec2 jd = (0.5 - abs(fract(q / cell) - 0.5)) * cell;
      col *= 1.0 - 0.05 * (1.0 - smoothstep(0.0, 0.1, min(jd.x, jd.y))) * panel;
      col *= 1.0 - 0.34 * j;
      gGroundH = -0.6 * j;
      float hc = wHash12(id + 4.1);
      if (hc > 0.9 && panel > 0.0) {
        vec2 sl = fract(q / cell) - 0.5;
        float cd = dot(sl, vec2(cos(hc * 60.0), sin(hc * 60.0))) + (wNoise(p * 6.0) - 0.5) * 0.08;
        col *= 1.0 - 0.25 * (1.0 - smoothstep(0.002, 0.004 + aa * 1.2, abs(cd))) * fadeB;
      }
    }
    if (fadeA > 0.0) {
      col *= 1.0 + grit(p, 0.034, 0.6, aa) * 0.1 * fadeA + (wNoise(q * vec2(9.0, 160.0)) - 0.5) * 0.05 * fadeA;
      vec2 gc = floor(p / 0.45);
      col *= 1.0 - 0.28 * step(0.98, wHash12(gc + 2.0)) * (1.0 - smoothstep(0.016, 0.03, length(fract(p / 0.45) - 0.5) * 0.45)) * fadeB;
    }
    gGroundBump = near * 0.35;
  } else if (c == ${S.slab} || c == ${S.stone} || c == ${S.tile}) {
    // Unit paving in running courses: precast pavers, granite, quarry tile.
    vec2 cell = c == ${S.slab} ? vec2(0.6) : c == ${S.stone} ? vec2(0.9, 0.45) : vec2(0.305);
    float row = floor(q.y / cell.y);
    vec2 r = vec2(q.x + (c == ${S.tile} ? 0.0 : 0.5 * cell.x * mod(row, 2.0)), q.y);
    vec2 id = floor(r / cell);
    float unit = 1.0 - smoothstep(0.12, 0.35, aa / cell.y);
    float h = wHash12(id + 2.0);
    col *= 1.0 + (h - 0.5) * 0.2 * unit;
    if (c == ${S.tile}) col = mix(col, col * vec3(1.06, 0.94, 0.9), (wHash12(id + 9.0) - 0.3) * unit);
    col *= 0.94 + 0.12 * bigAt(big, p);
    float j = gridJoint(r, cell, c == ${S.stone} ? 0.01 : 0.008, aa);
    col *= 1.0 - 0.38 * j;
    if (fadeA > 0.0) col *= 1.0 + grit(p, 0.027, 0.5, aa) * 0.09 * fadeA;
    gGroundH = -0.6 * j;
    gGroundBump = near * 0.35;
  } else if (c == ${S.brick}) {
    // Running bond, 8 x 2 2/3 in face to face, pale sand joints.
    vec2 cell = vec2(0.203, 0.102);
    float row = floor(q.y / cell.y);
    vec2 r = vec2(q.x + 0.5 * cell.x * mod(row, 2.0), q.y);
    vec2 id = floor(r / cell);
    float unit = 1.0 - smoothstep(0.12, 0.35, aa / cell.y);
    float h = wHash12(id + 5.0), h2 = wHash12(id + 23.0);
    vec3 bc = col * (0.8 + 0.4 * h);
    bc = mix(bc, bc * vec3(0.72, 0.68, 0.74), step(0.86, h2));
    bc = mix(bc, bc * vec3(1.14, 1.02, 0.9), step(h2, 0.2));
    col = mix(col, bc, unit);
    col *= 0.92 + 0.16 * bigAt(big, p);
    float j = gridJoint(r, cell, 0.01, aa);
    col = mix(col, vec3(0.23, 0.19, 0.155), j * 0.6);
    if (fadeA > 0.0) col *= 1.0 + (wNoise(p * 55.0) - 0.5) * 0.14 * fadeA;
    gGroundH = -0.7 * j;
    gGroundBump = near * 0.4;
  } else if (c == ${S.lawn} || c == ${S.field} || c == ${S.yard} || c == ${S.turf} || c == ${S.aqua}) {
    float dryness = clamp(tint.y, 0.0, 1.0);
    float md = midAt(mid, p);
    if (c == ${S.yard}) {
      // Gardens behind houses: rough grass, bare soil and low planting in patches.
      float n = wNoise(p * 0.31 + 4.0) * 0.65 + wNoise(p * 1.1 + 8.0) * 0.35;
      col = mix(col, uPal[${S.mulch}] * 1.05, smoothstep(0.56, 0.68, n) * 0.8);
      col = mix(col, uPal[${S.planting}], smoothstep(0.4, 0.28, n) * 0.8);
    }
    if (c != ${S.turf} && c != ${S.aqua}) {
      col *= 0.9 + 0.2 * bigAt(big, p);
      col *= vec3(1.0 + 0.1 * (md - 0.5), 1.0, 1.0 - 0.15 * (md - 0.5));
      // clover-dark patches and paler, thinner ones a few metres across
      float mot = wNoise(p * 0.28 + 17.0);
      col = mix(col, col * vec3(0.84, 0.9, 0.82), smoothstep(0.5, 0.95, mot) * 0.55);
      // (the photo is from May; by December the rain has greened what was parched, so its dryness counts little)
      float thin = smoothstep(0.55, 0.05, mot) * 0.1 + dryness * 0.22 + smoothstep(0.5, 0.95, wNoise(p * 0.9 + 31.0)) * 0.08;
      col = mix(col, uPal[${S.dry}] * 1.02, clamp(thin, 0.0, 0.85) * (c == ${S.field} ? 0.4 : 1.0));
    }
    if (c == ${S.field} || c == ${S.turf}) {
      // Mown in passes across the pitch (real fields), or 5 yd bands of synthetic turf.
      float u = q.x / (c == ${S.field} ? 5.5 : 9.144);
      float w = aa / 5.5;
      float m = smoothstep(0.25 - w, 0.25 + w, abs(fract(u) - 0.5));
      col *= mix(vec3(1.0), mix(vec3(0.93, 0.95, 0.93), vec3(1.06, 1.05, 1.02), m), (1.0 - smoothstep(0.1, 0.35, w)) * (c == ${S.field} ? 1.0 : 0.5));
    }
    float bladeA = 0.0, bladeB = 0.5;
    if (fadeB > 0.0) {
      // Grass grain at blade scale: two streaky octaves turned different ways, each gone before it turns to shimmer.
      vec2 bw = p + (vec2(wNoise(p * 0.7), wNoise(p * 0.7 + 13.0)) - 0.5) * 0.5;
      if (fadeA > 0.0) bladeA = wNoise(rot2(bw, 0.5) * vec2(40.0, 24.0)) * 0.6 + wNoise(rot2(bw, 2.1) * vec2(34.0, 21.0) + 3.0) * 0.4;
      bladeB = wNoise(bw * 8.0 + 7.0);
      col *= 1.0 + (bladeA - 0.5) * fadeA * 0.14 + (bladeB - 0.5) * fadeB * 0.24;
      float fadeL = 1.0 - smoothstep(0.006, 0.016, aa);
      if (fadeL > 0.0) {
        vec2 bl = strokes(p, aa, 0.055, 0.5, 3.1416);
        col *= 1.0 - bl.x * 0.22 * fadeL;
        col = mix(col, col * vec3(1.16, 1.14, 0.94), bl.y * 0.45 * fadeL);
      }
    }
    // The last hand's breadth before a path: blades lean over it and shade the soil.
    col *= 1.0 - 0.28 * (1.0 - smoothstep(0.0, 0.1 + aa, e)) * fadeB;
    gGroundH = bladeA * fadeA * 0.5 + bladeB * fadeB * 0.7;
    gGroundBump = near * 0.55;
  } else if (c == ${S.dry} || c == ${S.scrub}) {
    // Dry grass: streaky straw with olive hollows, projected on the slope so the stalks keep their size on a hillside.
    col *= 0.88 + 0.24 * wFbm3(p * 0.12);
    col = mix(col, col * vec3(0.76, 0.86, 0.6), smoothstep(0.5, 0.78, bigAt(big, p)) * 0.6);
    col = mix(col, col * vec3(1.13, 1.09, 0.98), smoothstep(0.6, 0.85, midAt(mid, p)) * 0.5);
    col = mix(col, uPal[${S.lawn}] * 0.9, smoothstep(0.62, 0.82, wNoise(p * 0.4 + 12.0)) * (0.35 + 0.65 * clamp(-tint.y, 0.0, 1.0)) * 0.7);
    if (near > 0.0) {
      vec2 dd = dryDetail(p, slopeAA) * bw3.y;
      if (bw3.x > 0.05) dd += dryDetail(vWPos.zy, slopeAA) * bw3.x;
      if (bw3.z > 0.05) dd += dryDetail(vWPos.xy, slopeAA) * bw3.z;
      col *= dd.x;
      col = mix(col, col * vec3(1.3, 1.22, 0.98), clamp(dd.y, 0.0, 1.0));
      gGroundH = dd.y * 0.6;
    }
    gGroundBump = near * 0.5;
  } else if (c == ${S.ivy} || c == ${S.planting} || c == ${S.woodland} || c == ${S.creekBank} || c == ${S.mulch}) {
    // Leaves: ivy and low cover, litter under trees, bark mulch.
    float green = c == ${S.ivy} ? 0.9 : c == ${S.planting} ? 0.75 : c == ${S.creekBank} ? 0.5 : c == ${S.woodland} ? 0.22 : -0.1;
    if (green > 0.4) pal = uPal[${S.woodland}] * 0.9;
    vec3 wf = woodFloor(p, slopeAA, p, green, pal) * bw3.y;
    if (bw3.y < 0.95) wf += woodFloor(bw3.x > bw3.z ? vWPos.zy : vWPos.xy, slopeAA, p, green, pal) * (1.0 - bw3.y);
    col = wf;
    gGroundH = dot(wf, vec3(0.3, 0.6, 0.1)) * 6.0;
    gGroundBump = near * 0.6;
  } else if (c == ${S.creekBed}) {
    col = creekBed(p, slopeAA);
    gGroundBump = near * 0.5;
  } else if (c == ${S.court} || c == ${S.courtEdge} || c == ${S.track} || c == ${S.pool} || c == ${S.pond}) {
    // Acrylic and rubber: even colour, fine grain.
    col *= 0.97 + 0.06 * bigAt(big, p);
    if (fadeA > 0.0) col *= 1.0 + (wNoise(p * 45.0) - 0.5) * 0.1 * fadeA;
    gGroundBump = near * 0.15;
  } else {
    // Loose ground: gravel, decomposed granite, earth, sand, infield clay.
    float coarse = c == ${S.gravel} ? 1.0 : c == ${S.sand} || c == ${S.clay} ? 0.15 : 0.6;
    col *= 0.88 + 0.16 * midAt(mid, p) + 0.12 * bigAt(big, p);
    col = mix(col, col * vec3(1.12, 1.08, 1.02), smoothstep(0.5, 0.95, wNoise(p * vec2(0.9, 0.3) + 7.0)) * 0.4);
    if (c == ${S.bare} || c == ${S.dirt}) col = mix(col, uPal[${S.dry}] * 0.9, smoothstep(0.55, 0.95, wNoise(p * 0.5 + 40.0)) * 0.4);
    if (fadeA > 0.0) {
      col *= 1.0 + grit(p, 0.055, 0.6, aa) * 0.24 * coarse * fadeA + grit(p + 3.0, 0.024, 0.3, aa) * 0.16 * fadeA;
      col *= 1.0 + (wNoise(p * 24.0) - 0.5) * 0.14 * fadeA;
    }
    gGroundH = wNoise(p * 24.0) * 0.4 * fadeA;
    gGroundBump = near * 0.4;
  }
  return col;
}
#endif
#endif
`;

export const GROUND_MAP = /* glsl */ `
  vec2 gp = vWPos.xz;
  vec2 gUv = vec2((gp.x - uTile.x) / uTile.z, 1.0 - (gp.y - uTile.y) / uTile.w);
  vec3 g = texture2D(uGround, gUv).rgb;
  vec3 col = g;
  #ifdef SURFACE
  {
    // metres per pixel: the longer side of the pixel's footprint decides what detail still shows, the edge itself is
    // antialiased over the pixel's extent across it
    vec2 gdx = dFdx(gp), gdy = dFdy(gp);
    float mpp = max(length(gdx), length(gdy));
    float nearMap = 1.0 - smoothstep(0.35, 0.8, mpp);
    if (nearMap > 0.0) {
      float dist = length(vWPos - cameraPosition);
      float near = 1.0 - smoothstep(25.0, 110.0, dist);
      ivec2 sz = textureSize(uSurf, 0);
      vec2 tp = (gp - uTile.xy) / uTile.zw * vec2(sz) - 0.5;
      ivec2 ic = ivec2(floor(tp));
      vec2 f = fract(tp);
      vec4 w = vec4((1.0 - f.x) * (1.0 - f.y), f.x * (1.0 - f.y), (1.0 - f.x) * f.y, f.x * f.y);
      ivec4 cl, dr;
      vec4 ds;
      for (int k = 0; k < 4; k++) {
        vec2 t = floor(texelFetch(uSurf, clamp(ic + ivec2(k & 1, k >> 1), ivec2(0), sz - 1), 0).rg * 255.0 + 0.5);
        int a = int(t.x), b = int(t.y);
        cl[k] = a >> 3;
        dr[k] = ((a & 7) << 2) | (b >> 6);
        ds[k] = float(b & 63) * ${num(SURFACE_REACH / 63)};
      }
      // Each class near here is a signed distance (positive inside) interpolated between the four texels; the largest
      // is the surface under this pixel, and half its lead over the next is the distance to the edge between them.
      int cA = cl[0], dA = dr[0], cB = -1, dB = 0;
      float fA = dot(w, ds), fB = -1.0;
      if (cl[1] != cA || cl[2] != cA || cl[3] != cA) {
        fA = -9.0; fB = -9.0;
        for (int k = 0; k < 4; k++) {
          if ((k > 0 && cl[k] == cl[0]) || (k > 1 && cl[k] == cl[1]) || (k > 2 && cl[k] == cl[2])) continue;
          float v = 0.0;
          for (int m = 0; m < 4; m++) v += w[m] * (cl[m] == cl[k] ? ds[m] : -ds[m]);
          if (v > fA) { fB = fA; cB = cA; dB = dA; fA = v; cA = cl[k]; dA = dr[k]; }
          else if (v > fB) { fB = v; cB = cl[k]; dB = dr[k]; }
        }
      }
      float s = cB >= 0 && fB > -8.0 ? 0.5 * (fA - fB) : 9.0;
      // Grass, litter and soil grade into each other; a paved edge is a clean line.
      float soft = cB >= 0 && !sPaved(cA) && !sPaved(cB) ? 0.16 : 0.0;
      float wob = 0.0;
      if (soft > 0.0) wob = (wNoise(gp * 5.0) - 0.5) * 0.3 + (wNoise(gp * 17.0) - 0.5) * 0.12;
      // pixel width across the edge (the gradient of the distance is close to one)
      float px = max(min(length(gdx), length(gdy)) * 1.2, mpp * 0.35);
      float mixB = clamp(0.5 - (s + wob * 0.5) / (px + soft), 0.0, 1.0);
      vec3 wn = normalize(cross(dFdx(vWPos), dFdy(vWPos)));
      wn *= sign(wn.y + 1e-4);
      float slopeAA = mpp / max(wn.y, 0.35);
      gSteep = length(wn.xz) / max(wn.y, 0.1);
      vec3 bw3 = pow(abs(wn), vec3(4.0));
      bw3 /= bw3.x + bw3.y + bw3.z;
      vec3 tint = texture2D(uTint, (gp - uTintRect.xy) / uTintRect.zw).rgb;
      tint = vec3(tint.r * 1.9922, (tint.g - 0.50196) * 2.318, tint.b);
      float big = -1.0, mid = -1.0, hSum = 0.0, bSum = 0.0;
      // between two kinds of paving nothing wears off and no grass leans over
      float ed = sPaved(cA) && (cB < 0 || sPaved(cB)) ? 9.0 : 0.0;
      col = vec3(0.0);
      for (int k = 0; k < 2; k++) {
        float share = k == 0 ? 1.0 - mixB : mixB;
        if (share <= 0.004) continue;
        int c = k == 0 ? cA : cB;
        vec2 ax = uAxes[k == 0 ? dA : dB];
        vec2 q = vec2(dot(gp, ax), dot(gp, vec2(-ax.y, ax.x)));
        gGroundH = gGroundBump = 0.0;
        col += share * surfaceColor(c, gp, q, k == 0 ? max(fA, ed) : ed, mpp, slopeAA, bw3, near, tint, big, mid);
        hSum += share * gGroundH;
        bSum += share * gGroundBump;
      }
      // No relief across the seam itself: the two surfaces' heights do not meet and would draw a row of dark dots.
      gGroundH = hSum;
      gGroundBump = bSum * smoothstep(0.5, 2.5, s / px);
      col *= mix(1.0, tint.r, sPaved(cA) ? 0.6 : 0.8);
      #ifndef LITE
      // Autumn leaves that lie under the crowns, on paths as on grass.
      if (tint.b > 0.15 && mpp < 0.02 && cA != ${S.pool} && cA != ${S.pond} && cA != ${S.creekBed}) {
        vec2 lq = gp / 0.19, li = floor(lq);
        vec2 lh = wHash22(li + 71.0);
        float a = lh.x * 6.2832;
        vec2 d = fract(lq) - 0.5 - (lh - 0.5) * 0.5;
        vec2 r = vec2(dot(d, vec2(cos(a), sin(a))), dot(d, vec2(-sin(a), cos(a)))) / vec2(0.17, 0.085);
        float lw = mpp / 0.19 / 0.085;
        float leaf = (1.0 - smoothstep(1.0 - lw, 1.0 + lw, length(r))) * step(1.0 - 0.3 * tint.b * smoothstep(0.3, 0.7, wNoise(gp * 0.8 + 50.0)), wHash12(li + 37.0));
        col = mix(col, mix(vec3(0.21, 0.125, 0.05), vec3(0.33, 0.22, 0.075), lh.y), leaf * (1.0 - smoothstep(0.01, 0.02, mpp)));
      }
      {
        // Woodland floor: blue gum leaf litter, curls of shed bark, damp dark hollows; paths stay paths.
        vec2 lq = (vWPos.xz - uLitterRect.xy) / uLitterRect.zw;
        if (lq.x > 0.0 && lq.y > 0.0 && lq.x < 1.0 && lq.y < 1.0) {
          float lm = texture2D(uLitter, lq).r * (sPaved(cA) ? 0.15 : 1.0);
          if (lm > 0.001) {
            vec2 p = vWPos.xz;
            vec3 litter = vec3(0.25, 0.2, 0.145) * (0.8 + 0.4 * bigAt(big, vWPos.xz)) * (0.85 + 0.3 * midAt(mid, vWPos.xz));
            litter = mix(litter, vec3(0.13, 0.1, 0.07), smoothstep(0.55, 0.85, wFbm3(p * 0.16 + 3.0)) * 0.6);
            float speck = wNoise(p * 8.5) * 0.6 + wNoise(p * 17.0 + 4.0) * 0.4;
            litter *= 1.0 + (speck - 0.5) * 0.5 * near;
            // Bark strips: thin elongated pale curls lying every which way (three orientations).
            float strips = 0.0;
            for (int k = 0; k < 3; k++) {
              float a = float(k) * 1.13 + 0.4;
              vec2 d = vec2(cos(a), sin(a));
              vec2 q = vec2(dot(p, d) * 2.6, dot(p, vec2(-d.y, d.x)) * 20.0) + float(k) * 17.0;
              strips = max(strips, smoothstep(0.66, 0.78, wNoise(q)) * smoothstep(0.3, 0.6, wNoise(q * vec2(0.6, 0.1) + 9.0)));
            }
            float stripFade = 1.0 - smoothstep(0.25, 0.6, length(fwidth(p * 20.0)));
            litter = mix(litter, vec3(0.38, 0.3, 0.205) * (0.7 + 0.6 * speck), strips * 0.7 * stripFade);
            litter = mix(litter, vec3(0.36, 0.3, 0.22), 0.3 * (1.0 - stripFade));
            col = mix(col, litter, lm);
          }
        }
      }
      #endif
      col = mix(g, col, nearMap);
    }
  }
  #endif
  diffuseColor.rgb *= col;
`;

export const GROUND_EMISSIVE = /* glsl */ `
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
export const GROUND_NORMAL = /* glsl */ `
#include <normal_fragment_maps>
#if defined(SURFACE) && !defined(LITE)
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
