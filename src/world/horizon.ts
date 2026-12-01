/**
 * Horizon set at true positions: the San Francisco skyline (named towers + generated mid-rises), Oakland and
 * Emeryville, Coit Tower, Sutro Tower, the Golden Gate Bridge and the Bay Bridge (west suspension spans, the
 * east span's single tower and skyway). Simple stylised geometry under the distant haze; windows and bridge
 * lights come on at night. The islands and Mt Tam are part of the outer terrain.
 */
import * as THREE from 'three';
import type { World } from '../data/types';
import { facadeMaterial } from './buildings';
import { hash1, HAZE_FOG_FRAGMENT, HAZE_GLSL, linearRGB } from './glsl';
import { BAY_BRIDGE, FILLER_CLUSTERS, GOLDEN_GATE, SF_TOWERS, SUTRO, type HorizonTower } from './horizonData';
import type { SharedUniforms } from './uniforms';

export interface Horizon {
  group: THREE.Group;
  update(night: number, pixelRatio?: number): void;
  /** Number of skyline buildings (named + generated). */
  towers: number;
  dispose(): void;
}

type V3 = [number, number, number];

/** Non-indexed triangle soup with facade attributes. */
class Soup {
  pos: number[] = []; nor: number[] = []; fac: number[] = []; col: number[] = []; info: number[] = [];
  tri(a: V3, b: V3, c: V3, out: V3 | null, ua: [number, number], ub: [number, number], uc: [number, number], color: [number, number, number], info: [number, number, number, number]) {
    const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    let n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    const l = Math.hypot(n[0], n[1], n[2]) || 1;
    n = [n[0] / l, n[1] / l, n[2] / l];
    if (out && n[0] * out[0] + n[1] * out[1] + n[2] * out[2] < 0) {
      // Flip winding to face `out`.
      [b, c] = [c, b];
      [ub, uc] = [uc, ub];
      n = [-n[0], -n[1], -n[2]];
    }
    for (const [p, u] of [[a, ua], [b, ub], [c, uc]] as [V3, [number, number]][]) {
      this.pos.push(...p); this.nor.push(...n); this.fac.push(...u); this.col.push(...color); this.info.push(...info);
    }
  }
  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('aFacade', new THREE.Float32BufferAttribute(this.fac, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('aInfo', new THREE.Float32BufferAttribute(this.info, 4));
    g.computeBoundingSphere();
    return g;
  }
}

/**
 * A prism from a ring at `base` to the same ring scaled by `taper` at base + h, with a flat cap.
 * Walls get facade UVs (u along the perimeter, v up the wall).
 */
function prism(s: Soup, ring: [number, number][], base: number, h: number, taper: number, mat: number, color: number, seed: number, floorH = 3.8, capTaper = -1) {
  const cx = ring.reduce((a, p) => a + p[0], 0) / ring.length, cz = ring.reduce((a, p) => a + p[1], 0) / ring.length;
  const top = ring.map(([x, z]): [number, number] => [cx + (x - cx) * taper, cz + (z - cz) * taper]);
  const c = linearRGB(color);
  const wall: [number, number, number, number] = [floorH, h, mat, seed];
  let u = 0;
  for (let i = 0; i < ring.length; i++) {
    const j = (i + 1) % ring.length;
    const a0: V3 = [ring[i][0], base, ring[i][1]], b0: V3 = [ring[j][0], base, ring[j][1]];
    const a1: V3 = [top[i][0], base + h, top[i][1]], b1: V3 = [top[j][0], base + h, top[j][1]];
    const len = Math.hypot(ring[j][0] - ring[i][0], ring[j][1] - ring[i][1]);
    const mx = (ring[i][0] + ring[j][0]) / 2 - cx, mz = (ring[i][1] + ring[j][1]) / 2 - cz;
    const out: V3 = [mx, 0, mz];
    s.tri(a0, b0, b1, out, [u, 0], [u + len, 0], [u + len, h], c, wall);
    s.tri(a0, b1, a1, out, [u, 0], [u + len, h], [u, h], c, wall);
    u += len;
  }
  // Cap (convex fan), optionally a raised pyramid when capTaper >= 0.
  const roof: [number, number, number, number] = [floorH, h, mat + 8, seed];
  const capY = base + h;
  const apex: V3 = [cx, capY + (capTaper >= 0 ? capTaper : 0), cz];
  for (let i = 0; i < top.length; i++) {
    const j = (i + 1) % top.length;
    s.tri(apex, [top[i][0], capY, top[i][1]], [top[j][0], capY, top[j][1]], [0, 1, 0], [0, 0], [0, 0], [0, 0], c.map((v) => v * 0.8) as [number, number, number], roof);
  }
}

function rect(x: number, z: number, w: number, d: number, rot: number, corners = 4, round = 0): [number, number][] {
  const out: [number, number][] = [];
  if (corners > 4) {
    for (let i = 0; i < corners; i++) {
      const a = (i / corners) * Math.PI * 2 + rot;
      out.push([x + Math.cos(a) * w / 2, z + Math.sin(a) * d / 2]);
    }
    return out;
  }
  const c = Math.cos(rot), s = Math.sin(rot);
  const pts: [number, number][] = round > 0
    ? [[-w / 2 + round, -d / 2], [w / 2 - round, -d / 2], [w / 2, -d / 2 + round], [w / 2, d / 2 - round], [w / 2 - round, d / 2], [-w / 2 + round, d / 2], [-w / 2, d / 2 - round], [-w / 2, -d / 2 + round]]
    : [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]];
  for (const [px, pz] of pts) out.push([x + px * c - pz * s, z + px * s + pz * c]);
  return out;
}

