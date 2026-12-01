/**
 * Trees: instanced meshes per species and level (a fine close-up model for the few trees next to the camera,
 * the full model near it, a simple one further out), re-sorted as the camera moves. Wind sway from uWind, a
 * hint of sunlight through the leaves when looking toward a low sun, per-tree colour variation. Up close the
 * foliage gets leaf-cluster shading and relief from world-space noise (faded out with distance so it never
 * shimmers), eucalyptus bark peels in grey/cream/tan patches, and at night street lamps light the undersides
 * of nearby crowns. Close and near trees cast shadows.
 *
 * Only trees in (a padded cone round) the view are drawn, plus shadow casters just behind the camera; trees
 * keep their instance slots while they stay drawn, so a camera move or turn uploads only what changed.
 */
import * as THREE from 'three';
import type { Trees as TreeData } from '../data/types';
import { hash1, NOISE_GLSL } from './glsl';
import { instanceTint, SPECIES_IDS, treeModels } from './treeShapes';
import type { SharedUniforms } from './uniforms';
import type { WorldTier } from './settings';
import { distToRect, frustumHalfAngle, makeCone, setCone, sphereInCone } from './cull';
import { SlotList, uploadSlots } from './instances';

export interface TreesView {
  group: THREE.Group;
  update(camera: THREE.Camera, tier: WorldTier, force?: boolean): void;
  stats(): { close: number; near: number; far: number };
  setShadows(on: boolean): void;
  dispose(): void;
}

const TREE_VERT_PARS = /* glsl */ `
uniform float uTime;
uniform vec2 uWind;
attribute float aLeaf;
varying float vLeaf;
varying vec3 vWPosT;
varying vec3 vLocalT;
varying float vHgtT;
`;

const TREE_VERT = /* glsl */ `
#include <begin_vertex>
{
  vLeaf = aLeaf;
  float leafW = max(aLeaf, 0.0);
  vec3 ip = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
  float sx = length(vec3(instanceMatrix[0][0], instanceMatrix[0][1], instanceMatrix[0][2]));
  float sy = length(vec3(instanceMatrix[1][0], instanceMatrix[1][1], instanceMatrix[1][2]));
  vHgtT = position.y * sy;
  // Unit-space position scaled to metres, for bark patterns that stay put on the trunk as it sways.
  vLocalT = vec3(position.x * sx, position.y * sy, position.z * sx) + ip;
  float ph = dot(ip.xz, vec2(0.071, 0.113));
  float gust = 0.65 + 0.35 * sin(uTime * 0.9 + ph * 0.7);
  float s = sin(uTime * 1.35 + ph) * 0.55 + sin(uTime * 2.3 + ph * 1.9) * 0.2;
  float bend = position.y * position.y;
  // World-space sway of ~0.25 m at the top of a 12 m tree in a moderate breeze.
  vec2 off = uWind * (0.55 + 0.45 * s) * gust * bend * (0.02 * sy) / max(sx, 0.5);
  transformed.xz += off;
  // Leaf flutter.
  transformed += objectNormal * leafW * 0.012 * sin(uTime * 4.1 + dot(position, vec3(23.0, 17.0, 29.0)) + ph);
}
`;

const TREE_VERT_END = /* glsl */ `
#include <project_vertex>
vWPosT = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
`;

const TREE_FRAG_PARS = /* glsl */ `
uniform vec3 uSunDirT;
uniform vec3 uSunColorT;
uniform float uNightT;
uniform sampler2D uLampMapT;
uniform vec4 uLampRectT;
varying float vLeaf;
varying vec3 vWPosT;
varying vec3 vLocalT;
varying float vHgtT;
${NOISE_GLSL}
float tNoise3(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  vec3 u = f * f * (3.0 - 2.0 * f);
  float a = mix(mix(wHash13(i), wHash13(i + vec3(1, 0, 0)), u.x), mix(wHash13(i + vec3(0, 1, 0)), wHash13(i + vec3(1, 1, 0)), u.x), u.y);
  float b = mix(mix(wHash13(i + vec3(0, 0, 1)), wHash13(i + vec3(1, 0, 1)), u.x), mix(wHash13(i + vec3(0, 1, 1)), wHash13(i + vec3(1, 1, 1)), u.x), u.y);
  return mix(a, b, u.z);
}
float gLeafH = 0.0;   // leaf-cluster height field (for relief)
float gLeafFade = 0.0;
`;

