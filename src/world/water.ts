/**
 * Water: Strawberry Creek ribbons (shallow, flowing, sparkling), ponds and pools, and the Bay (gentle
 * waves, sky reflections, the sun's glitter path at golden hour). One lit material family: ripple normals are
 * computed in the shader from scrolling noise, so the engine's sun, sky reflections and fog all apply.
 */
import * as THREE from 'three';
import type { World } from '../data/types';
import { HAZE_FOG_FRAGMENT, HAZE_GLSL, NOISE_GLSL } from './glsl';
import type { SharedUniforms } from './uniforms';
import { GROUND_RENDER_ORDER } from './terrain';

export type WaterKind = 'bay' | 'creek' | 'pond' | 'pool' | 'fountain' | 'still';

const WATER_VERT_PARS = /* glsl */ `
attribute vec2 aFlow;
#ifdef CREEK
attribute float aEdge;
#endif
varying vec3 vWPosW;
varying vec2 vFlow;
varying float vEdge;
`;
const WATER_VERT = /* glsl */ `
#include <project_vertex>
vWPosW = (modelMatrix * vec4(transformed, 1.0)).xyz;
vFlow = aFlow;
#ifdef CREEK
vEdge = aEdge;
#else
vEdge = 1.0;
#endif
`;

const WATER_FRAG_PARS = /* glsl */ `
uniform float uTimeW;
uniform vec3 uSunDirW;
uniform vec3 uSunColorW;
uniform float uNightW;
uniform vec3 uDeep;
uniform vec3 uShallow;
uniform float uWaveScale;
uniform float uWaveAmp;
varying vec3 vWPosW;
varying vec2 vFlow;
varying float vEdge;
${NOISE_GLSL}
vec2 waterSlope(vec2 p, float t) {
  // Two scrolling noise layers; finite differences give the surface slope.
  float e = 0.15 * uWaveScale;
  vec2 f = vFlow * t;
  vec2 q1 = p / (3.0 * uWaveScale) + f * 0.35 + vec2(t * 0.05, t * 0.03);
  vec2 q2 = p / (1.3 * uWaveScale) - vec2(t * 0.04, -t * 0.06) + f * 0.6;
  float h0 = wNoise(q1) + 0.5 * wNoise(q2);
  float hx = wNoise(q1 + vec2(e / (3.0 * uWaveScale), 0.0)) + 0.5 * wNoise(q2 + vec2(e / (1.3 * uWaveScale), 0.0));
  float hz = wNoise(q1 + vec2(0.0, e / (3.0 * uWaveScale))) + 0.5 * wNoise(q2 + vec2(0.0, e / (1.3 * uWaveScale)));
  return vec2(hx - h0, hz - h0) / e;
}
`;

const WATER_COLOR = /* glsl */ `
#include <color_fragment>
float wDist = length(cameraPosition - vWPosW);
vec3 wV = normalize(cameraPosition - vWPosW);
float facing = clamp(wV.y, 0.0, 1.0);
diffuseColor.rgb = mix(uShallow, uDeep, 1.0 - pow(1.0 - facing, 3.0));
// Creek ribbons fade out over their outer edges (water thins onto the bed instead of a cut strip).
#ifdef CREEK
diffuseColor.a *= smoothstep(0.0, 0.45, vEdge);
#endif
#ifdef BAY
  // Large, slow colour variation (wind patches) on the Bay.
  diffuseColor.rgb *= 0.88 + 0.24 * wFbm3(vWPosW.xz * 0.0004 + uTimeW * 0.002);
#endif
`;

const WATER_NORMAL = /* glsl */ `
#include <normal_fragment_maps>
{
  float fadeW = 1.0 - smoothstep(40.0 * uWaveScale, 900.0 * uWaveScale, wDist);
  vec2 sl = waterSlope(vWPosW.xz, uTimeW) * uWaveAmp * (0.25 + 0.75 * fadeW);
  vec3 wn = normalize(vec3(-sl.x, 1.0, -sl.y));
  normal = normalize((viewMatrix * vec4(wn, 0.0)).xyz);
}
`;

const WATER_ROUGH = /* glsl */ `
#include <metalnessmap_fragment>
#ifdef BAY
  // Far away the ripples are sub-pixel: widen the highlight instead (a glitter path, not a mirror disc).
  roughnessFactor = mix(roughnessFactor, 0.5, smoothstep(300.0, 4000.0, wDist));
#endif
`;