function addTower(s: Soup, t: HorizonTower, ground: number, seed: number) {
  const base = (t.ground ?? Math.max(2, ground)) - 2;
  const h = t.h + 2;
  switch (t.kind) {
    case 'salesforce': {
      // Rounded square tapering to the crown; the top ~30 m is an open lattice (lighter).
      const ring = rect(t.x, t.z, t.w, t.d, t.rot, 4, 9);
      prism(s, ring, base, h - 34, 0.82, 4, t.color, seed, 4.1);
      const r2 = rect(t.x, t.z, t.w * 0.82, t.d * 0.82, t.rot, 4, 7.4);
      prism(s, r2, base + h - 34, 34, 0.55, 2, 0xe2dcd0, seed + 0.1, 34, 4);
      break;
    }
    case 'pyramid': {
      // Transamerica: square pyramid to ~212 m, then the spire.
      prism(s, rect(t.x, t.z, t.w, t.d, t.rot), base, 214, 0.17, 2, t.color, seed, 3.9);
      prism(s, rect(t.x, t.z, t.w * 0.17, t.d * 0.17, t.rot), base + 214, h - 214, 0.05, 2, t.color, seed, 50);
      break;
    }
    case 'taper': {
      prism(s, rect(t.x, t.z, t.w, t.d, t.rot), base, h - 36, 0.7, t.mat, t.color, seed, 4);
      prism(s, rect(t.x, t.z, t.w * 0.7, t.d * 0.7, t.rot), base + h - 36, 36, 0.12, t.mat, t.color, seed, 36);
      break;
    }
    case 'cylinder':
      prism(s, rect(t.x, t.z, t.w, t.d, t.rot, 12), base, h, t.name === 'Coit Tower' ? 0.92 : 1, t.mat, t.color, seed, t.name === 'Coit Tower' ? 64 : 3.8);
      break;
    case 'slab':
      prism(s, rect(t.x, t.z, t.w, t.d, t.rot), base, h, 1, t.mat, t.color, seed, 3.7);
      break;
    default:
      prism(s, rect(t.x, t.z, t.w, t.d, t.rot), base, h, 1, t.mat, t.color, seed, t.mat === 4 ? 3.6 : 3.8);
  }
}

const FILLER_COLOURS = [0xd7d0c2, 0xc9c1b1, 0xb9b3a8, 0xe1dbcf, 0xa9a59d, 0x9aa2a6, 0xcbbfa8, 0xbdb5a5, 0x8e979c];

/** Generated mid-rises: deterministic, on land, not overlapping the named towers. */
export function fillerTowers(heightAt: (x: number, z: number) => number): HorizonTower[] {
  const out: HorizonTower[] = [];
  let k = 0;
  for (const c of FILLER_CLUSTERS) {
    let placed = 0;
    for (let tries = 0; tries < c.n * 6 && placed < c.n; tries++) {
      k++;
      const a = hash1(k * 7 + 1) * Math.PI * 2;
      const r = c.r * Math.sqrt(hash1(k * 13 + 5)) * (0.4 + 0.6 * hash1(k * 3 + 2));
      const x = c.x + Math.cos(a) * r, z = c.z + Math.sin(a) * r;
      if (heightAt(x, z) < 2.5) continue;
      if ([...SF_TOWERS, ...out].some((t) => Math.hypot(t.x - x, t.z - z) < Math.max(t.w, t.d) * 0.7 + 22)) continue;
      const falloff = 1 - r / c.r;
      const hr = hash1(k * 17 + 3);
      const h = c.hMin + (c.hMax - c.hMin) * Math.pow(hr, 1.8) * (0.45 + 0.55 * falloff);
      const glass = hash1(k * 23 + 9) > 0.72;
      out.push({
        name: `${c.name} ${placed}`, x, z, h, w: 22 + 26 * hash1(k * 29 + 4), d: 18 + 20 * hash1(k * 31 + 6),
        rot: c.rot + (hash1(k * 37 + 8) > 0.6 ? 0 : 0), kind: 'box', mat: glass ? 4 : 2,
        color: FILLER_COLOURS[Math.floor(hash1(k * 41 + 10) * FILLER_COLOURS.length)],
      });
      placed++;
    }
  }
  return out;
}

