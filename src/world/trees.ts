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
import { injectNearFade } from '../engine/nearFade';
import type { Trees as TreeData } from '../data/types';
import { hash1, NOISE_GLSL, ROUGH_IBL_FRAGMENT } from './glsl';
import { CARD_ALPHA_GLSL, instanceTint, leafTexture, SPECIES_IDS, treeModels } from './treeShapes';
import type { SharedUniforms } from './uniforms';
import type { WorldTier } from './settings';
import { distToRect, frustumHalfAngle, makeCone, setCone, sphereInCone } from './cull';
import { SlotList, uploadSlots } from './instances';
import { indexGeometry } from './indexGeometry';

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
attribute vec4 aCard;
varying float vLeaf;
varying vec3 vWPosT;
varying vec3 vLocalT;
varying float vHgtT;
varying vec2 vUvT;
varying vec3 vNrmW;
`;

/**
 * Sway, flutter and the leaf cards: a card's vertices all sit at its centre and are pushed out to its corners
 * along the camera's right/up axes (so cards always face the camera; in the shadow pass, the light).
 * CARD_FLIP mirrors the corners in the shadow pass so cards face away from the light there, matching the
 * back-face shadow rendering of the solid parts.
 */
const TREE_VERT = /* glsl */ `
#include <begin_vertex>
{
  vLeaf = aLeaf;
  vUvT = aCard.zw;
  float leafW = clamp(aLeaf, 0.0, 1.0);
  vec3 ip = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
  float sx = length(vec3(instanceMatrix[0][0], instanceMatrix[0][1], instanceMatrix[0][2]));
  float sy = length(vec3(instanceMatrix[1][0], instanceMatrix[1][1], instanceMatrix[1][2]));
  vHgtT = position.y * sy;
  // Unit-space position scaled to metres, for bark patterns that stay put on the trunk as it sways.
  vLocalT = vec3(position.x * sx, position.y * sy, position.z * sx) + ip;
  float ph = dot(ip.xz, vec2(0.071, 0.113));
  if (aLeaf > 1.5) {
    vec3 camR = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
    vec3 camU = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
    vec3 w;
    if (aLeaf > 2.5) {
      // Whole-crown impostor (far level): as tall as the crown seen from the side, round from above.
      float yv = sign(aCard.y) * mix(abs(aCard.x) * sx, abs(aCard.y) * sy, abs(camU.y));
      w = camR * (aCard.x * CARD_FLIP * sx) + camU * yv;
    } else {
      // A little flutter: each card rocks about its centre.
      float fl = 0.06 * sin(uTime * 3.1 + dot(position, vec3(41.0, 23.0, 37.0)) + ph);
      vec2 cc = vec2(aCard.x * CARD_FLIP, aCard.y);
      cc = vec2(cc.x - fl * cc.y, cc.y + fl * cc.x);
      w = (camR * cc.x + camU * cc.y) * sx;
    }
    mat3 imT = mat3(instanceMatrix);
    transformed += vec3(dot(imT[0], w) / dot(imT[0], imT[0]), dot(imT[1], w) / dot(imT[1], imT[1]), dot(imT[2], w) / dot(imT[2], imT[2]));
  }
  float gust = 0.65 + 0.35 * sin(uTime * 0.9 + ph * 0.7);
  float s = sin(uTime * 1.35 + ph) * 0.55 + sin(uTime * 2.3 + ph * 1.9) * 0.2;
  float bend = position.y * position.y;
  // World-space sway of ~0.25 m at the top of a 12 m tree in a moderate breeze.
  vec2 off = uWind * (0.55 + 0.45 * s) * gust * bend * (0.02 * sy) / max(sx, 0.5);
  transformed.xz += off;
}
`;

/** World-space normal for the fills (main pass only). */
const TREE_VERT_NRM = /* glsl */ `
if (aLeaf > 2.5) {
  // Impostor: a rounded normal across the card (toward the camera in the middle, outward at the edges).
  vec3 camR = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 camU = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  vec3 camF = vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]);
  vec3 nw = normalize(camR * sign(aCard.x) * 0.55 + camU * sign(aCard.y) * 0.45 + camF * 0.75 + vec3(0.0, 0.35, 0.0));
  mat3 imI = mat3(instanceMatrix);
  objectNormal = vec3(dot(imI[0], nw), dot(imI[1], nw), dot(imI[2], nw));
}
#include <defaultnormal_vertex>
{
  mat3 imN = mat3(instanceMatrix);
  vNrmW = normalize(imN * (objectNormal / vec3(dot(imN[0], imN[0]), dot(imN[1], imN[1]), dot(imN[2], imN[2]))));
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
uniform sampler2D uLeafTexT;
varying float vLeaf;
varying vec3 vWPosT;
varying vec3 vLocalT;
varying float vHgtT;
varying vec2 vUvT;
varying vec3 vNrmW;
${NOISE_GLSL}
float tNoise3(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  vec3 u = f * f * (3.0 - 2.0 * f);
  float a = mix(mix(wHash13(i), wHash13(i + vec3(1, 0, 0)), u.x), mix(wHash13(i + vec3(0, 1, 0)), wHash13(i + vec3(1, 1, 0)), u.x), u.y);
  float b = mix(mix(wHash13(i + vec3(0, 0, 1)), wHash13(i + vec3(1, 0, 1)), u.x), mix(wHash13(i + vec3(0, 1, 1)), wHash13(i + vec3(1, 1, 1)), u.x), u.y);
  return mix(a, b, u.z);
}
`;

const TREE_FRAG_COLOR = /* glsl */ `
#include <color_fragment>
{
  float leaf = clamp(vLeaf, 0.0, 1.0);
  float peel = (vLeaf < -0.5 && vLeaf > -1.5) ? 1.0 : 0.0;
  float mottle = vLeaf < -1.5 ? 1.0 : 0.0;
  float distT = length(cameraPosition - vWPosT);
  if (vLeaf > 1.5) {
    vec4 lt = texture2D(uLeafTexT, vUvT);
    float a = cardAlpha(lt, vUvT);
    // Sharp edge for alpha-to-coverage (soft, anti-aliased leaf outlines with MSAA).
    a = clamp((a - 0.5) / max(fwidth(a), 1e-4) + 0.5, 0.0, 1.0);
    if (a < 0.02) discard;
    diffuseColor.a = a;
    // Leaf brightness from the atlas: darker leaves behind, lighter in front, midribs.
    diffuseColor.rgb *= 0.5 + 0.62 * lt.r;
  }
  // Broad, gentle variation across a crown (no fine noise: it read as rock).
  if (leaf > 0.0) diffuseColor.rgb *= 1.0 + leaf * (wNoise(vWPosT.xz * 0.16 + vWPosT.y * 0.05) - 0.5) * 0.16;
  // The vertex colour carries the trunk's occlusion and the per-tree tint (base bark luminance ~0.45).
  float lum = dot(vColor.rgb, vec3(0.3, 0.55, 0.15)) / 0.45;
  if (peel > 0.0) {
    // Blue gum bark: long vertical sheets peeling off in grey-green, cream and tan patches, darker low down.
    vec3 bp = vec3(vLocalT.x * 2.6, vLocalT.y * 0.2, vLocalT.z * 2.6);
    float pa = tNoise3(bp), pb = tNoise3(bp * 2.3 + 5.0);
    float patchK = pa * 0.7 + pb * 0.3;
    vec3 grey = vec3(0.30, 0.30, 0.25), cream = vec3(0.52, 0.49, 0.40), tanC = vec3(0.42, 0.29, 0.16);
    vec3 barkCol = mix(grey, cream, smoothstep(0.34, 0.58, patchK));
    barkCol = mix(barkCol, tanC, smoothstep(0.56, 0.72, pb) * 0.8);
    // Older, rougher bark stays on low down; the smooth pale bole starts a few metres up.
    barkCol = mix(barkCol, vec3(0.2, 0.18, 0.14), (1.0 - smoothstep(0.5, 3.5, vHgtT)) * 0.6);
    // Ribbons of shed bark: thin dark seams along the trunk.
    float seam = 1.0 - smoothstep(0.0, 0.08, abs(tNoise3(vec3(vLocalT.x * 5.0, vLocalT.y * 0.25, vLocalT.z * 5.0)) - 0.5));
    barkCol *= 1.0 - 0.38 * seam * (1.0 - smoothstep(10.0, 40.0, distT));
    diffuseColor.rgb = barkCol * clamp(lum, 0.5, 1.2);
  }
  if (mottle > 0.0) {
    // London plane bark: camouflage jigsaw of grey, cream and olive where the old bark flaked off, each patch
    // crisp-edged with a thin darker rim (the lip of the flake), smaller patches up the limbs.
    vec3 bp = vLocalT * vec3(3.2, 1.5, 3.2);
    float m = tNoise3(bp) * 0.65 + tNoise3(bp * 2.3 + 3.0) * 0.35;
    float m2 = tNoise3(bp * 1.6 + 9.0);
    float aaB = clamp(distT * 0.004, 0.012, 0.08);
    float cream = smoothstep(0.5 - aaB, 0.5 + aaB, m);
    float olive = smoothstep(0.6 - aaB, 0.6 + aaB, m2) * (1.0 - cream * 0.6);
    vec3 pc = mix(vec3(0.30, 0.30, 0.26), vec3(0.62, 0.59, 0.47), cream);
    pc = mix(pc, vec3(0.36, 0.38, 0.24), olive * 0.85);
    // a pale yellow-cream freshly exposed now and then
    pc = mix(pc, vec3(0.70, 0.66, 0.44), smoothstep(0.7 - aaB, 0.7 + aaB, m) * 0.6);
    float rimB = (1.0 - smoothstep(0.0, 0.025 + aaB, abs(m - 0.5))) * (1.0 - smoothstep(8.0, 25.0, distT));
    pc *= 1.0 - 0.22 * rimB;
    pc *= 1.0 - 0.3 * (1.0 - smoothstep(0.2, 1.5, vHgtT));
    diffuseColor.rgb = pc * clamp(lum, 0.5, 1.2);
  }
}
`;

const TREE_FRAG_EMIT = /* glsl */ `
#include <emissivemap_fragment>
{
  float leaf = clamp(vLeaf, 0.0, 1.0);
  float card = step(1.5, vLeaf);
  // Sunlight through the leaves: when the camera looks toward a low sun, crowns glow, cards most.
  vec3 V = normalize(cameraPosition - vWPosT);
  float back = pow(max(dot(-V, uSunDirT), 0.0), 4.0);
  float low = 1.0 - smoothstep(0.25, 0.7, uSunDirT.y);
  float rim = 0.4 + 0.6 * (1.0 - abs(dot(normalize(vNrmW), V)));
  totalEmissiveRadiance += diffuseColor.rgb * uSunColorT * back * (0.08 + 0.22 * low + card * (0.1 + 0.3 * low)) * rim * leaf * (1.0 - uNightT);
  // Day: a little skylight scattered through the foliage, so undersides stay green rather than black.
  totalEmissiveRadiance += diffuseColor.rgb * vec3(0.55, 0.65, 0.75) * (0.1 + 0.08 * card) * leaf * (1.0 - uNightT);
  // Night: a cool sky/moon fill so crowns keep their shape (tops lighter than undersides).
  float up = 0.5 + 0.5 * normalize(vNrmW).y;
  totalEmissiveRadiance += diffuseColor.rgb * vec3(0.30, 0.40, 0.62) * uNightT * (0.2 + 0.8 * up) * 0.3;
  // Street lamps light the trunks and the undersides of nearby crowns (lamp heads stand ~4 m up).
  if (uNightT > 0.01) {
    vec2 lUv = vec2((vWPosT.x - uLampRectT.x) / uLampRectT.z, 1.0 - (vWPosT.z - uLampRectT.y) / uLampRectT.w);
    float lamp = texture2D(uLampMapT, lUv).r;
    float reach = 1.0 - smoothstep(4.0, 11.0, vHgtT);
    float under = 0.6 + 0.4 * (1.0 - up);
    totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.7, 0.4) * lamp * lamp * reach * under * (vLeaf > 0.5 ? 1.6 : 0.9) * uNightT;
  }
}
`;

function treeMaterial(shared: SharedUniforms): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0 });
  mat.name = 'trees';
  // Leaf cards write their coverage as alpha: with MSAA that gives soft leaf edges at no sorting cost.
  mat.alphaToCoverage = true;
  const tex = leafTexture();
  mat.onBeforeCompile = (s) => {
    s.uniforms.uTime = shared.env.uTime;
    s.uniforms.uWind = shared.env.uWind;
    s.uniforms.uSunDirT = shared.env.uSunDir;
    s.uniforms.uSunColorT = shared.env.uSunColor;
    s.uniforms.uNightT = shared.env.uNight;
    s.uniforms.uLampMapT = shared.uLampMap;
    s.uniforms.uLampRectT = shared.uLampRect;
    s.uniforms.uLeafTexT = { value: tex };
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\n#define CARD_FLIP 1.0\n${TREE_VERT_PARS}`)
      .replace('#include <defaultnormal_vertex>', TREE_VERT_NRM)
      .replace('#include <begin_vertex>', TREE_VERT)
      .replace('#include <project_vertex>', TREE_VERT_END);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${TREE_FRAG_PARS}\n${CARD_ALPHA_GLSL}`)
      .replace('#include <color_fragment>', TREE_FRAG_COLOR)
      .replace('#include <emissivemap_fragment>', TREE_FRAG_EMIT)
      .replace('#include <lights_fragment_maps>', ROUGH_IBL_FRAGMENT);
    injectNearFade(s);
  };
  mat.customProgramCacheKey = () => 'trees-v4';
  return mat;
}

/**
 * Shadow pass: a tree whose crown lies wholly outside the shadow camera's box (in light space) can't throw a shadow
 * into it, so all its vertices go outside the clip volume and nothing of it is rasterised. The near level draws
 * trees up to ~230 m away (and some behind) while the near shadow box is 180 m across, so on wooded hills most of
 * them are skipped there; the far cascade's box is large enough to keep them all. The test runs first (one per
 * vertex, the same answer for a whole instance), so a culled tree also skips its sway and card set-up.
 */
const TREE_DEPTH_TEST = /* glsl */ `
bool treeOut;
{
  vec4 oc = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(0.0, 0.5, 0.0, 1.0);
  float rx = length(vec3(instanceMatrix[0][0], instanceMatrix[0][1], instanceMatrix[0][2]));
  float ry = length(vec3(instanceMatrix[1][0], instanceMatrix[1][1], instanceMatrix[1][2]));
  // Crown bound (unit crown radius ~1 across, height 0..1 scaled), padded; clip units per metre from the ortho box.
  float rad = max(rx * 1.6, ry * 0.6) + 2.0;
  vec2 lim = 1.0 + rad * vec2(abs(projectionMatrix[0][0]), abs(projectionMatrix[1][1]));
  treeOut = abs(oc.x / oc.w) > lim.x || abs(oc.y / oc.w) > lim.y;
}
`;
const TREE_DEPTH_CULL = /* glsl */ `
#include <project_vertex>
if (treeOut) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
`;

/** Depth material for shadows: same sway so shadows move with the crowns; leaf cards cut out by their alpha. */
function treeDepthMaterial(shared: SharedUniforms): THREE.MeshDepthMaterial {
  const mat = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  const tex = leafTexture();
  mat.onBeforeCompile = (s) => {
    s.uniforms.uTime = shared.env.uTime;
    s.uniforms.uWind = shared.env.uWind;
    s.uniforms.uLeafTexT = { value: tex };
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\n#define CARD_FLIP -1.0\n${TREE_VERT_PARS}`)
      .replace('#include <begin_vertex>', TREE_DEPTH_TEST + TREE_VERT.replace('#include <begin_vertex>\n{', '#include <begin_vertex>\nif (!treeOut) {'))
      .replace('#include <project_vertex>', TREE_DEPTH_CULL);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform sampler2D uLeafTexT;\nvarying float vLeaf;\nvarying vec2 vUvT;\n${CARD_ALPHA_GLSL}`)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\nif (vLeaf > 1.5 && cardAlpha(texture2D(uLeafTexT, vUvT), vUvT) < 0.5) discard;`);
  };
  mat.customProgramCacheKey = () => 'trees-depth-v5';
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
    // Indexed: a card's six corners shade as four vertices, shared trunk rings once (same triangles).
    const raw = treeModels(sp);
    const models = { close: indexGeometry(raw.close), near: indexGeometry(raw.near), far: indexGeometry(raw.far) };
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
