/**
 * Draws the vehicles: one instanced mesh per vehicle type near the camera (shadow casters on medium/high), and
 * two cheap far shapes (car, box) scaled per instance, out to a far distance. Moving and parked vehicles share
 * the meshes; parked ones keep fixed matrices and are re-picked only when the camera moves or turns. Instances
 * outside the view are left out (except shadow casters close by). A near-triangle budget pushes the overflow
 * to the far shapes.
 *
 * The material is a standard lit material patched per vertex part: per-instance paint, glossy dark glass,
 * headlights and taillights that glow at night (above the bloom threshold), brake lights that brighten,
 * indicators that blink at 1.4 Hz, wheels that spin and steer, the articulated bus's rear unit that bends at
 * its joint, and the bus route number sign.
 */
import * as THREE from 'three';
import { indexGeometry } from '../../world/indexGeometry';
import type { Engine, Quality } from '../../engine/types';
import { frustumHalfAngle, makeCone, setCone, sphereInCone } from '../../world/cull';
import { buildModels, FAR_SHAPE, triangles, type FarShape } from './models';
import { KINDS, SPECS, type VehicleKind, type VehicleSpec } from './specs';
import type { ParkedCar, Vehicle, VehicleSim } from './sim';

export interface RenderTier {
  /** Full models closer than this (m). */
  near: number;
  /** Far shapes out to this (m). */
  far: number;
  /** Triangle budget for the full models. */
  nearTris: number;
  shadows: boolean;
}

export const RENDER_TIERS: Record<Quality, RenderTier> = {
  low: { near: 38, far: 260, nearTris: 45000, shadows: false },
  medium: { near: 65, far: 380, nearTris: 105000, shadows: true },
  high: { near: 95, far: 520, nearTris: 150000, shadows: true },
};

const CAP: Record<VehicleKind, number> = { sedan: 90, hatch: 60, suv: 90, pickup: 40, van: 40, truck: 16, bus: 8, bus18: 6 };
const FAR_CAP = 1400;

export interface VehicleUniforms {
  uHead: { value: number };
  uTail: { value: number };
  uBrake: { value: number };
  uInd: { value: number };
  uSignGlow: { value: number };
  /** Daylight seen through the glass. */
  uSee: { value: number };
  /** Bus cabin lights. */
  uCabin: { value: number };
}

const VERT_PARS = /* glsl */ `
attribute vec4 aPart;
attribute float aHubX;
attribute vec3 aPaint;
attribute vec4 aState;
attribute vec2 aUv;
uniform float uJointZ;
flat varying float vPart;
flat varying vec4 vState;
// Glass interiors: the point and the camera in the vehicle's own frame, and the interior tag.
varying vec3 vVehL;
flat varying vec3 vVehCam;
flat varying vec3 vVehInt;
flat varying vec2 vVehBC;
#ifdef VEH_SIGN
attribute float aRow;
varying vec2 vSignUv;
flat varying float vRow;
#endif
void vehBend(inout vec3 p, bool isN) {
  float k = aPart.y;
  // Wheel spin about the axle through the hub (moving forward turns the top forward, towards -z).
  if ((k > 0.5 && k < 2.5) || k > 3.5) {
    float a = -aState.z;
    float c = cos(a), s = sin(a);
    vec2 q = isN ? p.yz : p.yz - aPart.zw;
    q = vec2(c * q.x - s * q.y, s * q.x + c * q.y);
    p.yz = isN ? q : q + aPart.zw;
  }
  // Steering: front wheels about the vertical through the hub.
  if (k > 1.5 && k < 2.5) {
    float a = aState.w;
    float c = cos(a), s = sin(a);
    vec2 h = vec2(aHubX, aPart.w);
    vec2 q = isN ? p.xz : p.xz - h;
    q = vec2(c * q.x + s * q.y, -s * q.x + c * q.y);
    p.xz = isN ? q : q + h;
  }
  // Articulated bus: the rear unit turns about the joint.
  if (k > 2.5) {
    float a = aState.w;
    float c = cos(a), s = sin(a);
    vec2 h = vec2(0.0, uJointZ);
    vec2 q = isN ? p.xz : p.xz - h;
    q = vec2(c * q.x + s * q.y, -s * q.x + c * q.y);
    p.xz = isN ? q : q + h;
  }
}
`;

/**
 * Simple interiors seen through the glass, traced analytically per glass fragment in the vehicle's frame: the
 * cabin shell (headliner, floor, door panels, and the windows on the far side showing daylight), seats with
 * headrests, a driver in moving vehicles, some passengers (picked per vehicle), and on buses rows of seats both
 * sides, yellow handrails and stanchions. Interior tag (from the model): x = code * 10 + cabin half width
 * (code 1 car with two rows, 4 one row, 2 bus unit with the driver, 3 bus unit without), y = front-row z (bus:
 * first seat row z), z = head height (bus: last seat row z); bc = belt and ceiling heights.
 */
