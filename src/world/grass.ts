/**
 * Grass tufts: small instanced clumps of blades on lawns, and taller paler straw tufts on the dry hills, within
 * ~25 m of the camera (medium/high tiers), so the ground has real depth at player height. Placement is a world-anchored jittered grid (stable as the camera
 * moves, no swimming), kept only where the baked surface is grass (src/world/surface.ts); tufts shrink away toward
 * the edge of the radius, so nothing pops. Colour follows the ground, light follows the ground (sun, shadows, lamp
 * pools at night).
 */
import * as THREE from 'three';
import type { GroundTile } from '../data/types';
import { hash1 } from './glsl';
import { surfaceAt, SURFACE, SURFACE_COLORS, type SurfaceId } from './surface';
import { GROUND_RENDER_ORDER } from './terrain';
import type { SharedUniforms } from './uniforms';

/** Grid cell (m): one candidate tuft per cell. */
export const TUFT_CELL = 0.3;
/** Tufts are drawn out to this distance (m); they shrink to nothing over the last few metres. */
export const TUFT_RADIUS = 20;

/** How a surface grows: mown lawn, long dry grass, sparse clumps under trees and on banks, or nothing. */
export type Growth = 'lawn' | 'dry' | 'wood' | null;
export function growthOn(c: SurfaceId | null | undefined): Growth {
  switch (c) {
    case SURFACE.lawn: case SURFACE.field: return 'lawn';
    case SURFACE.dry: case SURFACE.scrub: return 'dry';
    case SURFACE.woodland: case SURFACE.creekBank: case SURFACE.yard: return 'wood';
    default: return null;
  }
}

/** Smooth value noise in [0, 1] (world-anchored), for clumping. */
export function valueNoise(x: number, z: number, seed = 0): number {
  const xi = Math.floor(x), zi = Math.floor(z);
  const fx = x - xi, fz = z - zi;
  const h = (i: number, j: number) => hash1(Math.imul(i, 73856093) ^ Math.imul(j, 19349663) ^ seed);
  const u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
  const a = h(xi, zi) + (h(xi + 1, zi) - h(xi, zi)) * u;
  const b = h(xi, zi + 1) + (h(xi + 1, zi + 1) - h(xi, zi + 1)) * u;
  return a + (b - a) * v;
}

/**
 * How thick the tufts grow at (x, z), 0..1: clumps a metre or two across (grass grows in patches, not on a grid),
 * bare worn spots where the low-frequency noise is high, and thicker growth along lawn edges (the mower misses
 * them) and in the shade under trees (`shade` 0..1). Pure, for tests.
 */
export function tuftDensity(x: number, z: number, edge: number, shade: number): number {
  const clump = valueNoise(x * 0.7, z * 0.7, 11) * 0.6 + valueNoise(x * 2.1, z * 2.1, 29) * 0.4;
  const worn = valueNoise(x * 0.18, z * 0.18, 53);
  let d = Math.max(0, Math.min(1, (clump - 0.22) / 0.36));
  const bare = Math.max(0, Math.min(1, (worn - 0.62) / 0.12));
  d = Math.max(d, 0.15) * (1 - bare * 0.9);
  d = d * 1.05 + 0.6 * edge + 0.35 * shade;
  return Math.max(0, Math.min(1, d));
}

/**
 * Candidate tuft positions in the ring of cells within `radius` of (cx, cz): world-anchored, one jittered point
 * per cell, about `density` of the cells. Deterministic: the same cell always gives the same tuft.
 */
