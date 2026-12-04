/**
 * Building shells: the baked walls/roofs/parapets merged into a few spatial groups, drawn with one facade
 * material. The shader lays out windows per floor by material class (tall Beaux-Arts windows over a granite
 * base course with a cornice band, brick with lintels, concrete ribbon windows, stucco, glass curtain walls,
 * brown shingle), varies each building by a seed, draws clay tile courses or flat membrane on roofs, and
 * lights a share of windows at night by a per-window hash. Roofs carry the plant the lidar saw on them.
 */
import * as THREE from 'three';
import { MAT, PART, ROOF, type Building, type MeshChunk, type World } from '../data/types';
import { buildingSeed, floorHeight, splitShell } from './shellFilter';
import { hash1, HAZE_FOG_FRAGMENT, HAZE_GLSL, linearRGB, NOISE_GLSL } from './glsl';
import { noiseLatticeTexture, TEX_NOISE_SWAP_GLSL } from './noiseTex';
import { CLASSIC_SHARE, facadeDepthGlsl, facadeStyleGlsl, SILL_CLEAR, wallRunRanges } from './buildingDetail';
import { facadeCode, LOOK_MULL_GLSL, LOOK_PARS_GLSL, LOOK_ROW_GLSL, LOOK_STYLE_GLSL, LOOK_WALL_GLSL, lookTable, ROOF_KIND_GLSL, type LookTable } from './looks';
import type { SharedUniforms } from './uniforms';
import { facadeReach, shopReach } from './facades';
import { CLEAR_WALL, linesByBuilding, shopMask, type FrontLine } from './shopfronts';
import type { HouseChunk, HousePlans } from './houses';

export interface Buildings {
  group: THREE.Group;
  /** Pitched-roof meshes (invisible) for physics.addWalkable. */
  roofMeshes: THREE.Mesh[];
  material: THREE.MeshStandardMaterial;
  rooftops: THREE.InstancedMesh | null;
  triangles: number;
  /** Style seed of a building (the facade shader's vInfo.w). */
  seed(bid: number): number;
  /** Linear wall colour a building's shell (or one zone of it) is painted with. */
  wallColor(bid: number, zone?: number): [number, number, number];
  setDetail(on: boolean): void;
  dispose(): void;
}

// ------------------------------------------------------------------------------------------------

const FACADE_VERT_PARS = /* glsl */ `
attribute vec2 aFacade;
attribute vec4 aInfo;
varying vec2 vFacade;
varying vec4 vInfo;
#ifdef FACADE_SEG
attribute vec3 aSeg;
varying vec3 vSeg;
#endif
#ifdef FACADE_SHOP
attribute vec3 aShop;
varying vec3 vShop;
#endif
varying vec3 vWPos;
varying vec3 vWNormal;
`;

const FACADE_VERT = /* glsl */ `
#include <project_vertex>
vFacade = aFacade;
vInfo = aInfo;
#ifdef FACADE_SEG
vSeg = aSeg;
#endif
#ifdef FACADE_SHOP
vShop = aShop * 0.02;
#endif
vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
vWNormal = normalize(mat3(modelMatrix) * objectNormal);
`;

const FACADE_FRAG_PARS = /* glsl */ `
uniform float uNight;
uniform float uLitFrac;
uniform vec3 uSunDirF;
uniform sampler2D uLampMap;
uniform vec4 uLampRect;
varying vec2 vFacade;
varying vec4 vInfo;
varying vec3 vWPos;
varying vec3 vWNormal;
#ifdef FACADE_SEG
varying vec3 vSeg;
#endif
#ifdef FACADE_SHOP
uniform float uFacadeReach;
uniform float uShopReach;
varying vec3 vShop;
#endif
${NOISE_GLSL}
${TEX_NOISE_SWAP_GLSL}
${LOOK_PARS_GLSL}
float gWin = 0.0;
float gLit = 0.0;
float gTint = 0.0;
float gRough = -1.0;
/** Lit-window shading: height inside the pane (0 sill .. 1 head), blind line, sharp-window weight. */
float gWinY = 0.5;
float gBlind = 2.0;
float gSharp = 0.0;
/** Sky reflection kept on the glass (less where the reveal's shadow falls or the pane is seen past a jamb). */
float gRefl = 1.0;
float band(float x, float a, float b, float aa) {
  return smoothstep(a - aa, a + aa, x) * (1.0 - smoothstep(b - aa, b + aa, x));
}
`;

