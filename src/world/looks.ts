/**
 * Curated building looks on the facade shader: a small table texture holds one row per distinct FacadeLook (window
 * layout, finish, trim, base course, frames, panels), and the shader reads its row with texelFetch. Buildings without
 * a look use row 0, "the material class's own style", and cost nothing extra.
 *
 * Also the roof coverings (ROOF_KIND): what the shader draws for tile, shingle, membrane, gravel, copper, metal,
 * solar panels, skylights, planted roofs and paving.
 */
import * as THREE from 'three';
import { FINISH, type Building, type FacadeLook } from '../data/types';
import { linearRGB } from './glsl';

/** Texels per look. */
const COLS = 7;
export const MAX_LOOKS = 1023;

/**
 * aInfo.z packs material class, shell part and look: code = mat + 8 * part + 32 * look (look 0 = none).
 * Exact in float32 up to MAX_LOOKS.
 */
export const facadeCode = (mat: number, part: number, look: number) => mat + 8 * part + 32 * look;

export interface LookTable {
  texture: THREE.DataTexture;
  /** Row of a building's look; 0 = none. */
  row(b: Pick<Building, 'look'>): number;
  looks: FacadeLook[];
}

export function lookTable(buildings: readonly Pick<Building, 'look'>[]): LookTable {
  const rows = new Map<FacadeLook, number>();
  for (const b of buildings) if (b.look && !rows.has(b.look) && rows.size < MAX_LOOKS) rows.set(b.look, rows.size + 1);
  const data = new Float32Array((rows.size + 1) * COLS * 4);
  for (const [k, r] of rows) {
    const rgb = (hex: number) => linearRGB(hex);
    data.set([
      k.bay, k.ww, k.wb, k.wt,
      k.plinth, k.corn, k.edge, k.depth,
      ...rgb(k.trim), k.finish,
      ...rgb(k.base), k.panes,
      ...rgb(k.frame), k.transom,
      ...(k.spandrel === undefined ? [0, 0, 0] : rgb(k.spandrel)), (k.spandrel === undefined ? 0 : 1) + (k.surround >= 2 ? 2 : 0),
      ...(k.glass === undefined ? [0, 0, 0, 0] : [...rgb(k.glass), 1]),
    ], r * COLS * 4);
  }
  const texture = new THREE.DataTexture(data, COLS, rows.size + 1, THREE.RGBAFormat, THREE.FloatType);
  texture.minFilter = texture.magFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.name = 'building looks';
  texture.needsUpdate = true;
  return { texture, row: (b) => (b.look ? rows.get(b.look) ?? 0 : 0), looks: [...rows.keys()] };
}

export const LOOK_PARS_GLSL = /* glsl */ `
uniform highp sampler2D uLooks;
vec4 lookTexel(float row, int col) { return texelFetch(uLooks, ivec2(col, int(row + 0.5)), 0); }
`;

/** After the class style is set: reads the look's row over it. Declares lk2..lk5 and finish. */
export const LOOK_STYLE_GLSL = /* glsl */ `
    float finish = 0.0, hasSpandrel = 0.0, hasSurround = 0.0;
    vec4 lk2 = vec4(0.0), lk3 = vec4(0.0), lk4 = vec4(0.0), lk5 = vec4(0.0);
    if (look > 0.5) {
      vec4 lk0 = lookTexel(look, 0), lk1 = lookTexel(look, 1);
      lk2 = lookTexel(look, 2); lk3 = lookTexel(look, 3); lk4 = lookTexel(look, 4); lk5 = lookTexel(look, 5);
      bay = lk0.x; ww = lk0.y; wb = lk0.z; wt = lk0.w;
      plinth = lk1.x; corn = lk1.y; edge = lk1.z; dep = lk1.w;
      finish = floor(lk2.w + 0.5);
      hasSpandrel = mod(floor(lk5.w + 0.5), 2.0);
      hasSurround = step(1.5, lk5.w);
      brut = 0.0;
    }
`;

/** Least share of a window's height that still makes a window where the base course or the cornice cuts into it. */
const ROW_MIN = 0.4;
/** Lowest window drawn, m; a look with its sill at its head (wb = wt) has none. */
const ROW_LOW = 0.2;

/**
 * Sill and head (m above the wall's foot) of the windows on one floor of a look, or null when there is no room. A row
 * that meets the base course starts above it or ends below it, whichever leaves more; one that meets the cornice ends
 * under it. LOOK_ROW_GLSL is the same in the shader.
 */