const TREE_FRAG_COLOR = /* glsl */ `
#include <color_fragment>
{
  float leaf = max(vLeaf, 0.0);
  float peel = max(-vLeaf, 0.0);
  float distT = length(cameraPosition - vWPosT);
  // Coarse variation on the foliage (cheap, stable at any distance; trunks have none).
  if (leaf > 0.0) diffuseColor.rgb *= 1.0 + leaf * ((wNoise(vWPosT.xz * 1.3) + wNoise(vWPosT.xy * 1.1 + 7.0) + wNoise(vWPosT.zy * 1.2 + 3.0)) / 3.0 - 0.5) * 0.4;
  // Close up: leaf clusters (bright tops of sprays, dark gaps between them), faded by screen-space frequency.
  gLeafFade = leaf * (1.0 - smoothstep(18.0, 60.0, distT));
  if (gLeafFade > 0.001) {
    vec3 q = vWPosT * 2.4;
    float n1 = tNoise3(q), n2 = tNoise3(q * 2.7 + 11.0);
    float fine = 1.0 - smoothstep(0.25, 0.7, length(fwidth(q * 2.7)));
    float h = n1 * 0.55 + (n2 - 0.5) * 0.45 * fine + 0.225 * (1.0 - fine);
    gLeafH = smoothstep(0.2, 0.8, h);
    diffuseColor.rgb *= mix(1.0, mix(0.84, 1.1, gLeafH), gLeafFade);
  }
  if (peel > 0.0) {
    // Blue gum bark: long vertical sheets peeling off in grey-green, cream and tan patches, darker low down.
    vec3 bp = vec3(vLocalT.x * 2.6, vLocalT.y * 0.2, vLocalT.z * 2.6);
    float pa = tNoise3(bp), pb = tNoise3(bp * 2.3 + 5.0);
    float patchK = pa * 0.7 + pb * 0.3;
    vec3 grey = vec3(0.27, 0.25, 0.19), cream = vec3(0.47, 0.42, 0.31), tanC = vec3(0.42, 0.27, 0.13);
    vec3 barkCol = mix(grey, cream, smoothstep(0.34, 0.58, patchK));
    barkCol = mix(barkCol, tanC, smoothstep(0.56, 0.72, pb) * 0.85);
    // Older, rougher bark stays on low down; the smooth pale bole starts a few metres up.
    barkCol = mix(barkCol, vec3(0.22, 0.19, 0.15), (1.0 - smoothstep(0.5, 3.5, vHgtT)) * 0.55);
    // Ribbons of shed bark: thin dark seams along the trunk.
    float seam = 1.0 - smoothstep(0.0, 0.08, abs(tNoise3(vec3(vLocalT.x * 5.0, vLocalT.y * 0.25, vLocalT.z * 5.0)) - 0.5));
    barkCol *= 1.0 - 0.38 * seam * (1.0 - smoothstep(10.0, 40.0, distT));
    // The vertex colour carries the trunk's occlusion and the per-tree tint (base bark luminance ~0.45).
    float lum = dot(vColor.rgb, vec3(0.3, 0.55, 0.15)) / 0.45;
    diffuseColor.rgb = mix(diffuseColor.rgb, barkCol * clamp(lum, 0.5, 1.2), peel);
  }
}
`;

/** Leaf relief: bend the shading normal along the cluster height field (bump mapping from screen derivatives). */
const TREE_FRAG_NORMAL = /* glsl */ `
#include <normal_fragment_maps>
if (gLeafFade > 0.001) {
  vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition);
  vec3 r1 = cross(sy, normal), r2 = cross(normal, sx);
  float det = dot(sx, r1);
  vec3 grad = sign(det) * (dFdx(gLeafH) * r1 + dFdy(gLeafH) * r2);
  // det can be 0 on tiny or edge-on triangles: keep the plain normal instead of normalising a zero vector
  // (a NaN here turns into hard black blocks once the bloom spreads it).
  vec3 nb = abs(det) * normal - grad * 0.22 * gLeafFade;
  float nl = dot(nb, nb);
  if (nl > 1e-20) normal = nb * inversesqrt(nl);
}
`;

const TREE_FRAG_EMIT = /* glsl */ `
#include <emissivemap_fragment>
{
  float leaf = max(vLeaf, 0.0);
  // Sunlight through the leaves: when the camera looks toward a low sun, crowns glow at the edges.
  vec3 V = normalize(cameraPosition - vWPosT);
  float back = pow(max(dot(-V, uSunDirT), 0.0), 5.0);
  float low = 1.0 - smoothstep(0.25, 0.7, uSunDirT.y);
  totalEmissiveRadiance += diffuseColor.rgb * uSunColorT * back * (0.08 + 0.22 * low) * leaf * (1.0 - uNightT);
  // Street lamps light the trunks and the undersides of nearby crowns (lamp heads stand ~4 m up).
  if (uNightT > 0.01) {
    vec2 lUv = vec2((vWPosT.x - uLampRectT.x) / uLampRectT.z, 1.0 - (vWPosT.z - uLampRectT.y) / uLampRectT.w);
    float lamp = texture2D(uLampMapT, lUv).r;
    float reach = 1.0 - smoothstep(4.0, 11.0, vHgtT);
    totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.7, 0.4) * lamp * lamp * reach * 1.4 * uNightT;
  }
}
`;

