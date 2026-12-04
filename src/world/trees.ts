/**
 * Trees: instanced meshes per model and level (a fine close-up model for the few trees next to the camera, the full
 * model near it) and one mesh for every tree further out, re-picked as the camera moves. Wind sway from uWind, a
 * hint of sunlight through the leaves when looking toward a low sun, per-tree colour variation. Up close the
 * foliage gets leaf-cluster shading and relief from world-space noise (faded out with distance so it never
 * shimmers), eucalyptus bark peels in grey/cream/tan patches, and at night street lamps light the undersides
 * of nearby crowns. Close and near trees cast shadows.
 *
 * Only trees in (a padded cone round) the view are drawn, plus shadow casters just behind the camera. The few hundred
 * close and near ones are written front to back, so a crown hidden behind another costs no shading; the thousands of far
 * ones keep their instance slots while they stay drawn, so a camera move or turn uploads only what changed.
 */
import * as THREE from 'three';
import { injectNearFade } from '../engine/nearFade';
import type { Trees as TreeData } from '../data/types';
import { hash1, NOISE_GLSL, ROUGH_IBL_FRAGMENT } from './glsl';
import { ATLAS_COLS, ATLAS_ROWS, CARD_ALPHA_GLSL, farGeometry, farLook, instanceTint, LEAF_SHADOW_GLSL, leafTexture, LEAF_CELL, MODEL, MODEL_IDS, modelOf, pollardRadius, treeModels } from './treeShapes';
import type { SharedUniforms } from './uniforms';
import type { WorldTier } from './settings';
import { distToRect, frustumHalfAngle, makeCone, setCone, sphereInCone } from './cull';
import { SlotList, uploadSlots } from './instances';
import { indexGeometry } from './indexGeometry';
import { noiseLatticeTexture, TEX_NOISE_SWAP_GLSL } from './noiseTex';

export interface TreesView {
  group: THREE.Group;
  update(camera: THREE.Camera, tier: WorldTier, force?: boolean): void;
  stats(): { close: number; near: number; far: number };
  setShadows(on: boolean): void;
  dispose(): void;
}

const TREE_VERT_PARS = /* glsl */ `
#define FINE_FROM 3.2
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
#ifdef FAR_TREES
attribute float aModel;
// Per model: crown centre, half width, half height, atlas cell; half width from above, trunk half width; colours.
uniform vec4 uFarBox[${MODEL_IDS.length}];
uniform vec2 uFarR[${MODEL_IDS.length}];
uniform vec3 uFarCrown[${MODEL_IDS.length}];
uniform vec3 uFarTrunk[${MODEL_IDS.length}];
#endif
`;