export function lookRow(k: Pick<FacadeLook, 'wb' | 'wt' | 'plinth' | 'corn'>, fh: number, wh: number, floor: number): [number, number] | null {
  const s0 = floor * fh + k.wb * fh, h0 = floor * fh + k.wt * fh;
  let s = s0, h = h0;
  if (s0 < k.plinth + 0.15 && h0 > k.plinth - 0.2) {
    if (h0 - (k.plinth + 0.15) >= k.plinth - 0.2 - s0) s = k.plinth + 0.15;
    else h = k.plinth - 0.2;
  }
  h = Math.min(h, wh - k.corn - 0.05);
  return h - s >= Math.max(ROW_MIN * (h0 - s0), ROW_LOW) ? [s, h] : null;
}

/** lookRow: moves wb and wt for the floor cv and sets zone. */
export const LOOK_ROW_GLSL = /* glsl */ `
    if (look > 0.5) {
      float rowS = (cv + wb) * fh, rowH = (cv + wt) * fh, rowLen = rowH - rowS;
      if (rowS < plinth + 0.15 && rowH > plinth - 0.2) {
        if (rowH - (plinth + 0.15) >= plinth - 0.2 - rowS) rowS = plinth + 0.15;
        else rowH = plinth - 0.2;
      }
      rowH = min(rowH, wh - corn - 0.05);
      zone = step(max(${ROW_MIN.toFixed(2)} * rowLen, ${ROW_LOW.toFixed(2)}), rowH - rowS);
      if (zone > 0.5) { wb = rowS / fh - cv; wt = rowH / fh - cv; }
    }
`;

/** Window divisions of a look: upright bars and a transom, in metres so they keep their width. Sets mull. */
export const LOOK_MULL_GLSL = /* glsl */ `
      float pw = (xu - 0.5 + hw) / (2.0 * hw);
      float nP = max(lk3.w, 1.0);
      float dBar = abs(fract(pw * nP + 0.5) - 0.5) / nP * 2.0 * hw * bay;
      mull = (1.0 - smoothstep(0.025, 0.035 + aaU * bay, dBar)) * step(1.5, nP) * step(0.5 / nP, min(pw, 1.0 - pw));
      float dTr = abs((yv - wb) / (wt - wb) - lk4.w) * (wt - wb) * fh;
      mull = max(mull, (1.0 - smoothstep(0.025, 0.035 + aaV * fh, dTr)) * step(0.01, lk4.w));
`;

const is = (id: number) => `finish > ${(id - 0.5).toFixed(1)} && finish < ${(id + 0.5).toFixed(1)}`;

