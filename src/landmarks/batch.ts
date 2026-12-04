/**
 * Draws the hand-built landmarks in a handful of calls. Modules keep building ordinary meshes and LODs; once all are
 * built, `batchLandmarks` takes their meshes apart and puts every triangle into one shared vertex and index buffer:
 *
 * - one mesh per kind of surface (stone, plain, tile, brick, grass, paving, glass...) for all landmarks and levels of
 *   detail. What used to tell the materials of a kind apart (colour, roughness, metalness, paving layout) travels with
 *   the vertices, the shaders are the same;
 * - each frame the index ranges to draw are picked: the level every LOD is at, inside the view, and not facing away
 *   (clusters.ts). They go out as one multi-draw call per mesh, straight from arrays: nothing is uploaded mid-pass
 *   (see world/batched.ts for why that matters);
 * - one shadow caster for all of them, seen by the shadow cameras only (its own layer), which leaves out what faces
 *   the sun (shadows are drawn from back faces) and, for the near shadow map, what cannot throw a shadow into view.
 *
 * Culling never drops a triangle that could have made a pixel, so the picture is the same as without batching.
 * Meshes that don't fit (see-through, moving, instanced, with attributes of their own) stay as they are.
 */
import * as THREE from 'three';
import type { Engine } from '../engine/types';
import { paveSlab, type PaveLayout } from './materials';
import { parkArrays, type Store } from './park';
import { CLUSTER_STRIDE, ClusterList, Ranges, clusterTriangles, facesAway, facesTo, sphereInView, sweptInView, viewPlanes } from './clusters';

/** Layer of the shared shadow caster: the shadow cameras see it, the main camera doesn't. */
export const SHADOW_LAYER = 1;
/** Culled indices drawn anyway to join two ranges. */
const SLACK = 360;
/** Paving layouts one paving mesh can hold (a uniform table in its vertex shader). */
const PAVE_SLOTS = 64;

type Family = 'stone' | 'tile' | 'brick' | 'grass' | 'plain' | 'paving' | 'glass' | 'own';

/** A mesh is shown while any of its routes is: a route lists the LODs above it and the level it belongs to. */
type Route = { lod: THREE.LOD; level: number }[];

interface Source {
  mesh: THREE.Mesh;
  mat: THREE.MeshStandardMaterial;
  landmark: number;
  routes: Route[];
  cast: boolean;
  /** Levels below this one in its LOD: 0 = the coarsest, or no LOD at all. */
  coarse: number;
}

interface Unit { landmark: number; routes: Route[]; first: number; end: number; cast: boolean }

interface Batch { mesh: THREE.Mesh; units: Unit[]; ranges: Ranges }

export interface LandmarkBatches {
  /** The batch meshes and the shadow caster, children of the landmarks' group. */
  meshes: THREE.Mesh[];
  stats(): { batches: number; meshes: number; clusters: number; triangles: number; vertices: number; ranges: number; shadowRanges: number; left: number };
  /** Tests and before/after checks (only with `keep`): puts the original meshes back (true) or the batches (false). */
  original(on: boolean): void;
  dispose(): void;
}

const PLAIN = new THREE.MeshStandardMaterial();
const KNOWN = new Set(['position', 'normal', 'color', 'aPane']);

/** Fields that change how a surface is drawn beyond colour, roughness and metalness; same values = same batch. */
function stateKey(m: THREE.MeshStandardMaterial): string {
  return [m.polygonOffset ? `${m.polygonOffsetFactor},${m.polygonOffsetUnits}` : '-', m.flatShading, m.fog, m.envMapIntensity, m.toneMapped, m.depthWrite, m.depthTest, m.dithering].join('|');
}

/** three's own shader, unchanged. */
const isStock = (m: THREE.Material) => m.onBeforeCompile === PLAIN.onBeforeCompile;

