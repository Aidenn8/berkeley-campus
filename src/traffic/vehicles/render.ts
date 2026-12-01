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
  medium: { near: 65, far: 380, nearTris: 80000, shadows: true },
  high: { near: 95, far: 520, nearTris: 115000, shadows: true },
};

const CAP: Record<VehicleKind, number> = { sedan: 90, hatch: 60, suv: 90, pickup: 40, van: 40, truck: 16, bus: 8, bus18: 6 };
const FAR_CAP = 1400;

export interface VehicleUniforms {
  uHead: { value: number };
  uTail: { value: number };
  uBrake: { value: number };
  uInd: { value: number };
  uSignGlow: { value: number };
}

const VERT_PARS = /* glsl */ `
attribute vec4 aPart;
attribute float aHubX;
attribute vec3 aPaint;
attribute vec4 aState;
uniform float uJointZ;
flat varying float vPart;
flat varying vec4 vState;
#ifdef VEH_SIGN
attribute vec2 aUv;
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

const FRAG_PARS = /* glsl */ `
uniform float uHead;
uniform float uTail;
uniform float uBrake;
uniform float uInd;
uniform float uVehTime;
uniform float uSignGlow;
flat varying float vPart;
flat varying vec4 vState;
#ifdef VEH_SIGN
uniform sampler2D uSign;
uniform float uRows;
varying vec2 vSignUv;
flat varying float vRow;
#endif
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
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvehBend(transformed, false);')
      .replace('#include <color_vertex>', `#include <color_vertex>
        vPart = aPart.x;
        vState = aState;
        if (aPart.x < 0.5) vColor.rgb = aPaint;
        #ifdef VEH_SIGN
        vSignUv = aUv;
        vRow = aRow;
        #endif`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${FRAG_PARS}`)
      .replace('#include <color_fragment>', '#include <color_fragment>\nint vp = int(vPart + 0.5);')
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        if (vp == 0) roughnessFactor = 0.36;
        else if (vp == 2) roughnessFactor = 0.07;
        else if (vp == 7) roughnessFactor = 0.85;
        else if (vp >= 3) roughnessFactor = 0.5;`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
        metalnessFactor = vp == 0 ? 0.12 : vp == 2 ? 0.65 : 0.04;`)
      .replace('#include <emissivemap_fragment>', EMIT);
  };
  m.customProgramCacheKey = () => (sign ? 'veh-bus-1' : 'veh-1');
  return m;
}

/** Amber LED route numbers, one row per route, on black. */
function signTexture(refs: string[]): { tex: THREE.Texture; rows: number; row: Map<string, number> } {
  const rows = Math.max(1, refs.length);
  const w = 256, h = 48;
  const canvas = typeof document !== 'undefined' ? document.createElement('canvas') : null;
  const row = new Map<string, number>();
  refs.forEach((r, i) => row.set(r, i));
  if (!canvas) return { tex: new THREE.Texture(), rows, row };
  canvas.width = w;
  canvas.height = h * rows;
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, w, h * rows);
  refs.forEach((r, i) => {
    g.fillStyle = '#ffb22e';
    g.font = `bold ${Math.round(h * 0.78)}px "Source Sans 3 Variable", "Arial Narrow", sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(r, w / 2, h * i + h * 0.54);
  });
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return { tex, rows, row };
}

interface Pool {
  mesh: THREE.InstancedMesh;
  paint: THREE.InstancedBufferAttribute;
  state: THREE.InstancedBufferAttribute;
  row: THREE.InstancedBufferAttribute | null;
  n: number;
  tris: number;
}

function makePool(geo: THREE.BufferGeometry, mat: THREE.Material, cap: number, name: string, sign: boolean): Pool {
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
  return { mesh, paint, state, row, n: 0, tris: triangles(geo) };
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
  const u: VehicleUniforms = { uHead: { value: 0.35 }, uTail: { value: 0 }, uBrake: { value: 3 }, uInd: { value: 3 }, uSignGlow: { value: 1 } };
  const refs = [...new Set(sim.traffic.busRoutes.map((r) => r.ref))];
  const sign = signTexture(refs);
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

  // Paint colours in linear space.
  const lin = new Map<number, [number, number, number]>();
  const c = new THREE.Color();
  const linear = (hex: number) => {
    let v = lin.get(hex);
    if (!v) { c.setHex(hex); v = [c.r, c.g, c.b]; lin.set(hex, v); }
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

  const pushNear = (k: VehicleKind, m: Float32Array, mo: number, paint: number, s0: number, s1: number, s2: number, s3: number, route: string | null): boolean => {
    const pool = near[k];
    if (pool.n >= CAP[k] || nearTris + pool.tris > tier.nearTris) return false;
    const i = pool.n++;
    const arr = pool.mesh.instanceMatrix.array as Float32Array;
    for (let j = 0; j < 16; j++) arr[i * 16 + j] = m[mo + j];
    const [r, g, b] = linear(paint);
    const pa = pool.paint.array as Float32Array, st = pool.state.array as Float32Array;
    pa[i * 3] = r; pa[i * 3 + 1] = g; pa[i * 3 + 2] = b;
    st[i * 4] = s0; st[i * 4 + 1] = s1; st[i * 4 + 2] = s2; st[i * 4 + 3] = s3;
    if (pool.row) (pool.row.array as Float32Array)[i] = route !== null ? sign.row.get(route) ?? 0 : 0;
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
      const route = v.bus ? sim.traffic.busRoutes[v.bus.route].ref : null;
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

      camera.getWorldPosition(camPos);
      camera.getWorldDirection(fwd);
      const persp = camera as THREE.PerspectiveCamera;
      const half = persp.isPerspectiveCamera ? frustumHalfAngle(persp.fov, persp.aspect) : Math.PI / 2;
      setCone(cone, camPos.x, camPos.y, camPos.z, fwd.x, fwd.y, fwd.z, half + 0.12);
      for (const k of KINDS) near[k].n = 0;
      far.car.n = 0; far.box.n = 0;
      beams.begin(n);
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
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uBeam;
      varying vec2 vUv;
      void main() {
        float along = smoothstep(0.0, 0.12, vUv.y) * (1.0 - smoothstep(0.35, 1.0, vUv.y));
        float across = 1.0 - smoothstep(0.35, 1.0, abs(vUv.x));
        gl_FragColor = vec4(vec3(1.0, 0.88, 0.7) * uBeam * along * across, 1.0);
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
      mat.uniforms.uBeam.value = 0.32 * night;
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