const INTERIOR = /* glsl */ `
float vhSph(vec3 ro, vec3 rd, vec3 c, float r) {
  vec3 oc = ro - c;
  float b = dot(oc, rd);
  float h = b * b - dot(oc, oc) + r * r;
  if (h < 0.0) return 1e4;
  float t = -b - sqrt(h);
  return t > 0.0 ? t : 1e4;
}
float vhBox(vec3 ro, vec3 rd, vec3 c, vec3 hs) {
  vec3 m = 1.0 / rd;
  vec3 n = m * (ro - c);
  vec3 k = abs(m) * hs;
  vec3 t1 = -n - k, t2 = -n + k;
  float tn = max(max(t1.x, t1.y), t1.z), tf = min(min(t2.x, t2.y), t2.z);
  return (tn > tf || tn < 0.0) ? 1e4 : tn;
}
/** Vertical (axis y) or lengthwise (axis z) bar of radius r through c. */
float vhBarY(vec3 ro, vec3 rd, vec2 c, float r) {
  vec2 o = ro.xz - c, d = rd.xz;
  float a = dot(d, d), b = dot(o, d), h = b * b - a * (dot(o, o) - r * r);
  if (h < 0.0) return 1e4;
  float t = (-b - sqrt(h)) / a;
  return t > 0.0 ? t : 1e4;
}
float vhBarZ(vec3 ro, vec3 rd, vec2 c, float r) {
  vec2 o = ro.xy - c, d = rd.xy;
  float a = dot(d, d), b = dot(o, d), h = b * b - a * (dot(o, o) - r * r);
  if (h < 0.0) return 1e4;
  float t = (-b - sqrt(h)) / a;
  return t > 0.0 ? t : 1e4;
}
float vhH(float n) { return fract(sin(n * 91.713 + 1.37) * 43758.5453); }
vec3 vhShirt(float h) {
  if (h < 0.18) return vec3(0.015, 0.02, 0.06);
  if (h < 0.3) return vec3(0.3, 0.025, 0.02);
  if (h < 0.44) return vec3(0.5, 0.5, 0.48);
  if (h < 0.55) return vec3(0.03, 0.1, 0.04);
  if (h < 0.7) return vec3(0.012);
  if (h < 0.8) return vec3(0.5, 0.3, 0.04);
  if (h < 0.9) return vec3(0.08, 0.16, 0.35);
  return vec3(0.18, 0.06, 0.2);
}
vec3 vhSkin(float h) { return mix(vec3(0.6, 0.38, 0.26), vec3(0.08, 0.04, 0.022), h); }
void vhPerson(vec3 ro, vec3 rd, vec3 head, float id, inout float t, inout vec3 col, inout float see) {
  float th = vhSph(ro, rd, head, 0.105);
  if (th < t) {
    t = th; see = 0.0;
    vec3 p = ro + rd * th - head;
    // Hair over the top and back of the head.
    col = (p.y > 0.03 || p.z > 0.04) ? vec3(0.012, 0.008, 0.006) + vec3(0.12, 0.07, 0.02) * step(0.8, vhH(id + 5.3)) : vhSkin(vhH(id + 3.1));
  }
  float tb = vhSph(ro, rd, head + vec3(0.0, -0.3, 0.05), 0.19);
  if (tb < t) { t = tb; see = 0.0; col = vhShirt(vhH(id + 7.7)); }
}
void vhObj(float tt, vec3 c, inout float t, inout vec3 col, inout float see) {
  if (tt < t) { t = tt; col = c; see = 0.0; }
}
void vehInterior(vec3 ro, vec3 rd, vec3 tag, vec2 bc, float seed, bool occ, out vec3 col, out float see) {
  float code = floor(tag.x / 10.0 + 0.001);
  float hw = tag.x - code * 10.0;
  float z0 = tag.y, zy = tag.z;
  float belt = bc.x, ceilY = bc.y;
  bool bus = code > 1.5 && code < 3.5;
  rd += vec3(1e-5);
  float t = 1e4;
  col = vec3(0.02);
  see = 0.0;
  float floorY = bus ? 0.42 : zy - 0.8;
  // Shell: far side wall (its windows show daylight), headliner and floor, front and back.
  float tx = ((rd.x > 0.0 ? hw : -hw) - ro.x) / rd.x;
  if (tx > 0.0) {
    t = tx;
    float y = ro.y + rd.y * tx;
    see = step(belt + 0.04, y) * step(y, ceilY - 0.07);
    col = vec3(0.03, 0.03, 0.035) * (1.0 - see);
  }
  float ty = ((rd.y > 0.0 ? ceilY : floorY) - ro.y) / rd.y;
  if (ty > 0.0 && ty < t) { t = ty; see = 0.0; col = rd.y > 0.0 ? (bus ? vec3(0.45, 0.45, 0.43) : vec3(0.12, 0.115, 0.11)) : vec3(0.012); }
  float zF = bus ? (code < 2.5 ? z0 - 2.8 : z0 - 0.4) : z0 - 0.8;
  float zB = bus ? zy + 0.55 : z0 + (code > 3.5 ? 0.42 : 1.3);
  float tz = ((rd.z > 0.0 ? zB : zF) - ro.z) / rd.z;
  if (tz > 0.0 && tz < t) {
    t = tz;
    float y = ro.y + rd.y * tz;
    float open = bus ? (rd.z < 0.0 && code < 2.5 ? step(1.15, y) : 0.0) : step(belt + 0.06, y) * step(y, ceilY - 0.08);
    see = open;
    col = (bus ? vec3(0.12, 0.12, 0.13) : vec3(0.012)) * (1.0 - open);
  }
  if (!bus) {
    float sx = hw * 0.5;
    vec3 seatCol = mix(vec3(0.018, 0.018, 0.02), vec3(0.25, 0.18, 0.11), step(0.72, vhH(seed * 3.7)));
    for (int r = 0; r < 2; r++) {
      if (r == 1 && code > 3.5) break;
      float zr = z0 + float(r) * 0.86;
      for (int s = 0; s < 2; s++) {
        float x = s == 0 ? -sx : sx;
        vhObj(vhBox(ro, rd, vec3(x, zy - 0.32, zr + 0.2), vec3(0.23, 0.3, 0.07)), seatCol, t, col, see);
        vhObj(vhBox(ro, rd, vec3(x, zy + 0.03, zr + 0.22), vec3(0.12, 0.08, 0.05)), seatCol, t, col, see);
        float id = seed * 17.0 + float(r * 2 + s);
        bool sit = occ && ((r == 0 && s == 0) || vhH(id) > (r == 0 ? 0.55 : 0.8));
        if (sit) vhPerson(ro, rd, vec3(x, zy, zr), id, t, col, see);
      }
    }
    // Steering wheel and dashboard top.
    vhObj(vhBox(ro, rd, vec3(-sx, zy - 0.3, z0 - 0.42), vec3(0.17, 0.17, 0.025)), vec3(0.01), t, col, see);
    vhObj(vhBox(ro, rd, vec3(0.0, belt - 0.02, z0 - 0.68), vec3(hw, 0.08, 0.14)), vec3(0.015), t, col, see);
  } else {
    float pitch = 0.8;
    vec3 seatCol = vec3(0.025, 0.04, 0.11);
    vec3 yel = vec3(0.6, 0.38, 0.015);
    for (int si = 0; si < 2; si++) {
      float sgn = si == 0 ? -1.0 : 1.0;
      float xs = sgn * (hw - 0.48);
      float tp = (xs - ro.x) / rd.x;
      float zc = ro.z + rd.z * max(tp, 0.0);
      float i0 = floor((zc - z0) / pitch);
      for (int k = -1; k <= 1; k++) {
        float i = i0 + float(k);
        float zr = z0 + (i + 0.5) * pitch;
        if (zr < z0 || zr > zy) continue;
        vhObj(vhBox(ro, rd, vec3(xs, 1.13, zr + 0.24), vec3(0.44, 0.3, 0.05)), seatCol, t, col, see);
        for (int sl = 0; sl < 2; sl++) {
          float id = seed * 31.0 + i * 2.0 + float(sl) + sgn * 101.0;
          if (vhH(id) > 0.55) vhPerson(ro, rd, vec3(xs + (sl == 0 ? -0.22 : 0.22), 1.8, zr - 0.04), id, t, col, see);
        }
        if (mod(i, 3.0) < 0.5) {
          float tb = vhBarY(ro, rd, vec2(sgn * (hw - 1.0), zr + 0.32), 0.022);
          float yb = ro.y + rd.y * tb;
          if (yb > floorY && yb < ceilY) vhObj(tb, yel, t, col, see);
        }
      }
      vhObj(vhBarZ(ro, rd, vec2(sgn * (hw - 0.62), ceilY - 0.2), 0.02), yel, t, col, see);
    }
    if (code < 2.5) {
      vhObj(vhBox(ro, rd, vec3(0.0, 0.98, zF + 0.32), vec3(hw, 0.14, 0.28)), vec3(0.018), t, col, see);
      vec3 dh = vec3(-(hw - 0.62), 1.92, z0 - 1.95);
      vhObj(vhBox(ro, rd, dh + vec3(0.0, -0.4, 0.24), vec3(0.26, 0.34, 0.06)), vec3(0.02), t, col, see);
      if (occ) vhPerson(ro, rd, dh, seed * 13.0 + 0.5, t, col, see);
    }
  }
}
`;