const WATER_EMIT = /* glsl */ `
#include <emissivemap_fragment>
{
  // Glitter: tiny glints where the rippled surface mirrors the sun. Smooth in time (no strobing).
  vec3 wnW = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
  vec3 h = normalize(uSunDirW + wV);
  float spec = pow(max(dot(wnW, h), 0.0), 220.0);
  float sparkle = smoothstep(0.62, 0.95, wNoise(vWPosW.xz * 2.2 / uWaveScale + vec2(uTimeW * 0.6, -uTimeW * 0.45)));
  float sunUp = smoothstep(-0.02, 0.08, uSunDirW.y);
  float farFade = 1.0 - smoothstep(40.0 * uWaveScale, 400.0 * uWaveScale, wDist);
  totalEmissiveRadiance += uSunColorW * spec * (0.6 + 2.5 * sparkle) * sunUp * 0.9 * farFade;
  #ifdef BAY
  {
    // The sun's glitter path: the mirror direction compared with the sun, narrow sideways, long up and down
    // (wave facets tilt the reflection far more along the view than across it).
    vec3 R = reflect(-wV, vec3(0.0, 1.0, 0.0));
    vec2 rh = normalize(R.xz + 1e-5), sh = normalize(uSunDirW.xz + 1e-5);
    float dAz = acos(clamp(dot(rh, sh), -1.0, 1.0));
    float dEl = asin(clamp(R.y, -1.0, 1.0)) - asin(clamp(uSunDirW.y, -1.0, 1.0));
    float path = exp(-dAz * dAz / (2.0 * 0.012 * 0.012)) * exp(-dEl * dEl / (2.0 * 0.1 * 0.1));
    float glit = mix(0.55, 0.35 + 1.3 * sparkle, farFade);
    float low = 1.0 - smoothstep(0.2, 0.6, uSunDirW.y);
    totalEmissiveRadiance += uSunColorW * path * glit * sunUp * (0.4 + 0.9 * low) * 0.6;
  }
  #endif
}
`;

const PRESETS: Record<WaterKind, { deep: number; shallow: number; scale: number; amp: number; opacity: number; rough: number }> = {
  bay: { deep: 0x1d3d4c, shallow: 0x5d7f86, scale: 6, amp: 0.9, opacity: 1, rough: 0.07 },
  creek: { deep: 0x1f3530, shallow: 0x55716a, scale: 0.5, amp: 0.3, opacity: 0.78, rough: 0.06 },
  pond: { deep: 0x2c4a44, shallow: 0x5f7d70, scale: 0.8, amp: 0.4, opacity: 0.9, rough: 0.05 },
  pool: { deep: 0x1b7fb0, shallow: 0x67c7e0, scale: 0.6, amp: 0.25, opacity: 0.88, rough: 0.04 },
  fountain: { deep: 0x2e6270, shallow: 0x7fb0b4, scale: 0.3, amp: 0.6, opacity: 0.85, rough: 0.04 },
  still: { deep: 0x141a18, shallow: 0x3a4541, scale: 0.6, amp: 0.05, opacity: 1, rough: 0.03 }, // dark and flat, for the old round basins
};

export function waterMaterial(shared: SharedUniforms, kind: WaterKind): THREE.MeshStandardMaterial {
  const pr = PRESETS[kind];
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff, roughness: pr.rough, metalness: 0,
    transparent: pr.opacity < 1, opacity: pr.opacity, depthWrite: pr.opacity >= 1,
  });
  mat.name = `water ${kind}`;
  // A constant depth nudge only: a slope-scaled factor pulled the creek through its own banks at grazing angles
  // (a translucent strip lying over the path up the slope).
  if (kind !== 'bay') { mat.polygonOffset = true; mat.polygonOffsetFactor = 0; mat.polygonOffsetUnits = -4; }
  else mat.envMapIntensity = 0.75;
  const uniforms = {
    uTimeW: shared.env.uTime,
    uSunDirW: shared.env.uSunDir,
    uSunColorW: shared.env.uSunColor,
    uNightW: shared.env.uNight,
    uDeep: { value: new THREE.Color().setHex(pr.deep) },
    uShallow: { value: new THREE.Color().setHex(pr.shallow) },
    uWaveScale: { value: pr.scale },
    uWaveAmp: { value: pr.amp },
  };
  mat.defines = kind === 'bay' ? { BAY: '' } : kind === 'creek' ? { CREEK: '' } : {};
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.uniforms.uHazeCap = shared.uHazeCap;
    s.uniforms.uHazeCapFar = shared.uHazeCap;
    s.uniforms.uHazeStretch = shared.uHazeStretch;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\n${WATER_VERT_PARS}`)
      .replace('#include <project_vertex>', WATER_VERT);
    let f = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${WATER_FRAG_PARS}\n${kind === 'bay' ? HAZE_GLSL : ''}`)
      .replace('#include <color_fragment>', WATER_COLOR)
      .replace('#include <normal_fragment_maps>', WATER_NORMAL)
      .replace('#include <metalnessmap_fragment>', WATER_ROUGH)
      .replace('#include <emissivemap_fragment>', WATER_EMIT);
    if (kind === 'bay') f = f.replace('#include <fog_fragment>', HAZE_FOG_FRAGMENT);
    // Walls and trees round a small basin take the place of most of the sky it would mirror.
    if (kind === 'still') f = f.replace('#include <aomap_fragment>', '#include <aomap_fragment>\nreflectedLight.indirectSpecular *= vec3(0.5, 0.49, 0.42);');
    s.fragmentShader = f;
  };
  mat.customProgramCacheKey = () => `water-${kind}`;
  return mat;
}