export function tuftCandidates(cx: number, cz: number, radius: number, cell = TUFT_CELL, density = 0.72): { x: number; z: number; h: number; k: number }[] {
  const out: { x: number; z: number; h: number; k: number }[] = [];
  const i0 = Math.floor((cx - radius) / cell), i1 = Math.floor((cx + radius) / cell);
  const j0 = Math.floor((cz - radius) / cell), j1 = Math.floor((cz + radius) / cell);
  const r2 = radius * radius;
  for (let j = j0; j <= j1; j++) {
    for (let i = i0; i <= i1; i++) {
      const id = (i * 92837111) ^ (j * 689287499);
      const k = hash1(id);
      if (k > density) continue;
      const x = (i + 0.15 + 0.7 * hash1(id + 1)) * cell, z = (j + 0.15 + 0.7 * hash1(id + 2)) * cell;
      const dx = x - cx, dz = z - cz;
      if (dx * dx + dz * dz > r2) continue;
      out.push({ x, z, h: hash1(id + 3), k: k / density });
    }
  }
  return out;
}

/** One tuft: 9 thin blades in a loose fan round the centre, 6–16 cm tall (a mown lawn; before instance scale). */
function tuftGeometry(): THREE.BufferGeometry {
  const pos: number[] = [], col: number[] = [], nor: number[] = [], tip: number[] = [];
  const blades = 9;
  for (let b = 0; b < blades; b++) {
    const a = (b / blades) * Math.PI * 2 + hash1(b * 7 + 1) * 0.9;
    const r = 0.01 + 0.07 * hash1(b * 7 + 2);
    const bx = Math.cos(a) * r, bz = Math.sin(a) * r;
    const h = 0.06 + 0.1 * hash1(b * 7 + 3) * hash1(b * 7 + 9);
    const lean = 0.2 + 0.4 * hash1(b * 7 + 4);
    const tx = bx + Math.cos(a) * h * lean, tz = bz + Math.sin(a) * h * lean;
    const w = 0.011 + 0.008 * hash1(b * 7 + 5);
    // Blade cross direction (perpendicular to the lean).
    const px = -Math.sin(a) * w, pz = Math.cos(a) * w;
    const base = 0.94 + 0.12 * hash1(b * 7 + 6);
    pos.push(bx - px, 0, bz - pz, bx + px, 0, bz + pz, tx, h, tz);
    for (let v = 0; v < 3; v++) {
      const top = v === 2 ? 1 : 0;
      const k = top ? 1.14 : base;
      col.push(k, k, k);
      // Normals lean up so tufts shade like the lawn they stand on, not like walls.
      nor.push(Math.cos(a) * 0.12, 1, Math.sin(a) * 0.12);
      tip.push(top);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('aTip', new THREE.Float32BufferAttribute(tip, 1));
  g.computeBoundingSphere();
  return g;
}

const VERT_PARS = /* glsl */ `
uniform float uTimeG;
uniform vec2 uWindG;
uniform float uRadiusG;
attribute float aTip;
varying vec3 vWPosG;
`;
const VERT = /* glsl */ `
#include <begin_vertex>
{
  vec3 ip = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
  // Shrink toward the edge of the radius (no popping), sway the tips.
  float d = length(ip.xz - cameraPosition.xz);
  float s = 1.0 - smoothstep(uRadiusG * 0.45, uRadiusG * 0.97, d);
  s *= s * (3.0 - 2.0 * s);
  transformed *= s;
  float ph = dot(ip.xz, vec2(1.7, 2.3));
  transformed.xz += uWindG * aTip * 0.035 * (0.6 + 0.4 * sin(uTimeG * 2.2 + ph));
}
`;
const VERT_END = /* glsl */ `
#include <project_vertex>
vWPosG = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
`;
const FRAG_PARS = /* glsl */ `
uniform sampler2D uLampMapG;
uniform vec4 uLampRectG;
uniform float uNightG;
varying vec3 vWPosG;
`;
const FRAG_EMIT = /* glsl */ `
#include <emissivemap_fragment>
{
  vec2 lUv = vec2((vWPosG.x - uLampRectG.x) / uLampRectG.z, 1.0 - (vWPosG.z - uLampRectG.y) / uLampRectG.w);
  float lamp = texture2D(uLampMapG, lUv).r;
  vec3 lit = mix(vec3(dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15))), diffuseColor.rgb, 0.6);
  totalEmissiveRadiance += lit * vec3(1.0, 0.63, 0.32) * lamp * lamp * 2.0 * uNightG;
}
`;

export interface GrassView {
  mesh: THREE.InstancedMesh;
  update(camera: THREE.Camera, enabled: boolean, force?: boolean): void;
  count(): number;
  dispose(): void;
}

const MAX_TUFTS = 12000;

export function createGrass(tiles: readonly GroundTile[], shared: SharedUniforms, heightAt: (x: number, z: number) => number,
  exclude: (x: number, z: number) => boolean = () => false): GrassView {
  const geo = tuftGeometry();
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0, side: THREE.DoubleSide });
  mat.name = 'grass tufts';
  // Left out of the depth buffer (and drawn last): the ambient occlusion pass would paint every blade near black.
  mat.depthWrite = false;
  mat.onBeforeCompile = (s) => {
    s.uniforms.uTimeG = shared.env.uTime;
    s.uniforms.uWindG = shared.env.uWind;
    s.uniforms.uRadiusG = { value: TUFT_RADIUS };
    s.uniforms.uLampMapG = shared.uLampMap;
    s.uniforms.uLampRectG = shared.uLampRect;
    s.uniforms.uNightG = shared.env.uNight;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\n${VERT_PARS}`)
      .replace('#include <begin_vertex>', VERT)
      .replace('#include <project_vertex>', VERT_END)
      // A blade is as sunlit as the lawn it stands in: look the shadow up a little above it, clear of the ground's own.
      .replace('#include <shadowmap_vertex>', '#ifdef USE_SHADOWMAP\n  worldPosition.y += 0.2;\n#endif\n#include <shadowmap_vertex>');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${FRAG_PARS}`)
      // Both faces shade like the ground they stand on (no dark undersides).
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n  normal = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);')
      .replace('#include <emissivemap_fragment>', FRAG_EMIT);
  };
  mat.customProgramCacheKey = () => 'grass-tufts-v6';
  const mesh = new THREE.InstancedMesh(geo, mat, MAX_TUFTS);
  mesh.name = 'grass tufts';
  mesh.renderOrder = GROUND_RENDER_ORDER + 2;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX_TUFTS * 3), 3);
  mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.receiveShadow = true;
  mesh.castShadow = false;
  mesh.count = 0;
  mesh.visible = false;

  const at = (x: number, z: number) => surfaceAt(tiles, x, z);
  const camPos = new THREE.Vector3();
  const last = new THREE.Vector3(Infinity, 0, 0);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), sc = new THREE.Vector3();
  const Y = new THREE.Vector3(0, 1, 0);
  const base = {
    lawn: new THREE.Color(SURFACE_COLORS.lawn), dry: new THREE.Color(SURFACE_COLORS.dry), wood: new THREE.Color(0x46552c),
  };
  const col = new THREE.Color();
  let pendingTiles = false;

  function rebuild() {
    const arr = mesh.instanceMatrix.array as Float32Array;
    const carr = mesh.instanceColor!.array as Float32Array;
    let n = 0;
    let waiting = false;
    /** Fraction of four neighbours ~0.6 m away that are not lawn: the lawn's edge. */
    const edgeAt = (x: number, z: number) => {
      let e = 0;
      for (const [dx, dz] of [[0.6, 0], [-0.6, 0], [0, 0.6], [0, -0.6]]) if (growthOn(at(x + dx, z + dz)) !== 'lawn') e++;
      return e / 4;
    };
    const tilt = new THREE.Euler();
    const qt = new THREE.Quaternion();
    for (const c of tuftCandidates(camPos.x, camPos.z, TUFT_RADIUS, TUFT_CELL, 1)) {
      if (n >= MAX_TUFTS) break;
      const here = at(c.x, c.z);
      if (here === undefined) waiting = true;
      // Lawn; on the dry hills taller, wider straw tufts (knee-high wild oats and fescue), a little sparser; under
      // trees and on banks sparse dark clumps (ferns, ivy runners, grass in the shade).
      const growth = growthOn(here);
      if (!growth) continue;
      const lawn = growth === 'lawn', dry = growth === 'dry', wood = growth === 'wood';
      const edge = lawn ? edgeAt(c.x, c.z) : 0;
      const dens = tuftDensity(c.x, c.z, edge, 0) * (here === SURFACE.field ? 0.5 : lawn ? 0.8 : dry ? 0.7 : 0.45);
      if (c.k > dens) continue;
      if (exclude(c.x, c.z)) continue;
      // The tall clumps of beds and banks keep their leaves off the paving beside them.
      if (wood && [[0.3, 0], [-0.3, 0], [0, 0.3], [0, -0.3]].some(([dx, dz]) => !growthOn(at(c.x + dx, c.z + dz)) || exclude(c.x + dx, c.z + dz))) continue;
      // Clump-correlated height and tint: neighbours in a clump look alike, clumps differ.
      const cl = valueNoise(c.x * 0.9, c.z * 0.9, 71);
      const tint = valueNoise(c.x * 0.45, c.z * 0.45, 97);
      q.setFromAxisAngle(Y, c.h * Math.PI * 2);
      tilt.set((hash1((c.x * 1000) | 0) - 0.5) * 0.5, 0, (hash1((c.z * 1000) | 0) - 0.5) * 0.5);
      q.multiply(qt.setFromEuler(tilt));
      const s = (0.6 + 0.5 * c.k / Math.max(dens, 0.05)) * (0.8 + 0.5 * cl) * (1 + 0.35 * edge);
      const w = dry ? s * 1.15 : wood ? s * 1.3 : s, hgt = dry ? s * (1.6 + 1.6 * c.h) : wood ? s * (1.4 + 1.2 * c.h) : s * (0.5 + 0.55 * c.h) * (0.75 + 0.5 * cl);
      m4.compose(p.set(c.x, heightAt(c.x, c.z) - 0.02, c.z), q, sc.set(w * (0.8 + 0.4 * c.h), hgt, w));
      m4.toArray(arr, n * 16);
      // The ground's own colour, varied per clump (yellower or bluer, lighter or darker) and a little per tuft.
      const v = (0.82 + 0.3 * cl) * (0.94 + 0.12 * c.h);
      const warm = (tint - 0.5) * 0.3;
      col.copy(base[growth]);
      if (lawn) col.lerp(base.dry, 0.3 * Math.max(0, tint - 0.45)).multiplyScalar(0.86);
      carr[n * 3] = col.r * (1 + warm) * v;
      carr[n * 3 + 1] = col.g * v;
      carr[n * 3 + 2] = col.b * (1 - warm) * v;
      n++;
    }
    pendingTiles = waiting;
    mesh.count = n;
    mesh.instanceMatrix.clearUpdateRanges();
    mesh.instanceMatrix.addUpdateRange(0, n * 16);
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor!.clearUpdateRanges();
    mesh.instanceColor!.addUpdateRange(0, n * 3);
    mesh.instanceColor!.needsUpdate = true;
  }

  return {
    mesh,
    update(camera, enabled, force = false) {
      camera.getWorldPosition(camPos);
      // Only near the ground (a high flyover sees no blades anyway).
      const on = enabled && camPos.y - heightAt(camPos.x, camPos.z) < 25;
      mesh.visible = on && mesh.count > 0;
      if (!on) { last.set(Infinity, 0, 0); return; }
      const moved = (camPos.x - last.x) ** 2 + (camPos.z - last.z) ** 2;
      if (!force && !pendingTiles && moved < 2.5 * 2.5) return;
      last.copy(camPos);
      rebuild();
      mesh.visible = mesh.count > 0;
    },
    count: () => mesh.count,
    dispose() { geo.dispose(); mat.dispose(); mesh.dispose(); },
  };
}