// ------------------------------------------------------------------------------------------------
// Bridges.

class Boxes {
  pos: number[] = []; nor: number[] = []; col: number[] = [];
  /** Box between two points (its long axis), with width (horizontal, across) and height (vertical). */
  beam(a: V3, b: V3, width: number, height: number, color: number) {
    const c = linearRGB(color);
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
    const len = Math.hypot(dx, dy, dz) || 1;
    const ax = new THREE.Vector3(dx / len, dy / len, dz / len);
    let side = new THREE.Vector3().crossVectors(ax, new THREE.Vector3(0, 1, 0));
    if (side.lengthSq() < 1e-6) side = new THREE.Vector3(1, 0, 0);
    side.normalize();
    const up = new THREE.Vector3().crossVectors(side, ax).normalize();
    const corners: THREE.Vector3[] = [];
    for (const t of [0, 1]) for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
      corners.push(new THREE.Vector3(a[0] + dx * t, a[1] + dy * t, a[2] + dz * t).addScaledVector(side, (sx * width) / 2).addScaledVector(up, (sy * height) / 2));
    }
    const faces = [[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]];
    const centre = new THREE.Vector3(a[0] + dx / 2, a[1] + dy / 2, a[2] + dz / 2);
    for (const f of faces) {
      const p = f.map((i) => corners[i]);
      const n = new THREE.Vector3().subVectors(p[1], p[0]).cross(new THREE.Vector3().subVectors(p[2], p[0])).normalize();
      const mid = p[0].clone().add(p[2]).multiplyScalar(0.5).sub(centre);
      const flip = n.dot(mid) < 0;
      const order = flip ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3];
      if (flip) n.negate();
      for (const i of order) { this.pos.push(p[i].x, p[i].y, p[i].z); this.nor.push(n.x, n.y, n.z); this.col.push(...c); }
    }
  }
  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.computeBoundingSphere();
    return g;
  }
}

/** Points along a suspension cable: parabola between two tower tops sagging to `low`. */
function cableSpan(a: V3, b: V3, low: number, n = 24): V3[] {
  const out: V3[] = [];
  const mid = (a[1] + b[1]) / 2;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const y = a[1] + (b[1] - a[1]) * t - 4 * (mid - low) * t * (1 - t);
    out.push([a[0] + (b[0] - a[0]) * t, y, a[2] + (b[2] - a[2]) * t]);
  }
  return out;
}

const off = (p: { x: number; z: number }, side: [number, number], d: number, y: number): V3 => [p.x + side[0] * d, y, p.z + side[1] * d];

function hazeStandard(shared: SharedUniforms, params: THREE.MeshStandardMaterialParameters, key: string): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial(params);
  m.onBeforeCompile = (s) => {
    s.uniforms.uHazeCap = shared.uHazeCap;
    s.uniforms.uHazeCapFar = shared.uHazeCapSet;
    s.uniforms.uHazeStretch = shared.uHazeStretch;
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${HAZE_GLSL}`).replace('#include <fog_fragment>', HAZE_FOG_FRAGMENT);
  };
  m.customProgramCacheKey = () => `haze-${key}`;
  return m;
}

function hazeLines(shared: SharedUniforms): THREE.LineBasicMaterial {
  const m = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.85 });
  m.onBeforeCompile = (s) => {
    s.uniforms.uHazeCap = shared.uHazeCap;
    s.uniforms.uHazeCapFar = shared.uHazeCapSet;
    s.uniforms.uHazeStretch = shared.uHazeStretch;
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${HAZE_GLSL}`).replace('#include <fog_fragment>', HAZE_FOG_FRAGMENT);
  };
  m.customProgramCacheKey = () => 'haze-lines';
  return m;
}