// ------------------------------------------------------------------------------------------------

export interface CreekLevelOptions {
  /** Half-width (stations) of the median filter that removes single-sample lidar spikes and dips. */
  window?: number;
  /** How fast the water may climb downstream (m per m): a slack for noisy beds, far below any road fill. */
  rise?: number;
  /** Hide the water where the ground stands this far above it (a road fill, a culvert, a bridge deck). */
  hide?: number;
}

/** Ribbon options for creeks: the water level clamp, plus how the ribbon is fitted to the lidar channel. */
export interface CreekRibbonOptions extends CreekLevelOptions {
  /** Search this far (m) either side of the mapped line for the channel bottom and centre the water on it. */
  snap?: number;
  /** Each edge is pulled in until the ground there stands no more than this above the water (m). */
  bank?: number;
  /** Stations where this returns true are left dry (a path crossing the creek at ground level). */
  avoid?: (x: number, z: number) => boolean;
}

/**
 * Lateral offset (m, along the station normal) of the channel bottom at each station: the lowest ground within
 * `snap` either side, smoothed along the creek (a 5-station running mean) so the ribbon bends gently instead of
 * jumping from one lidar dip to the next. Exported for tests.
 */
export function channelOffsets(st: readonly { x: number; z: number; nx: number; nz: number }[], heightAt: (x: number, z: number) => number, snap: number): Float64Array {
  const n = st.length, raw = new Float64Array(n), out = new Float64Array(n);
  if (snap <= 0) return out;
  for (let k = 0; k < n; k++) {
    const p = st[k];
    let best = 0, bestH = heightAt(p.x, p.z) - 0.05; // a slight preference for the mapped line
    for (let o = -snap; o <= snap + 1e-6; o += 0.5) {
      const h = heightAt(p.x + p.nx * o, p.z + p.nz * o) + Math.abs(o) * 0.02;
      if (h < bestH) { bestH = h; best = o; }
    }
    raw[k] = best;
  }
  for (let k = 0; k < n; k++) {
    let s = 0, c = 0;
    for (let j = Math.max(0, k - 2); j <= Math.min(n - 1, k + 2); j++) { s += raw[j]; c++; }
    out[k] = s / c;
  }
  return out;
}

/**
 * Water levels along a creek from the ground heights at its stations (`dist` = metres along the line). The
 * lidar ground follows road fills and bridge decks across the creek, so the water must not: flow runs from the
 * higher end to the lower one, and the level is a running minimum of the (median-filtered) bed in that
 * direction, allowed to creep up by `rise` per metre, and never above the ground at the station. Stations where
 * the ground is more than `hide` above the level are `covered` (the creek runs under something there).
 */