const FACADE_FRAG = /* glsl */ `
#include <color_fragment>
{
  // Material class, shell part and curated look (looks.ts facadeCode).
  float code = floor(vInfo.z + 0.5);
  float look = floor(code / 32.0);
  code -= look * 32.0;
  float part = floor(code / 8.0);
  float m = code - part * 8.0;
  float seed = vInfo.w;
  vec3 wn = normalize(vWNormal);
  if (part < 0.5) {
    float fh = vInfo.x, wh = vInfo.y;
    float u = vFacade.x, v = vFacade.y;
    // Style per material class: bay width (m), window width (share of bay), sill and head (share of floor).
    // Generated from FACADE_STYLES, which the close-up detail (buildingDetail.ts) lines its frames up with.
    float bay = 3.4, ww = 0.42, wb = 0.30, wt = 0.80, plinth = 0.5, corn = 0.45, edge = 0.16;
    ${facadeStyleGlsl()}
    ${facadeDepthGlsl()}
    ${LOOK_STYLE_GLSL}
    if (look < 0.5) bay *= 0.9 + 0.22 * fract(seed * 7.13);
    float fu = u / bay, fv = v / fh;
    float cu = floor(fu), cv = floor(fv);
    float xu = fract(fu), yv = fract(fv);
    float xu0 = xu, yv0 = yv, zoneX = 1.0;
    float aaU = fwidth(fu), aaV = fwidth(fv);
    float px = max(aaU * bay / 1.0, aaV * fh / 1.0); // metres per pixel
    float hw = ww * 0.5;
    float inX = band(xu, 0.5 - hw, 0.5 + hw, aaU);
    float zone = step(plinth + 0.15, cv * fh + wb * fh) * step(cv * fh + wt * fh, wh - corn - 0.05);
    ${LOOK_ROW_GLSL}
    float inY = band(yv, wb, wt, aaV);
#ifdef FACADE_SEG
    // Windows stay inside their straight stretch of wall (with a margin for their frame), never round a corner.
    if (vSeg.y > vSeg.x + 0.01) zoneX = step(vSeg.x + edge, (cu + 0.5 - hw) * bay) * step((cu + 0.5 + hw) * bay, vSeg.y - edge);
    zone *= zoneX;
    // Walls that stand on a lower roof (vSeg.z: where they start) keep the building's floors, from the first one clear of it.
    float foot = max(vSeg.z, 0.0);
    if (foot > 0.0) zone *= step(foot + ${SILL_CLEAR.toFixed(2)}, cv * fh + wb * fh);
#else
    float foot = 0.0;
#endif
#ifdef FACADE_SHOP
    // Shop fronts (shopfronts.ts): no painted windows over them; a simple storefront is painted for the distance.
    // Walls that bring their own windows (facades.ts) carry ${CLEAR_WALL} on top of that: no painted ones at all, as far
    // off as those are drawn.
    float shopIn = 0.0, shopTop = vShop.z, own = 0.0, modelled = 0.0;
    if (shopTop > ${(CLEAR_WALL - 50).toFixed(1)}) { shopTop -= ${CLEAR_WALL.toFixed(1)}; float eyeD = distance(cameraPosition.xz, vWPos.xz); own = step(eyeD, uFacadeReach); modelled = step(eyeD, uShopReach); }
    if (vShop.y > vShop.x + 0.1) {
      float cL = (cu + 0.5 - hw) * bay, cR = (cu + 0.5 + hw) * bay;
      float shopCol = step(vShop.x - 0.15, cR) * step(cL, vShop.y + 0.15);
      zone *= 1.0 - shopCol * max(own, step(cv * fh + wb * fh, shopTop + 0.15));
      zoneX *= 1.0 - shopCol * max(own, step(v, shopTop + 0.15));
      shopIn = step(vShop.x, u) * step(u, vShop.y) * step(v, shopTop) * (1.0 - modelled);
    }
#endif
    float cellH = wHash12(vec2(cu, cv) + seed * 113.0);
    float blankCol = wHash12(vec2(cu, seed * 71.0));
    float blank = look < 0.5 && ((m > 2.5 && m < 3.5) || m > 4.5) ? step(0.84, blankCol) : 0.0;
    float win = inX * inY * zone * (1.0 - blank);
    float avg = ww * (wt - wb) * zone * (1.0 - 0.16 * step(2.5, m) * step(m, 3.5) * step(look, 0.5));
    float fade = smoothstep(0.08, 0.22, px / bay);
    // Inset windows: the glass sits \`dep\` behind the wall face. Trace the eye ray to the glass plane: where it
    // lands outside the opening the eye sees a reveal (jamb, head soffit or sill) instead, lit by its own facing;
    // the sun's ray from the glass back out tells where the head and jamb shade the pane.
    float rev = 0.0;
    vec3 revCol = vec3(0.0);
    float paneShade = 0.0;
    vec3 sunW = normalize(uSunDirF);
    if (dep > 0.0 && win > 0.0 && fade < 0.999) {
      vec3 Tw = vec3(-wn.z, 0.0, wn.x); // direction of increasing u on the baked shells
      vec3 Vw = normalize(cameraPosition - vWPos);
      vec3 vt = vec3(dot(Vw, Tw), Vw.y, max(dot(Vw, wn), 0.03));
      float hwM = hw * bay, hM = (wt - wb) * fh;
      vec2 l = vec2((xu - 0.5) * bay, (yv - wb) * fh);
      vec2 g = l - vt.xy / vt.z * dep;
      float aaM = max(px, 0.004);
      float inG = band(g.x, -hwM, hwM, aaM) * band(g.y, 0.0, hM, aaM);
      rev = (1.0 - inG) * (1.0 - fade);
      // Which face: the head soffit (seen from below), the sill, or the far jamb.
      float overT = max(g.y - hM, 0.0), underB = max(-g.y, 0.0), offL = max(-hwM - g.x, 0.0), offR = max(g.x - hwM, 0.0);
      vec3 nr = -Tw;
      float best = offR;
      if (offL > best) { nr = Tw; best = offL; }
      if (underB > best) { nr = vec3(0.0, 1.0, 0.0); best = underB; }
      if (overT > best) { nr = vec3(0.0, -1.0, 0.0); }
      float sunK = smoothstep(-0.05, 0.25, sunW.y);
      float kWall = 0.5 + 0.9 * max(dot(wn, sunW), 0.0) * sunK;
      float kRev = 0.5 + 0.9 * max(dot(nr, sunW), 0.0) * sunK;
      // Reveals are a shade darker toward the glass (less sky reaches in), the soffit darkest.
      float depthAO = nr.y < -0.5 ? 0.55 : 0.76;
      revCol = clamp(kRev / kWall, 0.3, 1.1) * depthAO * vec3(1.0);
      // Shadow the head and jamb throw on the pane (sun on this wall only).
      vec3 Lt = vec3(dot(sunW, Tw), sunW.y, dot(sunW, wn));
      if (Lt.z > 0.03) {
        vec2 sp = clamp(g, vec2(-hwM, 0.0), vec2(hwM, hM)) + Lt.xy / Lt.z * dep;
        paneShade = (1.0 - band(sp.x, -hwM, hwM, aaM) * band(sp.y, -1.0, hM, aaM)) * sunK * inG * (1.0 - fade);
      }
      // From here on the window is shaded at the point where the eye meets the glass.
      xu = g.x / bay + 0.5;
      yv = g.y / fh + wb;
    }
    // Mullions and transoms (divided lights on older buildings), recess shadow at the head.
    float mull = 0.0;
    if (look > 0.5) {
      ${LOOK_MULL_GLSL}
    } else if (m < 1.5 || m > 4.5) {
      mull = max(1.0 - smoothstep(0.0, 0.035 + aaU, abs(xu - 0.5)), 1.0 - smoothstep(0.0, 0.03 + aaV, abs(yv - (wb + (wt - wb) * 0.68))));
    } else if (m > 3.5 && m < 4.5) {
      mull = 1.0 - smoothstep(0.0, 0.05 + aaU, min(xu, 1.0 - xu));
    } else {
      // Concrete and stucco: a centre mullion (sliders, pivot pairs); none in the narrow brutalist slots.
      mull = (1.0 - smoothstep(0.0, 0.025 + aaU, abs(xu - 0.5))) * (1.0 - brut);
    }
    if (dep > 0.0) {
      // The sash frame round the glass (about 6 cm), on the glass plane.
      float sw = 0.06 / bay, sh = 0.06 / fh;
      float sash = 1.0 - band(xu, 0.5 - hw + sw, 0.5 + hw - sw, aaU) * band(yv, wb + sh, wt - sh, aaV);
      mull = max(mull, sash);
    }
    mull *= 1.0 - fade;
    float lit = smoothstep(cellH - 0.015, cellH + 0.015, uLitFrac * (0.6 + 0.8 * fract(seed * 3.7)));
    float sharp = win * (1.0 - mull);
    gWin = mix(sharp, avg * 0.92, fade);
    gLit = mix(sharp * lit, avg * uLitFrac * (0.6 + 0.8 * fract(seed * 3.7)) * 0.4, fade);
    gTint = cellH;
    gWinY = clamp((yv - wb) / max(wt - wb, 0.01), 0.0, 1.0);
    float blindH = wHash12(vec2(cu, cv) + seed * 57.0 + 17.3);
    gBlind = blindH > 0.5 ? 1.0 - (blindH - 0.5) * 1.3 : 2.0;
    gSharp = 1.0 - fade;
    // Wall: base course, cornice band with a shadow line beneath, floor lines on concrete, coursing.
    vec3 wall = diffuseColor.rgb;
    float baseC = 1.0 - smoothstep(plinth - 0.03, plinth + 0.03, v);
    float cornice = smoothstep(wh - corn - 0.02, wh - corn + 0.02, v);
    float under = band(v, wh - corn - 0.28, wh - corn, 0.02);
    float fineFade = 1.0 - smoothstep(0.02, 0.06, px);
    if (look > 0.5) {
      ${LOOK_WALL_GLSL}
    } else {
    wall *= mix(1.0, m < 0.5 ? 0.78 : 0.86, baseC);
    if (m < 0.5) {
      // Rusticated granite base: horizontal joints.
      float j = abs(fract(v / 0.42) - 0.5);
      wall *= 1.0 - 0.18 * baseC * (1.0 - smoothstep(0.38, 0.47, j)) * (1.0 - fade);
    }
    wall *= mix(1.0, 1.07, cornice) * mix(1.0, 0.72, under);
    if (m > 1.5 && m < 2.5) {
      float slab = band(yv, 0.0, 0.1, aaV);
      wall *= 1.0 - 0.1 * slab;
    }
    float moulded = 1.0 - step(${CLASSIC_SHARE.toFixed(2)}, fract(seed * 3.9));
    if ((((m > 2.5 && m < 3.5 || m > 5.5) && moulded > 0.5) || (m > 0.5 && m < 1.5)) && wh > 1.6 * fh) {
      // String course at the first floor line, for the distance (near the camera building detail draws it, with
      // a real shadow under it).
      float aM = fwidth(v);
      float far = smoothstep(0.03, 0.08, px);
      wall *= mix(1.0, 1.06, band(v, fh - 0.16, fh + 0.04, aM) * far) * mix(1.0, 0.84, band(v, fh - 0.36, fh - 0.16, aM) * far);
    }
    if (m > 0.5 && m < 1.5) {
      // Coursing (77 mm) with staggered head joints, faded out while a course still spans 3+ pixels (finer
      // lines beat against the pixel grid into moire stripes).
      float brickFade = 1.0 - smoothstep(0.022, 0.035, px);
      float rowB = floor(v / 0.077);
      float course = abs(fract(v / 0.077) - 0.5);
      float head = abs(fract(u / 0.215 + 0.5 * mod(rowB, 2.0)) - 0.5);
      float joint = max(1.0 - smoothstep(0.36, 0.47, course), 1.0 - smoothstep(0.44, 0.49, head));
      wall *= 1.0 - 0.13 * joint * brickFade;
      wall *= 1.0 + (wHash12(vec2(floor(u / 0.215 + 0.5 * mod(rowB, 2.0)), rowB)) - 0.5) * 0.14 * brickFade;
      // Pale lintels and sills.
      float lint = (band(yv, wt, wt + 0.05, aaV) + band(yv, wb - 0.04, wb, aaV)) * band(xu, 0.5 - hw - 0.04, 0.5 + hw + 0.04, aaU) * zone;
      wall = mix(wall, vec3(0.62, 0.58, 0.52), lint * (1.0 - fade) * 0.8);
    } else if (m > 4.5 && m < 5.5) {
      float sh = abs(fract(v / 0.32) - 0.5);
      wall *= 1.0 - 0.16 * (1.0 - smoothstep(0.30, 0.48, sh)) * fineFade;
    } else if (m > 2.5 && m < 3.5) {
      // Painted trim round stucco windows.
      float trim = band(xu, 0.5 - hw - 0.05, 0.5 + hw + 0.05, aaU) * band(yv, wb - 0.05, wt + 0.05, aaV) * zone * (1.0 - blank);
      wall = mix(wall, vec3(0.78, 0.76, 0.72), trim * (1.0 - fade) * 0.5 * moulded * step(0.5, fract(seed * 5.3)));
    }
    }
    // Weathering reads as age, not dirt: a soft darkening at the foot, a little lighter toward the sky, and
    // faint vertical washes (rain running down from the cornice) instead of blotches. Concrete and modern
    // glass-and-panel blocks get about half the amount of the old stone, brick and stucco.
    float aged = (m > 1.5 && m < 2.5) || (m > 3.5 && m < 4.5) ? 0.5 : 1.0;
    wall *= (1.0 - 0.16 * aged * (1.0 - smoothstep(0.0, 1.6, v - foot))) * (0.96 + 0.06 * smoothstep(0.0, max(wh, 1.0), v));
    float wash = wFbm3(vec2(u * 0.45, v * 0.05) + seed * 40.0);
    float fromTop = 0.5 + 0.5 * smoothstep(0.0, max(wh, 1.0), v);
    wall *= 1.0 - 0.1 * aged * smoothstep(0.45, 0.85, wash) * fromTop;
    wall *= 1.0 + (wFbm3(vec2(u * 0.08, v * 0.1) + seed * 17.0) - 0.5) * 0.06 * aged;
    // Rain streaks: grime washed down from each sill, fading toward the window below.
    float dripX = band(xu, 0.5 - hw * 0.9, 0.5 + hw * 0.9, aaU) * (0.6 + 0.4 * wNoise(vec2(u * 7.0, seed * 50.0)));
    float drip = dripX * (1.0 - step(wb, yv)) * pow(clamp(yv / max(wb, 0.01), 0.0, 1.0), 2.0) * zone * (1.0 - blank);
    wall *= 1.0 - 0.08 * aged * drip * (1.0 - fade * 0.6);
    // Render and stone grain near the camera.
    if (look < 0.5 && (m > 1.5 && m < 3.5 || m < 0.5)) wall *= 1.0 + (wNoise(vec2(u, v) * 9.0 + seed) - 0.5) * 0.08 * fineFade;
    vec3 glass = (m > 3.5 && m < 4.5) ? vec3(0.035, 0.06, 0.07) : vec3(0.03, 0.036, 0.045);
    if (look > 0.5) { vec4 lk6 = lookTexel(look, 6); glass = mix(glass, lk6.rgb, lk6.w); }
    glass *= 1.0 - 0.3 * brut;
    glass *= 0.75 + 0.5 * cellH;
    if (fade < 1.0 && win > 0.0) {
      // Behind the glass: a room a little lighter low down, curtains drawn to the sides in some windows (not on
      // curtain-wall offices), blinds part-way down in others (the same line the night glow uses), and the
      // reveal: the glass is set back 10-20 cm, so the head and one jamb shade it.
      float pu = clamp((xu - (0.5 - hw)) / (2.0 * hw), 0.0, 1.0);
      float wM = 2.0 * hw * bay, hM = (wt - wb) * fh;
      float sx = pu * wM, sy = gWinY * hM;
      vec3 room = glass * (1.0 + 0.6 * (1.0 - gWinY) * fract(cellH * 13.0));
      float h3 = wHash12(vec2(cu, cv) + seed * 31.0 + 5.0);
      if (h3 < 0.34 && (m < 3.5 || m > 4.5) && brut < 0.5) {
        float cw = 0.12 + 0.2 * fract(h3 * 37.0);
        float cur = 1.0 - smoothstep(cw - 0.015, cw + 0.015, min(pu, 1.0 - pu));
        vec3 cc = mix(vec3(0.62, 0.56, 0.45), vec3(0.5, 0.2, 0.15), step(0.6, fract(h3 * 11.0)));
        cc = mix(cc, vec3(0.25, 0.32, 0.45), step(0.82, fract(h3 * 23.0)));
        float fold = 0.82 + 0.18 * sin(sx * 30.0) * (1.0 - smoothstep(0.01, 0.03, px));
        room = mix(room, cc * 0.3 * fold, cur);
      }
      float slat = mix(0.9, 0.78 + 0.22 * step(0.4, fract(sy / 0.07)), 1.0 - smoothstep(0.008, 0.025, px));
      room = mix(room, vec3(0.36, 0.35, 0.33) * slat, step(gBlind, gWinY));
      float rev = max(1.0 - smoothstep(0.02, 0.18, hM - sy), (1.0 - smoothstep(0.01, 0.12, sx)) * 0.7);
      room *= 1.0 - 0.6 * rev;
      glass = mix(glass, room, 1.0 - fade);
    }
    vec3 frame = (m < 0.5) ? vec3(0.32, 0.30, 0.27) : (m > 1.5 && m < 2.5) || (m > 3.5 && m < 4.5) ? vec3(0.16, 0.17, 0.18) : vec3(0.75, 0.73, 0.68);
    if (look > 0.5) frame = lk4.rgb;
    frame *= 1.0 - 0.55 * paneShade;
    vec3 winCol = mix(glass, frame, mull * win);
    diffuseColor.rgb = mix(wall, winCol, max(gWin, mull * win * (1.0 - fade)));
    // The reveal: wall render seen at its own angle, in place of the glass.
    diffuseColor.rgb = mix(diffuseColor.rgb, wall * revCol, rev * win);
    gWin *= 1.0 - rev * win;
    gLit *= 1.0 - rev * win;
    gRefl = 1.0 - 0.35 * paneShade;
#ifdef FACADE_SHOP
    if (shopIn > 0.5) {
      float top = shopTop, su = u - vShop.x;
      float aa = max(px, 0.01);
      float pil = 1.0 - band(fract(su / 5.6) * 5.6, 0.25, 5.35, aa);
      float gl = band(v, top - 3.3, top - 1.2, aa) * (1.0 - pil);
      float fas = band(v, top - 0.95, top - 0.3, aa);
      vec3 sw = diffuseColor.rgb * mix(0.8, 0.5, fas);
      diffuseColor.rgb = mix(sw, vec3(0.03, 0.035, 0.04), gl);
      gWin = gl;
      gLit = gl * 0.85;
      gTint = 0.3;
      gSharp = 0.0;
    }
#endif
  } else if (part < 1.5) {
    vec3 c = diffuseColor.rgb;
    // Roof vertices of the core shells carry their covering (ROOF_KIND) as -1 - kind in vInfo.x, the building's axis in y.
    float rk = vInfo.x < -0.5 ? floor(-vInfo.x - 0.5) : -1.0;
    float ax = vInfo.y;
    if (rk > 2.5 && (wn.y > 0.97 || rk > 4.5)) {
${ROOF_KIND_GLSL}
    } else if (wn.y < 0.97) {
      vec2 down = normalize(wn.xz + vec2(1e-5));
      float s = dot(vWPos.xz, down) / max(wn.y, 0.2);
      float t = dot(vWPos.xz, vec2(-down.y, down.x));
      float fs = fwidth(s);
      bool clay = rk > 0.5 ? rk < 1.5 : c.r > c.g * 1.6;
      float spacing = clay ? 0.34 : 0.26;
      float ss = fract(s / spacing);
      float rowFade = 1.0 - smoothstep(0.04, 0.14, fs / spacing);
      float course = mix(0.0, 1.0 - smoothstep(0.0, 0.2, ss), rowFade);
      c *= 1.0 - 0.22 * course;
      if (clay) {
        float rib = 0.5 + 0.5 * sin(t / 0.27 * 6.2831);
        c *= 1.0 - 0.12 * rib * rowFade;
        c *= mix(1.0, 0.9 + 0.2 * wHash12(vec2(floor(s / spacing), floor(t / 0.27))), rowFade);
        // Seen from further off: patches of re-laid and weathered tiles (a block of tiles each, so they hold
        // up a few hundred metres away), streaks of grime running down the slope, lichen-grey patches.
        float blk = wHash12(vec2(floor(s / 1.02), floor(t / 0.81)) + seed * 17.0);
        float blkFade = 1.0 - smoothstep(0.25, 0.6, fs / 1.02);
        c *= mix(1.0, 0.88 + 0.22 * blk, blkFade * (1.0 - rowFade * 0.5));
        float streak = wNoise(vec2(t * 1.3, s * 0.12) + seed * 23.0);
        c *= 1.0 - 0.12 * smoothstep(0.55, 0.85, streak);
        c = mix(c, c * vec3(0.92, 0.95, 0.9), smoothstep(0.6, 0.9, wFbm3(vWPos.xz * 0.09 + seed * 5.0)) * 0.6);
      } else {
        c *= 0.92 + 0.16 * wHash12(vec2(floor(s / spacing), floor(t / 0.5 + floor(s / spacing) * 0.5)));
      }
      c *= 0.9 + 0.12 * wFbm3(vWPos.xz * 0.15 + seed * 9.0);
      gRough = clay ? 0.75 : 0.85;
    } else {
      // Flat roof: membrane panels and gravel, with drain stains.
      float n1 = wFbm3(vWPos.xz * 0.12 + seed * 13.0);
      float n2 = wNoise(vWPos.xz * 2.3);
      c *= 0.86 + 0.22 * n1;
      c *= 1.0 + (n2 - 0.5) * 0.1;
      float seam = 1.0 - smoothstep(0.0, 0.03 + fwidth(vWPos.x), abs(fract(vWPos.x / 1.9) - 0.5) - 0.47);
      c *= 1.0 - 0.06 * seam * step(0.5, fract(seed * 9.1));
      gRough = 0.95;
    }
    diffuseColor.rgb = c;
  } else {
    diffuseColor.rgb *= 1.04;
  }
}
`;