const FRAG_PARS = /* glsl */ `
uniform float uHead;
uniform float uTail;
uniform float uBrake;
uniform float uInd;
uniform float uVehTime;
uniform float uSignGlow;
uniform float uSee;
uniform float uCabin;
flat varying float vPart;
flat varying vec4 vState;
varying vec3 vVehL;
flat varying vec3 vVehCam;
flat varying vec3 vVehInt;
flat varying vec2 vVehBC;
#ifdef VEH_SIGN
uniform sampler2D uSign;
uniform float uRows;
varying vec2 vSignUv;
flat varying float vRow;
#endif
${INTERIOR}
`;

const EMIT = /* glsl */ `
#include <emissivemap_fragment>
{
  float lightsOn = step(-0.5, vState.x);
  float brake = max(vState.x, 0.0);
  if (vp == 3) totalEmissiveRadiance += vec3(1.0, 0.92, 0.78) * uHead * lightsOn;
  else if (vp == 4) totalEmissiveRadiance += vec3(1.0, 0.045, 0.025) * lightsOn * (uTail + brake * uBrake);
  else if (vp == 5 || vp == 6) {
    float ind = floor(vState.y + 0.5);
    float side = vp == 5 ? -1.0 : 1.0;
    float blink = step(0.5, fract(uVehTime * 1.4 + fract(vState.y) * 2.3));
    totalEmissiveRadiance += vec3(1.0, 0.42, 0.03) * (abs(ind - side) < 0.5 ? 1.0 : 0.0) * blink * uInd;
  }
  else if (vp == 2) {
    // Glass: daylight through the far windows, a soft sky sheen that grows at grazing angles, and lit bus
    // cabins at night.
    float fres = pow(1.0 - abs(dot(normalize(normal), normalize(vViewPosition))), 3.0);
    totalEmissiveRadiance += vehSee * vec3(0.06, 0.075, 0.09) * uSee;
    totalEmissiveRadiance += vec3(0.3, 0.37, 0.46) * (0.035 + 0.12 * fres) * uSee * vehGlass;
    totalEmissiveRadiance += vehAlb * vehBusCab * uCabin;
  }
#ifdef VEH_SIGN
  else if (vp == 8) {
    vec2 suv = vec2(vSignUv.x, 1.0 - (vRow + 1.0 - vSignUv.y) / uRows);
    totalEmissiveRadiance += texture2D(uSign, suv).rgb * uSignGlow;
  }
#endif
}
`;

