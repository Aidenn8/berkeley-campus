/**
 * Crowd materials: three's standard material (so people are lit by the sun, sky light and fog like the rest
 * of the world) with the pose applied in the vertex shader. Each limb part turns about its joint by the
 * per-instance joint angles from anim.ts; colours come from the per-instance packed palette by the vertex's
 * colour slot; street-lamp pools light people at night (shared lamp map, as the world materials do), and a
 * soft rim keeps silhouettes readable, matching the player character.
 */
import * as THREE from 'three';
import { DIM } from '../../character/skeleton';
import type { SharedUniforms } from '../../world/uniforms';
import { BIKE } from './anim';
import { BROW_CENTERS, EYE_CENTERS, HEAD_CENTER } from './body';

const f = (x: number) => x.toFixed(4);

const POSE_GLSL = /* glsl */ `
attribute vec3 aRig; // colour slot, body part, joint weight
attribute vec4 iA;
attribute vec4 iB;
attribute vec4 iC;
attribute vec4 iD;
attribute vec4 iCol0;
attribute vec4 iCol1;
varying vec3 vCrowdW;

mat3 cRotX(float a) { float c = cos(a), s = sin(a); return mat3(1.0, 0.0, 0.0, 0.0, c, s, 0.0, -s, c); }
mat3 cRotY(float a) { float c = cos(a), s = sin(a); return mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c); }
mat3 cRotZ(float a) { float c = cos(a), s = sin(a); return mat3(c, s, 0.0, -s, c, 0.0, 0.0, 0.0, 1.0); }

vec3 cUnpack(float c) {
  float r = floor(c / 65536.0);
  float g = floor((c - r * 65536.0) / 256.0);
  float b = c - r * 65536.0 - g * 256.0;
  return pow(vec3(r, g, b) / 255.0, vec3(2.2));
}

const float HIP_X = ${f(DIM.hipX)};
const float HIP_Y = ${f(DIM.hipJointY)};
const float KNEE_Y = ${f(DIM.hipJointY - DIM.thigh)};
const float ANK_Y = ${f(DIM.ankleY)};
const float ARM_X = ${f(DIM.armX)};
const float SH_Y = ${f(DIM.armY)};
const float EL_Y = ${f(DIM.armY - DIM.upperArm)};
const float WAIST_Y = ${f(DIM.spineY)};
const float NECK_Y = 1.42;
const vec3 HEAD_C = vec3(${f(HEAD_CENTER[0])}, ${f(HEAD_CENTER[1])}, ${f(HEAD_CENTER[2])});
const vec3 HEAD_R = vec3(${f(DIM.headR[0])}, ${f(DIM.headR[1])}, ${f(DIM.headR[2])});
const vec3 EYE_L = vec3(${EYE_CENTERS[0].map(f).join(', ')});
const vec3 EYE_R = vec3(${EYE_CENTERS[1].map(f).join(', ')});
const vec3 BROW_L = vec3(${BROW_CENTERS[0].map(f).join(', ')});
const vec3 BROW_R = vec3(${BROW_CENTERS[1].map(f).join(', ')});

// Two per-person 0..1 numbers for the face, from the colours (no spare instance attribute needed).
vec2 faceSeed() {
  float a = fract(mod(iCol0.x, 997.0) * 0.6180 + mod(iCol0.y, 991.0) * 0.4142 + mod(iCol1.y, 983.0) * 0.2710);
  return vec2(a, fract(a * 7.13 + mod(iCol0.z, 977.0) * 0.1732));
}

// Style word (appearance.ts): bits 0-2 hair, 3-4 hat, 5-6 top, 7-8 bottoms, 9-10 bag, 11 phone, 12 cup.
int cStyle() { return int(iCol1.z + 0.5); }

// Which optional pieces (VAR in body.ts) this person has.
bool crowdShown(int v, int st) {
  if (v <= 1) return true;
  int hair = st & 7, hat = (st >> 3) & 3, top = (st >> 5) & 3, bag = (st >> 9) & 3;
  if (v == 2) return hair == 0 && hat == 0;
  if (v == 3) return hair == 2;
  if (v == 4) return hair == 3 && hat != 2;
  if (v == 5) return hair == 5 && hat != 2;
  if (v == 6) return hat == 1;
  if (v == 7) return hat == 2;
  if (v == 9) return top == 2;
  if (v == 10) return top == 3;
  if (v == 11) return bag == 1;
  if (v == 12) return bag == 2;
  if (v == 13) return (st & 2048) != 0;
  if (v == 14) return (st & 4096) != 0;
  if (v == 8) { vec2 fs = faceSeed(); return fract(fs.x * 3.71 + fs.y) < 0.16; }
  return false;
}

// Hair shell per style, as the player's hairShell (src/character/body.ts): a = scale, front, side, back
// hairline heights; b = bumps, bump frequency, fringe (sign = parting side), extra height on top.
void hairParams(int hair, out vec4 a, out vec4 b) {
  if (hair == 1) { a = vec4(1.028, 0.5, 0.05, -0.45); b = vec4(0.0); }
  else if (hair == 2) { a = vec4(1.09, 0.5, -0.25, -0.75); b = vec4(0.0, 1.0, -0.16, 0.05); }
  else if (hair == 3) { a = vec4(1.05, 0.55, 0.0, -0.5); b = vec4(0.0, 1.0, 0.0, 0.04); }
  else if (hair == 4) { a = vec4(1.15, 0.48, -0.1, -0.55); b = vec4(0.06, 10.0, 0.0, 0.1); }
  else if (hair == 5) { a = vec4(1.06, 0.55, -0.05, -0.55); b = vec4(0.0, 1.0, 0.0, 0.04); }
  else { a = vec4(1.085, 0.42, 0.0, -0.5); b = vec4(0.018, 11.0, 0.24, 0.06); }
}
// Under a hat the hair is squashed a little and the hat grows a little, per style.
vec2 hatFit(int hair) {
  if (hair == 1) return vec2(0.98, 1.0);
  if (hair == 2 || hair == 5) return vec2(1.01, 0.97);
  if (hair == 3) return vec2(1.0, 0.98);
  if (hair == 4) return vec2(1.05, 0.92);
  return vec2(1.0, 0.96);
}
// How far below the hairline a unit direction on the head is (> 0: face and neck, < 0: under the hair).
float hairBelow(vec3 d, vec4 a, vec4 b) {
  float hz = max(1e-6, length(d.xz));
  float fr = max(0.0, -d.z) / hz, bk = max(0.0, d.z) / hz;
  float line = a.z + (a.y - a.z) * fr * sqrt(fr) + (a.w - a.z) * bk;
  if (b.z != 0.0 && d.z < 0.0) {
    float ang = atan(d.x, -d.z);
    float sweep = 0.5 + 0.5 * tanh((ang - 0.25) * -3.0 * sign(b.z));
    float tips = 0.75 + 0.25 * abs(sin(ang * 8.0));
    line -= abs(b.z) * fr * (0.25 + 0.75 * sweep) * tips;
  }
  return line - d.y;
}
vec3 hairShape(vec3 u, int hair, int hat) {
  vec4 a; vec4 b;
  hairParams(hair, a, b);
  vec3 d = normalize(u);
  float k = a.x + b.x * sin(b.y * d.x + 1.3) * sin(b.y * d.y + 0.7) * sin(b.y * d.z + 2.1);
  vec3 q = u;
  if (d.y > 0.0) q.y *= 1.0 + b.w * d.y;
  float below = hairBelow(d, a, b);
  if (below > 0.0) k = 0.9 + (k - 0.9) * max(0.0, 1.0 - below / 0.12);
  q *= k;
  if (hat != 0) { float f = hatFit(hair).y; if (f < 1.0) q *= vec3(f, f * 0.96, f); }
  return q;
}
// The skull under the hair sits a little smaller, so its corners never poke through the low-poly shell.
vec3 skullUnderHair(vec3 u, int hair) {
  vec4 a; vec4 b;
  hairParams(hair, a, b);
  float below = hairBelow(normalize(u), a, b);
  return u * (1.0 - 0.09 * clamp(-below / 0.1, 0.0, 1.0));
}

void crowdPose(inout vec3 p, inout vec3 n) {
  int part = int(aRig.y + 0.5);
  int code = int(aRig.x + 0.5);
  int v = code / 32;
  int slot = code - v * 32;
  int st = cStyle();
  // Pieces this person doesn't have fold away to a point inside the body.
  if (!crowdShown(v, st)) { p = vec3(0.0, 1.1, 0.0); return; }
  int hair = st & 7, hat = (st >> 3) & 3, top = (st >> 5) & 3, bot = (st >> 7) & 3;
  if (v == 1) p = HEAD_C + hairShape((p - HEAD_C) / HEAD_R, hair, hat) * HEAD_R;
  else if (v == 0 && part == 2 && slot == 0 && p.y > HEAD_C.y - 0.12) {
    vec3 u = (p - HEAD_C) / HEAD_R;
    if (abs(length(u) - 1.0) < 0.03) p = HEAD_C + skullUnderHair(u, hair) * HEAD_R;
  }
  else if (v == 6 || v == 7) p = HEAD_C + (p - HEAD_C) * hatFit(hair).x;
  else if (v == 4 && hat == 1) p += vec3(0.0, -0.105, 0.05);
  // Garments from one shape: hoodies and jackets puff out, tees bare the forearm, shorts bare the shin.
  if (top >= 2) {
    if (part <= 1 && (slot == 2 || slot == 28 || slot == 29)) p += n * 0.012;
    else if (part >= 3 && part <= 6 && (slot == 2 || slot == 8 || slot == 27)) p += n * 0.004;
  } else if (top == 0 && (slot == 8 || slot == 27)) {
    vec2 ax = vec2(p.x < 0.0 ? -ARM_X : ARM_X, 0.0);
    p.xz = ax + (p.xz - ax) * 0.78;
  }
  if (part >= 7 && part <= 12 && (slot == 9 || slot == 11)) {
    float f = bot == 1 ? (slot == 9 ? 0.72 : 0.6) : (bot == 2 && slot == 11 ? 0.72 : 1.0);
    vec2 ax = vec2(p.x < 0.0 ? -HIP_X : HIP_X, 0.0);
    p.xz = ax + (p.xz - ax) * f;
  }
  // Faces differ close up: eye size and shape, brow height, thickness and slant.
  if (slot == 6 || slot == 16 || slot == 17) {
    vec2 fs = faceSeed();
    bool l = p.x < 0.0;
    if (slot == 17) {
      vec3 c = l ? BROW_L : BROW_R;
      float tilt = (fs.x - 0.5) * 0.55 * (l ? -1.0 : 1.0);
      vec3 q = p - c;
      q.y *= 0.7 + 0.8 * fract(fs.x * 3.7);
      q.xy = mat2(cos(tilt), sin(tilt), -sin(tilt), cos(tilt)) * q.xy;
      p = c + q + vec3(0.0, 0.014 * (fs.y - 0.35), 0.0);
    } else {
      vec3 c = l ? EYE_L : EYE_R;
      float es = 0.8 + 0.4 * fs.x, eh = 0.82 + 0.32 * fs.y;
      p = c + (p - c) * vec3(es, es * eh, 1.0);
    }
  }
  // Secondary motion. Walkers' hips bob (iD.x); the bag hangs from the straps and follows a little behind, and
  // turns less than the chest; a ponytail or long hair swings after the head.
  bool upright = iD.x > -0.12;
  if (part == 13 && upright) {
    float back = smoothstep(0.06, 0.16, p.z);
    float lag = (iD.x + 0.03) * back;
    p.y -= 0.5 * lag;
    p.z += 0.25 * lag;
    mat3 T = cRotY(-iC.y * 0.45 * back);
    vec3 sp = vec3(0.0, SH_Y, 0.0);
    p = T * (p - sp) + sp; n = T * n;
  }
  if ((v == 5 || v == 3) && upright) {
    vec3 piv = HEAD_C + vec3(0.0, 0.03, HEAD_R.z * 0.9);
    float wt = clamp((piv.y - p.y) / 0.28, 0.0, 1.0) * (p.z > HEAD_C.z ? 1.0 : 0.35) * (v == 5 ? 1.0 : 0.45);
    mat3 S = cRotY(-iC.y * 2.4 * wt) * cRotX((iD.x + 0.03) * 3.5 * wt - iC.w * 0.3 * wt);
    p = S * (p - piv) + piv; n = S * n;
  }
  float w = aRig.z;
  if (part >= 7 && part <= 12) {
    bool left = part <= 9;
    int seg = part - (left ? 7 : 10);
    float hip = left ? iA.x : iA.z;
    float knee = left ? iA.y : iA.w;
    float sx = left ? -HIP_X : HIP_X;
    vec3 hp = vec3(sx, HIP_Y, 0.0), kp = vec3(sx, KNEE_Y, 0.0), ap = vec3(sx, ANK_Y, 0.0);
    if (seg == 2) { mat3 R = cRotX(-(hip + knee) * 0.85); p = R * (p - ap) + ap; n = R * n; }
    if (seg >= 1) { mat3 R = cRotX(seg == 1 ? knee * w : knee); p = R * (p - kp) + kp; n = R * n; }
    mat3 R = cRotX(hip); p = R * (p - hp) + hp; n = R * n;
  } else if (part >= 3 && part <= 6) {
    bool left = part <= 4;
    float sh = left ? iB.x : iB.z;
    float el = left ? iB.y : iB.w;
    float sx = left ? -ARM_X : ARM_X;
    vec3 sp = vec3(sx, SH_Y, 0.0), ep = vec3(sx, EL_Y, 0.0);
    if (part == 4 || part == 6) {
      mat3 R = cRotX(el * w); p = R * (p - ep) + ep; n = R * n;
      // A phone (right) or a cup (left) is held in front of the body: the upper arm turns in.
      float tw = part == 6 ? ((st & 2048) != 0 ? 0.55 : 0.0) : ((st & 4096) != 0 ? -0.3 : 0.0);
      if (tw != 0.0) { mat3 T = cRotY(tw * w); p = T * (p - ep) + ep; n = T * n; }
    }
    mat3 R = cRotX(sh) * cRotZ(left ? -iD.z : iD.z);
    p = R * (p - sp) + sp; n = R * n;
  }
  if (part == 2) {
    vec3 np = vec3(0.0, NECK_Y, 0.0);
    mat3 R = cRotY(iC.z) * cRotX(-iC.w);
    p = R * (p - np) + np; n = R * n;
  }
  if (part >= 1 && part <= 6 || part == 13) {
    float k = part == 1 ? w : 1.0;
    vec3 wp = vec3(0.0, WAIST_Y, 0.0);
    mat3 R = cRotY(iC.y * k) * cRotX(iC.x * k);
    p = R * (p - wp) + wp; n = R * n;
    // A slight squash as the body settles onto each step (lowest hips), a stretch at the top of the stride.
    if (upright) {
      float sq = clamp(iD.x + 0.03, -0.04, 0.02) * 0.8 * k;
      p.y = wp.y + (p.y - wp.y) * (1.0 + sq);
      p.xz *= 1.0 - 0.45 * sq;
    }
  }
  p.y += iD.x;
  p.z += iD.y;
  mat3 Rr = cRotZ(-iD.w);
  p = Rr * p; n = Rr * n;
}

float cLum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
// Darker shade of a light colour, lighter of a dark one (as the player's accent colours).
vec3 cShade(vec3 c, float a) { return cLum(c) > 0.07 ? c * (1.0 - 2.4 * a) : c * (1.0 + 4.0 * a) + 0.08 * a; }

vec3 crowdColor() {
  int code = int(aRig.x + 0.5);
  int slot = code - (code / 32) * 32;
  int st = cStyle();
  int top = (st >> 5) & 3, bot = (st >> 7) & 3;
  vec3 skin = cUnpack(iCol0.x);
  const vec3 WHITE = vec3(0.9, 0.88, 0.82);
  if (slot == 0) return skin;
  if (slot == 1) return cUnpack(iCol0.y);
  vec3 topC = cUnpack(iCol0.z);
  if (slot == 2 || slot == 30) return topC;
  vec3 botC = cUnpack(iCol0.w);
  if (slot == 3) return botC;
  vec3 shoe = cUnpack(iCol1.x);
  if (slot == 4) return shoe;
  if (slot == 5) return cUnpack(iCol1.y);
  if (slot == 6) return vec3(0.017, 0.011, 0.009);
  if (slot == 7) return cLum(shoe) > 0.55 ? vec3(0.72, 0.68, 0.6) : vec3(0.88, 0.85, 0.79);
  if (slot == 8) return top >= 1 ? topC : skin;
  if (slot == 9) return bot == 1 ? skin : botC;
  if (slot == 10) return cShade(topC, 0.1);
  if (slot == 11) return bot == 1 ? WHITE : bot == 2 ? cShade(botC, 0.1) : botC;
  if (slot == 12) return cShade(cUnpack(iCol1.y), 0.13);
  if (slot == 13) return cUnpack(iCol1.w);
  if (slot == 14) return cShade(cUnpack(iCol1.w), 0.1);
  if (slot == 15) return mix(skin, vec3(0.067, 0.012, 0.012), 0.72);
  if (slot == 16) return vec3(1.0);
  if (slot == 17) return cShade(cUnpack(iCol0.y), 0.1);
  if (slot == 18) return mix(skin, vec3(1.0, 0.147, 0.147), 0.3);
  if (slot == 19) return bot == 1 ? WHITE : botC;
  if (slot == 20) return cLum(topC) > 0.5 ? vec3(0.32, 0.33, 0.35) : WHITE;
  if (slot == 21) return cLum(topC) > 0.5 ? vec3(0.025, 0.027, 0.034) : vec3(0.5, 0.49, 0.46);
  if (slot == 22) return vec3(0.012, 0.012, 0.014);
  if (slot == 23) return vec3(0.12, 0.19, 0.32);
  if (slot == 24) return vec3(0.83, 0.79, 0.7);
  if (slot == 25) return vec3(0.03, 0.028, 0.028);
  if (slot == 26) return cLum(shoe) > 0.55 ? cShade(shoe, 0.08) : mix(shoe, WHITE, 0.4);
  if (slot == 27) return top >= 1 ? cShade(topC, 0.1) : skin;
  if (slot == 28) return top == 2 ? cShade(topC, 0.1) : topC;
  if (slot == 29) return top <= 1 ? cShade(topC, 0.1) : topC;
  if (slot == 31) return cShade(topC, 0.2);
  return skin;
}
`;

