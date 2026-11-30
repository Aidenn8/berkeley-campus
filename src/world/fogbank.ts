/**
 * Bay Area fog: a low bank over the Golden Gate and the west side of San Francisco, thicker in the evening
 * and at night, thin by midday. Upright soft billboards (they turn about the vertical axis to face the camera)
 * with a dense base and a lumpy, slowly drifting top edge, lit by the sun/sky colours (pink and gold at sunset)
 * and by the city from below at night. Slow drift only: nothing changes brightness quickly.
 */
import * as THREE from 'three';
import { NOISE_GLSL } from './glsl';
import { hash1 } from './glsl';
import type { SharedUniforms } from './uniforms';

/** Fog amount for a Berkeley hour: ~0.3 at midday, building from mid-afternoon, full overnight, lifting mid-morning. */
export function bayFogAmount(hours: number): number {
  const h = ((hours % 24) + 24) % 24;
  const s = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  if (h < 7) return 1;
  if (h < 12) return 1 - 0.7 * s(7, 11.5, h);
  if (h < 15) return 0.3;
  return 0.3 + 0.7 * s(15, 19.5, h);
}

const VERT = /* glsl */ `
attribute vec4 aBank;   // centre x, z, half-width, height
attribute float aSeed;
varying vec2 vUv;
varying float vSeed;
varying vec3 vWPos;
#include <common>
#include <fog_pars_vertex>
void main() {
  vUv = uv;
  vSeed = aSeed;
  // Cylindrical billboard: the quad turns about the vertical axis to face the camera.
  vec3 c = vec3(aBank.x, 0.0, aBank.y);
  vec3 toCam = cameraPosition - c;
  vec2 f = normalize(toCam.xz + vec2(1e-4));
  vec3 right = vec3(-f.y, 0.0, f.x);
  vec3 wp = c + right * (uv.x - 0.5) * 2.0 * aBank.z + vec3(0.0, uv.y * aBank.w - 20.0, 0.0);
  vWPos = wp;
  vec4 mvPosition = viewMatrix * vec4(wp, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;

const FRAG = /* glsl */ `
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uAmbient;
uniform float uAmount;
uniform float uTime;
uniform float uNight;
varying vec2 vUv;
varying float vSeed;
varying vec3 vWPos;
#include <common>
#include <fog_pars_fragment>
${NOISE_GLSL}
void main() {
  float x = vUv.x, y = vUv.y;
  // Lumpy top edge that drifts slowly; soft ends; dense base.
  float n = wFbm(vec2(x * 5.0 + vSeed * 17.0 + uTime * 0.003, vSeed * 3.0));
  float top = 0.45 + 0.45 * n;
  float body = 1.0 - smoothstep(top - 0.25, top, y);
  float ends = smoothstep(0.0, 0.25, x) * smoothstep(1.0, 0.75, x);
  float wisps = 0.75 + 0.25 * wNoise(vec2(x * 14.0 + uTime * 0.01, y * 6.0 + vSeed * 9.0));
  float a = body * ends * wisps * uAmount * 0.92;
  if (a < 0.004) discard;
  vec3 V = normalize(cameraPosition - vWPos);
  float toward = max(dot(-V, uSunDir), 0.0);
  float lit = 0.6 + 0.4 * y;
  vec3 col = uAmbient * 0.5 * lit + uSunColor * (0.26 + 0.35 * pow(toward, 4.0)) * lit;
  // City glow from below at night.
  col += vec3(0.2, 0.12, 0.07) * uNight * (1.0 - y);
  gl_FragColor = vec4(col, a);
  #ifdef USE_FOG
    float fogFactor = 1.0 - exp(-3.0 * max(vFogDepth - fogNear, 0.0) / max((fogFar - fogNear) * 2.4, 1.0));
    gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, min(fogFactor, 0.5));
  #endif
}
`;

export interface FogBank {
  mesh: THREE.Mesh;
  uniforms: { uAmount: { value: number } };
  dispose(): void;
}

/** Bank segments in world metres: centre x, z, half-width, height. West San Francisco, the Gate, Marin's edge. */
export const FOG_BANKS: [number, number, number, number][] = [
  [-19600, 6400, 900, 140], [-18300, 6000, 700, 90], [-21200, 6900, 1400, 190], [-23200, 7800, 1800, 230],
  [-24300, 10200, 2200, 260], [-24000, 12900, 2200, 250], [-23300, 15400, 1900, 230], [-21800, 4700, 1500, 210],
  [-23900, 3200, 2000, 240], [-26200, 6200, 2600, 270], [-27500, 10500, 3000, 280], [-26500, 14500, 2600, 260],
  [-20600, 9400, 1300, 150], [-20200, 11800, 1200, 140],
];

export function createFogBank(shared: SharedUniforms): FogBank {
  const n = FOG_BANKS.length;
  const pos = new Float32Array(n * 4 * 3), uv = new Float32Array(n * 4 * 2), bank = new Float32Array(n * 4 * 4), seed = new Float32Array(n * 4);
  const idx: number[] = [];
  FOG_BANKS.forEach(([x, z, hw, h], i) => {
    const corners = [[0, 0], [1, 0], [1, 1], [0, 1]];
    corners.forEach(([u, v], k) => {
      const j = i * 4 + k;
      pos.set([x, 0, z], j * 3);
      uv.set([u, v], j * 2);
      bank.set([x, z, hw, h], j * 4);
      seed[j] = hash1(i * 31 + 5);
    });
    const b = i * 4;
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setAttribute('aBank', new THREE.BufferAttribute(bank, 4));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  geo.setIndex(idx);
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(-23000, 0, 9000), 12000);
  const mat = new THREE.ShaderMaterial({
    name: 'bay fog',
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {}]),
    vertexShader: VERT,
    fragmentShader: FRAG,
    transparent: true,
    depthWrite: false,
    fog: true,
    side: THREE.DoubleSide,
  });
  Object.assign(mat.uniforms, {
    uSunDir: shared.env.uSunDir,
    uSunColor: shared.env.uSunColor,
    uAmbient: shared.env.uAmbient,
    uTime: shared.env.uTime,
    uNight: shared.env.uNight,
    uAmount: shared.uBayFog,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'bay fog';
  mesh.renderOrder = 3;
  mesh.frustumCulled = false;
  return {
    mesh,
    uniforms: { uAmount: shared.uBayFog },
    dispose() { geo.dispose(); mat.dispose(); },
  };
}