/**
 * Contact darkening at the foot of walls (every tier, so medium and low get it without screen-space AO): the sky
 * and ground bounce reaching a wall fall off over its lowest ~2 m, where the ground and the street hide most of the
 * sky. Indirect light only, so sunlit wall bases stay bright and shaded ones go properly dark.
 */
const FACADE_BASE_AO = /* glsl */ `
#include <aomap_fragment>
if (mod(floor(vInfo.z + 0.5), 32.0) < 7.5) {
#ifdef FACADE_SEG
  float baseAO = mix(0.5, 1.0, smoothstep(0.0, 2.2, vFacade.y - vSeg.z));
#else
  float baseAO = mix(0.5, 1.0, smoothstep(0.0, 2.2, vFacade.y));
#endif
  reflectedLight.indirectDiffuse *= baseAO;
  reflectedLight.indirectSpecular *= baseAO;
}
`;

/** Sky reflection gain on the facade glass (on top of the scene's environment intensity). */
const GLASS_REFLECT = 2.6;

const FACADE_ROUGH = /* glsl */ `
#include <metalnessmap_fragment>
if (gRough >= 0.0) roughnessFactor = gRough;
roughnessFactor = mix(roughnessFactor, 0.1, gWin);
`;

const FACADE_EMIT = /* glsl */ `
#include <emissivemap_fragment>
{
  // Interior light, dim enough that lamps and landmarks stay the focus, and varied from pane to pane: amber lamps,
  // warm-white ceilings, some cool office panes and the odd coloured one (a TV, a string of lights).
  vec3 warm = mix(vec3(1.0, 0.56, 0.26), vec3(1.0, 0.7, 0.42), gTint);
  float wk = fract(gTint * 7.0);
  vec3 lc = wk < 0.45 ? warm : wk < 0.78 ? vec3(1.0, 0.84, 0.64) : wk < 0.93 ? vec3(0.8, 0.87, 1.0)
    : mix(vec3(0.55, 0.62, 1.0), vec3(1.0, 0.5, 0.62), step(0.965, wk));
  // Inside a pane: ceiling light makes the head brighter; some windows have a blind drawn part way, glowing
  // dimly through. Both fade out with the window detail.
  float paneK = (0.72 + 0.4 * gWinY) * mix(1.0, 0.28, step(gBlind, gWinY));
  paneK = mix(1.0, paneK, gSharp);
  totalEmissiveRadiance += lc * gLit * uNight * paneK * (0.4 + 0.75 * fract(gTint * 3.0));
  #ifdef USE_ENVMAP
  if (gWin > 0.001) {
    // Glass reflects the sky (stylised: a stronger Fresnel floor than real glass so panes read as glass, not
    // holes). Each pane is tilted a hair differently, so neighbours catch slightly different sky.
    vec3 vV = normalize(vViewPosition);
    vec3 upV = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
    vec3 nG = normalize(normal + upV * (gTint - 0.5) * 0.18 * gSharp);
    float ndv = clamp(dot(nG, vV), 0.0, 1.0);
    float fres = 0.16 + 0.84 * pow(1.0 - ndv, 4.0);
    vec3 refl = getIBLRadiance(vV, nG, 0.04);
    totalEmissiveRadiance += refl * fres * gWin * gRefl * ${GLASS_REFLECT.toFixed(2)};
  }
  #endif
  // Street-lamp light washing the lower walls.
  vec2 lUv = vec2((vWPos.x - uLampRect.x) / uLampRect.z, 1.0 - (vWPos.z - uLampRect.y) / uLampRect.w);
  float lamp = texture2D(uLampMap, lUv).r;
  float low = 1.0 - smoothstep(1.0, 7.0, vFacade.y);
  totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.64, 0.34) * lamp * lamp * low * 1.6 * uNight * (1.0 - gWin);
}
`;