const BIKE_GLSL = /* glsl */ `
attribute float aPart;
attribute float aTone;
attribute vec4 iBike; // crank, wheel angle, lean, frame colour
varying vec3 vCrowdW;
mat3 cRotX(float a) { float c = cos(a), s = sin(a); return mat3(1.0, 0.0, 0.0, 0.0, c, s, 0.0, -s, c); }
mat3 cRotZ(float a) { float c = cos(a), s = sin(a); return mat3(c, s, 0.0, -s, c, 0.0, 0.0, 0.0, 1.0); }
vec3 cUnpack(float c) {
  float r = floor(c / 65536.0);
  float g = floor((c - r * 65536.0) / 256.0);
  float b = c - r * 65536.0 - g * 256.0;
  return pow(vec3(r, g, b) / 255.0, vec3(2.2));
}
void bikePose(inout vec3 p, inout vec3 n) {
  int part = int(aPart + 0.5);
  if (part == 1 || part == 2) {
    vec3 c = vec3(0.0, ${f(BIKE.wheelR)}, part == 1 ? ${f(BIKE.frontZ)} : ${f(BIKE.rearZ)});
    mat3 R = cRotX(-iBike.y); p = R * (p - c) + c; n = R * n;
  } else if (part == 3) {
    vec3 c = vec3(0.0, ${f(BIKE.bbY)}, ${f(BIKE.bbZ)});
    mat3 R = cRotX(-iBike.x); p = R * (p - c) + c; n = R * n;
  }
  mat3 Rr = cRotZ(-iBike.z);
  p = Rr * p; n = Rr * n;
}
vec3 bikeColor() {
  int tone = int(aTone + 0.5);
  if (tone == 0) return cUnpack(iBike.w);
  if (tone == 1) return vec3(0.02, 0.02, 0.022);
  if (tone == 2) return vec3(0.45, 0.46, 0.47);
  return vec3(0.025, 0.025, 0.026);
}
`;