/** Can the material share a mesh with others of its kind? Returns the kind; 'own' = drawn with the material itself. */
function familyOf(m: THREE.MeshStandardMaterial): Family {
  const key = m.customProgramCacheKey(), known = /^lm\d+-(stone|tile|brick|grass|paving|glass)$/.exec(key)?.[1] as Family | undefined;
  if (known === 'glass') return 'glass';
  if (m.emissive.r + m.emissive.g + m.emissive.b > 0) return 'own';
  if (known === 'paving') return (m.userData.pave as PaveLayout | undefined)?.circle || !m.vertexColors ? 'own' : 'paving';
  return known ?? (isStock(m) ? 'plain' : 'own');
}

/** Why a mesh cannot be batched, or null. */
function unfit(o: THREE.Mesh): string | null {
  const x = o as THREE.Mesh & { isInstancedMesh?: boolean; isBatchedMesh?: boolean; isSkinnedMesh?: boolean };
  if (x.isInstancedMesh || x.isBatchedMesh || x.isSkinnedMesh) return 'instanced';
  const m = o.material as THREE.MeshStandardMaterial;
  if (Array.isArray(m) || !m.isMeshStandardMaterial || (m as unknown as { isMeshPhysicalMaterial?: boolean }).isMeshPhysicalMaterial) return 'material';
  if (m.transparent || m.side !== THREE.FrontSide || m.shadowSide !== null || m.alphaTest > 0 || m.wireframe || m.map || m.normalMap || m.emissiveMap || m.roughnessMap || m.metalnessMap || m.aoMap || m.alphaMap || m.envMap || !m.visible) return 'material state';
  if (o.customDepthMaterial || o.renderOrder) return 'order';
  const g = o.geometry, known = familyOf(m) !== 'own' || isStock(m);
  if (!g.getAttribute('position') || !g.getAttribute('normal') || Object.keys(g.morphAttributes).length || g.drawRange.start > 0 || g.drawRange.count !== Infinity) return 'geometry';
  for (const [k, a] of Object.entries(g.attributes)) {
    if ((a as THREE.BufferAttribute).usage !== THREE.StaticDrawUsage) return 'moving';
    // A shader of the module's own may read an attribute of its own.
    if (!KNOWN.has(k) && !known) return 'attributes';
  }
  return o.matrixWorld.determinant() > 0 ? null : 'mirrored';
}

/** Adds the packed per-vertex surface values to a kind's shader; everything else is the material's own. */
function patchShader(family: Family, s: { vertexShader: string; fragmentShader: string; uniforms: Record<string, THREE.IUniform> }, layouts: THREE.Vector3[]): void {
  const vary = (decl: string, set: string) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${decl}`).replace('#include <begin_vertex>', `#include <begin_vertex>\n${set}`);
  };
  if (family === 'glass') {
    s.vertexShader = s.vertexShader.replace('attribute float aPane;', 'attribute vec2 aColTail;').replace('vPane = aPane;', 'vPane = aColTail.y;');
    return;
  }
  if (family === 'paving') {
    s.uniforms.uPaveTable = { value: layouts };
    vary(`attribute vec2 aColTail;\nuniform vec3 uPaveTable[${PAVE_SLOTS}];\nvarying vec3 vPave;`, 'vPave = uPaveTable[int(aColTail.y + 0.5)];');
    s.fragmentShader = s.fragmentShader.replace('uniform vec2 uPaveRot;\nuniform float uPaveSlab;', 'varying vec3 vPave;\n#define uPaveRot vPave.xy\n#define uPaveSlab vPave.z');
    return;
  }
  vary('attribute vec2 aNrmTail;\nattribute vec2 aColTail;\nvarying vec2 vSurf;', 'vSurf = vec2(aNrmTail.y, aColTail.y);');
  s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vSurf;')
    .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vSurf.x;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vSurf.y;');
}

/** The material a batch is drawn with. */
function batchMaterial(family: Family, src: THREE.MeshStandardMaterial, layouts: THREE.Vector3[]): THREE.MeshStandardMaterial {
  if (family === 'own') return src;
  const m = src.clone(), key = src.customProgramCacheKey();
  if (family !== 'glass') { m.color.set(0xffffff); m.vertexColors = true; }
  m.name = `landmarks ${family}`;
  m.onBeforeCompile = (s, r) => { src.onBeforeCompile.call(src, s, r); patchShader(family, s, layouts); };
  m.customProgramCacheKey = () => `${family === 'plain' ? 'plain' : key}-batch`;
  return m;
}