let emptyLooks: LookTable | null = null;
const noLooks = () => (emptyLooks ??= lookTable([]));

/**
 * The facade material. `haze`: distant-haze fog curve instead of the engine fog (horizon skyline). `seg`: the
 * geometry has aSeg (each wall vertex's straight-run u range and where its wall starts), so windows that would wrap a
 * corner or stand in a lower roof are left out.
 * `looks`: the curated facades its aInfo.z codes point into.
 */
export function facadeMaterial(shared: SharedUniforms, haze = false, seg = false, shop = false, looks?: LookTable): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0 });
  mat.name = haze ? 'facade (horizon)' : 'facade';
  if (seg) mat.defines = shop ? { FACADE_SEG: '', FACADE_SHOP: '' } : { FACADE_SEG: '' };
  mat.onBeforeCompile = (s) => {
    s.uniforms.uNight = shared.env.uNight;
    s.uniforms.uHazeCap = shared.uHazeCap;
    s.uniforms.uNoiseLat = { value: noiseLatticeTexture() };
    s.uniforms.uLooks = { value: (looks ?? noLooks()).texture };
    s.uniforms.uHazeCapFar = shared.uHazeCapSet;
    s.uniforms.uHazeStretch = shared.uHazeStretch;
    s.uniforms.uLitFrac = shared.uLitFrac;
    if (shop) { s.uniforms.uFacadeReach = facadeReach; s.uniforms.uShopReach = shopReach; }
    s.uniforms.uSunDirF = shared.env.uSunDir;
    s.uniforms.uLampMap = shared.uLampMap;
    s.uniforms.uLampRect = shared.uLampRect;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\n${FACADE_VERT_PARS}`)
      .replace('#include <project_vertex>', FACADE_VERT);
    let f = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${FACADE_FRAG_PARS}${haze ? HAZE_GLSL : ''}`)
      .replace('#include <color_fragment>', FACADE_FRAG)
      .replace('#include <metalnessmap_fragment>', FACADE_ROUGH)
      .replace('#include <emissivemap_fragment>', FACADE_EMIT)
      .replace('#include <aomap_fragment>', FACADE_BASE_AO);
    if (haze) f = f.replace('#include <fog_fragment>', HAZE_FOG_FRAGMENT);
    s.fragmentShader = f;
  };
  mat.customProgramCacheKey = () => (haze ? 'facade-haze-v7' : seg ? (shop ? 'facade-seg-shop-v9' : 'facade-seg-v8') : 'facade-v7');
  return mat;
}