/** Wall finish, base course, trim and panels of a look, over the plain wall colour `wall`. May set gRough. */
export const LOOK_WALL_GLSL = /* glsl */ `
      vec3 trimC = lk2.rgb;
      wall = mix(wall, lk3.rgb, baseC);
      // Panels between the windows of a column, from the base course to the top band.
      float colOn = band(xu0, 0.5 - hw, 0.5 + hw, aaU) * (1.0 - blank);
      float spanA = hasSpandrel * colOn * step(plinth + 0.15, v) * step(v, wh - corn - 0.05) * zoneX;
      wall = mix(wall, lk5.rgb, spanA);
      if (${is(FINISH.ashlar)}) {
        // Coursed stone: 0.6 m courses with staggered uprights, each block a shade of its own.
        float row = floor(v / 0.6);
        float ju = u / 1.25 + 0.5 * mod(row, 2.0);
        float jd = min(min(fract(v / 0.6), 1.0 - fract(v / 0.6)) * 0.6, min(fract(ju), 1.0 - fract(ju)) * 1.25);
        float jf = 1.0 - smoothstep(0.03, 0.09, px);
        wall *= 1.0 - 0.2 * (1.0 - smoothstep(0.008, 0.02 + px, jd)) * jf * mix(0.7, 1.6, baseC);
        wall *= 1.0 + (wHash12(vec2(floor(ju), row) + seed * 31.0) - 0.5) * 0.09 * (1.0 - smoothstep(0.15, 0.5, px));
      } else if (${is(FINISH.board)}) {
        // Board marks: 15 cm boards, each a little darker or paler and not quite level, lift joints every 1.2 m and
        // form-tie holes; long damp stains from above.
        float bd = floor(v / 0.15);
        float bf = 1.0 - smoothstep(0.02, 0.07, px);
        wall *= 1.0 + (wHash12(vec2(bd, floor(u / 3.6)) + seed * 23.0) - 0.5) * 0.16 * bf;
        float bj = min(fract(v / 0.15), 1.0 - fract(v / 0.15)) * 0.15;
        wall *= 1.0 - 0.13 * (1.0 - smoothstep(0.004, 0.012 + px, bj)) * bf;
        float lj = min(fract(v / 1.2), 1.0 - fract(v / 1.2)) * 1.2;
        wall *= 1.0 - 0.16 * (1.0 - smoothstep(0.01, 0.025 + px, lj)) * (1.0 - smoothstep(0.06, 0.2, px));
        vec2 th = vec2(fract(u / 1.2 + 0.25) - 0.5, fract(v / 1.2 + 0.5) - 0.5) * 1.2;
        wall *= 1.0 - 0.4 * (1.0 - smoothstep(0.015, 0.03, length(th))) * bf;
        wall *= 1.0 + (wFbm3(vec2(u * 0.9, v * 0.16) + seed * 7.0) - 0.5) * 0.16;
      } else if (${is(FINISH.panel)}) {
        // Precast panels: one per bay and floor with open joints, and a fine pebble grain.
        float jx = min(fract(u / bay), 1.0 - fract(u / bay)) * bay, jy = min(fract(v / fh), 1.0 - fract(v / fh)) * fh;
        wall *= 1.0 - 0.3 * (1.0 - smoothstep(0.012, 0.028 + px, min(jx, jy))) * (1.0 - smoothstep(0.04, 0.16, px));
        wall *= 1.0 + (wHash12(vec2(floor(u / bay), floor(v / fh)) + seed * 3.0) - 0.5) * 0.06;
      } else if (${is(FINISH.tile)}) {
        // Glazed tile, 10 x 20 cm: a mottle of near shades, pale joints, a soft shine.
        vec2 tc = vec2(floor(u / 0.2), floor(v / 0.1));
        float tf = 1.0 - smoothstep(0.03, 0.09, px);
        float th1 = wHash12(tc + seed * 11.0);
        wall *= mix(vec3(1.0), mix(vec3(0.8, 0.86, 0.78), vec3(1.2, 1.14, 1.16), th1), 0.8 * tf);
        wall *= 1.0 + (wFbm3(vec2(u, v) * 0.6 + seed * 5.0) - 0.5) * 0.22;
        float tj = min(min(fract(u / 0.2), 1.0 - fract(u / 0.2)) * 0.2, min(fract(v / 0.1), 1.0 - fract(v / 0.1)) * 0.1);
        wall = mix(wall, vec3(dot(wall, vec3(0.33))) * 1.25, 0.35 * (1.0 - smoothstep(0.003, 0.008 + px * 0.5, tj)) * (1.0 - smoothstep(0.012, 0.03, px)));
        gRough = 0.38;
      } else if (${is(FINISH.brick)}) {
        float bkf = 1.0 - smoothstep(0.022, 0.035, px);
        float bRow = floor(v / 0.077), bu = u / 0.215 + 0.5 * mod(bRow, 2.0);
        float jt = max(1.0 - smoothstep(0.36, 0.47, abs(fract(v / 0.077) - 0.5)), 1.0 - smoothstep(0.44, 0.49, abs(fract(bu) - 0.5)));
        wall *= (1.0 - 0.13 * jt * bkf) * (1.0 + (wHash12(vec2(floor(bu), bRow)) - 0.5) * 0.2 * bkf);
        wall *= 1.0 + (wFbm3(vec2(u * 0.7, v * 0.9) + seed * 9.0) - 0.5) * 0.14;
      } else if (${is(FINISH.shingle)}) {
        // Wood shingles: 18 cm courses, ragged butts, weathered by exposure.
        float sRow = floor(v / 0.18), su = u / 0.16 + wHash12(vec2(sRow, seed * 13.0)) * 7.0;
        float sff = 1.0 - smoothstep(0.02, 0.07, px);
        float sb = fract(v / 0.18);
        wall *= 1.0 - 0.3 * (1.0 - smoothstep(0.0, 0.14 + px * 4.0, sb)) * sff;
        wall *= 1.0 + (wHash12(vec2(floor(su), sRow)) - 0.5) * 0.3 * sff;
        wall *= 1.0 - 0.22 * (1.0 - smoothstep(0.03, 0.08, min(fract(su), 1.0 - fract(su)))) * (1.0 - smoothstep(0.01, 0.03, px));
        wall *= 1.0 + (wFbm3(vec2(u * 0.35, v * 0.2) + seed * 19.0) - 0.5) * 0.24;
      } else if (${is(FINISH.slate)}) {
        float lRow = floor(v / 0.42), lu = u / 0.6 + 0.5 * mod(lRow, 2.0);
        float lff = 1.0 - smoothstep(0.05, 0.16, px);
        wall *= 1.0 - 0.3 * (1.0 - smoothstep(0.0, 0.07 + px * 2.0, fract(v / 0.42))) * lff;
        float lh = wHash12(vec2(floor(lu), lRow) + seed * 3.0);
        wall *= mix(vec3(1.0), mix(vec3(0.74, 0.8, 0.8), vec3(1.2, 1.16, 1.08), lh), lff);
        wall *= 1.0 - 0.25 * (1.0 - smoothstep(0.01, 0.025 + px, min(fract(lu), 1.0 - fract(lu)) * 0.6)) * lff;
        gRough = 0.7;
      } else if (${is(FINISH.metal)}) {
        float ms = u / 0.45;
        wall *= 1.0 - 0.2 * (1.0 - smoothstep(0.008, 0.02 + px, min(fract(ms), 1.0 - fract(ms)) * 0.45)) * (1.0 - smoothstep(0.04, 0.14, px));
        wall *= 1.0 + (wHash12(vec2(floor(ms / 3.0), floor(v / fh)) + seed) - 0.5) * 0.1;
        gRough = 0.46;
      } else if (${is(FINISH.terracotta)}) {
        float pr = floor(v / 0.3), pu2 = u / 1.5 + 0.5 * mod(pr, 2.0);
        float pf = 1.0 - smoothstep(0.04, 0.14, px);
        wall *= 1.0 - 0.28 * (1.0 - smoothstep(0.008, 0.02 + px, min(fract(v / 0.3), 1.0 - fract(v / 0.3)) * 0.3)) * pf;
        wall *= 1.0 + (wHash12(vec2(floor(pu2), pr) + seed * 5.0) - 0.5) * 0.17 * (1.0 - smoothstep(0.2, 0.6, px));
      } else if (${is(FINISH.siding)}) {
        float wr = fract(v / 0.17);
        wall *= 1.0 - 0.24 * (1.0 - smoothstep(0.0, 0.12 + px * 4.0, wr)) * (1.0 - smoothstep(0.02, 0.07, px));
      } else {
        // Painted plaster or smooth concrete.
        wall *= 1.0 + (wNoise(vec2(u, v) * 9.0 + seed) - 0.5) * 0.06 * (1.0 - smoothstep(0.02, 0.06, px));
      }
      // Band under the eave and its shadow line; painted or stone surrounds round the windows.
      wall = mix(wall, trimC, cornice);
      wall *= mix(1.0, 0.8, under * step(0.3, corn));
      float sur = band(xu0, 0.5 - hw - 0.14 / bay, 0.5 + hw + 0.14 / bay, aaU) * band(yv0, wb - 0.14 / fh, wt + 0.14 / fh, aaV) * zone * (1.0 - blank);
      wall = mix(wall, trimC, sur * hasSurround * (1.0 - fade) * (1.0 - spanA));
`;