/** Draws the ranges after the first (which three draws itself, as the geometry's draw range). */
function drawRest(renderer: THREE.WebGLRenderer, r: Ranges): void {
  if (r.n < 2) return;
  const gl = renderer.getContext() as WebGL2RenderingContext;
  const ext = renderer.extensions.get('WEBGL_multi_draw') as { multiDrawElementsWEBGL(mode: number, counts: Int32Array, co: number, type: number, starts: Int32Array, so: number, n: number): void } | null;
  if (ext) ext.multiDrawElementsWEBGL(gl.TRIANGLES, r.counts, 1, gl.UNSIGNED_INT, r.starts, 1, r.n - 1);
  else for (let i = 1; i < r.n; i++) gl.drawElements(gl.TRIANGLES, r.counts[i], gl.UNSIGNED_INT, r.starts[i]);
  let t = 0;
  for (let i = 1; i < r.n; i++) t += r.counts[i];
  renderer.info.render.triangles += t / 3;
}

/** An attribute as plain floats, whatever way it is stored. */
function flat(g: THREE.BufferGeometry, name: string, size = 3): Float32Array | null {
  const a = g.getAttribute(name) as THREE.BufferAttribute | undefined;
  if (!a) return null;
  if (a.array instanceof Float32Array && a.itemSize === size && !(a as unknown as { isInterleavedBufferAttribute?: boolean }).isInterleavedBufferAttribute) return a.array;
  const out = new Float32Array(a.count * size);
  for (let i = 0; i < a.count; i++) for (let k = 0; k < size; k++) out[i * size + k] = a.getComponent(i, k);
  return out;
}

const setFirst = (g: THREE.BufferGeometry, r: Ranges) => { g.drawRange.start = r.n ? r.starts[0] / 4 : 0; g.drawRange.count = r.n ? r.counts[0] : 0; };

const shown = (u: Unit) => {
  for (const r of u.routes) {
    let on = true;
    for (const g of r) if (g.lod.getCurrentLevel() !== g.level) { on = false; break; }
    if (on) return true;
  }
  return false;
};

/** Finds the meshes to batch under one landmark, and its LODs. */
function collect(root: THREE.Object3D, landmark: number, out: Source[], lods: Set<THREE.LOD>): void {
  const walk = (o: THREE.Object3D, route: Route, coarse: number, inLevel: boolean) => {
    if (!o.visible && !inLevel) return;
    const m = o as THREE.Mesh;
    if (m.isMesh && !unfit(m)) out.push({ mesh: m, mat: m.material as THREE.MeshStandardMaterial, landmark, routes: [route], cast: m.castShadow, coarse });
    const lod = o as THREE.LOD;
    if (lod.isLOD) lods.add(lod);
    for (const c of o.children) {
      const level = lod.isLOD ? lod.levels.findIndex((l) => l.object === c) : -1;
      if (level < 0) walk(c, route, coarse, false);
      else walk(c, [...route, { lod, level }], lod.levels.length - 1 - level, true);
    }
  };
  walk(root, [], 0, false);
}

const isEmpty = (o: THREE.Object3D): boolean => !(o as THREE.Mesh).isMesh && !(o as THREE.Light).isLight && !(o as THREE.Sprite).isSprite && !(o as THREE.Points).isPoints && !(o as THREE.Line).isLine && o.children.every(isEmpty);