// ------------------------------------------------------------------------------------------------

/**
 * Painted-wall palette for unnamed stucco / generic buildings (Southside and North Side apartments): mostly creams,
 * beiges, tans and pale greys with a few muted colours, as the blocks look in street and drone photos.
 */
const RESIDENTIAL = [
  0xe6dcc6, 0xede7da, 0xd5c2a2, 0xc9c4b4, 0xd9d4c8, 0xcdb99b, 0xe0d0ac, 0xb9b6ab, 0xefece2, 0xbfa88a,
  0xd8c7b0, 0xc4ccca, 0xaeb5a4, 0xd9b8a0, 0xa7927a, 0xe3ddd0, 0xb7bfc4, 0xc8a98c, 0xdcd8cd, 0xc9b27e,
];

/** Wall colour for a building: the baked colour, nudged toward a painted palette on ordinary buildings. */
export function wallColorFor(b: Pick<Building, 'name' | 'mat' | 'wallColor' | 'wallSeen'>, seed: number): [number, number, number] {
  const base = linearRGB(b.wallColor);
  if (b.name || b.wallSeen || (b.mat !== MAT.stucco && b.mat !== MAT.generic)) return base;
  if (hash1(Math.floor(seed * 1e7) + 91) > 0.88) return base;
  const pick = linearRGB(RESIDENTIAL[Math.floor(hash1(Math.floor(seed * 1e7) + 57) * RESIDENTIAL.length)]);
  return [base[0] * 0.2 + pick[0] * 0.8, base[1] * 0.2 + pick[1] * 0.8, base[2] * 0.2 + pick[2] * 0.8];
}