function vehicleMaterial(engine: Engine, u: VehicleUniforms, jointZ: number, sign?: { tex: THREE.Texture; rows: number }): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.05 });
  m.name = sign ? 'bus' : 'vehicles';
  if (sign) m.defines = { VEH_SIGN: '' };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u, { uJointZ: { value: jointZ }, uVehTime: engine.env.uniforms.uTime });
    if (sign) { s.uniforms.uSign = { value: sign.tex }; s.uniforms.uRows = { value: sign.rows }; }
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\n${VERT_PARS}`)
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvehBend(objectNormal, true);')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vVehL = transformed;
        vehBend(transformed, false);
        {
          // The camera in the vehicle's frame (instances are rigid, far shapes scaled).
          mat4 vm = modelMatrix * instanceMatrix;
          vec3 d = cameraPosition - vm[3].xyz;
          vec3 c = vec3(dot(d, vm[0].xyz) / dot(vm[0].xyz, vm[0].xyz), dot(d, vm[1].xyz) / dot(vm[1].xyz, vm[1].xyz), dot(d, vm[2].xyz) / dot(vm[2].xyz, vm[2].xyz));
          if (aPart.y > 2.5) {
            // Articulated rear unit: undo its turn about the joint for the camera instead.
            float a = -aState.w;
            float cc = cos(a), sn = sin(a);
            vec2 q = c.xz - vec2(0.0, uJointZ);
            c.xz = vec2(cc * q.x + sn * q.y, -sn * q.x + cc * q.y) + vec2(0.0, uJointZ);
          }
          vVehCam = c;
        }`)
      .replace('#include <color_vertex>', `#include <color_vertex>
        vPart = aPart.x;
        vState = aState;
        vVehInt = vec3(aPart.z, aPart.w, aHubX);
        vVehBC = aUv;
        if (aPart.x < 0.5) vColor.rgb = aPaint;
        #ifdef VEH_SIGN
        vSignUv = aUv;
        vRow = aRow;
        #endif`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${FRAG_PARS}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        int vp = int(vPart + 0.5);
        float vehSee = 0.0, vehBusCab = 0.0, vehGlass = 0.0;
        vec3 vehAlb = vec3(0.0);
        if (vp == 2) {
          vehGlass = 1.0;
          float code = floor(vVehInt.x / 10.0 + 0.001);
          if (code > 0.5) {
            vehInterior(vVehL, normalize(vVehL - vVehCam), vVehInt, vVehBC, fract(vState.y) * 7.31 + 0.17, vState.x > -0.5, vehAlb, vehSee);
            // Tinted glass over the interior.
            diffuseColor.rgb = vehAlb * vec3(0.42, 0.46, 0.48);
            vehBusCab = (code > 1.5 && code < 3.5) ? 1.0 : 0.0;
          }
        }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        if (vp == 0) roughnessFactor = 0.36;
        else if (vp == 2) roughnessFactor = 0.08;
        else if (vp == 7) roughnessFactor = 0.85;
        else if (vp >= 3) roughnessFactor = 0.5;`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
        metalnessFactor = vp == 0 ? 0.12 : vp == 2 ? (vVehInt.x > 5.0 ? 0.0 : 0.5) : 0.04;`)
      .replace('#include <emissivemap_fragment>', EMIT);
  };
  m.customProgramCacheKey = () => (sign ? 'veh-bus-2' : 'veh-2');
  return m;
}

/** Short destination for a sign from a stop name: "Shattuck Avenue & Dwight Way" → "SHATTUCK". */
export function signDestination(stop: string | undefined): string {
  if (!stop) return 'BERKELEY';
  const first = stop.split('&')[0].trim();
  const words = first.split(/\s+/).filter((w) => !/^(street|st|avenue|ave|way|road|rd|drive|dr|boulevard|blvd)$/i.test(w));
  const out = (words.length ? words : first.split(/\s+/)).join(' ').toUpperCase();
  return out.length > 14 ? out.slice(0, 14).trim() : out;
}

/** Amber LED destination signs, one row per route (number, then where it is going), on black. */
function signTexture(routes: { ref: string; dest: string }[]): { tex: THREE.Texture; rows: number } {
  const rows = Math.max(1, routes.length);
  const w = 512, h = 64;
  const canvas = typeof document !== 'undefined' ? document.createElement('canvas') : null;
  if (!canvas) return { tex: new THREE.Texture(), rows };
  canvas.width = w;
  canvas.height = h * rows;
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, w, h * rows);
  routes.forEach(({ ref, dest }, i) => {
    const y = h * i + h * 0.54;
    g.fillStyle = '#ffb22e';
    g.textBaseline = 'middle';
    g.textAlign = 'left';
    g.font = `bold ${Math.round(h * 0.78)}px "Source Sans 3 Variable", "Arial Narrow", sans-serif`;
    g.fillText(ref, 14, y);
    const numW = Math.max(g.measureText(ref).width, h * 0.9) + 34;
    g.font = `600 ${Math.round(h * 0.56)}px "Source Sans 3 Variable", "Arial Narrow", sans-serif`;
    g.textAlign = 'center';
    const room = w - numW - 10;
    const dw = g.measureText(dest).width;
    g.save();
    g.translate(numW + room / 2, y);
    if (dw > room) g.scale(room / dw, 1);
    g.fillText(dest, 0, 0);
    g.restore();
  });
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return { tex, rows };
}

interface Pool {
  mesh: THREE.InstancedMesh;
  paint: THREE.InstancedBufferAttribute;
  state: THREE.InstancedBufferAttribute;
  row: THREE.InstancedBufferAttribute | null;
  n: number;
  tris: number;
}

function makePool(model: THREE.BufferGeometry, mat: THREE.Material, cap: number, name: string, sign: boolean): Pool {
  const tris = triangles(model);
  // Indexed: shared corners run the vertex shader once (about a third of the corners on a car); same triangles.
  const geo = indexGeometry(model);
  const paint = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
  const state = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4);
  paint.setUsage(THREE.DynamicDrawUsage);
  state.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('aPaint', paint);
  geo.setAttribute('aState', state);
  let row: THREE.InstancedBufferAttribute | null = null;
  if (sign) {
    row = new THREE.InstancedBufferAttribute(new Float32Array(cap), 1);
    row.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aRow', row);
  }
  const mesh = new THREE.InstancedMesh(geo, mat, cap);
  mesh.name = name;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.count = 0;
  mesh.receiveShadow = true;
  return { mesh, paint, state, row, n: 0, tris };
}