function treeMaterial(shared: SharedUniforms): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0 });
  mat.name = 'trees';
  mat.onBeforeCompile = (s) => {
    s.uniforms.uTime = shared.env.uTime;
    s.uniforms.uWind = shared.env.uWind;
    s.uniforms.uSunDirT = shared.env.uSunDir;
    s.uniforms.uSunColorT = shared.env.uSunColor;
    s.uniforms.uNightT = shared.env.uNight;
    s.uniforms.uLampMapT = shared.uLampMap;
    s.uniforms.uLampRectT = shared.uLampRect;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\n${TREE_VERT_PARS}`)
      .replace('#include <begin_vertex>', TREE_VERT)
      .replace('#include <project_vertex>', TREE_VERT_END);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${TREE_FRAG_PARS}`)
      .replace('#include <color_fragment>', TREE_FRAG_COLOR)
      .replace('#include <normal_fragment_maps>', TREE_FRAG_NORMAL)
      .replace('#include <emissivemap_fragment>', TREE_FRAG_EMIT);
  };
  mat.customProgramCacheKey = () => 'trees-v2';
  return mat;
}

/** Depth material for shadows: same sway so shadows move with the crowns. */
function treeDepthMaterial(shared: SharedUniforms): THREE.MeshDepthMaterial {
  const mat = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  mat.onBeforeCompile = (s) => {
    s.uniforms.uTime = shared.env.uTime;
    s.uniforms.uWind = shared.env.uWind;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\n${TREE_VERT_PARS}`)
      .replace('#include <begin_vertex>', TREE_VERT.replace(/objectNormal/g, 'vec3(0.0)'));
  };
  mat.customProgramCacheKey = () => 'trees-depth-v2';
  return mat;
}

interface Level {
  mesh: THREE.InstancedMesh;
  slots: SlotList;
}

interface SpeciesSet {
  species: number;
  /** Local index (0 … n-1) → tree id. */
  ids: Uint32Array;
  /** Per level: 0 close, 1 near, 2 far. */
  levels: [Level, Level, Level];
  close: THREE.InstancedMesh;
  near: THREE.InstancedMesh;
  far: THREE.InstancedMesh;
  /** Per local tree: the update stamp when it was last wanted at each level (index = level). */
  want: [Uint32Array, Uint32Array, Uint32Array];
  /** Wanted trees this update per level (local indices). */
  cand: [Uint32Array, Uint32Array, Uint32Array];
  candN: [number, number, number];
  /** Per-local-tree instance matrices and tints. */
  mats: Float32Array;
  tints: Float32Array;
}

/** Spatial cells for culling (m). */
const CELL = 96;
/** Extra cone angle past the frustum's half-diagonal, and the turn that re-culls (radians). */
const CONE_PAD = (12 * Math.PI) / 180;
const TURN_RECULL = Math.cos((6 * Math.PI) / 180);
/**
 * Shadow-casting trees (close and near) out of view but this close to the camera are still drawn: their
 * shadows can fall into view. The shadow box is ~90 m round the player on high.
 */
const SHADOW_REACH = 130;

export function createTrees(data: TreeData, shared: SharedUniforms, tier: WorldTier): TreesView {
  const group = new THREE.Group();
  group.name = 'trees';
  const material = treeMaterial(shared);
  const depth = treeDepthMaterial(shared);
  const n = data.count;
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3();
  const c = new THREE.Color();
  const yAxis = new THREE.Vector3(0, 1, 0);

  const sets: SpeciesSet[] = [];
  const setOf = new Int16Array(256).fill(-1);
  const localOf = new Uint32Array(n);
  const geos: THREE.BufferGeometry[] = [];
  for (const sp of SPECIES_IDS) {
    const list: number[] = [];
    for (let i = 0; i < n; i++) if (data.species[i] === sp) list.push(i);
    if (!list.length) continue;
    const ln = list.length;
    // Precomputed instance matrices and tints, in this species' local order.
    const mats = new Float32Array(ln * 16);
    const tints = new Float32Array(ln * 3);
    list.forEach((i, k) => {
      localOf[i] = k;
      const h = Math.max(2, data.height[i]);
      const r = Math.max(0.8, data.radius[i]);
      const hx = hash1(i * 7919 + 13), hz = hash1(i * 104729 + 7);
      q.setFromAxisAngle(yAxis, hx * Math.PI * 2);
      // Sink the base a little so trunks never float on slopes.
      m4.compose(p.set(data.x[i], data.y[i] - 0.3, data.z[i]), q, s.set(r, h + 0.3, r));
      m4.toArray(mats, k * 16);
      instanceTint(data.species[i], hx, hz, c);
      tints[k * 3] = c.r; tints[k * 3 + 1] = c.g; tints[k * 3 + 2] = c.b;
    });
    const models = treeModels(sp);
    geos.push(models.close, models.near, models.far);
    const close = new THREE.InstancedMesh(models.close, material, ln);
    const near = new THREE.InstancedMesh(models.near, material, ln);
    const far = new THREE.InstancedMesh(models.far, material, ln);
    for (const im of [close, near, far]) {
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(ln * 3), 3);
      im.instanceColor.setUsage(THREE.DynamicDrawUsage);
      im.count = 0;
      im.frustumCulled = false;
      im.receiveShadow = true;
      im.customDepthMaterial = depth;
      group.add(im);
    }
    close.name = `trees ${sp} close`;
    near.name = `trees ${sp} near`;
    far.name = `trees ${sp} far`;
    close.castShadow = tier.treeShadows;
    near.castShadow = tier.treeShadows;
    far.castShadow = false;
    setOf[sp] = sets.length;
    sets.push({
      species: sp, ids: Uint32Array.from(list), close, near, far,
      levels: [{ mesh: close, slots: new SlotList(ln) }, { mesh: near, slots: new SlotList(ln) }, { mesh: far, slots: new SlotList(ln) }],
      want: [new Uint32Array(ln), new Uint32Array(ln), new Uint32Array(ln)],
      cand: [new Uint32Array(ln), new Uint32Array(ln), new Uint32Array(ln)],
      candN: [0, 0, 0],
      mats, tints,
    });
  }

  // Trees bucketed into square cells, so culling visits cells first and only the trees of cells that pass.
  let gx0 = Infinity, gz0 = Infinity, gx1 = -Infinity, gz1 = -Infinity, maxH = 0;
  for (let i = 0; i < n; i++) {
    gx0 = Math.min(gx0, data.x[i]); gz0 = Math.min(gz0, data.z[i]);
    gx1 = Math.max(gx1, data.x[i]); gz1 = Math.max(gz1, data.z[i]);
    maxH = Math.max(maxH, data.height[i]);
  }
  if (!n) { gx0 = gz0 = 0; gx1 = gz1 = 1; }
  const gnx = Math.max(1, Math.ceil((gx1 - gx0 + 1e-3) / CELL)), gnz = Math.max(1, Math.ceil((gz1 - gz0 + 1e-3) / CELL));
  const cellOf = (x: number, z: number) => Math.min(gnx - 1, Math.floor((x - gx0) / CELL)) + Math.min(gnz - 1, Math.floor((z - gz0) / CELL)) * gnx;
  const cellStart = new Uint32Array(gnx * gnz + 1);
  for (let i = 0; i < n; i++) cellStart[cellOf(data.x[i], data.z[i]) + 1]++;
  for (let k = 0; k < gnx * gnz; k++) cellStart[k + 1] += cellStart[k];
  const cellIds = new Uint32Array(n);
  const fillAt = cellStart.slice(0, gnx * gnz);
  const cellY0 = new Float32Array(gnx * gnz).fill(Infinity), cellY1 = new Float32Array(gnx * gnz).fill(-Infinity);
  for (let i = 0; i < n; i++) {
    const k = cellOf(data.x[i], data.z[i]);
    cellIds[fillAt[k]++] = i;
    cellY0[k] = Math.min(cellY0[k], data.y[i]);
    cellY1[k] = Math.max(cellY1[k], data.y[i] + data.height[i]);
  }

  const camPos = new THREE.Vector3();
  const fwd = new THREE.Vector3();
  const lastPos = new THREE.Vector3(Infinity, Infinity, Infinity);
  const lastFwd = new THREE.Vector3();
  const cone = makeCone();
  let lastClose = -1, lastNear = -1, lastFar = -1, lastShadows = false;
  let stamp = 0;
  let closeCount = 0, nearCount = 0, farCount = 0;
  let shadows = tier.treeShadows;

  function update(camera: THREE.Camera, t: WorldTier, force = false) {
    camera.getWorldPosition(camPos);
    camera.getWorldDirection(fwd);
    // Close trees switch level within a few metres, so re-sort more often near the camera.
    const step = t.treeClose > 0 ? 6 : 12;
    const same = t.treeNear === lastNear && t.treeFar === lastFar && t.treeClose === lastClose && shadows === lastShadows;
    if (!force && same && camPos.distanceToSquared(lastPos) < step * step && fwd.dot(lastFwd) > TURN_RECULL) return;
    lastPos.copy(camPos);
    lastFwd.copy(fwd);
    lastClose = t.treeClose; lastNear = t.treeNear; lastFar = t.treeFar; lastShadows = shadows;
    const persp = camera as THREE.PerspectiveCamera;
    const half = persp.isPerspectiveCamera ? frustumHalfAngle(persp.fov, persp.aspect) : Math.PI / 2;
    setCone(cone, camPos.x, camPos.y, camPos.z, fwd.x, fwd.y, fwd.z, half + CONE_PAD);
    const close2 = t.treeClose * t.treeClose, near2 = t.treeNear * t.treeNear, far2 = t.treeFar * t.treeFar;
    const reach = shadows ? SHADOW_REACH : 0, reach2 = reach * reach;
    stamp++;
    for (const set of sets) set.candN[0] = set.candN[1] = set.candN[2] = 0;

    const far = t.treeFar;
    const cx0 = Math.max(0, Math.floor((camPos.x - far - gx0) / CELL)), cx1 = Math.min(gnx - 1, Math.floor((camPos.x + far - gx0) / CELL));
    const cz0 = Math.max(0, Math.floor((camPos.z - far - gz0) / CELL)), cz1 = Math.min(gnz - 1, Math.floor((camPos.z + far - gz0) / CELL));
    const cellR = CELL * 0.7072;
    for (let cz = cz0; cz <= cz1; cz++) {
      for (let cx = cx0; cx <= cx1; cx++) {
        const k = cx + cz * gnx;
        const a = cellStart[k], b = cellStart[k + 1];
        if (a === b) continue;
        const minX = gx0 + cx * CELL, minZ = gz0 + cz * CELL;
        const dh = distToRect(camPos.x, camPos.z, minX, minZ, minX + CELL, minZ + CELL);
        if (dh > far) continue;
        const y0 = cellY0[k], y1 = cellY1[k];
        const inView = sphereInCone(cone, minX + CELL / 2, (y0 + y1) / 2, minZ + CELL / 2, Math.hypot(cellR, (y1 - y0) / 2));
        if (!inView && dh > reach) continue;
        for (let j = a; j < b; j++) {
          const i = cellIds[j];
          const dx = data.x[i] - camPos.x, dy = data.y[i] + data.height[i] * 0.5 - camPos.y, dz = data.z[i] - camPos.z;
          // Close level by horizontal distance (a tall tree's crown is close when you stand at its foot), but not
          // from high above.
          const h2 = dx * dx + dz * dz;
          const d2 = h2 + dy * dy;
          let lvl: number;
          if (h2 < close2 && d2 < close2 * 2.25) lvl = 0;
          else if (d2 < near2) lvl = 1;
          else if (d2 < far2) lvl = 2;
          else continue;
          // Out of view: only shadow casters near enough to throw a shadow into it.
          if (!inView && (lvl === 2 || h2 > reach2)) continue;
          const set = sets[setOf[data.species[i]]];
          const loc = localOf[i];
          set.want[lvl][loc] = stamp;
          set.cand[lvl][set.candN[lvl]++] = loc;
        }
      }
    }

    closeCount = 0; nearCount = 0; farCount = 0;
    for (const set of sets) {
      for (let l = 0; l < 3; l++) {
        const lv = set.levels[l];
        lv.slots.sync(stamp, set.want[l], set.cand[l], set.candN[l]);
        uploadSlots(lv.slots, set.mats, 16, lv.mesh.instanceMatrix);
        uploadSlots(lv.slots, set.tints, 3, lv.mesh.instanceColor!);
        lv.mesh.count = lv.slots.count;
      }
      set.close.visible = set.close.count > 0;
      closeCount += set.close.count; nearCount += set.near.count; farCount += set.far.count;
    }
  }

  return {
    group,
    update,
    stats: () => ({ close: closeCount, near: nearCount, far: farCount }),
    setShadows(on: boolean) {
      shadows = on;
      for (const set of sets) { set.near.castShadow = on; set.close.castShadow = on; }
    },
    dispose() {
      for (const set of sets) { set.close.dispose(); set.near.dispose(); set.far.dispose(); }
      geos.forEach((g) => g.dispose());
      material.dispose();
      depth.dispose();
    },
  };
}
