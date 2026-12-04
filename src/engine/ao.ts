/**
 * Screen-space ambient occlusion for the high tier: contact darkening where things meet (wall bases, under
 * eaves and colonnades, window reveals, under cars and benches). Works from the scene's depth alone at half
 * resolution: positions and normals are rebuilt from depth, ten spiral samples within ~1.5 m (alchemy / SAO
 * style), then a plane-aware 4x4 blur. The final pass upsamples it depth-aware and multiplies it in before tone
 * mapping.
 *
 * Depth alone can't tell a thin thing (a person, a lamp post, a table edge) from a solid block, so a sample well
 * in front of the shaded point counts less the further in front it is (a thickness guess): a person standing a
 * metre from a wall no longer throws a dark halo onto it, while true contact (a wall meeting the paving, a column
 * meeting its base) still darkens.
 */
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

/** World radius of the occlusion search, metres. */
export const AO_RADIUS = 1.5;
/** Samples per pixel. */
export const AO_SAMPLES = 10;
/** A sample this far in front of the shaded point (metres, toward the camera) starts to count less ... */
export const AO_THICK_NEAR = 0.2;
/** ... and this far in front it no longer occludes at all. */
export const AO_THICK_FAR = 0.75;

/**
 * Pixel radius of the search for a point at view depth `z` (positive metres), for a target `h` pixels tall and
 * projection element p11 (= 1 / tan(fov / 2)): the world radius projected, clamped so very close surfaces don't
 * sample the whole screen and far ones keep a couple of pixels.
 */
export function aoPixelRadius(z: number, p11: number, h: number, maxPx = 40): number {
  const px = (AO_RADIUS * p11 * 0.5 * h) / Math.max(z, 1e-3);
  return Math.min(maxPx, Math.max(1.5, px));
}

/**
 * World radius (metres) those pixels cover: AO_RADIUS far off, less within about 15 m where the pixels are capped. The
 * falloff and the strength go by this one: with the full radius in its place the band along a wall's foot got darker
 * the nearer one stood (five times too dark from 3 m) and ended in a hard edge at the last pixel searched.
 * At `night` (1) it is the full radius all the same: the nights were balanced with that, and are to stay as dark as they are.
 */
export function aoReach(z: number, p11: number, h: number, night = 0): number {
  const r = Math.min(AO_RADIUS, (aoPixelRadius(z, p11, h) * z) / (p11 * 0.5 * h));
  return r + (AO_RADIUS - r) * night;
}

/**
 * Weight of a sample `dz` metres in front of a point `z` metres from the camera (mirrors the shader): 1 for near
 * contact, 0 beyond the allowance, which is AO_THICK_FAR close up and grows with distance.
 */
export function aoThicknessWeight(dz: number, z = 0): number {
  const far = AO_THICK_FAR + 0.035 * z;
  const t = Math.min(1, Math.max(0, (dz - AO_THICK_NEAR) / (far - AO_THICK_NEAR)));
  return 1 - t * t * (3 - 2 * t);
}