export function creekLevels(ground: ArrayLike<number>, dist: ArrayLike<number>, opts: CreekLevelOptions = {}): { level: Float64Array; covered: Uint8Array } {
  const n = ground.length;
  const w = opts.window ?? 3, rise = opts.rise ?? 0.03, hide = opts.hide ?? 0.6;
  const level = new Float64Array(n), covered = new Uint8Array(n);
  if (!n) return { level, covered };
  const k = Math.min(5, n);
  let head = 0, tail = 0;
  for (let i = 0; i < k; i++) { head += ground[i]; tail += ground[n - 1 - i]; }
  const down = head >= tail; // true: flows from index 0 toward n - 1
  const at = (j: number) => (down ? j : n - 1 - j);
  const win: number[] = [];
  let prev = Infinity, prevD = 0;
  for (let j = 0; j < n; j++) {
    win.length = 0;
    for (let m = Math.max(0, j - w); m <= Math.min(n - 1, j + w); m++) win.push(ground[at(m)]);
    win.sort((a, b) => a - b);
    const bed = win[win.length >> 1];
    const i = at(j);
    const dd = Math.abs(dist[i] - prevD);
    // The filtered level carries downstream; the water itself never floats above the ground under it (a real
    // drop, a pool, a lidar hole shows locally without holding the rest of the creek down).
    const lv = Math.min(bed, prev + rise * dd);
    level[i] = Math.min(lv, ground[i]);
    covered[i] = ground[i] - lv > hide ? 1 : 0;
    prev = lv; prevD = dist[i];
  }
  return { level, covered };
}

/**
 * Ribbon along a polyline at terrain height + lift, with a flow direction attribute. With `clampFlow` (creeks)
 * the surface follows creekLevels: it never climbs over road fills, and stretches where the ground stands well
 * above the water are left out.
 */