/** The per-tree tint colours leaves only; wood keeps its own colour. */
const TREE_VERT_COLOR = /* glsl */ `
#include <color_vertex>
#ifdef FAR_TREES
{
  int fm = int(aModel + 0.5);
  vColor.rgb = aLeaf > 0.0 ? uFarCrown[fm] * instanceColor.rgb : uFarTrunk[fm];
}
#else
if (aLeaf < 0.5) vColor.rgb = color;
#endif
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
  // Wide crowns have more leaves, not bigger ones: their cards show the finer spray of the same cell, three rows up.
  if (aLeaf > 1.5 && length(vec3(instanceMatrix[0])) > FINE_FROM) vUvT.y += 3.0 / ${ATLAS_ROWS}.0;
  float leafW = clamp(aLeaf, 0.0, 1.0);
  vec3 ip = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
  float sx = length(vec3(instanceMatrix[0][0], instanceMatrix[0][1], instanceMatrix[0][2]));
  float sy = length(vec3(instanceMatrix[1][0], instanceMatrix[1][1], instanceMatrix[1][2]));
  vHgtT = position.y * sy;
  // Unit-space position scaled to metres, for bark patterns that stay put on the trunk as it sways.
  vLocalT = vec3(position.x * sx, position.y * sy, position.z * sx) + ip;
  float ph = dot(ip.xz, vec2(0.071, 0.113));
#ifdef FAR_TREES
  {
    // One card for the crown, one for the trunk: as tall as the tree seen from the side, round from above.
    int fm = int(aModel + 0.5);
    vec4 box = uFarBox[fm];
    vec3 camR = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
    vec3 camU = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
    float side = abs(camU.y);
    float at = box.x, cell = box.w;
    vec3 w;
    if (aLeaf > 0.0) {
      bool over = side < 0.6;
      if (over) cell = ${LEAF_CELL.crownRound}.0;
      // in front of the trunk
      w = vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]) * (0.5 * sx) + camR * (aCard.x * (over ? uFarR[fm].x : box.y) * sx) + camU * (aCard.y * mix(uFarR[fm].x * sx, box.z * sy, side));
      vLeaf = 3.0;
    } else {
      at = box.x * 0.5;
      w = camR * (aCard.x * uFarR[fm].y * sx);
      w.y += aCard.y * at * sy;
      vLeaf = 0.0;
    }
    vUvT = (vec2(mod(cell, ${ATLAS_COLS}.0), floor(cell / ${ATLAS_COLS}.0)) + aCard.zw) / vec2(${ATLAS_COLS}.0, ${ATLAS_ROWS}.0);
    transformed.y = at;
    vHgtT = at * sy;
    mat3 imT = mat3(instanceMatrix);
    transformed += vec3(dot(imT[0], w) / dot(imT[0], imT[0]), dot(imT[1], w) / dot(imT[1], imT[1]), dot(imT[2], w) / dot(imT[2], imT[2]));
  }
#else
  if (aLeaf > 1.5) {
    vec3 camR = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
    vec3 camU = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
    // A little flutter: each card rocks about its centre.
    float fl = 0.06 * sin(uTime * 3.1 + dot(position, vec3(41.0, 23.0, 37.0)) + ph);
    vec2 cc = vec2(aCard.x * CARD_FLIP, aCard.y);
    cc = vec2(cc.x - fl * cc.y, cc.y + fl * cc.x);
    // A slender tree gets bigger sprays for its width, or they sit on it like beads on a string.
    vec3 w = (camR * cc.x + camU * cc.y) * sx * clamp(sqrt(sy / (5.0 * sx)), 1.0, 1.5);
    // The far side of a closed crown is hidden behind the near one: its cards shrink to nothing, unless one stands under it.
    if (aLeaf > 2.2 && CARD_FLIP > 0.0) {
      vec2 at = mat2(instanceMatrix[0].xz, instanceMatrix[2].xz) * position.xz, to = cameraPosition.xz - ip.xz;
      float a = length(at), d = length(to);
      w *= max(smoothstep(-0.6, -0.35, dot(at, to) / max(a * d, 1e-3)), max(1.0 - smoothstep(0.2, 0.4, a / sx), 1.0 - smoothstep(1.6, 2.6, d / sx)));
    }
    mat3 imT = mat3(instanceMatrix);
    transformed += vec3(dot(imT[0], w) / dot(imT[0], imT[0]), dot(imT[1], w) / dot(imT[1], imT[1]), dot(imT[2], w) / dot(imT[2], imT[2]));
  }
#endif
  float gust = 0.65 + 0.35 * sin(uTime * 0.9 + ph * 0.7);
  float s = sin(uTime * 1.35 + ph) * 0.55 + sin(uTime * 2.3 + ph * 1.9) * 0.2;
  float bend = transformed.y * transformed.y;
  // World-space sway of ~0.25 m at the top of a 12 m tree in a moderate breeze.
  vec2 off = uWind * (0.55 + 0.45 * s) * gust * bend * (0.02 * sy) / max(sx, 0.5);
  transformed.xz += off;
}
`;