/** Distant point lights (bridge lamps, aviation lights): fixed pixel size, fade in with night, thin haze. */
function lightMaterial(shared: SharedUniforms): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    name: 'horizon lights',
    uniforms: { uNight: shared.env.uNight, uPixelRatio: { value: 1 }, uFogColorL: shared.env.uFogColor },
    vertexShader: /* glsl */ `
      attribute vec3 color;
      attribute float aSize;
      uniform float uPixelRatio;
      varying vec3 vColor;
      varying float vFade;
      void main() {
        vColor = color;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = aSize * uPixelRatio;
        vFade = exp(-(-mv.z) / 26000.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uNight;
      varying vec3 vColor;
      varying float vFade;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        float a = smoothstep(0.5, 0.05, d);
        float n = smoothstep(0.25, 0.75, uNight);
        gl_FragColor = vec4(vColor * a * n * (0.35 + 0.65 * vFade) * 3.0, 1.0);
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}

/**
 * Lights over San Francisco's land (x -20 to -11.7 km, z 6.4 to 17.5 km): a jittered 150 m grid kept where the
 * ground is above water, thinned away from downtown. Deterministic.
 */
export function cityCarpet(ground: (x: number, z: number) => number): { p: V3; c: [number, number, number]; s: number }[] {
  const out: { p: V3; c: [number, number, number]; s: number }[] = [];
  const step = 150;
  let k = 0;
  for (let z = 6400; z < 17500; z += step) {
    for (let x = -20000; x < -11700; x += step) {
      k++;
      const jx = x + (hash1(k * 3 + 1) - 0.5) * step, jz = z + (hash1(k * 3 + 2) - 0.5) * step;
      const y = ground(jx, jz);
      if (!(y > 1.5)) continue;
      const dDown = Math.hypot(jx + 12350, jz - 9150);
      if (hash1(k * 3 + 3) > 0.35 + 0.6 * Math.exp(-dDown / 3500)) continue;
      const h = hash1(k * 7 + 5);
      const c: [number, number, number] = h < 0.55 ? [1.0, 0.6, 0.28] : h < 0.9 ? [1.0, 0.86, 0.66] : [0.8, 0.88, 1.0];
      out.push({ p: [jx, y + 6, jz], c: [c[0] * 0.4, c[1] * 0.4, c[2] * 0.4], s: 1.3 + 0.8 * hash1(k * 11 + 9) });
    }
  }
  return out;
}

/** One moving headlight / taillight speck: a segment it drives along, its phase and laps per second. */
export interface Speck { ax: number; ay: number; az: number; bx: number; by: number; bz: number; phase: number; rate: number }

/**
 * Specks of traffic on the arterials for night aerials: on every 'major' line, both directions (offset to their
 * side of the centre line), one speck per ~`spacing` m, each driving its segment at 10-15 m/s and looping.
 * Deterministic (hashed), so a view looks the same on every load.
 */
export function arterialSpecks(paths: readonly { kind: string; width: number; points: readonly (readonly [number, number])[] }[],
  heightAt: (x: number, z: number) => number, spacing = 70): Speck[] {
  const out: Speck[] = [];
  let k = 0;
  for (const p of paths) {
    if (p.kind !== 'major') continue;
    const off = Math.max(1.5, p.width / 4);
    for (let i = 1; i < p.points.length; i++) {
      const [x0, z0] = p.points[i - 1], [x1, z1] = p.points[i];
      const len = Math.hypot(x1 - x0, z1 - z0);
      if (len < 8) continue;
      const nx = -(z1 - z0) / len, nz = (x1 - x0) / len;
      for (const dir of [1, -1]) {
        const [sx, sz, ex, ez] = dir > 0 ? [x0, z0, x1, z1] : [x1, z1, x0, z0];
        const ox = nx * off * dir, oz = nz * off * dir;
        const n = Math.max(1, Math.round(len / spacing));
        for (let j = 0; j < n; j++) {
          k++;
          const speed = 10 + 5 * hash1(k * 13 + 5);
          out.push({
            ax: sx + ox, ay: heightAt(sx, sz) + 0.9, az: sz + oz, bx: ex + ox, by: heightAt(ex, ez) + 0.9, bz: ez + oz,
            phase: (j + hash1(k * 7 + 1) * 0.8) / n, rate: speed / len,
          });
        }
      }
    }
  }
  return out;
}

/**
 * Night traffic specks (see arterialSpecks): moving in the vertex shader, white when heading toward the camera and
 * red going away, faded in only beyond ~250 m, where the real vehicles stop being drawn.
 */
function speckMaterial(shared: SharedUniforms): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    name: 'arterial traffic specks',
    uniforms: { uNight: shared.env.uNight, uTime: shared.env.uTime, uPixelRatio: { value: 1 } },
    vertexShader: /* glsl */ `
      attribute vec3 aB;
      attribute vec2 aP;
      uniform float uTime, uPixelRatio;
      varying vec3 vColor;
      varying float vFade;
      void main() {
        float t = fract(aP.x + uTime * aP.y);
        vec3 wp = mix(position, aB, t);
        vec4 mv = viewMatrix * vec4(wp, 1.0);
        gl_Position = projectionMatrix * mv;
        float dist = -mv.z;
        // Toward the camera: the headlights show; away: the tail lights.
        vec3 dir = aB - position;
        float toward = step(dot(dir, cameraPosition - wp), 0.0);
        vColor = mix(vec3(1.0, 0.86, 0.66), vec3(1.0, 0.08, 0.04), toward);
        gl_PointSize = mix(2.6, 2.0, toward) * uPixelRatio;
        // In from 250 m (real cars are drawn nearer), out at the ends of each segment, thinned by haze far off.
        vFade = smoothstep(250.0, 450.0, dist) * smoothstep(0.0, 0.06, t) * smoothstep(1.0, 0.94, t) * exp(-dist / 9000.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uNight;
      varying vec3 vColor;
      varying float vFade;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        float a = smoothstep(0.5, 0.1, d);
        gl_FragColor = vec4(vColor * a * vFade * smoothstep(0.3, 0.8, uNight) * 2.2, 1.0);
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}

export function createHorizon(world: World, shared: SharedUniforms): Horizon {
  const group = new THREE.Group();
  group.name = 'horizon';
  const ground = (x: number, z: number) => world.heightAt(x, z);

  // Skyline.
  const soup = new Soup();
  const towers = [...SF_TOWERS, ...fillerTowers(ground)];
  towers.forEach((t, i) => addTower(soup, t, ground(t.x, t.z), hash1(i * 101 + 7)));
  const skyGeo = soup.geometry();
  const skyMat = facadeMaterial(shared, true);
  const skyline = new THREE.Mesh(skyGeo, skyMat);
  skyline.name = 'skyline';
  skyline.matrixAutoUpdate = false;
  group.add(skyline);

  // Bridges.
  const bx = new Boxes();
  const gg = new Boxes();
  const cables: V3[][] = [];
  const lights: { p: V3; c: [number, number, number]; s: number }[] = [];
  const warm: [number, number, number] = [1.0, 0.62, 0.3];
  const white: [number, number, number] = [0.9, 0.92, 1.0];
  const red: [number, number, number] = [1.0, 0.12, 0.06];

  // Golden Gate.
  {
    const G = GOLDEN_GATE;
    const S = G.south, N = G.north;
    const L = Math.hypot(N.x - S.x, N.z - S.z);
    const u: [number, number] = [(N.x - S.x) / L, (N.z - S.z) / L];
    const side: [number, number] = [-u[1], u[0]];
    const hw = G.width / 2;
    const sa = { x: S.x - u[0] * G.sideSpan, z: S.z - u[1] * G.sideSpan };
    const na = { x: N.x + u[0] * G.sideSpan, z: N.z + u[1] * G.sideSpan };
    for (const T of [S, N]) {
      for (const sg of [-1, 1]) {
        gg.beam(off(T, side, sg * hw, 0), off(T, side, sg * hw * 0.85, G.towerH), 9, 14, G.color);
      }
      for (const y of [G.deckY - 12, 115, 160, 200, G.towerH - 4]) gg.beam(off(T, side, -hw, y), off(T, side, hw, y), 6, y > 210 ? 9 : 5, G.color);
      lights.push({ p: [T.x, G.towerH + 2, T.z], c: red, s: 3 });
    }
    // Deck from anchorage to anchorage (slight arch), and the approaches onto land.
    const deck = (a: { x: number; z: number }, b: { x: number; z: number }, ya: number, yb: number) => {
      gg.beam([a.x, ya, a.z], [b.x, yb, b.z], G.width, 7.5, G.color);
    };
    const mid = { x: (S.x + N.x) / 2, z: (S.z + N.z) / 2 };
    deck(sa, S, G.deckY - 4, G.deckY);
    deck(S, mid, G.deckY, G.deckY + 5);
    deck(mid, N, G.deckY + 5, G.deckY);
    deck(N, na, G.deckY, G.deckY - 2);
    for (const sg of [-1, 1]) {
      const ta: V3 = off(S, side, sg * hw * 0.9, G.towerH - 4), tb: V3 = off(N, side, sg * hw * 0.9, G.towerH - 4);
      cables.push([off(sa, side, sg * hw, G.deckY - 2), ta]);
      cables.push(cableSpan(ta, tb, G.deckY + 8, 32));
      cables.push([tb, off(na, side, sg * hw, G.deckY)]);
      for (let t = 0; t <= 1.0001; t += 1 / 40) {
        const p = { x: sa.x + (na.x - sa.x) * t, z: sa.z + (na.z - sa.z) * t };
        lights.push({ p: off(p, side, sg * hw, G.deckY + 5), c: [1.0, 0.7, 0.32], s: 2.2 });
      }
    }
  }

  // Bay Bridge, west span.
  {
    const B = BAY_BRIDGE;
    const W = B.west;
    const dirOf = (a: { x: number; z: number }, b: { x: number; z: number }): [number, number] => {
      const l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      return [(b.x - a.x) / l, (b.z - a.z) / l];
    };
    const u = dirOf(W[0], W[6]);
    const side: [number, number] = [-u[1], u[0]];
    const hw = 12;
    const deckY = (i: number) => (i === 0 ? B.deckY - 8 : B.deckY);
    for (let i = 0; i < W.length - 1; i++) {
      bx.beam([W[i].x, deckY(i), W[i].z], [W[i + 1].x, deckY(i + 1), W[i + 1].z], 2 * hw, 10, B.color);
    }
    // SF approach down to Rincon Hill.
    bx.beam([W[0].x - u[0] * 420, 30, W[0].z - u[1] * 420], [W[0].x, deckY(0), W[0].z], 2 * hw, 8, B.color);
    const towerIdx = [1, 2, 4, 5];
    for (const i of towerIdx) {
      const T = W[i];
      for (const sg of [-1, 1]) bx.beam(off(T, side, sg * hw, 0), off(T, side, sg * hw * 0.9, B.towerH), 8, 10, B.color);
      for (const y of [B.deckY - 14, 95, 125, B.towerH - 3]) bx.beam(off(T, side, -hw, y), off(T, side, hw, y), 4, 4, B.color);
      lights.push({ p: [T.x, B.towerH + 2, T.z], c: red, s: 2.6 });
    }
    // Centre anchorage W4 and the YBI anchorage.
    bx.beam([W[3].x - u[0] * 20, 0, W[3].z - u[1] * 20], [W[3].x + u[0] * 20, 0, W[3].z + u[1] * 20], 40, 2 * (B.deckY + 18), B.color);
    for (const sg of [-1, 1]) {
      const top = (i: number): V3 => off(W[i], side, sg * hw * 0.9, B.towerH - 3);
      const anchor = (i: number, y: number): V3 => off(W[i], side, sg * hw, y);
      const spans: V3[][] = [
        [anchor(0, deckY(0) + 2), top(1)],
        cableSpan(top(1), top(2), B.deckY + 8, 28),
        [top(2), anchor(3, B.deckY + 16)],
        [anchor(3, B.deckY + 16), top(4)],
        cableSpan(top(4), top(5), B.deckY + 8, 28),
        [top(5), anchor(6, B.deckY + 2)],
      ];
      cables.push(...spans);
      // Lights along the main cables (static) and the deck.
      for (const sp of spans) {
        const pts = sp.length > 2 ? sp : cableSpan(sp[0], sp[1], (sp[0][1] + sp[1][1]) / 2, 8);
        for (const p of pts) lights.push({ p, c: white, s: 1.8 });
      }
      for (let i = 0; i < W.length - 1; i++) {
        for (let t = 0; t < 1; t += 1 / 8) {
          const p = { x: W[i].x + (W[i + 1].x - W[i].x) * t, z: W[i].z + (W[i + 1].z - W[i].z) * t };
          lights.push({ p: off(p, side, sg * hw, B.deckY + 6), c: warm, s: 2 });
        }
      }
    }
  }

  // Bay Bridge, east span: single-tower self-anchored suspension span and the skyway to Oakland.
  {
    const B = BAY_BRIDGE;
    const T = B.sasTower;
    const fromYbi = (() => { const dx = T.x - B.ybiTunnel.x, dz = T.z - B.ybiTunnel.z, l = Math.hypot(dx, dz); return [dx / l, dz / l] as [number, number]; })();
    const side: [number, number] = [-fromYbi[1], fromYbi[0]];
    const west = { x: T.x - fromYbi[0] * 385, z: T.z - fromYbi[1] * 385 };
    const east = { x: T.x + fromYbi[0] * 180, z: T.z + fromYbi[1] * 180 };
    const deckY = 45;
    const hw = 26;
    bx.beam([B.ybiTunnel.x, 58, B.ybiTunnel.z], [west.x, deckY, west.z], 2 * hw, 6, B.eastColor);
    bx.beam([west.x, deckY, west.z], [east.x, deckY, east.z], 2 * hw, 6, B.eastColor);
    // Tower: four tapered legs read as one tapered shaft.
    bx.beam([T.x, 0, T.z], [T.x, B.sasH * 0.55, T.z], 16, 16, B.eastColor);
    bx.beam([T.x, B.sasH * 0.55, T.z], [T.x, B.sasH, T.z], 11, 11, B.eastColor);
    lights.push({ p: [T.x, B.sasH + 2, T.z], c: red, s: 2.6 });
    for (const sg of [-1, 1]) {
      const top: V3 = [T.x + side[0] * sg * 3, B.sasH - 2, T.z + side[1] * sg * 3];
      const w: V3 = off(west, side, sg * hw * 0.8, deckY + 2), e: V3 = off(east, side, sg * hw * 0.8, deckY + 2);
      cables.push(cableSpan(w, top, deckY + 20, 16), cableSpan(top, e, deckY + 30, 8));
    }
    // Skyway: a gentle curve from the SAS to the Oakland touchdown, dropping toward the shore.
    const p0 = east, p3 = B.oaklandTouchdown;
    const p1 = { x: p0.x + fromYbi[0] * 700, z: p0.z + fromYbi[1] * 700 };
    const p2 = { x: p3.x - 900, z: p3.z + 60 };
    let prev: V3 | null = null;
    const n = 20;
    for (let i = 0; i <= n; i++) {
      const t = i / n, m = 1 - t;
      const x = m * m * m * p0.x + 3 * m * m * t * p1.x + 3 * m * t * t * p2.x + t * t * t * p3.x;
      const z = m * m * m * p0.z + 3 * m * m * t * p1.z + 3 * m * t * t * p2.z + t * t * t * p3.z;
      const y = deckY - (deckY - 10) * t * t;
      const cur: V3 = [x, y, z];
      if (prev) {
        bx.beam(prev, cur, 2 * hw, 5, B.eastColor);
        if (i % 2 === 0) bx.beam([x, 0, z], [x, y - 2, z], 6, 6, B.eastColor);
      }
      lights.push({ p: [x + side[0] * hw, y + 4, z + side[1] * hw], c: white, s: 1.8 }, { p: [x - side[0] * hw, y + 4, z - side[1] * hw], c: white, s: 1.8 });
      prev = cur;
    }
    bx.beam([p3.x, 10, p3.z], [B.tollPlaza.x, 4, B.tollPlaza.z], 2 * hw, 3, 0x8d8f8f);
  }

  // Sutro Tower: three legs to the waist, three masts above, cross arms (lines; sub-pixel from Berkeley).
  {
    const S = SUTRO;
    const base = S.ground;
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI * 2 + 0.3;
      const legBase: V3 = [S.x + Math.cos(a) * 26, base, S.z + Math.sin(a) * 26];
      const waist: V3 = [S.x + Math.cos(a) * 10.5, base + 160, S.z + Math.sin(a) * 10.5];
      const tip: V3 = [S.x + Math.cos(a) * 9, base + S.h, S.z + Math.sin(a) * 9];
      cables.push([legBase, waist], [waist, tip]);
      lights.push({ p: tip, c: red, s: 2.4 });
    }
    for (const y of [160, 225, 285]) {
      const pts: V3[] = [];
      for (let k = 0; k <= 3; k++) {
        const a = (k / 3) * Math.PI * 2 + 0.3;
        pts.push([S.x + Math.cos(a) * 26, base + y, S.z + Math.sin(a) * 26]);
      }
      cables.push(pts);
    }
  }

  // San Francisco's lights across the water: a faint carpet of street and window lights over the city's land
  // (sodium amber and white, denser toward downtown), so the far shore reads as a line of light at night.
  for (const q of cityCarpet(ground)) lights.push(q);

  // Tall towers' aviation lights.
  for (const t of SF_TOWERS.filter((t) => t.h > 180)) lights.push({ p: [t.x, Math.max(2, ground(t.x, t.z)) + t.h + 2, t.z], c: red, s: 2.4 });

  const bridgeGeo = bx.geometry();
  const bridgeMat = hazeStandard(shared, { vertexColors: true, roughness: 0.6, metalness: 0.3 }, 'bridges');
  const bridges = new THREE.Mesh(bridgeGeo, bridgeMat);
  bridges.name = 'bay bridge';
  const ggGeo = gg.geometry();
  const ggMat = hazeStandard(shared, { vertexColors: true, roughness: 0.55, metalness: 0.1, emissive: new THREE.Color(1.0, 0.45, 0.18), emissiveIntensity: 0 }, 'gg');
  const golden = new THREE.Mesh(ggGeo, ggMat);
  golden.name = 'golden gate bridge';
  group.add(bridges, golden);

  // Cables as lines.
  const linePos: number[] = [], lineCol: number[] = [];
  const ggC = linearRGB(GOLDEN_GATE.color), bbC = linearRGB(BAY_BRIDGE.color);
  for (const c of cables) {
    const isGG = Math.abs(c[0][0] - GOLDEN_GATE.south.x) < 800;
    const col = isGG ? ggC : bbC;
    for (let i = 0; i < c.length - 1; i++) { linePos.push(...c[i], ...c[i + 1]); lineCol.push(...col, ...col); }
  }
  const lineGeo = new THREE.BufferGeometry();
  lineGeo.setAttribute('position', new THREE.Float32BufferAttribute(linePos, 3));
  lineGeo.setAttribute('color', new THREE.Float32BufferAttribute(lineCol, 3));
  const lineMat = hazeLines(shared);
  const lineMesh = new THREE.LineSegments(lineGeo, lineMat);
  lineMesh.name = 'cables';
  group.add(lineMesh);

  // Night lights.
  const lp = new Float32Array(lights.length * 3), lc = new Float32Array(lights.length * 3), ls = new Float32Array(lights.length);
  lights.forEach((l, i) => { lp.set(l.p, i * 3); lc.set(l.c, i * 3); ls[i] = l.s; });
  const lightGeo = new THREE.BufferGeometry();
  lightGeo.setAttribute('position', new THREE.BufferAttribute(lp, 3));
  lightGeo.setAttribute('color', new THREE.BufferAttribute(lc, 3));
  lightGeo.setAttribute('aSize', new THREE.BufferAttribute(ls, 1));
  lightGeo.computeBoundingSphere();
  const lightMat = lightMaterial(shared);
  const lightPts = new THREE.Points(lightGeo, lightMat);
  lightPts.name = 'horizon lights';
  lightPts.frustumCulled = false;
  lightPts.renderOrder = 4;
  group.add(lightPts);

  // Night traffic on the arterials (aerials).
  const specks = arterialSpecks(world.paths, ground);
  const spA = new Float32Array(specks.length * 3), spB = new Float32Array(specks.length * 3), spP = new Float32Array(specks.length * 2);
  specks.forEach((q, i) => {
    spA[i * 3] = q.ax; spA[i * 3 + 1] = q.ay; spA[i * 3 + 2] = q.az;
    spB[i * 3] = q.bx; spB[i * 3 + 1] = q.by; spB[i * 3 + 2] = q.bz;
    spP[i * 2] = q.phase; spP[i * 2 + 1] = q.rate;
  });
  const speckGeo = new THREE.BufferGeometry();
  speckGeo.setAttribute('position', new THREE.BufferAttribute(spA, 3));
  speckGeo.setAttribute('aB', new THREE.BufferAttribute(spB, 3));
  speckGeo.setAttribute('aP', new THREE.BufferAttribute(spP, 2));
  speckGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e7);
  const speckMat = speckMaterial(shared);
  const speckPts = new THREE.Points(speckGeo, speckMat);
  speckPts.name = 'arterial traffic specks';
  speckPts.frustumCulled = false;
  speckPts.renderOrder = 4;
  speckPts.visible = false;
  group.add(speckPts);

  return {
    group,
    towers: towers.length,
    update(night: number, pixelRatio?: number) {
      ggMat.emissiveIntensity = 0.35 * THREE.MathUtils.smoothstep(night, 0.3, 0.8);
      lightPts.visible = night > 0.2;
      speckPts.visible = night > 0.3 && specks.length > 0;
      if (pixelRatio) { lightMat.uniforms.uPixelRatio.value = pixelRatio; speckMat.uniforms.uPixelRatio.value = pixelRatio; }
    },
    dispose() {
      skyGeo.dispose(); skyMat.dispose(); bridgeGeo.dispose(); bridgeMat.dispose(); ggGeo.dispose(); ggMat.dispose();
      lineGeo.dispose(); lineMat.dispose(); lightGeo.dispose(); lightMat.dispose(); speckGeo.dispose(); speckMat.dispose();
    },
  };
}