const VERT = /* glsl */ `
in vec3 position;
in vec2 uv;
out vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

const COMMON = /* glsl */ `
precision highp float;
uniform sampler2D tDepth;
uniform vec2 uProj;      // projection [0][0], [1][1]
uniform vec2 uNearFar;
uniform vec2 uTexel;     // 1 / depth texture size
// Depth is read with nearest filtering: snap every lookup to a texel centre so the rebuilt x, y match the depth
// actually read (otherwise surfaces seen edge-on get a sawtooth that shows as stripes).
vec2 snapUv(vec2 uv) { return (floor(uv / uTexel) + 0.5) * uTexel; }
float viewZ(vec2 uv) {
  float d = texture(tDepth, uv).x;
  float n = uNearFar.x, f = uNearFar.y;
  return (n * f) / ((f - n) * d - f); // negative, metres
}
vec3 viewPos(vec2 uv, float z) { return vec3((uv * 2.0 - 1.0) / uProj * -z, z); }
`;

const AO_FRAG = /* glsl */ `
${COMMON}
uniform float uHalfH;    // AO target height in pixels
uniform float uIntensity;
uniform float uNight;
in vec2 vUv;
out vec4 outColor;
const int N = ${AO_SAMPLES};
const float R = ${AO_RADIUS.toFixed(2)};
void main() {
  vec2 uv0 = snapUv(vUv);
  float d0 = texture(tDepth, uv0).x;
  if (d0 >= 0.99999) { outColor = vec4(1.0, 1e5, 0.0, 1.0); return; }
  float z = viewZ(uv0);
  // Past the fade-out the result is 1 anyway: skip the samples (most of a long view or an aerial).
  if (-z >= 220.0) { outColor = vec4(1.0, -z, 0.0, 1.0); return; }
  vec3 P = viewPos(uv0, z);
  // Normal from the neighbour on the nearer side in each direction (no smearing across silhouettes).
  vec2 dx = vec2(uTexel.x, 0.0), dy = vec2(0.0, uTexel.y);
  vec3 pr = viewPos(uv0 + dx, viewZ(uv0 + dx)), pl = viewPos(uv0 - dx, viewZ(uv0 - dx));
  vec3 pu = viewPos(uv0 + dy, viewZ(uv0 + dy)), pd = viewPos(uv0 - dy, viewZ(uv0 - dy));
  vec3 ddx = abs(pr.z - P.z) < abs(P.z - pl.z) ? pr - P : P - pl;
  vec3 ddy = abs(pu.z - P.z) < abs(P.z - pd.z) ? pu - P : P - pd;
  vec3 n = normalize(cross(ddx, ddy));
  if (dot(n, P) > 0.0) n = -n;

  float rPx = clamp(R * uProj.y * 0.5 * uHalfH / -z, 1.5, 40.0);
  float reach = mix(min(R, rPx * -z / (uProj.y * 0.5 * uHalfH)), R, uNight); // what those pixels cover (aoReach)
  // Interleaved 4x4 rotation, removed again by the 4x4 blur.
  vec2 cell = mod(floor(gl_FragCoord.xy), 4.0);
  float jit = (cell.x * 4.0 + cell.y) * 0.0625 + 0.03;
  float occ = 0.0;
  vec2 halfTexel = 2.0 * uTexel;
  // Bias grows with distance (depth precision, faceted far geometry) so flat surfaces never self-shadow.
  float bias = 0.02 + 0.0015 * -z;
  // Far away a person is a few pixels and halos don't read, while colonnades and deep reveals should: the thickness
  // allowance grows with distance.
  float thickFar = ${AO_THICK_FAR.toFixed(2)} + 0.035 * -z;
  // Spiral: sample i turns by 7 full turns / N from the last (angle (i + jit) / N x 7 turns + jit turns), so the
  // direction is stepped by a fixed rotation instead of a cos and sin per sample.
  const float STEP = 7.0 * 6.2831853 / float(N);
  vec2 dir = vec2(cos(jit * (STEP + 6.2831853)), sin(jit * (STEP + 6.2831853)));
  const vec2 ROT = vec2(cos(STEP), sin(STEP));
  for (int i = 0; i < N; i++) {
    float a = (float(i) + jit) / float(N);
    vec2 suv = snapUv(uv0 + dir * (rPx * (0.15 + 0.85 * a)) * halfTexel);
    dir = vec2(dir.x * ROT.x - dir.y * ROT.y, dir.x * ROT.y + dir.y * ROT.x);
    vec3 Q = viewPos(suv, viewZ(suv));
    vec3 v = Q - P;
    float vv = dot(v, v);
    float vn = dot(v, n);
    float fall = max(0.0, 1.0 - vv / (reach * reach));
    // Thickness guess: occluders far in front of the point are probably thin (people, posts, table edges).
    float thick = 1.0 - smoothstep(${AO_THICK_NEAR.toFixed(2)}, thickFar, Q.z - P.z);
    occ += fall * thick * max(0.0, vn - bias) / (vv + 0.03);
  }
  float ao = max(0.0, 1.0 - uIntensity * reach * occ / float(N));
  // Fade out with distance: far away the fog and the haze carry the picture.
  ao = mix(ao, 1.0, smoothstep(90.0, 220.0, -z));
  outColor = vec4(ao, -z, 0.0, 1.0);
}
`;

/**
 * 4x4 blur over exact texels (the 4x4 rotation pattern averages out), weighted by how far each texel's depth is
 * from the plane through the centre (slope from its nearer neighbours), so slanted ground blurs as fully as a
 * wall facing the camera and nothing bleeds across a silhouette.
 */
const BLUR_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D tAO;
in vec2 vUv;
out vec4 outColor;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  ivec2 sz = textureSize(tAO, 0) - 1;
  vec2 c = texelFetch(tAO, p, 0).xy;
  // Sky and everything past the fade-out (occlusion 1 there and, within the plane tolerance, round it).
  if (c.y >= 220.0) { outColor = vec4(1.0, c.y, 0.0, 1.0); return; }
  float zl = texelFetch(tAO, clamp(p - ivec2(1, 0), ivec2(0), sz), 0).y, zr = texelFetch(tAO, clamp(p + ivec2(1, 0), ivec2(0), sz), 0).y;
  float zd = texelFetch(tAO, clamp(p - ivec2(0, 1), ivec2(0), sz), 0).y, zu = texelFetch(tAO, clamp(p + ivec2(0, 1), ivec2(0), sz), 0).y;
  float gx = abs(zr - c.y) < abs(c.y - zl) ? zr - c.y : c.y - zl;
  float gy = abs(zu - c.y) < abs(c.y - zd) ? zu - c.y : c.y - zd;
  float tol = 0.015 * c.y + 0.03;
  float sum = 0.0, wsum = 0.0;
  for (int j = -2; j < 2; j++) {
    for (int i = -2; i < 2; i++) {
      vec2 s = texelFetch(tAO, clamp(p + ivec2(i, j), ivec2(0), sz), 0).xy;
      float e = abs(s.y - (c.y + float(i) * gx + float(j) * gy)) / tol;
      float w = max(0.0, 1.0 - e * e);
      sum += s.x * w; wsum += w;
    }
  }
  outColor = vec4(sum / max(wsum, 1e-4), c.y, 0.0, 1.0);
}
`;