/** World-space normal for the fills (main pass only). */
const TREE_VERT_NRM = /* glsl */ `
#ifdef FAR_TREES
{
  // Impostor: a rounded normal across the card (toward the camera in the middle, outward at the edges).
  vec3 camR = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 camU = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  vec3 camF = vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]);
  vec3 nw = normalize(camR * sign(aCard.x) * 0.55 + camU * sign(aCard.y) * 0.45 + camF * 0.75 + vec3(0.0, 0.35, 0.0));
  mat3 imI = mat3(instanceMatrix);
  objectNormal = vec3(dot(imI[0], nw), dot(imI[1], nw), dot(imI[2], nw));
}
#endif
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
${TEX_NOISE_SWAP_GLSL}
// Value noise in space from the same table: two layers of it, each far from the next one's place in the table.
float tNoise3(vec3 p) {
  float i = floor(p.z), f = p.z - i;
  vec2 o = vec2(37.0, 113.0);
  return mix(gNoise(p.xy + i * o), gNoise(p.xy + (i + 1.0) * o), f * f * (3.0 - 2.0 * f));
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
    // Nothing more to work out for the empty part of a card: more than half of what the cards cover.
    if (a < 0.02) { discard; return; }
    diffuseColor.a = a;
    // Leaf brightness from the atlas: darker leaves behind, lighter in front, midribs.
    diffuseColor.rgb *= 0.5 + 0.62 * lt.r;
    // Twigs drawn on the card (blue 0) are wood, not leaf.
    diffuseColor.rgb = mix(vec3(0.15, 0.105, 0.075), diffuseColor.rgb, clamp(lt.b / max(lt.a, 0.02), 0.0, 1.0));
  }
  else if (leaf > 0.0 && distT < 130.0) {
    // The inner shell, where it shows between the sprays: clusters of leaves with holes, ragged round the outline.
    float cl = tNoise3(vWPosT * 2.4) * 0.65 + tNoise3(vWPosT * 6.1) * 0.35;
    float edge = abs(dot(normalize(vNrmW), normalize(cameraPosition - vWPosT)));
    if (cl > 0.46 + 0.24 * smoothstep(0.1, 0.75, edge)) { discard; return; }
    diffuseColor.rgb *= 0.5 + 1.1 * cl;
  }
  // Broad, gentle variation across a crown (no fine noise: it read as rock).
  if (leaf > 0.0) diffuseColor.rgb *= 1.0 + leaf * (wNoise(vWPosT.xz * 0.16 + vWPosT.y * 0.05) - 0.5) * 0.16;
  // The vertex colour carries the trunk's occlusion and the per-tree tint (base bark luminance ~0.45).
  float lum = dot(vColor.rgb, vec3(0.3, 0.55, 0.15)) / 0.45;
  if (peel > 0.0) {
    // Blue gum bark, as photos from inside the grove show it: long upright strips of tan, grey-brown and cream, furrowed, with a
    // rough dark stocking at the foot that ends at another height all round the trunk.
    vec3 bp = vec3(vLocalT.x * 4.2, vLocalT.y * 0.13, vLocalT.z * 4.2);
    float pa = tNoise3(bp), pb = tNoise3(bp * 2.3 + 5.0);
    vec3 barkCol = mix(vec3(0.21, 0.18, 0.145), vec3(0.40, 0.255, 0.16), smoothstep(0.36, 0.6, pa * 0.65 + pb * 0.35));
    barkCol = mix(barkCol, vec3(0.50, 0.42, 0.32), smoothstep(0.54, 0.7, pb) * 0.85);
    barkCol = mix(barkCol, vec3(0.15, 0.125, 0.1), (1.0 - smoothstep(0.6, 1.6, vHgtT / (1.2 + 5.0 * pa))) * 0.8);
    // Furrows and the ribbons that hang loose.
    float seam = 1.0 - smoothstep(0.0, 0.1, abs(tNoise3(vec3(vLocalT.x * 9.0, vLocalT.y * 0.3, vLocalT.z * 9.0)) - 0.5));
    barkCol *= 1.0 - 0.5 * seam * (1.0 - smoothstep(15.0, 55.0, distT));
    diffuseColor.rgb = barkCol * clamp(lum, 0.5, 1.2);
  }
  if (mottle > 0.0) {
    // London plane bark: tan-grey, flaking off in patches to cream and olive, wrinkled across the trunk like a sleeve;
    // the vertex colour makes limbs browner and the pruned heads dark.
    vec3 bp = vLocalT * vec3(3.2, 1.7, 3.2);
    float m = tNoise3(bp) * 0.65 + tNoise3(bp * 2.3 + 3.0) * 0.35;
    float m2 = tNoise3(vLocalT * vec3(5.0, 17.0, 5.0) + 9.0);
    float aaB = clamp(distT * 0.004, 0.012, 0.08);
    float nearB = 1.0 - smoothstep(15.0, 50.0, distT);
    vec3 pc = mix(vec3(0.25, 0.205, 0.145), vec3(0.40, 0.335, 0.235), smoothstep(0.48 - aaB, 0.48 + aaB, m));
    pc = mix(pc, vec3(0.22, 0.215, 0.135), smoothstep(0.62 - aaB, 0.62 + aaB, 1.0 - m) * 0.7);
    pc *= 1.0 - 0.3 * smoothstep(0.5, 0.72, m2) * nearB;
    pc *= 1.0 - 0.25 * (1.0 - smoothstep(0.1, 0.8, vHgtT));
    diffuseColor.rgb = pc * vColor.rgb / 0.4;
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
  // Day: a little skylight scattered through the foliage, so undersides stay green rather than black (and the trunks
  // under a wide crown brown).
  totalEmissiveRadiance += diffuseColor.rgb * vec3(0.55, 0.65, 0.75) * mix(0.11, 0.13 + 0.09 * card, leaf) * (1.0 - uNightT);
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

/** The far trees' uniforms: how each model looks as two cards. */
function farUniforms() {
  const looks = MODEL_IDS.map(farLook);
  return {
    uFarBox: { value: looks.map((l) => new THREE.Vector4(l.cy, l.hx, l.hy, l.cell)) },
    uFarR: { value: looks.map((l) => new THREE.Vector2(l.top, l.trunkR)) },
    uFarCrown: { value: looks.map((l) => l.crown) },
    uFarTrunk: { value: looks.map((l) => l.trunk) },
  };
}

function treeMaterial(shared: SharedUniforms, far: boolean): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0 });
  mat.name = far ? 'trees far' : 'trees';
  if (far) mat.defines = { ...mat.defines, FAR_TREES: 1 };
  const cards = far ? farUniforms() : {};
  // Leaf cards write their coverage as alpha: with MSAA that gives soft leaf edges at no sorting cost.
  mat.alphaToCoverage = true;
  const tex = leafTexture();
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, cards);
    s.uniforms.uTime = shared.env.uTime;
    s.uniforms.uWind = shared.env.uWind;
    s.uniforms.uSunDirT = shared.env.uSunDir;
    s.uniforms.uSunColorT = shared.env.uSunColor;
    s.uniforms.uNightT = shared.env.uNight;
    s.uniforms.uLampMapT = shared.uLampMap;
    s.uniforms.uLampRectT = shared.uLampRect;
    s.uniforms.uLeafTexT = { value: tex };
    s.uniforms.uNoiseLat = { value: noiseLatticeTexture() };
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\n#define CARD_FLIP 1.0\n${TREE_VERT_PARS}`)
      .replace('#include <color_vertex>', TREE_VERT_COLOR)
      .replace('#include <defaultnormal_vertex>', TREE_VERT_NRM)
      .replace('#include <begin_vertex>', TREE_VERT)
      .replace('#include <project_vertex>', TREE_VERT_END);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${TREE_FRAG_PARS}\n${CARD_ALPHA_GLSL}`)
      .replace('#include <shadowmap_pars_fragment>', `#include <shadowmap_pars_fragment>\n${LEAF_SHADOW_GLSL}`)
      .replace('#include <color_fragment>', TREE_FRAG_COLOR)
      .replace('#include <emissivemap_fragment>', TREE_FRAG_EMIT)
      .replace('#include <lights_fragment_maps>', ROUGH_IBL_FRAGMENT);
    injectNearFade(s);
  };
  mat.customProgramCacheKey = () => (far ? 'trees-v14-far' : 'trees-v14');
  return mat;
}