/** Night lamp light (as the landmark materials) and the player's soft rim. */
const FRAG_PARS = /* glsl */ `
uniform sampler2D uCrowdLampMap;
uniform vec4 uCrowdLampRect;
uniform float uCrowdNight;
varying vec3 vCrowdW;
`;
const FRAG_EMIT = /* glsl */ `
#include <emissivemap_fragment>
if (uCrowdNight > 0.01) {
  vec2 lUv = vec2((vCrowdW.x - uCrowdLampRect.x) / uCrowdLampRect.z, 1.0 - (vCrowdW.z - uCrowdLampRect.y) / uCrowdLampRect.w);
  float lamp = texture2D(uCrowdLampMap, lUv).r;
  // The lamp is overhead: tops of heads and shoulders catch it, fronts get some, undersides little.
  float lampUp = dot(normal, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz));
  float lampShade = 0.3 + 0.7 * clamp(0.55 + 0.6 * lampUp, 0.0, 1.0);
  totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.7, 0.4) * lamp * lamp * 1.45 * lampShade * uCrowdNight;
}
`;
const FRAG_RIM = /* glsl */ `
#include <lights_fragment_end>
{
  float rimF = 1.0 - saturate(dot(geometryNormal, geometryViewDir));
  reflectedLight.indirectDiffuse *= 1.0 + 0.9 * rimF * rimF * rimF;
  // Night (as the player, src/character/nightLight.ts): a soft cool rim and a small lift, so people between lamp
  // pools read as shapes rather than black cut-outs.
  if (uCrowdNight > 0.01) {
    float nr = rimF * rimF * (0.35 + 0.65 * rimF);
    vec3 edge = diffuseColor.rgb * 0.55 + vec3(0.045, 0.06, 0.09);
    totalEmissiveRadiance += (edge * vec3(0.55, 0.68, 1.0) * nr * 0.32 + diffuseColor.rgb * vec3(0.05, 0.058, 0.075)) * uCrowdNight;
  }
}
`;
const WORLD_POS = /* glsl */ `
#include <project_vertex>
#ifdef USE_INSTANCING
vCrowdW = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
#else
vCrowdW = (modelMatrix * vec4(transformed, 1.0)).xyz;
#endif
`;