/** Writes a yaw/pitch/scale transform (column-major) at offset o. */
function writeMatrix(a: Float32Array, o: number, x: number, y: number, z: number, yaw: number, pitch: number, sx = 1, sy = 1, sz = 1): void {
  const cy = Math.cos(yaw), syw = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
  a[o] = cy * sx; a[o + 1] = 0; a[o + 2] = -syw * sx; a[o + 3] = 0;
  a[o + 4] = syw * sp * sy; a[o + 5] = cp * sy; a[o + 6] = cy * sp * sy; a[o + 7] = 0;
  a[o + 8] = syw * cp * sz; a[o + 9] = -sp * sz; a[o + 10] = cy * cp * sz; a[o + 11] = 0;
  a[o + 12] = x; a[o + 13] = y; a[o + 14] = z; a[o + 15] = 1;
}

export interface VehicleRenderer {
  readonly group: THREE.Group;
  readonly uniforms: VehicleUniforms;
  update(camera: THREE.Camera, quality: Quality, night: number): void;
  stats(): { near: number; far: number; nearTris: number; farTris: number };
  dispose(): void;
}

export function createVehicleRenderer(engine: Engine, sim: VehicleSim, group: THREE.Group): VehicleRenderer {
  const models = buildModels();
  const u: VehicleUniforms = { uHead: { value: 0.35 }, uTail: { value: 0 }, uBrake: { value: 3 }, uInd: { value: 3 }, uSignGlow: { value: 1 }, uSee: { value: 1 }, uCabin: { value: 0 } };
  const tr = sim.traffic;
  const sign = signTexture(tr.busRoutes.map((r) => ({ ref: r.ref, dest: signDestination(r.stops.length ? tr.busStops[r.stops[r.stops.length - 1]]?.name : undefined) })));
  const carMat = vehicleMaterial(engine, u, models.jointZ);
  const busMat = vehicleMaterial(engine, u, models.jointZ, { tex: sign.tex, rows: sign.rows });
  const near = {} as Record<VehicleKind, Pool>;
  for (const k of KINDS) {
    const bus = k === 'bus' || k === 'bus18';
    near[k] = makePool(models.near[k], bus ? busMat : carMat, CAP[k], `vehicles ${k}`, bus);
    group.add(near[k].mesh);
  }
  const far: Record<FarShape, Pool> = {
    car: makePool(models.far.car, carMat, FAR_CAP, 'vehicles far cars', false),
    box: makePool(models.far.box, carMat, Math.round(FAR_CAP / 3), 'vehicles far boxes', false),
  };
  group.add(far.car.mesh, far.box.mesh);
  const beams = headlightBeams(engine);
  group.add(beams.mesh);
  const streaks = lightStreaks();
  group.add(streaks.mesh);

  // Paint colours in linear space (0.62 linear is about 0.81 sRGB).
  const PAINT_MAX = 0.62;
  const lin = new Map<number, [number, number, number]>();
  const c = new THREE.Color();
  const linear = (hex: number) => {
    let v = lin.get(hex);
    if (!v) {
      c.setHex(hex);
      // White paint at albedo 1 blows out next to the camera: cap the brightest channel near 0.8 (sRGB).
      const k = Math.min(1, PAINT_MAX / Math.max(c.r, c.g, c.b, 1e-6));
      v = [c.r * k, c.g * k, c.b * k];
      lin.set(hex, v);
    }
    return v;
  };

  // Parked cars: fixed matrices (full size and far-shape scale), re-picked when the camera moves.
  const parked = sim.parked;
  const pNear = new Float32Array(parked.length * 16), pFar = new Float32Array(parked.length * 16);
  parked.forEach((p, i) => {
    const sp = SPECS[p.kind];
    writeMatrix(pNear, i * 16, p.x, p.y, p.z, p.yaw, p.pitch);
    writeMatrix(pFar, i * 16, p.x, p.y, p.z, p.yaw, p.pitch, sp.width, sp.height, sp.length);
  });
  const pIndex = new Map<ParkedCar, number>();
  parked.forEach((p, i) => pIndex.set(p, i));
  let pickList: { i: number; d: number; seen: boolean }[] = [];
  const lastPick = new THREE.Vector3(Infinity, 0, 0);
  const lastFwd = new THREE.Vector3();
  let lastQuality: Quality | null = null;

  const cone = makeCone();
  const camPos = new THREE.Vector3(), fwd = new THREE.Vector3();
  let nearTris = 0;
  let tier = RENDER_TIERS.high;
  let shadowsOn: boolean | null = null;

  const pushNear = (k: VehicleKind, m: Float32Array, mo: number, paint: number, s0: number, s1: number, s2: number, s3: number, route: number | null): boolean => {
    const pool = near[k];
    if (pool.n >= CAP[k] || nearTris + pool.tris > tier.nearTris) return false;
    const i = pool.n++;
    const arr = pool.mesh.instanceMatrix.array as Float32Array;
    for (let j = 0; j < 16; j++) arr[i * 16 + j] = m[mo + j];
    const [r, g, b] = linear(paint);
    const pa = pool.paint.array as Float32Array, st = pool.state.array as Float32Array;
    pa[i * 3] = r; pa[i * 3 + 1] = g; pa[i * 3 + 2] = b;
    st[i * 4] = s0; st[i * 4 + 1] = s1; st[i * 4 + 2] = s2; st[i * 4 + 3] = s3;
    if (pool.row) (pool.row.array as Float32Array)[i] = route ?? 0;
    nearTris += pool.tris;
    return true;
  };
  const pushFar = (k: VehicleKind, m: Float32Array, mo: number, paint: number, s0: number, s1: number) => {
    const pool = far[FAR_SHAPE[k]];
    if (pool.n >= (FAR_SHAPE[k] === 'car' ? FAR_CAP : Math.round(FAR_CAP / 3))) return;
    const i = pool.n++;
    const arr = pool.mesh.instanceMatrix.array as Float32Array;
    for (let j = 0; j < 16; j++) arr[i * 16 + j] = m[mo + j];
    const [r, g, b] = linear(paint);
    const pa = pool.paint.array as Float32Array, st = pool.state.array as Float32Array;
    pa[i * 3] = r; pa[i * 3 + 1] = g; pa[i * 3 + 2] = b;
    st[i * 4] = s0; st[i * 4 + 1] = s1; st[i * 4 + 2] = 0; st[i * 4 + 3] = 0;
  };

  /** The camera is inside this body (grown by a little more than the near plane). */
  const holdsEye = (x: number, y: number, z: number, yaw: number, spec: VehicleSpec): boolean => {
    const m = 0.4;
    if (camPos.y < y - m || camPos.y > y + spec.height + m) return false;
    const dx = camPos.x - x, dz = camPos.z - z, c = Math.cos(yaw), sn = Math.sin(yaw);
    return Math.abs(dx * c - dz * sn) < spec.width / 2 + m && Math.abs(-dx * sn - dz * c) < spec.length / 2 + m;
  };

  const vm = new Float32Array(16);
  const drawVehicle = (v: Vehicle, d: number, seen: boolean) => {
    const sp = v.spec;
    const s1 = v.ind + v.seed * 0.4;
    if (d < tier.near) {
      writeMatrix(vm, 0, v.x, v.y, v.z, v.yaw, v.pitch);
      const route = v.bus ? v.bus.route : null;
      if (pushNear(v.kind, vm, 0, v.paint, v.brake, s1, v.wheel, v.steer, route)) return;
    }
    if (!seen) return;
    writeMatrix(vm, 0, v.x, v.y, v.z, v.yaw, v.pitch, sp.width, sp.height, sp.length);
    pushFar(v.kind, vm, 0, v.paint, v.brake, s1);
  };

  const flush = (pool: Pool) => {
    pool.mesh.count = pool.n;
    // An empty pool would still cost a draw call in each pass.
    pool.mesh.visible = pool.n > 0;
    const n = pool.n;
    const attrs: THREE.BufferAttribute[] = [pool.mesh.instanceMatrix, pool.paint, pool.state];
    if (pool.row) attrs.push(pool.row);
    for (const a of attrs) {
      a.clearUpdateRanges();
      if (n > 0) { a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true; }
    }
  };

  return {
    group,
    uniforms: u,
    update(camera, quality, night) {
      tier = RENDER_TIERS[quality];
      const shadows = tier.shadows;
      if (shadows !== shadowsOn) {
        shadowsOn = shadows;
        for (const k of KINDS) near[k].mesh.castShadow = shadows;
      }
      // Lights: daytime running lights, full lights from dusk.
      const n = THREE.MathUtils.smoothstep(night, 0.1, 0.5);
      u.uHead.value = 0.12 + 3.6 * n;
      u.uTail.value = 0.05 + 1.5 * n;
      u.uBrake.value = 3.2 + 2.2 * n;
      u.uInd.value = 3.2 + 1.0 * n;
      u.uSignGlow.value = 1.1 + 1.2 * n;
      u.uSee.value = 1 - 0.9 * n;
      u.uCabin.value = 1.1 * n;

      camera.getWorldPosition(camPos);
      camera.getWorldDirection(fwd);
      const persp = camera as THREE.PerspectiveCamera;
      const half = persp.isPerspectiveCamera ? frustumHalfAngle(persp.fov, persp.aspect) : Math.PI / 2;
      setCone(cone, camPos.x, camPos.y, camPos.z, fwd.x, fwd.y, fwd.z, half + 0.12);
      for (const k of KINDS) near[k].n = 0;
      far.car.n = 0; far.box.n = 0;
      beams.begin(n);
      streaks.begin(n);
      nearTris = 0;
      const far2 = tier.far * tier.far;

      // Moving vehicles first.
      for (const v of sim.vehicles) {
        const dx = v.x - camPos.x, dy = v.y - camPos.y, dz = v.z - camPos.z;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 > far2) continue;
        const d = Math.sqrt(d2);
        // A car driving through the follow camera (the player standing in the road): let go of it while the
        // eye is inside, instead of showing its inside faces across the screen.
        if (d < 12 && holdsEye(v.x, v.y, v.z, v.yaw, v.spec)) continue;
        const seen = sphereInCone(cone, v.x, v.y + 1, v.z, v.spec.length * 0.6 + 1);
        if (!seen && d > 30) continue;
        drawVehicle(v, d, seen);
        if (seen && n > 0.02 && d < BEAM_FAR) beams.push(v);
        if (seen && n > 0.02 && d < STREAK_FAR) streaks.push(v);
      }

      // Parked cars: nearest first.
      if (camPos.distanceToSquared(lastPick) > 16 || fwd.dot(lastFwd) < 0.9986 || quality !== lastQuality) {
        lastPick.copy(camPos);
        lastFwd.copy(fwd);
        lastQuality = quality;
        pickList = [];
        for (const p of sim.parkedNear(camPos.x, camPos.z, tier.far)) {
          const dx = p.x - camPos.x, dy = p.y - camPos.y, dz = p.z - camPos.z;
          const d2 = dx * dx + dy * dy + dz * dz;
          if (d2 > far2) continue;
          const d = Math.sqrt(d2);
          const seen = sphereInCone(cone, p.x, p.y + 1, p.z, 4);
          if (!seen && d > 30) continue;
          pickList.push({ i: pIndex.get(p)!, d, seen });
        }
        pickList.sort((a, b) => a.d - b.d);
      }
      for (const { i, d, seen } of pickList) {
        const p = parked[i];
        if (d < 12 && holdsEye(p.x, p.y, p.z, p.yaw, SPECS[p.kind])) continue;
        if (d < tier.near && pushNear(p.kind, pNear, i * 16, p.paint, -1, 0, 0, 0, null)) continue;
        if (seen) pushFar(p.kind, pFar, i * 16, p.paint, -1, 0);
      }
      for (const k of KINDS) flush(near[k]);
      flush(far.car);
      flush(far.box);
      beams.end();
      streaks.end();
    },
    stats() {
      let nn = 0;
      for (const k of KINDS) nn += near[k].n;
      return { near: nn, far: far.car.n + far.box.n, nearTris, farTris: far.car.n * far.car.tris + far.box.n * far.box.tris };
    },
    dispose() {
      for (const k of KINDS) near[k].mesh.geometry.dispose();
      far.car.mesh.geometry.dispose();
      far.box.mesh.geometry.dispose();
      carMat.dispose();
      busMat.dispose();
      beams.dispose();
      streaks.dispose();
      sign.tex.dispose();
      group.removeFromParent();
    },
  };
}