/**
 * Painted stucco over the shops (Telegraph, Durant, Euclid): more colour than the plain apartments, weathered ochres,
 * brick reds, grey-greens and tans. Named, brick, granite, concrete and glass buildings keep their colour.
 */
const SHOP_STREET = [
  0xcda567, 0x6d8c88, 0xc88c6e, 0xe9dfc8, 0x9a5a46, 0xa8ae98, 0x8e9dab, 0xc9b27e, 0x7d6a70, 0xd6cdbb,
  0xd6ae8e, 0xe2d2a6, 0x8d4c40, 0xb9b2a2, 0xc7ac84, 0x7f8b94,
];

/** Telegraph-style paint: ochres, teals, corals, creams. Named stucco shop blocks (Moe's Books) are painted too. */
export function shopStreetColor(b: Pick<Building, 'name' | 'mat' | 'wallColor' | 'wallSeen'> & { landmark?: unknown }, seed: number): [number, number, number] {
  if (b.landmark || b.wallSeen || (b.mat !== MAT.stucco && b.mat !== MAT.generic)) return wallColorFor(b, seed);
  if (hash1(Math.floor(seed * 1e7) + 211) > 0.92) return wallColorFor(b, seed);
  const base = linearRGB(b.wallColor);
  const pick = linearRGB(SHOP_STREET[Math.floor(hash1(Math.floor(seed * 1e7) + 223) * SHOP_STREET.length)]);
  return [base[0] * 0.1 + pick[0] * 0.9, base[1] * 0.1 + pick[1] * 0.9, base[2] * 0.1 + pick[2] * 0.9];
}

/** Per-building colour jitter so neighbours with the same base colour still read as separate buildings. */
function jitter(rgb: [number, number, number], seed: number, amount: number): [number, number, number] {
  const k = 1 + (seed - 0.5) * amount;
  const warm = (hash1(Math.floor(seed * 1e6)) - 0.5) * amount * 0.5;
  return [rgb[0] * k * (1 + warm), rgb[1] * k, rgb[2] * k * (1 - warm)];
}

/** Walls of a plant room on a roof. */
const plantWall = (c: readonly number[]): [number, number, number] => [c[0] * 0.45 + 0.24, c[1] * 0.45 + 0.24, c[2] * 0.45 + 0.235];

interface Acc { pos: Float32Array[]; nor: Float32Array[]; fac: Float32Array[]; seg: Float32Array[]; shop: Uint16Array[]; col: Float32Array[]; info: Float32Array[]; idx: Uint32Array[]; nv: number }