/**
 * Shadow pass: a tree whose crown lies wholly outside the shadow camera's box (in light space) can't throw a shadow
 * into it, so all its vertices go outside the clip volume and nothing of it is rasterised. The near level draws
 * trees up to ~130 m away (and some behind) while the near shadow box is 135 m across, so on wooded hills most of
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
{
  vec3 wp = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
  vFleck = (wp.xz - uSunDirT.xz * (wp.y / max(uSunDirT.y, 0.12))) * 0.9;
}
if (treeOut) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
`;

/**
 * Depth material for shadows: same sway so shadows move with the crowns; leaf cards cut out by their alpha. Sunflecks: small
 * gaps, the same for all foliage along a sunbeam, so light reaches the ground under a closed canopy too.
 */
function treeDepthMaterial(shared: SharedUniforms): THREE.MeshDepthMaterial {
  const mat = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  const tex = leafTexture();
  mat.onBeforeCompile = (s) => {
    s.uniforms.uTime = shared.env.uTime;
    s.uniforms.uWind = shared.env.uWind;
    s.uniforms.uLeafTexT = { value: tex };
    s.uniforms.uNoiseLat = { value: noiseLatticeTexture() };
    s.uniforms.uSunDirT = shared.env.uSunDir;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\n#define CARD_FLIP -1.0\nuniform vec3 uSunDirT;\nvarying vec2 vFleck;\n${TREE_VERT_PARS}`)
      .replace('#include <begin_vertex>', TREE_DEPTH_TEST + TREE_VERT.replace('#include <begin_vertex>\n{', '#include <begin_vertex>\nif (!treeOut) {'))
      .replace('#include <project_vertex>', TREE_DEPTH_CULL);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform sampler2D uLeafTexT;\nvarying float vLeaf;\nvarying vec2 vUvT;\nvarying vec2 vFleck;\n${NOISE_GLSL}\n${TEX_NOISE_SWAP_GLSL}\n${CARD_ALPHA_GLSL}`)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\nif (vLeaf > 1.5 && cardAlpha(texture2D(uLeafTexT, vUvT), vUvT) < 0.5) discard;\nif (vLeaf > 0.5 && wNoise(vFleck) * 0.7 + wNoise(vFleck * 2.7 + 9.0) * 0.3 > 0.62) discard;`);
  };
  mat.customProgramCacheKey = () => 'trees-depth-v8';
  return mat;
}