export function ribbonGeometry(points: readonly [number, number][], width: number, heightAt: (x: number, z: number) => number, lift: number,
  clampFlow: CreekRibbonOptions | false = false): THREE.BufferGeometry | null {
  if (points.length < 2) return null;
  const st: { x: number; z: number; nx: number; nz: number; dx: number; dz: number; d: number }[] = [];
  let along = 0;
  for (let i = 0; i < points.length - 1; i++) {
    const [ax, az] = points[i], [bx, bz] = points[i + 1];
    const len = Math.hypot(bx - ax, bz - az);
    if (len < 1e-3) continue;
    const steps = Math.max(1, Math.ceil(len / 1.5));
    const dx = (bx - ax) / len, dz = (bz - az) / len;
    // Average direction at joints keeps the ribbon width even round bends.
    let nx = -dz, nz = dx;
    for (let s = 0; s <= steps; s++) {
      if (st.length > 0 && s === 0) continue;
      const t = s / steps;
      const x = ax + (bx - ax) * t, z = az + (bz - az) * t;
      if (s === steps && i + 2 < points.length) {
        const [cx, cz] = points[i + 2];
        const l2 = Math.hypot(cx - bx, cz - bz) || 1;
        nx = -(dz + (cz - bz) / l2) / 2; nz = (dx + (cx - bx) / l2) / 2;
        const ln = Math.hypot(nx, nz) || 1;
        nx /= ln; nz /= ln;
      } else { nx = -dz; nz = dx; }
      st.push({ x, z, nx, nz, dx, dz, d: along + len * t });
    }
    along += len;
  }
  if (st.length < 2) return null;
  // Creeks: centre the water on the lidar channel (the mapped line often runs a metre or two up the bank).
  if (clampFlow && clampFlow.snap) {
    const off = channelOffsets(st, heightAt, clampFlow.snap);
    st.forEach((p, k) => { p.x += p.nx * off[k]; p.z += p.nz * off[k]; });
  }
  const ground = st.map((p) => heightAt(p.x, p.z));
  const lv = clampFlow ? creekLevels(ground, st.map((p) => p.d), clampFlow) : null;
  const dry = new Uint8Array(st.length);
  if (clampFlow && clampFlow.avoid) st.forEach((p, k) => { dry[k] = clampFlow.avoid!(p.x, p.z) ? 1 : 0; });
  const pos: number[] = [], flow: number[] = [], edgeA: number[] = [], idx: number[] = [];
  const hw = width / 2;
  const bank = clampFlow && clampFlow.bank !== undefined ? clampFlow.bank : Infinity;
  /** Half-width on one side (sgn = +1 / -1): pulled in until the bank is no higher than `bank` over the water. */
  const edge = (p: { x: number; z: number; nx: number; nz: number }, y: number, sgn: number) => {
    if (!Number.isFinite(bank)) return hw;
    let w = hw;
    while (w > 0.15 && heightAt(p.x + p.nx * w * sgn, p.z + p.nz * w * sgn) > y + bank) w -= 0.1;
    return w;
  };
  st.forEach((p, k) => {
    const y = (lv ? lv.level[k] : ground[k]) + lift;
    const wl = edge(p, y, 1), wr = edge(p, y, -1);
    // Left edge, middle, right edge: the edges carry aEdge 0 (the shader fades the water out toward them).
    const mx = p.x + p.nx * (wl - wr) / 2, mz = p.z + p.nz * (wl - wr) / 2;
    pos.push(p.x + p.nx * wl, y, p.z + p.nz * wl, mx, y, mz, p.x - p.nx * wr, y, p.z - p.nz * wr);
    flow.push(p.dx, p.dz, p.dx, p.dz, p.dx, p.dz);
    edgeA.push(0, 1, 0);
    const wet = (j: number) => !(lv && lv.covered[j]) && !dry[j];
    if (k > 0 && wet(k) && wet(k - 1)) {
      const a = 3 * k - 3, b = 3 * k;
      idx.push(a, b, a + 1, a + 1, b, b + 1, a + 1, b + 1, a + 2, a + 2, b + 1, b + 2);
    }
  });
  if (!idx.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aFlow', new THREE.Float32BufferAttribute(flow, 2));
  g.setAttribute('aEdge', new THREE.Float32BufferAttribute(edgeA, 1));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(pos.length).fill(0).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}

/**
 * Is a point on a path or road that crosses at ground level (no bridge deck above the water)? The creek runs in a pipe there.
 * Segments are looked up by 16 m cell.
 */
export function creekCrossings(world: Pick<World, 'paths' | 'traffic'>): (x: number, z: number) => boolean {
  const CELL = 16, segs: number[][] = [], cells = new Map<number, number[][]>();
  const key = (i: number, j: number) => i * 65536 + j;
  const add = (points: readonly (readonly number[])[], r: number) => {
    for (let i = 0; i < points.length - 1; i++) segs.push([points[i][0], points[i][1], points[i + 1][0], points[i + 1][1], r]);
  };
  for (const p of world.paths) if (p.kind === 'footway' || p.kind === 'path' || p.kind === 'cycleway' || p.kind === 'steps') add(p.points, p.width / 2 + 0.4);
  for (const e of world.traffic?.edges ?? []) add(e.points, e.width / 2 + 0.4);
  for (const s of segs) {
    const [ax, az, bx, bz, r] = s;
    for (let i = Math.floor((Math.min(ax, bx) - r) / CELL); i <= Math.floor((Math.max(ax, bx) + r) / CELL); i++) {
      for (let j = Math.floor((Math.min(az, bz) - r) / CELL); j <= Math.floor((Math.max(az, bz) + r) / CELL); j++) {
        const at = cells.get(key(i, j));
        if (at) at.push(s); else cells.set(key(i, j), [s]);
      }
    }
  }
  return (x, z) => {
    for (const [ax, az, bx, bz, r] of cells.get(key(Math.floor(x / CELL), Math.floor(z / CELL))) ?? []) {
      const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
      if (Math.hypot(ax + dx * t - x, az + dz * t - z) < r) return true;
    }
    return false;
  };
}

/** Height of creek water over its bed (m). */
export const CREEK_LIFT = 0.12;

/** A creek's water on the ground as it is now, left dry at crossings. */
export function creekRibbon(c: World['creeks'][number], heightAt: (x: number, z: number) => number, avoid: (x: number, z: number) => boolean): THREE.BufferGeometry | null {
  return ribbonGeometry(c.points as [number, number][], c.width, heightAt, CREEK_LIFT, { snap: 3, bank: 0.12, avoid });
}

function flatAttrs(g: THREE.BufferGeometry) {
  const n = g.getAttribute('position').count;
  g.setAttribute('aFlow', new THREE.Float32BufferAttribute(new Float32Array(n * 2), 2));
  g.setAttribute('aEdge', new THREE.Float32BufferAttribute(new Float32Array(n).fill(1), 1));
  const nor = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) nor[i * 3 + 1] = 1;
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.deleteAttribute('uv');
}

function merge(geos: THREE.BufferGeometry[]): THREE.BufferGeometry | null {
  if (!geos.length) return null;
  const nonIdx = geos.map((g) => (g.index ? g.toNonIndexed() : g));
  const names = ['position', 'normal', 'aFlow', 'aEdge'];
  const out = new THREE.BufferGeometry();
  for (const name of names) {
    const size = nonIdx[0].getAttribute(name).itemSize;
    const total = nonIdx.reduce((s, g) => s + g.getAttribute(name).count * size, 0);
    const arr = new Float32Array(total);
    let o = 0;
    for (const g of nonIdx) { const a = g.getAttribute(name).array as Float32Array; arr.set(a, o); o += a.length; }
    out.setAttribute(name, new THREE.BufferAttribute(arr, size));
  }
  nonIdx.forEach((g, i) => { if (g !== geos[i]) g.dispose(); });
  geos.forEach((g) => g.dispose());
  out.computeBoundingSphere();
  return out;
}