function pointInRing(x: number, z: number, ring: readonly [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i], [xj, zj] = ring[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

function distToRing(x: number, z: number, ring: readonly [number, number][]): number {
  let best = Infinity;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, az] = ring[j], [bx, bz] = ring[i];
    const dx = bx - ax, dz = bz - az;
    const l2 = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
    best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t));
  }
  return best;
}

function ringArea(ring: readonly [number, number][]): number {
  let a = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) a += ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
  return Math.abs(a) / 2;
}

/** Direction (radians, in the xz plane) of a footprint's walls: length-weighted over its edges, modulo a right angle. */
export function mainAxis(ring: readonly (readonly [number, number])[]): number {
  let s = 0, c = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const dx = ring[i][0] - ring[j][0], dz = ring[i][1] - ring[j][1], l2 = dx * dx + dz * dz;
    if (l2 < 1e-6) continue;
    const a = Math.atan2(dz, dx) * 4;
    s += l2 * Math.sin(a); c += l2 * Math.cos(a);
  }
  return Math.atan2(s, c) / 4;
}

/** Rooftop units for data without surveyed ones: boxes on flat roofs of 200 m2 and up, deterministic per building. */
export function rooftopUnits(buildings: readonly Building[]): { x: number; y: number; z: number; sx: number; sy: number; sz: number; yaw: number }[] {
  const out: { x: number; y: number; z: number; sx: number; sy: number; sz: number; yaw: number }[] = [];
  for (const b of buildings) {
    if (b.landmark || b.roof !== ROOF.flat) continue;
    const area = ringArea(b.footprint);
    // Mid-size roofs (apartments, shops) get a vent box or two; big ones get the full set.
    if (area < 200) continue;
    const seed = buildingSeed(b);
    const n = Math.min(7, 1 + Math.floor((area / 900) * (0.5 + seed)));
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const [x, z] of b.footprint) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z); }
    // Align units with the longest footprint edge.
    let yaw = 0, best = 0;
    for (let i = 0, j = b.footprint.length - 1; i < b.footprint.length; j = i++) {
      const dx = b.footprint[i][0] - b.footprint[j][0], dz = b.footprint[i][1] - b.footprint[j][1];
      const l = Math.hypot(dx, dz);
      if (l > best) { best = l; yaw = Math.atan2(-dz, dx); }
    }
    let placed = 0;
    for (let k = 0; k < 24 && placed < n; k++) {
      const r1 = hash1(Math.floor(seed * 1e7) + k * 17), r2 = hash1(Math.floor(seed * 1e7) + k * 31 + 5), r3 = hash1(Math.floor(seed * 1e7) + k * 7 + 11);
      const x = minX + (maxX - minX) * r1, z = minZ + (maxZ - minZ) * r2;
      const big = area >= 450 && r3 > 0.8;
      const sx = big ? 5 + 4 * r3 : 1.6 + 2.6 * r1, sz = big ? 4 + 3 * r2 : 1.4 + 2.2 * r2, sy = big ? 2.6 : 1.1 + 0.9 * r3;
      if (!pointInRing(x, z, b.footprint)) continue;
      if (distToRing(x, z, b.footprint) < Math.max(sx, sz) * 0.75 + 1.5) continue;
      if (b.holes.some((h) => pointInRing(x, z, h) || distToRing(x, z, h) < Math.max(sx, sz))) continue;
      out.push({ x, y: b.top, z, sx, sy, sz, yaw });
      placed++;
    }
  }
  return out;
}