interface ModelSet {
  /** First tree of the model in the sorted order (its trees are start … start + count - 1). */
  start: number;
  /** 0 close, 1 near. */
  levels: [THREE.InstancedMesh, THREE.InstancedMesh];
  /** Wanted trees this update per level: distance step (12 bits), then place within the model (20 bits). */
  cand: [Uint32Array, Uint32Array];
  candN: [number, number];
  /** Instance matrices and tints (views into the arrays over all trees). */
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
 * shadows can fall into view. The shadow box reaches ~110 m ahead of the player on high.
 */
const SHADOW_REACH = 130;

export function createTrees(data: TreeData, shared: SharedUniforms, tier: WorldTier): TreesView {
  const group = new THREE.Group();
  group.name = 'trees';
  const material = treeMaterial(shared, false);
  const farMaterial = treeMaterial(shared, true);
  const depth = treeDepthMaterial(shared);
  const n = data.count;
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3();
  const c = new THREE.Color();
  const yAxis = new THREE.Vector3(0, 1, 0);

  // Trees sorted by model: `rank` is a tree's place in that order.
  const nm = MODEL_IDS.length;
  const model = new Uint8Array(n), rank = new Uint32Array(n);
  const start = new Uint32Array(nm + 1);
  for (let i = 0; i < n; i++) { model[i] = modelOf(data.species[i], data.height[i]); start[model[i] + 1]++; }
  for (let k = 0; k < nm; k++) start[k + 1] += start[k];
  const next = start.slice(0, nm);
  const mats = new Float32Array(n * 16), tints = new Float32Array(n * 3), models = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const k = rank[i] = next[model[i]]++;
    const h = Math.max(2, data.height[i]);
    // (A pollard keeps its shape: the lidar sees little of its bare limbs, or takes two crowns for one.)
    const r = model[i] === MODEL.plane ? pollardRadius(h, data.radius[i]) : Math.max(0.8, data.radius[i], h / 11);
    const hx = hash1(i * 7919 + 13), hz = hash1(i * 104729 + 7);
    q.setFromAxisAngle(yAxis, hx * Math.PI * 2);
    // Sink the base a little so trunks never float on slopes.
    m4.compose(p.set(data.x[i], data.y[i] - 0.3, data.z[i]), q, s.set(r, h + 0.3, r));
    m4.toArray(mats, k * 16);
    instanceTint(data.species[i], model[i], hx, hz, c);
    tints[k * 3] = c.r; tints[k * 3 + 1] = c.g; tints[k * 3 + 2] = c.b;
    models[k] = model[i];
  }