/** Headlight pools are drawn for moving vehicles closer than this (m). */
const BEAM_FAR = 160;
const BEAM_CAP = 160;

/**
 * Soft pools of headlight on the road ahead of moving vehicles at night: one additive instanced draw of a flat
 * fan in front of each bumper, tilted with the vehicle, faded along and across and with night. Kept below the
 * bloom threshold so they light the road without glowing.
 */
function headlightBeams(engine: Engine) {
  const len = 17, w0 = 1.7, w1 = 7.5;
  const g = new THREE.BufferGeometry();
  const pos: number[] = [], uv: number[] = [];
  const rows = 6;
  for (let r = 0; r <= rows; r++) {
    const t = r / rows, w = w0 + (w1 - w0) * t;
    for (const sx of [-1, 0, 1]) { pos.push((sx * w) / 2, 0, -t * len); uv.push(sx, t); }
  }
  const idx: number[] = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < 2; c++) {
    const a = r * 3 + c, b = a + 1, d = a + 3, e = d + 1;
    idx.push(a, d, b, b, d, e);
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  const mat = new THREE.ShaderMaterial({
    name: 'headlight pools',
    uniforms: { uBeam: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying float vDepth;
      void main() {
        vUv = uv;
        vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        vDepth = -mv.z;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uBeam;
      varying vec2 vUv;
      varying float vDepth;
      void main() {
        // Soft everywhere: a slow rise from the bumper, a long tail, a bell across; and faded out right in front
        // of the camera, where the flat fan would otherwise read as a hard bright bar on the road.
        float along = smoothstep(0.0, 0.4, vUv.y) * (1.0 - smoothstep(0.25, 1.0, vUv.y));
        float across = exp(-3.0 * vUv.x * vUv.x) * (1.0 - smoothstep(0.7, 1.0, abs(vUv.x)));
        float nearCam = smoothstep(2.0, 9.0, vDepth);
        gl_FragColor = vec4(vec3(1.0, 0.86, 0.66) * uBeam * along * across * nearCam, 1.0);
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const mesh = new THREE.InstancedMesh(g, mat, BEAM_CAP);
  mesh.name = 'vehicle headlight pools';
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.renderOrder = 1;
  mesh.count = 0;
  let n = 0;
  const arr = mesh.instanceMatrix.array as Float32Array;
  void engine;
  return {
    mesh,
    begin(night: number) {
      n = 0;
      mat.uniforms.uBeam.value = 0.26 * night;
      mesh.visible = night > 0.02;
    },
    push(v: Vehicle) {
      if (n >= BEAM_CAP || v.v < 0.5) return;
      const fx = -Math.sin(v.yaw), fz = -Math.cos(v.yaw);
      const half = v.spec.length / 2;
      // Just above the road at the bumper, tilted with the vehicle.
      writeMatrix(arr, n * 16, v.x + fx * half, v.y + 0.07 + Math.sin(v.pitch) * half, v.z + fz * half, v.yaw, v.pitch);
      n++;
    },
    end() {
      mesh.count = n;
      mesh.instanceMatrix.clearUpdateRanges();
      if (n > 0) { mesh.instanceMatrix.addUpdateRange(0, n * 16); mesh.instanceMatrix.needsUpdate = true; }
    },
    dispose() { g.dispose(); mat.dispose(); },
  };
}


/** Head and tail light glows are drawn for vehicles closer than this (m). */
const STREAK_FAR = 600;
const STREAK_CAP = 1200;
/** Tail light trail: metres of trail per m/s of speed, and its longest. */
export const TRAIL_SECONDS = 0.16;
export const TRAIL_MAX = 4.5;

/** Length of the red trail behind a vehicle moving at v m/s (0 when stopped; grows smoothly with speed). */
export function trailLength(v: number): number {
  return Math.min(TRAIL_MAX, Math.max(0, v - 0.5) * TRAIL_SECONDS);
}

/**
 * Night glows on vehicle lights: a soft halo on each headlight and a red trail stretched back from each tail light
 * in proportion to speed, so traffic reads as moving streaks of light (steady: no flicker, no per-frame noise). One
 * additive instanced draw of camera-facing capsules built in view space.
 */
function lightStreaks() {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0], 3));
  g.setIndex([0, 1, 2, 2, 1, 3]);
  const STRIDE = 12;
  const data = new Float32Array(STREAK_CAP * STRIDE);
  const ib = new THREE.InstancedInterleavedBuffer(data, STRIDE, 1);
  ib.setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('iP', new THREE.InterleavedBufferAttribute(ib, 4, 0)); // light position, trail length
  g.setAttribute('iB', new THREE.InterleavedBufferAttribute(ib, 4, 4)); // trail direction, radius
  g.setAttribute('iC', new THREE.InterleavedBufferAttribute(ib, 4, 8)); // colour, intensity
  g.instanceCount = 0;
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e7);
  const mat = new THREE.ShaderMaterial({
    name: 'vehicle light streaks',
    uniforms: { uK: { value: 0 }, uH: { value: 1080 } },
    vertexShader: /* glsl */ `
      attribute vec4 iP;
      attribute vec4 iB;
      attribute vec4 iC;
      varying vec4 vC;
      varying vec3 vL; // along (m from the light), across (m), trail length
      varying float vR;
      uniform float uH;
      void main() {
        vec3 a = (viewMatrix * vec4(iP.xyz, 1.0)).xyz;
        vec3 b = (viewMatrix * vec4(iP.xyz + iB.xyz * iP.w, 1.0)).xyz;
        // Radius held to a steady size on screen: no wider than about 2 degrees near the eye (a lamp's glow,
        // not a lit disc filling the view), and never under ~2 pixels far off, where a smaller quad would
        // shimmer as it crosses pixels; widened glows keep their light by dimming with the area.
        float depth = max(-a.z, 0.05);
        float px = 2.0 * depth / (projectionMatrix[1][1] * uH);
        float r0 = iB.w;
        float r = clamp(r0, 2.0 * px, max(depth * 0.035, 2.0 * px));
        float e = r > r0 ? (r0 * r0) / (r * r) : 1.0;
        // Pulled toward the eye by a radius so the glow is not cut by the body it sits on.
        a += normalize(-a) * r * 1.2;
        b += normalize(-b) * r * 1.2;
        vec2 d = b.xy - a.xy;
        float dl = length(d);
        vec2 dn = dl > 1e-4 ? d / dl : vec2(1.0, 0.0);
        vec2 pn = vec2(-dn.y, dn.x);
        vec3 p = mix(a, b, position.y);
        p.xy += pn * r * position.x + dn * r * (position.y * 2.0 - 1.0);
        vL = vec3(position.y * (dl + 2.0 * r) - r, position.x * r, dl);
        vR = r;
        vC = vec4(iC.rgb, iC.a * e);
        gl_Position = projectionMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uK;
      varying vec4 vC;
      varying vec3 vL;
      varying float vR;
      void main() {
        float along = vL.x, len = vL.z;
        float dA = along < 0.0 ? -along : max(along - len, 0.0);
        float dd = length(vec2(dA, vL.y)) / vR;
        // Gaussian core windowed to reach exactly zero at the quad's edge (dd = 1), so no square shows
        // however bright the glow is or however much bloom picks it up.
        float w = max(1.0 - dd * dd, 0.0);
        float core = exp(-dd * dd * 3.5) * w * w;
        // The trail fades from the lamp to its end.
        float t = len > 1e-3 ? clamp(along / len, 0.0, 1.0) : 0.0;
        float k = core * (1.0 - t) * (1.0 - t);
        gl_FragColor = vec4(vC.rgb * vC.a * k * uK, 1.0);
      }`,
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const mesh = new THREE.Mesh(g, mat);
  mesh.name = 'vehicle light streaks';
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  const bufSize = new THREE.Vector2();
  mesh.onBeforeRender = (renderer) => {
    const rt = renderer.getRenderTarget();
    mat.uniforms.uH.value = rt ? rt.height : renderer.getDrawingBufferSize(bufSize).y;
  };
  let n = 0;
  const put = (x: number, y: number, z: number, len: number, bx: number, bz: number, r: number, cr: number, cg: number, cb: number, k: number) => {
    if (n >= STREAK_CAP) return;
    const o = n++ * STRIDE;
    data[o] = x; data[o + 1] = y; data[o + 2] = z; data[o + 3] = len;
    data[o + 4] = bx; data[o + 5] = 0; data[o + 6] = bz; data[o + 7] = r;
    data[o + 8] = cr; data[o + 9] = cg; data[o + 10] = cb; data[o + 11] = k;
  };
  return {
    mesh,
    begin(night: number) {
      n = 0;
      mat.uniforms.uK.value = night;
      mesh.visible = night > 0.02;
    },
    push(v: Vehicle) {
      const sp = v.spec;
      const fx = -Math.sin(v.yaw), fz = -Math.cos(v.yaw);
      const rx = -fz, rz = fx;
      const half = sp.length / 2;
      const bus = v.kind === 'bus' || v.kind === 'bus18';
      const hy = bus ? 0.85 : Math.min(0.9, Math.max(0.6, sp.height * 0.45));
      const ty = bus ? 1.3 : Math.min(1.1, Math.max(0.7, sp.height * 0.57));
      const lx = sp.width / 2 - 0.3;
      const tl = trailLength(v.v);
      const brake = Math.min(1, Math.max(0, v.brake));
      for (const side of [-1, 1]) {
        const ox = rx * side * lx, oz = rz * side * lx;
        // headlight halo
        put(v.x + fx * (half + 0.05) + ox, v.y + hy, v.z + fz * (half + 0.05) + oz, 0, 0, 0, 0.24, 1.0, 0.88, 0.7, 0.75);
        // tail light trail (the articulated bus's rear unit swings; leave its tails as lamps only)
        if (v.kind === 'bus18') continue;
        put(v.x - fx * (half + 0.05) + ox, v.y + ty, v.z - fz * (half + 0.05) + oz, tl, -fx, -fz, 0.2, 1.0, 0.05, 0.03, 1.6 + 1.4 * brake);
      }
    },
    end() {
      g.instanceCount = n;
      ib.clearUpdateRanges();
      if (n > 0) { ib.addUpdateRange(0, n * STRIDE); ib.needsUpdate = true; }
    },
    dispose() { g.dispose(); mat.dispose(); },
  };
}
