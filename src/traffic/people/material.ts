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
import { HAIR_SCALE, HEAD_CENTER } from './body';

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

void crowdPose(inout vec3 p, inout vec3 n) {
  int part = int(aRig.y + 0.5);
  int slot = int(aRig.x + 0.5);
  int style = int(iCol1.z + 0.5);
  // Pieces this person doesn't have fold away to a point inside the body.
  bool hide = (slot == 10 && (style & 4) == 0) || (slot == 11 && (style & 8) == 0)
    || ((slot == 12 || part == 13) && (style & 16) == 0) || (slot == 14 && (style & 32) == 0);
  if (hide) { p = vec3(0.0, 1.1, 0.0); return; }
  // Buzz cuts: the hair shell sits tight on the skull.
  if (part == 2 && (slot == 1 || slot == 13) && (style & 64) != 0 && length((p - HEAD_C) / HEAD_R) > ${f((1 + HAIR_SCALE) / 2)}) {
    p = HEAD_C + (p - HEAD_C) * 0.957;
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
    if (part == 4 || part == 6) { mat3 R = cRotX(el * w); p = R * (p - ep) + ep; n = R * n; }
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
  }
  p.y += iD.x;
  p.z += iD.y;
  mat3 Rr = cRotZ(-iD.w);
  p = Rr * p; n = Rr * n;
}

vec3 crowdColor() {
  int slot = int(aRig.x + 0.5);
  int style = int(iCol1.z + 0.5);
  vec3 skin = cUnpack(iCol0.x);
  if (slot == 0) return skin;
  if (slot == 1 || slot == 10 || slot == 11) return cUnpack(iCol0.y);
  if (slot == 2) return cUnpack(iCol0.z);
  if (slot == 3) return cUnpack(iCol0.w);
  if (slot == 4) return cUnpack(iCol1.x);
  if (slot == 5) return cUnpack(iCol1.y);
  if (slot == 6) return vec3(0.018, 0.014, 0.013);
  if (slot == 7) return vec3(0.82, 0.8, 0.76);
  if (slot == 8) return (style & 1) != 0 ? cUnpack(iCol0.z) : skin;
  if (slot == 9) return (style & 2) != 0 ? cUnpack(iCol0.w) : skin;
  if (slot == 12) return cUnpack(iCol1.y) * 0.55;
  if (slot == 13) return (style & 32) != 0 ? cUnpack(iCol1.w) : cUnpack(iCol0.y);
  if (slot == 14) return cUnpack(iCol1.w) * 0.8;
  if (slot == 15) return skin * vec3(0.55, 0.3, 0.28);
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
  totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.7, 0.4) * lamp * lamp * 1.45 * uCrowdNight;
}
`;
const FRAG_RIM = /* glsl */ `
#include <lights_fragment_end>
{
  float rimF = 1.0 - saturate(dot(geometryNormal, geometryViewDir));
  reflectedLight.indirectDiffuse *= 1.0 + 0.9 * rimF * rimF * rimF;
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
  m.customProgramCacheKey = () => 'crowd-1';
  return m;
}

/** Shadow pass material: same pose, depth only. */
export function crowdDepthMaterial(): THREE.MeshDepthMaterial {
  const m = new THREE.MeshDepthMaterial();
  m.name = 'crowd-depth';
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\n${POSE_GLSL}`)
      .replace('#include <begin_vertex>', 'vec3 transformed = vec3(position);\n{ vec3 nn = vec3(0.0, 1.0, 0.0); crowdPose(transformed, nn); }');
  };
  m.customProgramCacheKey = () => 'crowd-depth-1';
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
      .replace('#include <begin_vertex>', 'vec3 transformed = vec3(position);\n{ vec3 nn = vec3(0.0, 1.0, 0.0); bikePose(transformed, nn); }');
  };
  m.customProgramCacheKey = () => 'crowd-bike-depth-1';
  return m;
}