export function isPool(p: { ring: [number, number][]; name?: string }): boolean {
  if (p.name) return /pool/i.test(p.name);
  if (p.ring.length > 6) return false;
  // Unnamed rectangles: swimming pools.
  let a = 0;
  for (let i = 0, j = p.ring.length - 1; i < p.ring.length; j = i++) a += p.ring[j][0] * p.ring[i][1] - p.ring[i][0] * p.ring[j][1];
  return Math.abs(a) / 2 < 2500;
}

export interface WaterView {
  group: THREE.Group;
  materials: Record<Exclude<WaterKind, 'still'>, THREE.MeshStandardMaterial>;
  dispose(): void;
}

export function createWater(world: World, shared: SharedUniforms, heightAt: (x: number, z: number) => number, outerRect: { minX: number; minZ: number; maxX: number; maxZ: number }): WaterView {
  const group = new THREE.Group();
  group.name = 'water';
  const materials = {
    bay: waterMaterial(shared, 'bay'),
    creek: waterMaterial(shared, 'creek'),
    pond: waterMaterial(shared, 'pond'),
    pool: waterMaterial(shared, 'pool'),
    fountain: waterMaterial(shared, 'fountain'),
  };
  const geos: THREE.BufferGeometry[] = [];

  // Creeks: one merged mesh.
  const ribbons: THREE.BufferGeometry[] = [];
  const crossing = creekCrossings(world);
  for (const c of world.creeks) {
    const g = creekRibbon(c, (x, z) => world.heightAt(x, z), crossing);
    if (g) ribbons.push(g);
  }
  const creekGeo = merge(ribbons);
  if (creekGeo) {
    geos.push(creekGeo);
    const m = new THREE.Mesh(creekGeo, materials.creek);
    m.name = 'creeks';
    m.receiveShadow = true;
    m.renderOrder = 1;
    group.add(m);
  }

  // Ponds and pools.
  const pondGeos: THREE.BufferGeometry[] = [], poolGeos: THREE.BufferGeometry[] = [];
  for (const p of world.ponds) {
    if (p.ring.length < 3) continue;
    const shape = new THREE.Shape(p.ring.map(([x, z]) => new THREE.Vector2(x, -z)));
    const g = new THREE.ShapeGeometry(shape);
    g.rotateX(-Math.PI / 2);
    g.translate(0, p.level + 0.02, 0);
    flatAttrs(g);
    (isPool(p as { ring: [number, number][]; name?: string }) ? poolGeos : pondGeos).push(g);
  }
  for (const [list, mat, name] of [[pondGeos, materials.pond, 'ponds'], [poolGeos, materials.pool, 'pools']] as const) {
    const g = merge(list);
    if (!g) continue;
    geos.push(g);
    const m = new THREE.Mesh(g, mat);
    m.name = name;
    m.receiveShadow = true;
    m.renderOrder = 1;
    group.add(m);
  }

  // The Bay: a large plane at sea level over the outer ring (hidden under land by the depth test).
  const bayGeo = new THREE.PlaneGeometry(outerRect.maxX - outerRect.minX, outerRect.maxZ - outerRect.minZ, 24, 24);
  bayGeo.rotateX(-Math.PI / 2);
  bayGeo.translate((outerRect.minX + outerRect.maxX) / 2, 0, (outerRect.minZ + outerRect.maxZ) / 2);
  flatAttrs(bayGeo);
  bayGeo.computeBoundingSphere();
  geos.push(bayGeo);
  const bay = new THREE.Mesh(bayGeo, materials.bay);
  bay.name = 'bay';
  // After the land (see GROUND_RENDER_ORDER): under the hills and the city the depth test then skips it.
  bay.renderOrder = GROUND_RENDER_ORDER + 1;
  bay.matrixAutoUpdate = false;
  group.add(bay);
  void heightAt;

  return {
    group,
    materials,
    dispose() {
      geos.forEach((g) => g.dispose());
      Object.values(materials).forEach((m) => m.dispose());
    },
  };
}