  const geos: THREE.BufferGeometry[] = [];
  const level = (geo: THREE.BufferGeometry, mat: THREE.Material, size: number, name: string, casts: boolean): THREE.InstancedMesh => {
    geos.push(geo);
    const im = new THREE.InstancedMesh(geo, mat, size);
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(size * 3), 3);
    im.instanceColor.setUsage(THREE.DynamicDrawUsage);
    im.count = 0;
    im.visible = false;
    im.frustumCulled = false;
    im.receiveShadow = true;
    im.castShadow = casts && tier.treeShadows;
    if (casts) im.customDepthMaterial = depth;
    im.name = name;
    group.add(im);
    return im;
  };
  const sets: (ModelSet | null)[] = MODEL_IDS.map((id) => {
    const a = start[id], b = start[id + 1], ln = b - a;
    if (!ln) return null;
    // Indexed: a card's six corners shade as four vertices, shared trunk rings once (same triangles).
    const raw = treeModels(id);
    return {
      start: a,
      levels: [level(indexGeometry(raw.close), material, ln, `trees ${id} close`, true), level(indexGeometry(raw.near), material, ln, `trees ${id} near`, true)],
      cand: [new Uint32Array(ln), new Uint32Array(ln)], candN: [0, 0],
      mats: mats.subarray(a * 16, b * 16), tints: tints.subarray(a * 3, b * 3),
    };
  });
  // Every far tree, whatever its model, in one draw.
  const farGeo = farGeometry();
  const aModel = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, n)), 1);
  aModel.setUsage(THREE.DynamicDrawUsage);
  farGeo.setAttribute('aModel', aModel);
  const far = level(farGeo, farMaterial, Math.max(1, n), 'trees far', false);
  const farSlots = new SlotList(Math.max(1, n));
  const farWant = new Uint32Array(n), farCand = new Uint32Array(n);
  let farN = 0;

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
    for (const set of sets) if (set) set.candN[0] = set.candN[1] = 0;
    farN = 0;

    const end = t.treeFar;
    const cx0 = Math.max(0, Math.floor((camPos.x - end - gx0) / CELL)), cx1 = Math.min(gnx - 1, Math.floor((camPos.x + end - gx0) / CELL));
    const cz0 = Math.max(0, Math.floor((camPos.z - end - gz0) / CELL)), cz1 = Math.min(gnz - 1, Math.floor((camPos.z + end - gz0) / CELL));
    const cellR = CELL * 0.7072;
    for (let cz = cz0; cz <= cz1; cz++) {
      for (let cx = cx0; cx <= cx1; cx++) {
        const k = cx + cz * gnx;
        const a = cellStart[k], b = cellStart[k + 1];
        if (a === b) continue;
        const minX = gx0 + cx * CELL, minZ = gz0 + cz * CELL;
        const dh = distToRect(camPos.x, camPos.z, minX, minZ, minX + CELL, minZ + CELL);
        if (dh > end) continue;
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
          if (lvl === 2) {
            farWant[rank[i]] = stamp;
            farCand[farN++] = rank[i];
            continue;
          }
          const set = sets[model[i]]!;
          set.cand[lvl][set.candN[lvl]++] = (Math.min(4095, Math.sqrt(h2) * 8) << 20 | (rank[i] - set.start)) >>> 0;
        }
      }
    }

    /** Writes a level's trees, nearest first. */
    const draw = (set: ModelSet, l: 0 | 1) => {
      const im = set.levels[l], count = set.candN[l], order = set.cand[l].subarray(0, count).sort();
      const M = im.instanceMatrix.array, C = im.instanceColor!.array;
      for (let k = 0; k < count; k++) {
        const loc = order[k] & 0xfffff;
        for (let j = 0; j < 16; j++) M[k * 16 + j] = set.mats[loc * 16 + j];
        for (let j = 0; j < 3; j++) C[k * 3 + j] = set.tints[loc * 3 + j];
      }
      for (const [a, stride] of [[im.instanceMatrix, 16], [im.instanceColor!, 3]] as const) {
        a.clearUpdateRanges();
        a.addUpdateRange(0, count * stride);
        a.needsUpdate = count > 0;
      }
      im.count = count;
      im.visible = count > 0;
      return count;
    };
    closeCount = 0; nearCount = 0;
    for (const set of sets) {
      if (!set) continue;
      closeCount += draw(set, 0);
      nearCount += draw(set, 1);
    }
    farSlots.sync(stamp, farWant, farCand, farN);
    uploadSlots(farSlots, mats, 16, far.instanceMatrix);
    uploadSlots(farSlots, tints, 3, far.instanceColor!);
    uploadSlots(farSlots, models, 1, aModel);
    farCount = far.count = farSlots.count;
    far.visible = farCount > 0;
  }

  return {
    group,
    update,
    stats: () => ({ close: closeCount, near: nearCount, far: farCount }),
    setShadows(on: boolean) {
      shadows = on;
      for (const set of sets) if (set) for (const l of set.levels) l.castShadow = on;
    },
    dispose() {
      for (const set of sets) if (set) for (const l of set.levels) l.dispose();
      far.dispose();
      geos.forEach((g) => g.dispose());
      material.dispose();
      farMaterial.dispose();
      depth.dispose();
    },
  };
}