export function batchLandmarks(engine: Pick<Engine, 'scene'> & Partial<Pick<Engine, 'renderer'>>, group: THREE.Group, opts: { keep?: boolean } = {}): LandmarkBatches {
  group.updateMatrixWorld(true);
  const roots = [...group.children], lods = new Set<THREE.LOD>(), all: Source[] = [];
  roots.forEach((r, i) => collect(r, i, all, lods));

  // One source per geometry, place and material: a part that two levels share is stored once.
  const same = new Map<string, Source>(), sources: Source[] = [];
  for (const s of all) {
    const k = `${s.mesh.geometry.uuid} ${s.mat.uuid} ${s.landmark} ${s.cast} ${s.mesh.matrixWorld.elements.map((v) => v.toFixed(3)).join()}`, known = same.get(k);
    if (known) { known.routes.push(...s.routes); known.coarse = Math.min(known.coarse, s.coarse); } else { same.set(k, s); sources.push(s); }
  }

  // Sort into batches, in the order the materials were made (the order they were drawn in before).
  interface Plan { family: Family; key: string; sources: Source[]; layouts: THREE.Vector3[]; layoutOf: Map<THREE.Material, number>; hooks: Map<unknown, THREE.Mesh> }
  const plans = new Map<string, Plan>();
  sources.sort((a, b) => a.mat.id - b.mat.id);
  // Windows numbered by the kits: such a material needs the number, whatever else its shader does.
  const paned = new Set(sources.filter((s) => s.mesh.geometry.getAttribute('aPane')).map((s) => s.mat));
  const paveIds = new Map<string, number>(), NO_HOOK = THREE.Object3D.prototype.onBeforeRender;
  for (const s of sources) {
    const family = familyOf(s.mat) === 'own' && paned.has(s.mat) ? 'glass' : familyOf(s.mat);
    let key = family === 'own' || family === 'glass' ? `${family} ${s.mat.uuid}` : `${family} ${stateKey(s.mat)}`, layout = 0;
    const pave = s.mat.userData.pave as PaveLayout | undefined;
    if (family === 'paving') {
      const lk = `${pave?.bearing ?? 0} ${paveSlab(pave)}`;
      key += ` ${s.mat.roughness} ${s.mat.color.getHex()}`;
      if (!paveIds.has(lk)) paveIds.set(lk, paveIds.size);
      const id = paveIds.get(lk)!;
      layout = id % PAVE_SLOTS; key += ` ${Math.floor(id / PAVE_SLOTS)}`;
    }
    let p = plans.get(key);
    if (!p) { p = { family, key, sources: [], layouts: Array.from({ length: family === 'paving' ? PAVE_SLOTS : 0 }, () => new THREE.Vector3(1, 0, 1.5)), layoutOf: new Map(), hooks: new Map() }; plans.set(key, p); }
    if (family === 'paving') { p.layoutOf.set(s.mat, layout); p.layouts[layout].set(Math.cos(pave?.bearing ?? 0), Math.sin(pave?.bearing ?? 0), paveSlab(pave)); }
    if (s.mesh.onBeforeRender !== NO_HOOK) p.hooks.set(s.mesh.onBeforeRender, s.mesh);
    p.sources.push(s);
  }

  // Buffers: position (3 floats), normal and roughness (4 x 16 bits), colour and metalness / window / layout (4 halves).
  let nv = 0, ni = 0, most = 0;
  for (const s of sources) { const g = s.mesh.geometry, v = g.getAttribute('position').count, i = g.index ? g.index.count : v; nv += v; ni += i; most = Math.max(most, i); }
  const pos = new Float32Array(nv * 3), nor = new Int16Array(nv * 4), col = new Uint16Array(nv * 4), index = new Uint32Array(ni), tris = new Uint32Array(most);
  const half = THREE.DataUtils.toHalfFloat;
  const list = new ClusterList(), normalM = new THREE.Matrix3(), batches: Batch[] = [];
  let v0 = 0, at = 0;
  // Far levels of neighbouring landmarks end up side by side, so from afar many of them are one range.
  const place = roots.map(() => 0), corner = new THREE.Vector3();
  for (const s of sources) { corner.fromBufferAttribute(s.mesh.geometry.getAttribute('position'), 0).applyMatrix4(s.mesh.matrixWorld); place[s.landmark] = Math.floor((corner.x + 4000) / 250) * 1000 + Math.floor((corner.z + 4000) / 250); }

  const posAttr = new THREE.BufferAttribute(pos, 3), indexAttr = new THREE.BufferAttribute(index, 1);
  const norBuf = new THREE.InterleavedBuffer(nor, 4), colBuf = new THREE.InterleavedBuffer(col, 4);
  (colBuf as unknown as { isFloat16BufferAttribute: boolean }).isFloat16BufferAttribute = true;
  const geometry = () => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', posAttr);
    g.setAttribute('normal', new THREE.InterleavedBufferAttribute(norBuf, 3, 0, true));
    g.setAttribute('color', new THREE.InterleavedBufferAttribute(colBuf, 3, 0, false));
    g.setAttribute('aNrmTail', new THREE.InterleavedBufferAttribute(norBuf, 2, 2, true));
    g.setAttribute('aColTail', new THREE.InterleavedBufferAttribute(colBuf, 2, 2, false));
    g.setIndex(indexAttr);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
    return g;
  };

  for (const p of plans.values()) {
    p.sources.sort((a, b) => a.coarse - b.coarse || place[a.landmark] - place[b.landmark] || a.landmark - b.landmark);
    const units: Unit[] = [];
    for (const s of p.sources) {
      const g = s.mesh.geometry, m = s.mat, P = flat(g, 'position')!, N = flat(g, 'normal')!, C = m.vertexColors ? flat(g, 'color') : null, W = flat(g, 'aPane', 1);
      const [e0, e1, e2, , e4, e5, e6, , e8, e9, e10, , e12, e13, e14] = s.mesh.matrixWorld.elements, n = P.length / 3, rough = Math.round(Math.min(1, Math.max(0, m.roughness)) * 32767);
      const [n0, n1, n2, n3, n4, n5, n6, n7, n8] = normalM.getNormalMatrix(s.mesh.matrixWorld).elements;
      const tail = p.family === 'paving' ? half(p.layoutOf.get(m) ?? 0) : half(m.metalness);
      // 'own' materials keep their colour as a uniform; the others carry it in the vertices.
      const [cr, cg, cb] = p.family === 'own' || p.family === 'glass' ? [1, 1, 1] : [m.color.r, m.color.g, m.color.b];
      let lr = NaN, lg = NaN, lb = NaN, hr = 0, hg = 0, hb = 0;
      for (let i = 0, j = 0, o3 = v0 * 3, o4 = v0 * 4; i < n; i++, j += 3, o3 += 3, o4 += 4) {
        const x = P[j], y = P[j + 1], z = P[j + 2], nx = N[j], ny = N[j + 1], nz = N[j + 2];
        pos[o3] = e0 * x + e4 * y + e8 * z + e12; pos[o3 + 1] = e1 * x + e5 * y + e9 * z + e13; pos[o3 + 2] = e2 * x + e6 * y + e10 * z + e14;
        const wx = n0 * nx + n3 * ny + n6 * nz, wy = n1 * nx + n4 * ny + n7 * nz, wz = n2 * nx + n5 * ny + n8 * nz, l = 32767 / (Math.sqrt(wx * wx + wy * wy + wz * wz) || 1);
        nor[o4] = Math.round(wx * l); nor[o4 + 1] = Math.round(wy * l); nor[o4 + 2] = Math.round(wz * l); nor[o4 + 3] = rough;
        const r = C ? C[j] : 1, gg = C ? C[j + 1] : 1, b = C ? C[j + 2] : 1;
        if (r !== lr) { lr = r; hr = half(r * cr); }
        if (gg !== lg) { lg = gg; hg = half(gg * cg); }
        if (b !== lb) { lb = b; hb = half(b * cb); }
        col[o4] = hr; col[o4 + 1] = hg; col[o4 + 2] = hb; col[o4 + 3] = p.family === 'glass' ? (W ? half(W[i]) : 0) : tail;
      }
      const idx = g.index, k = idx ? idx.count : n;
      if (idx) { const I = idx.array; for (let i = 0; i < k; i++) tris[i] = v0 + I[i]; } else for (let i = 0; i < k; i++) tris[i] = v0 + i;
      const first = list.count;
      at = clusterTriangles(pos, tris, Math.floor(k / 3), index, at, list);
      units.push({ landmark: s.landmark, routes: s.routes, first, end: list.count, cast: s.cast });
      v0 += n;
    }
    const src = p.sources[0].mat, mat = batchMaterial(p.family, src, p.layouts), geo = geometry(), mesh = new THREE.Mesh(geo, mat), ranges = new Ranges(SLACK), hooks = [...p.hooks];
    mesh.name = `landmarks ${p.family === 'own' ? mat.name || 'own' : p.family}`;
    mesh.matrixAutoUpdate = false;
    mesh.frustumCulled = false;
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    mesh.onBeforeRender = (r, sc, c, g, m, gr) => {
      for (const [f, o] of hooks) (f as THREE.Object3D['onBeforeRender']).call(o, r, sc, c, g, m, gr);
      if (mat !== src) mat.emissiveIntensity = src.emissiveIntensity;
    };
    mesh.onAfterRender = (r) => drawRest(r as THREE.WebGLRenderer, ranges);
    batches.push({ mesh, units, ranges });
  }
  const { data, range } = list;

  // Bounds of every landmark, for the first coarse test.
  const ball = roots.map(() => [0, 0, 0, -1]), box = roots.map(() => new THREE.Box3()), v = new THREE.Vector3();
  for (const b of batches) for (const u of b.units) for (let c = u.first; c < u.end; c++) {
    const o = c * CLUSTER_STRIDE, r = data[o + 3];
    box[u.landmark].expandByPoint(v.set(data[o] - r, data[o + 1] - r, data[o + 2] - r)).expandByPoint(v.set(data[o] + r, data[o + 1] + r, data[o + 2] + r));
  }
  box.forEach((b, i) => { if (b.isEmpty()) return; b.getCenter(v); ball[i] = [v.x, v.y, v.z, b.min.distanceTo(b.max) / 2]; });

  // Main view: called by three right before it sorts the scene, with the camera it draws with.
  const planes = new Float64Array(24), inView = new Uint8Array(roots.length), eye = new THREE.Vector3();
  /** The vertex arrays are on their way back to a new GPU context (park.ts). */
  let away = false;
  const update = (camera: THREE.Camera) => {
    for (const l of lods) if (l.autoUpdate) l.update(camera);
    viewPlanes(planes, camera.projectionMatrix, camera.matrixWorldInverse);
    eye.setFromMatrixPosition(camera.matrixWorld);
    const flat = (camera as THREE.OrthographicCamera).isOrthographicCamera === true;
    for (let i = 0; i < roots.length; i++) { const b = ball[i]; inView[i] = b[3] >= 0 && roots[i].visible && sphereInView(planes, b[0], b[1], b[2], b[3]) ? 1 : 0; }
    for (const b of batches) {
      const r = b.ranges;
      r.reset();
      for (const u of b.units) {
        if (!inView[u.landmark] || !shown(u)) continue;
        for (let c = u.first, o = c * CLUSTER_STRIDE; c < u.end; c++, o += CLUSTER_STRIDE) {
          if (sphereInView(planes, data[o], data[o + 1], data[o + 2], data[o + 3]) && (flat || !facesAway(data, o, eye.x, eye.y, eye.z))) r.add(range[c * 2], range[c * 2 + 1]);
          else r.skip(range[c * 2], range[c * 2 + 1]);
        }
      }
      setFirst(b.mesh.geometry, r);
      b.mesh.visible = r.n > 0 && !away;
    }
  };
  const scene = engine.scene, before = scene.onBeforeRender;
  scene.onBeforeRender = function (this: THREE.Scene, ...a: Parameters<THREE.Scene['onBeforeRender']>) { before.apply(this, a); if (group.visible) update(a[2]); };

  // Shadows: one caster over the same buffers.
  const casting = batches.flatMap((b) => b.units.filter((u) => u.cast)), shadow = new Ranges(SLACK), lights: THREE.DirectionalLight[] = [];
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', posAttr);
  sg.setIndex(indexAttr);
  sg.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
  const caster = new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ name: 'landmarks shadow caster' }));
  caster.name = 'landmarks shadow caster';
  caster.matrixAutoUpdate = false;
  caster.frustumCulled = false;
  caster.castShadow = true;
  caster.layers.set(SHADOW_LAYER);
  const sunPlanes = new Float64Array(24), view = new Float64Array(24), to = new THREE.Vector3();
  let shadowRanges = 0;
  caster.onBeforeShadow = ((...a: unknown[]) => {
    const camera = a[2] as THREE.Camera, sunCam = a[3] as THREE.OrthographicCamera;
    viewPlanes(sunPlanes, sunCam.projectionMatrix, sunCam.matrixWorldInverse);
    viewPlanes(view, camera.projectionMatrix, camera.matrixWorldInverse);
    to.setFromMatrixColumn(sunCam.matrixWorld, 2).normalize();
    // A map drawn anew each frame only has to hold the shadows in view; the far one is kept while the camera turns.
    const fresh = lights.find((l) => l.shadow.camera === sunCam)?.shadow.autoUpdate !== false, reach = sunCam.far - sunCam.near;
    shadow.reset();
    for (const u of casting) {
      const b = ball[u.landmark];
      if (!roots[u.landmark].visible || !sphereInView(sunPlanes, b[0], b[1], b[2], b[3]) || !shown(u)) continue;
      for (let c = u.first, o = c * CLUSTER_STRIDE; c < u.end; c++, o += CLUSTER_STRIDE) {
        const x = data[o], y = data[o + 1], z = data[o + 2], r = data[o + 3];
        // Down to sea level at most, and no further than the shadow box is deep.
        const len = Math.min(reach, to.y > 1e-3 ? (y + r) / to.y : reach);
        if (sphereInView(sunPlanes, x, y, z, r) && !facesTo(data, o, to.x, to.y, to.z) && (!fresh || sweptInView(view, x, y, z, r + 2, -to.x * len, -to.y * len, -to.z * len))) shadow.add(range[c * 2], range[c * 2 + 1]);
        else shadow.skip(range[c * 2], range[c * 2 + 1]);
      }
    }
    if (fresh) shadowRanges = shadow.n;
    setFirst(sg, shadow);
  }) as THREE.Object3D['onBeforeShadow'];
  caster.onAfterShadow = ((r: THREE.WebGLRenderer) => drawRest(r, shadow)) as unknown as THREE.Object3D['onAfterShadow'];
  scene.traverse((o) => { const l = o as THREE.DirectionalLight; if (l.isDirectionalLight) { l.shadow.camera.layers.enable(SHADOW_LAYER); lights.push(l); } });

  // The batches take over: the meshes leave the scene, and LODs and groups left empty with them.
  const meshes = [...batches.map((b) => b.mesh), caster], taken = all.map((s) => ({ mesh: s.mesh, parent: s.mesh.parent! }));
  const original = (on: boolean) => {
    for (const t of taken) if (on) t.parent.add(t.mesh); else t.mesh.removeFromParent();
    for (const m of meshes) if (on) m.removeFromParent(); else group.add(m);
  };
  original(false);
  if (!opts.keep) {
    // The landmarks' own objects stay, so they can still be found by name and hidden.
    const prune = (o: THREE.Object3D) => { for (const c of [...o.children]) { prune(c); if (isEmpty(c) && !(o as THREE.LOD).isLOD) c.removeFromParent(); } };
    for (const r of roots) prune(r);
    taken.length = 0;
  }
  for (const m of meshes) m.updateMatrixWorld(true);
  const release = opts.keep || !engine.renderer ? () => {} : parkArrays(engine.renderer.domElement, [posAttr, norBuf, colBuf, indexAttr] as unknown as Store[], (on) => {
    away = on;
    caster.visible = !on;
    for (const l of lights) l.shadow.needsUpdate = true;
  });
  // Nothing below may hold on to the meshes taken apart (their arrays are as big as the batches').
  const meshCount = all.length;
  all.length = 0; sources.length = 0; same.clear(); plans.clear();
  const left = (() => { let n = 0; for (const r of roots) r.traverse((o) => { if ((o as THREE.Mesh).isMesh && o.visible) n++; }); return n; })();

  return {
    meshes,
    stats: () => ({ batches: batches.length, meshes: meshCount, clusters: list.count, triangles: at / 3, vertices: nv, ranges: batches.reduce((t, b) => t + (b.mesh.visible ? b.ranges.n : 0), 0), shadowRanges, left }),
    original,
    dispose() { release(); scene.onBeforeRender = before; for (const m of meshes) { m.removeFromParent(); m.geometry.dispose(); } },
  };
}