/** Roof coverings. In: c (colour), wn, vWPos, seed, rk (kind), ax (the building's axis, radians). Sets c, gRough, gWin. */
export const ROOF_KIND_GLSL = /* glsl */ `
      vec2 axU = vec2(cos(ax), sin(ax));
      vec2 rp = vec2(dot(vWPos.xz, axU), dot(vWPos.xz, vec2(-axU.y, axU.x)));
      float rpx = max(fwidth(rp.x), fwidth(rp.y));
      if (rk > 6.5 && rk < 7.5) {
        // Solar: 1 x 1.65 m modules in long rows, silver frames, a walkway every third row.
        vec2 q = vec2(rp.x / 1.0, rp.y / 1.75);
        vec2 f = min(fract(q), 1.0 - fract(q)) * vec2(1.0, 1.75);
        float fr = 1.0 - smoothstep(0.02, 0.035 + rpx, min(f.x, f.y));
        float near = 1.0 - smoothstep(0.08, 0.35, rpx);
        float gap = step(0.86, fract(rp.y / 5.25)) * (1.0 - smoothstep(0.3, 1.0, rpx));
        vec3 cell = c * (0.85 + 0.3 * wHash12(floor(q) + seed * 7.0));
        c = mix(cell, vec3(0.34, 0.36, 0.38), fr * near * 0.8);
        c = mix(c, vec3(0.42, 0.41, 0.39), gap);
        gWin = 0.55 * (1.0 - gap);
        gRough = 0.3;
      } else if (rk > 7.5 && rk < 8.5) {
        // Skylight: glass between copper or steel bars.
        vec2 f = min(fract(rp / vec2(0.9, 2.4)), 1.0 - fract(rp / vec2(0.9, 2.4))) * vec2(0.9, 2.4);
        float bar = (1.0 - smoothstep(0.03, 0.05 + rpx, min(f.x, f.y))) * (1.0 - smoothstep(0.12, 0.45, rpx));
        c *= 0.86 + 0.2 * wHash12(floor(rp / vec2(0.9, 2.4)) + seed);
        c = mix(c, c * vec3(0.5, 0.56, 0.52), bar);
        gWin = 0.45 * (1.0 - bar);
        gLit = 0.22 * (1.0 - bar);
        gTint = 0.5;
        gSharp = 0.0;
        gRough = 0.3;
      } else if (rk > 8.5 && rk < 9.5) {
        // Planted roof: sedum and grass in drifts.
        float n1 = wFbm3(rp * 0.35 + seed * 5.0), n2 = wNoise(rp * 2.6), n3 = wNoise(rp * 9.0);
        c = mix(c * 0.8, c * vec3(1.3, 1.22, 0.9), smoothstep(0.35, 0.65, n1));
        c = mix(c, c * vec3(1.25, 0.86, 0.8), 0.6 * smoothstep(0.62, 0.8, n2));
        c *= 0.84 + 0.32 * n3 * (1.0 - smoothstep(0.1, 0.4, rpx)) + 0.16 * smoothstep(0.1, 0.4, rpx);
        gRough = 1.0;
      } else if (rk > 4.5 && rk < 6.5) {
        // Standing seams (copper or painted metal), along the fall of a slope.
        vec2 sd = wn.y < 0.985 ? normalize(wn.xz + vec2(1e-5)) : axU;
        float st = dot(vWPos.xz, vec2(-sd.y, sd.x)), spx = fwidth(st);
        float seam = 1.0 - smoothstep(0.02, 0.035 + spx, min(fract(st / 0.5), 1.0 - fract(st / 0.5)) * 0.5);
        c *= 1.0 - 0.2 * seam * (1.0 - smoothstep(0.06, 0.2, spx));
        c *= 0.93 + 0.14 * wHash12(vec2(floor(st / 0.5), seed * 40.0)) * (1.0 - smoothstep(0.15, 0.4, spx)) + 0.07 * smoothstep(0.15, 0.4, spx);
        c *= 0.92 + 0.16 * wFbm3(vWPos.xz * 0.2 + seed * 13.0);
        gRough = rk < 5.5 ? 0.7 : 0.5;
      } else if (rk > 9.5) {
        vec2 f = min(fract(rp / 0.6), 1.0 - fract(rp / 0.6)) * 0.6;
        c *= 1.0 - 0.16 * (1.0 - smoothstep(0.006, 0.014 + rpx, min(f.x, f.y))) * (1.0 - smoothstep(0.05, 0.16, rpx));
        c *= 0.94 + 0.12 * wHash12(floor(rp / 0.6) + seed) * (1.0 - smoothstep(0.1, 0.3, rpx)) + 0.06 * smoothstep(0.1, 0.3, rpx);
        c *= 0.93 + 0.14 * wFbm3(rp * 0.15 + seed * 3.0);
        gRough = 0.92;
      } else {
        // Membrane in 1.9 m sheets with ponding marks, or gravel with bare and dusty patches.
        float gravel = step(3.5, rk);
        float n1 = wFbm3(rp * 0.12 + seed * 13.0);
        c *= mix(0.95 + 0.08 * n1, 0.87 + 0.24 * n1, gravel);
        float sj = min(fract(rp.x / 1.9), 1.0 - fract(rp.x / 1.9)) * 1.9;
        c *= 1.0 - (1.0 - gravel) * 0.07 * (1.0 - smoothstep(0.02, 0.05 + rpx, sj)) * (1.0 - smoothstep(0.1, 0.4, rpx));
        c *= 1.0 - (1.0 - gravel) * 0.1 * smoothstep(0.62, 0.72, wNoise(rp * 0.22 + seed * 31.0));
        c *= 1.0 + gravel * (wNoise(rp * 11.0) - 0.5) * 0.3 * (1.0 - smoothstep(0.03, 0.12, rpx));
        c *= 1.0 + gravel * (wNoise(rp * 2.3) - 0.5) * 0.12 * (1.0 - smoothstep(0.15, 0.6, rpx));
        gRough = 0.95;
      }
`;