export function createBuildings(world: World, shared: SharedUniforms, opts: { rooftops: boolean; shopFronts?: readonly FrontLine[]; houses?: HousePlans }): Buildings {
  const group = new THREE.Group();
  group.name = 'buildings';
  // Suburbs share `material`; the core shells also carry wall-run ranges (aSeg) for their own variant.
  const material = facadeMaterial(shared);
  // Shop fronts (shopfronts.ts) leave out the painted ground-floor windows behind them (aShop per vertex).
  const shopLines = opts.shopFronts?.length ? linesByBuilding(opts.shopFronts) : null;
  const looks = lookTable(world.buildings);
  const segMaterial = facadeMaterial(shared, false, true, !!shopLines, looks);
  // Linear colour and covering per roof tint of the pack.
  const tints = (world.roofTints ?? []).map((t) => ({ rgb: linearRGB(t.color), kind: t.kind }));
  const isHouse = (i: number) => { const k = opts.houses?.plans.get(i)?.kind; return !!k && k !== 'apartment'; };
  const bInfo = world.buildings.map((b) => {
    const seed = buildingSeed(b);
    const wall = b.look || b.wallSeen ? linearRGB(b.wallColor) : jitter(shopLines?.has(b.index) ? shopStreetColor(b, seed) : wallColorFor(b, seed), seed, 0.14);
    return {
      // Wall height and colour per zone; plant rooms are plain rendered boxes, greyer than the building.
      zones: b.zones?.map((z) => ({
        wallH: Math.max(0.5, z.eave - b.base), blank: !!z.blank,
        wall: z.blank ? plantWall(wall) : z.wallColor !== undefined ? linearRGB(z.wallColor) : wall,
      })),
      seed,
      // Houses (houses.ts) are re-clad: their walls are painted as the planned material, not the baked one.
      mat: isHouse(b.index) ? b.mat : -1,
      look: looks.row(b),
      axis: mainAxis(b.footprint),
      fh: floorHeight(b),
      wallH: Math.max(0.5, b.eave - b.base),
      // Curated facades and roofs seen in the aerial photo keep their colour; only guesses are varied.
      wall,
      roof: b.roofKind !== undefined ? linearRGB(b.roofColor) : jitter(linearRGB(b.roofColor), hash1(Math.floor(seed * 1e6) + 3), 0.18),
      roofKind: b.roofKind ?? -1,
    };
  });

  // Merge chunks into ~600 m groups (fewer draw calls, still culled by area).
  const cell = 600;
  const groups = new Map<string, Acc>();
  const roofMeshes: THREE.Mesh[] = [];
  let triangles = 0;
  // House roofs (houses.ts) ride along as one more chunk, in its own colours where it has them.
  const houseChunks = new Set<MeshChunk>(opts.houses?.chunks ?? []);
  for (const chunk of [...world.shells, ...houseChunks]) {
    const split = splitShell(world.buildings, chunk, houseChunks.has(chunk) ? undefined : opts.houses?.roofless);
    if (split.roofs.length) {
      const rg = new THREE.BufferGeometry();
      rg.setAttribute('position', new THREE.BufferAttribute(chunk.position, 3));
      rg.setIndex(new THREE.BufferAttribute(split.roofs, 1));
      const rm = new THREE.Mesh(rg);
      rm.visible = false;
      rm.name = 'walkable roofs';
      roofMeshes.push(rm);
    }
    if (!split.keep.length) continue;
    triangles += split.keep.length / 3;
    const cx = (chunk.min[0] + chunk.max[0]) / 2, cz = (chunk.min[2] + chunk.max[2]) / 2;
    const key = `${Math.floor(cx / cell)},${Math.floor(cz / cell)}`;
    let acc = groups.get(key);
    if (!acc) { acc = { pos: [], nor: [], fac: [], seg: [], shop: [], col: [], info: [], idx: [], nv: 0 }; groups.set(key, acc); }
    const nv = chunk.position.length / 3;
    const col = new Float32Array(nv * 3);
    const info = new Float32Array(nv * 4);
    for (let v = 0; v < nv; v++) {
      const bi = bInfo[chunk.bid[v]];
      const zi = bi.zones?.[chunk.zone?.[v] ?? 0];
      const part = chunk.part[v];
      const own = houseChunks.has(chunk) ? (chunk as HouseChunk).color : null;
      const tint = part === PART.roof && chunk.tint?.[v] ? tints[chunk.tint[v]] : undefined;
      const c = own && own[v * 3] >= 0 ? own.subarray(v * 3, v * 3 + 3) : tint ? tint.rgb : part === PART.roof ? bi.roof : zi ? zi.wall : bi.wall;
      col[v * 3] = c[0]; col[v * 3 + 1] = c[1]; col[v * 3 + 2] = c[2];
      const kind = part === PART.roof ? (tint ? tint.kind : bi.roofKind) : -1;
      info[v * 4] = kind >= 0 ? -1 - kind : bi.fh;
      info[v * 4 + 1] = kind >= 0 ? bi.axis : zi ? zi.wallH : bi.wallH;
      info[v * 4 + 2] = zi?.blank && part === PART.wall ? facadeCode(MAT.stucco, part, 0) : facadeCode(bi.mat >= 0 ? bi.mat : chunk.mat[v], part, bi.look);
      info[v * 4 + 3] = bi.seed;
    }
    const idx = new Uint32Array(split.keep.length);
    for (let i = 0; i < idx.length; i++) idx[i] = split.keep[i] + acc.nv;
    acc.pos.push(chunk.position); acc.nor.push(chunk.normal); acc.fac.push(chunk.uv); acc.seg.push(wallRunRanges(world.buildings, chunk));
    if (shopLines) acc.shop.push(shopMask(chunk, shopLines));
    acc.col.push(col); acc.info.push(info); acc.idx.push(idx);
    acc.nv += nv;
  }
  const concat = (parts: Float32Array[]) => {
    const out = new Float32Array(parts.reduce((s, p) => s + p.length, 0));
    let o = 0;
    for (const p of parts) { out.set(p, o); o += p.length; }
    return out;
  };
  const geos: THREE.BufferGeometry[] = [];
  for (const [key, acc] of groups) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(concat(acc.pos), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(concat(acc.nor), 3));
    g.setAttribute('aFacade', new THREE.BufferAttribute(concat(acc.fac), 2));
    g.setAttribute('aSeg', new THREE.BufferAttribute(concat(acc.seg), 3));
    if (shopLines) {
      const sh = new Uint16Array(acc.shop.reduce((n, p) => n + p.length, 0));
      let so = 0;
      for (const p of acc.shop) { sh.set(p, so); so += p.length; }
      g.setAttribute('aShop', new THREE.BufferAttribute(sh, 3));
    }
    g.setAttribute('color', new THREE.BufferAttribute(concat(acc.col), 3));
    g.setAttribute('aInfo', new THREE.BufferAttribute(concat(acc.info), 4));
    const total = acc.idx.reduce((s, p) => s + p.length, 0);
    const index = new Uint32Array(total);
    let o = 0;
    for (const p of acc.idx) { index.set(p, o); o += p.length; }
    g.setIndex(new THREE.BufferAttribute(index, 1));
    g.computeBoundingSphere();
    geos.push(g);
    const mesh = new THREE.Mesh(g, segMaterial);
    mesh.name = `buildings ${key}`;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    group.add(mesh);
  }

  // Rooftop units.
  let rooftops: THREE.InstancedMesh | null = null;
  const units = !opts.rooftops ? [] : world.roofUnits?.filter((u) => !world.buildings[u.building]?.landmark) ?? rooftopUnits(world.buildings);
  if (units.length) {
    const box = new THREE.BoxGeometry(1, 1, 1);
    box.translate(0, 0.5, 0);
    const um = new THREE.MeshStandardMaterial({ color: 0xb9bab4, roughness: 0.6, metalness: 0.25 });
    um.name = 'rooftop units';
    rooftops = new THREE.InstancedMesh(box, um, units.length);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3();
    const c = new THREE.Color();
    units.forEach((u, i) => {
      q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, u.yaw);
      rooftops!.setMatrixAt(i, m4.compose(p.set(u.x, u.y - 0.05, u.z), q, s.set(u.sx, u.sy, u.sz)));
      const k = 0.8 + 0.3 * hash1(i * 13 + 7);
      rooftops!.setColorAt(i, c.setRGB(k, k, k * 0.98));
    });
    rooftops.name = 'rooftop units';
    rooftops.castShadow = true;
    rooftops.receiveShadow = true;
    rooftops.computeBoundingSphere();
    group.add(rooftops);
  }

  return {
    group,
    roofMeshes,
    material,
    rooftops,
    triangles,
    seed: (bid) => bInfo[bid].seed,
    wallColor: (bid, zone = 0) => bInfo[bid].zones?.[zone]?.wall ?? bInfo[bid].wall,
    setDetail() { /* the facade shader fades its own detail by distance */ },
    dispose() {
      geos.forEach((g) => g.dispose());
      roofMeshes.forEach((m) => m.geometry.dispose());
      material.dispose();
      segMaterial.dispose();
      looks.texture.dispose();
      if (rooftops) { rooftops.geometry.dispose(); (rooftops.material as THREE.Material).dispose(); rooftops.dispose(); }
    },
  };
}