export interface AOPass {
  /** The blurred occlusion (R: 1 open .. 0 occluded). */
  readonly texture: THREE.Texture;
  render(renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera): void;
  /** 0 by day .. 1 at night. */
  setNight(n: number): void;
  setSize(w: number, h: number): void;
  dispose(): void;
}

export function createAOPass(depth: THREE.DepthTexture, w: number, h: number): AOPass {
  const opts = { type: THREE.HalfFloatType, format: THREE.RGFormat, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
  const hw = () => Math.max(1, Math.round(w / 2)), hh = () => Math.max(1, Math.round(h / 2));
  const raw = new THREE.WebGLRenderTarget(hw(), hh(), opts);
  const blurred = new THREE.WebGLRenderTarget(hw(), hh(), opts);
  raw.texture.name = 'ao.raw';
  blurred.texture.name = 'ao';
  const aoMat = new THREE.RawShaderMaterial({
    name: 'SSAO',
    glslVersion: THREE.GLSL3,
    vertexShader: VERT,
    fragmentShader: AO_FRAG,
    uniforms: {
      tDepth: { value: depth },
      uProj: { value: new THREE.Vector2(1, 1) },
      uNearFar: { value: new THREE.Vector2(0.25, 40000) },
      uTexel: { value: new THREE.Vector2(1 / w, 1 / h) },
      uHalfH: { value: hh() },
      uIntensity: { value: 1.9 },
      uNight: { value: 0 },
    },
    depthTest: false,
    depthWrite: false,
  });
  const blurMat = new THREE.RawShaderMaterial({
    name: 'SSAO blur',
    glslVersion: THREE.GLSL3,
    vertexShader: VERT,
    fragmentShader: BLUR_FRAG,
    uniforms: { tAO: { value: raw.texture } },
    depthTest: false,
    depthWrite: false,
  });
  const aoQuad = new FullScreenQuad(aoMat);
  const blurQuad = new FullScreenQuad(blurMat);
  const oldClear = new THREE.Color();

  return {
    texture: blurred.texture,
    render(renderer, camera) {
      const u = aoMat.uniforms;
      const e = camera.projectionMatrix.elements;
      u.uProj.value.set(e[0], e[5]);
      u.uNearFar.value.set(camera.near, camera.far);
      renderer.getClearColor(oldClear);
      const oldAlpha = renderer.getClearAlpha();
      renderer.setRenderTarget(raw);
      aoQuad.render(renderer);
      renderer.setRenderTarget(blurred);
      blurQuad.render(renderer);
      renderer.setClearColor(oldClear, oldAlpha);
    },
    setNight(n) { aoMat.uniforms.uNight.value = n; },
    setSize(nw, nh) {
      w = nw; h = nh;
      raw.setSize(hw(), hh());
      blurred.setSize(hw(), hh());
      aoMat.uniforms.uTexel.value.set(1 / w, 1 / h);
      aoMat.uniforms.uHalfH.value = hh();
    },
    dispose() {
      raw.dispose(); blurred.dispose(); aoMat.dispose(); blurMat.dispose(); aoQuad.dispose(); blurQuad.dispose();
    },
  };
}