function lampUniforms(s: { uniforms: Record<string, THREE.IUniform> }, shared: SharedUniforms): void {
  s.uniforms.uCrowdLampMap = shared.uLampMap;
  s.uniforms.uCrowdLampRect = shared.uLampRect;
  s.uniforms.uCrowdNight = shared.env.uNight;
}

export function crowdMaterial(shared: SharedUniforms): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0 });
  m.name = 'crowd';
  m.onBeforeCompile = (s) => {
    lampUniforms(s, shared);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\n${POSE_GLSL}`)
      .replace('#include <color_vertex>', 'vColor = vec4(crowdColor(), 1.0);')
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(normal);\nvec3 crowdP = vec3(position);\ncrowdPose(crowdP, objectNormal);\n#ifdef USE_TANGENT\nvec3 objectTangent = vec3(tangent.xyz);\n#endif')
      .replace('#include <begin_vertex>', 'vec3 transformed = crowdP;')
      .replace('#include <project_vertex>', WORLD_POS);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${FRAG_PARS}`)
      .replace('#include <emissivemap_fragment>', FRAG_EMIT)
      .replace('#include <lights_fragment_end>', FRAG_RIM);
  };
  m.customProgramCacheKey = () => 'crowd-3';
  return m;
}

/**
 * Shadow pass: a person (or bike) standing outside the shadow camera's box can't throw a shadow into it. The test
 * runs before the pose (the same answer for every vertex of an instance), so the crowd beyond the near box skips
 * its skinning in that pass and is moved outside the clip volume.
 */
const SHADOW_BOX_TEST = /* glsl */ `
bool shadowOut;
{
  vec4 oc = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(0.0, 1.0, 0.0, 1.0);
  vec2 lim = 1.0 + 3.0 * vec2(abs(projectionMatrix[0][0]), abs(projectionMatrix[1][1]));
  shadowOut = abs(oc.x / oc.w) > lim.x || abs(oc.y / oc.w) > lim.y;
}
`;
const SHADOW_BOX_CULL = '#include <project_vertex>\nif (shadowOut) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);';

/** Shadow pass material: same pose, depth only. */
export function crowdDepthMaterial(): THREE.MeshDepthMaterial {
  const m = new THREE.MeshDepthMaterial();
  m.name = 'crowd-depth';
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\n${POSE_GLSL}`)
      .replace('#include <begin_vertex>', `vec3 transformed = vec3(position);\n${SHADOW_BOX_TEST}\nif (!shadowOut) { vec3 nn = vec3(normal); crowdPose(transformed, nn); }`)
      .replace('#include <project_vertex>', SHADOW_BOX_CULL);
  };
  m.customProgramCacheKey = () => 'crowd-depth-4';
  return m;
}

export function bikeMaterial(shared: SharedUniforms): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.25 });
  m.name = 'crowd-bike';
  m.onBeforeCompile = (s) => {
    lampUniforms(s, shared);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\n${BIKE_GLSL}`)
      .replace('#include <color_vertex>', 'vColor = vec4(bikeColor(), 1.0);')
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(normal);\nvec3 crowdP = vec3(position);\nbikePose(crowdP, objectNormal);\n#ifdef USE_TANGENT\nvec3 objectTangent = vec3(tangent.xyz);\n#endif')
      .replace('#include <begin_vertex>', 'vec3 transformed = crowdP;')
      .replace('#include <project_vertex>', WORLD_POS);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${FRAG_PARS}`)
      .replace('#include <emissivemap_fragment>', FRAG_EMIT);
  };
  m.customProgramCacheKey = () => 'crowd-bike-1';
  return m;
}

export function bikeDepthMaterial(): THREE.MeshDepthMaterial {
  const m = new THREE.MeshDepthMaterial();
  m.name = 'crowd-bike-depth';
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\n${BIKE_GLSL}`)
      .replace('#include <begin_vertex>', `vec3 transformed = vec3(position);\n${SHADOW_BOX_TEST}\nif (!shadowOut) { vec3 nn = vec3(0.0, 1.0, 0.0); bikePose(transformed, nn); }`)
      .replace('#include <project_vertex>', SHADOW_BOX_CULL);
  };
  m.customProgramCacheKey = () => 'crowd-bike-depth-2';
  return m;
}
