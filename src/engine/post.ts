/**
 * Post chain (medium/high): scene → bloom (HDR, only bright things: sun, lamps, lit windows) → one final
 * pass: bloom added, tone map + sRGB, light colour grade, vignette and dither in display space. Nothing here
 * animates in brightness, so it can't flash.
 *
 * Kept lean for the GPU: the scene renders once into a multisampled HDR target (resolved once, colour only:
 * its depth is never stored or resolved), bloom works from that at half resolution or less, and the bloom is
 * added inside the final pass instead of being blended back over the full-resolution multisampled target.
 */
import * as THREE from 'three';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import type { TierSettings } from './quality';
import { createAOPass, type AOPass } from './ao';
import { currentGrade } from './env';
import { DOF_GLSL, dofSetup, dofTexel, dofUniform } from './dof';

/**
 * One final full-screen pass: bloom, ACES tone mapping + sRGB (what OutputPass does), then a light grade
 * (saturation, gentle S-curve, split toning), vignette and dither.
 */
const FinalShader = {
  name: 'FinalShader',
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    tBloom: { value: null as THREE.Texture | null },
    tAO: { value: null as THREE.Texture | null },
    tDepth: { value: null as THREE.Texture | null },
    uAOSize: { value: new THREE.Vector2(1, 1) },
    uNearFar: { value: new THREE.Vector2(0.25, 40000) },
    uAOStrength: { value: 0 },
    toneMappingExposure: { value: 1 },
    uVignette: { value: 0.22 },
    uSaturation: { value: 1.06 },
    uContrast: { value: 0.12 },
    uShadowTint: { value: new THREE.Vector3(1.025, 1.0, 0.965) },
    uHighTint: { value: new THREE.Vector3(1.01, 1.0, 0.99) },
    uAspect: { value: 1 },
    uTime: { value: 0 },
  },
  vertexShader: /* glsl */ `
precision highp float;
uniform mat4 modelViewMatrix;
uniform mat4 projectionMatrix;
attribute vec3 position;
attribute vec2 uv;
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`,
  fragmentShader: /* glsl */ `
precision highp float;
uniform sampler2D tDiffuse;
uniform sampler2D tBloom;
uniform sampler2D tAO;
uniform sampler2D tDepth;
uniform vec2 uAOSize, uNearFar;
uniform float uAOStrength;
uniform float uVignette, uSaturation, uContrast, uAspect, uTime;
uniform vec3 uShadowTint, uHighTint;
#include <tonemapping_pars_fragment>
#include <colorspace_pars_fragment>
varying vec2 vUv;
float hash12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
/**
 * The half-resolution occlusion brought up to full size depth-aware: of the four nearest occlusion texels, those
 * whose depth matches this pixel's count (bilinear weights otherwise), so dark contact never bleeds a fringe
 * across a silhouette (a person's outline against the wall behind them).
 */
float upsampleAO() {
  vec2 hp = vUv * uAOSize - 0.5;
  vec2 b = floor(hp), f = hp - b;
  // Open ground, sky and everything past the fade: the four texels' plain average (one filtered fetch at the
  // middle of the 2x2 block) is already ~1, and so would the depth-aware blend be.
  if (texture2D(tAO, (b + 1.0) / uAOSize).r > 0.999) return 1.0;
  float d = texture2D(tDepth, vUv).x;
  float z = uNearFar.x * uNearFar.y / (uNearFar.y - d * (uNearFar.y - uNearFar.x));
  float sum = 0.0, wsum = 0.0;
  for (int j = 0; j < 2; j++) {
    for (int i = 0; i < 2; i++) {
      vec2 o = vec2(float(i), float(j));
      vec2 s = texture2D(tAO, (b + o + 0.5) / uAOSize).rg;
      vec2 bw = mix(1.0 - f, f, o);
      float w = bw.x * bw.y * (0.002 + 1.0 / (1.0 + abs(s.g - z) / (0.02 * z + 0.02) * 8.0));
      sum += s.r * w; wsum += w;
    }
  }
  return sum / max(wsum, 1e-5);
}
${DOF_GLSL}
void main() {
  vec3 scene = texture2D(tDiffuse, vUv).rgb, glow = texture2D(tBloom, vUv).rgb;
  // A NaN from any material must stay one dark pixel, never a block (GLSL ES 1.0 has no isnan: NaN != NaN).
  if (any(notEqual(scene, scene)) || any(greaterThan(abs(scene), vec3(1e30)))) scene = vec3(0.0);
#ifdef DOF
  scene = dofGather(scene); // photo-mode depth of field (src/engine/dof.ts)
#endif
  if (any(notEqual(glow, glow)) || any(greaterThan(abs(glow), vec3(1e30)))) glow = vec3(0.0);
  // Ambient occlusion (high tier; white otherwise). Strongest in shade, about half as strong on brightly lit
  // surfaces, where the sun rather than the sky does the lighting.
  float ao = uAOStrength != 0.0 ? upsampleAO() : 1.0;
  if (uAOStrength > 1.5) { gl_FragColor = vec4(vec3(ao), 1.0); return; } // dev view of the occlusion alone
  float lumS = dot(scene, vec3(0.2126, 0.7152, 0.0722));
  // Lawns and foliage keep only a little of it: thin grass blades and leaf cards would otherwise turn into dark
  // speckle (their own shaders already shade them).
  float green = smoothstep(0.015, 0.08, (scene.g - max(scene.r, scene.b)) / max(lumS, 0.05) * 0.25);
  scene *= mix(1.0, ao, max(uAOStrength, 0.0) * mix(1.0, 0.55, smoothstep(0.25, 1.2, lumS)) * (1.0 - 0.8 * green));
  vec3 src = scene + glow;
  vec3 c = ACESFilmicToneMapping(src);
  c = sRGBTransferOETF(vec4(c, 1.0)).rgb;
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  // Darks lose some saturation (shade reads warm grey, not blue); mid-tones and lights keep the full amount.
  c = mix(vec3(l), c, uSaturation * mix(0.8, 1.0, smoothstep(0.06, 0.45, l)));
  c = mix(c, c * c * (3.0 - 2.0 * c), uContrast);
  c *= mix(uShadowTint, uHighTint, smoothstep(0.1, 0.8, l));
  vec2 q = (vUv - 0.5) * vec2(uAspect, 1.0);
  float v = smoothstep(1.05, 0.35, length(q) / max(uAspect, 1.0) * 1.35);
  c *= mix(1.0, v, uVignette);
  c += (hash12(gl_FragCoord.xy + fract(uTime) * 97.0) - 0.5) / 255.0;
  gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}
`,
};


/**
 * The bloom blurs its bright pass over many pixels, so a single NaN pixel from any material would spread into a
 * hard-edged black block. Zero non-finite texels before they enter the blur, and cap very bright ones.
 */
export const BLOOM_SCRUB_FROM = 'vec4 texel = texture2D( tDiffuse, vUv );';
export const BLOOM_SCRUB_TO = 'vec4 texel = texture2D( tDiffuse, vUv ); if ( any( notEqual( texel, texel ) ) || any( greaterThan( abs( texel ), vec4( 1e30 ) ) ) ) texel = vec4( 0.0 );'
  // Very bright sources (lamp globes, the sun disc) enter the blur at most this bright, hue kept: a modest halo
  // around them instead of a blown-out white blob.
  + ' texel.rgb *= min( 1.0, 3.5 / max( max( texel.r, max( texel.g, texel.b ) ), 1e-4 ) );';
export function scrubBloomInput(bloom: UnrealBloomPass): boolean {
  const m = bloom.materialHighPassFilter;
  if (!m.fragmentShader.includes(BLOOM_SCRUB_FROM)) return false;
  m.fragmentShader = m.fragmentShader.replace(BLOOM_SCRUB_FROM, BLOOM_SCRUB_TO);
  m.needsUpdate = true;
  return true;
}

export interface Post {
  /** What the scene is drawn into. */
  readonly target: THREE.WebGLRenderTarget;
  render(dt: number, t: number): void;
  /** CSS size and the pixel ratio to render at. */
  setSize(w: number, h: number, dpr: number): void;
  /** 0 … 1: a little stronger, tighter bloom at night so lamp heads glow. Also takes the current colour grade. */
  setNight(n: number): void;
  dispose(): void;
}

/** Bloom work in pixels for a render size and tier scale (the bright pass runs at half of this). */
export function bloomSize(w: number, h: number, dpr: number, scale: number): [number, number] {
  return [Math.max(2, Math.round(w * dpr * scale)), Math.max(2, Math.round(h * dpr * scale))];
}

/** How much of the occlusion the final pass applies (0..1). */
export const AO_STRENGTH = 0.85;

/** Scene target format: packed 32-bit float RGB (half the memory traffic of RGBA16F) where it renders. */
export const postOptions = { packedHdr: true };

export function createPost(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, tier: TierSettings, w: number, h: number, dpr: number): Post {
  const packed = postOptions.packedHdr && renderer.extensions.has('EXT_color_buffer_float');
  const target = new THREE.WebGLRenderTarget(Math.max(1, Math.round(w * dpr)), Math.max(1, Math.round(h * dpr)), {
    type: packed ? THREE.UnsignedInt101111Type : THREE.HalfFloatType,
    format: packed ? THREE.RGBFormat : THREE.RGBAFormat,
    samples: tier.msaa,
    depthBuffer: true,
    stencilBuffer: false,
    // Depth is only needed while the scene draws: don't resolve it or write the multisampled copy back.
    // With AO the depth is resolved into a texture the AO pass reads; otherwise it is never stored.
    resolveDepthBuffer: tier.ao,
    storeMultisampledDepthBuffer: false,
  });
  target.texture.name = 'post.scene';
  let ao: AOPass | null = null;
  if (tier.ao && camera instanceof THREE.PerspectiveCamera) {
    const depth = new THREE.DepthTexture(target.width, target.height, THREE.UnsignedIntType);
    depth.name = 'post.depth';
    target.depthTexture = depth;
    ao = createAOPass(depth, target.width, target.height);
  }

  let bloom: UnrealBloomPass | null = null;
  if (tier.bloomScale > 0) {
    const [bw, bh] = bloomSize(w, h, dpr, tier.bloomScale);
    bloom = new UnrealBloomPass(new THREE.Vector2(bw, bh), 0.32, 0.55, 1.15);
    scrubBloomInput(bloom);
  }
  const black = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
  black.needsUpdate = true;
  const white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  white.needsUpdate = true;

  const finalMat = new THREE.RawShaderMaterial({
    name: FinalShader.name,
    uniforms: THREE.UniformsUtils.clone(FinalShader.uniforms),
    vertexShader: FinalShader.vertexShader,
    fragmentShader: FinalShader.fragmentShader,
    depthTest: false,
    depthWrite: false,
  });
  // Photo-mode depth of field, compiled in only where the scene depth is resolved (high tier).
  if (target.depthTexture) finalMat.defines = { DOF: 1 };
  finalMat.uniforms.uDof = dofUniform;
  finalMat.uniforms.uDofTexel = dofTexel;
  dofSetup(!!target.depthTexture, dpr, target.width, target.height);
  const fu = finalMat.uniforms as unknown as typeof FinalShader.uniforms;
  fu.tDiffuse.value = target.texture;
  fu.tBloom.value = bloom ? bloom.renderTargetsHorizontal[0].texture : black;
  fu.tAO.value = ao ? ao.texture : white;
  fu.tDepth.value = target.depthTexture ?? white;
  if (ao) fu.uAOSize.value.set(Math.max(1, Math.round(target.width / 2)), Math.max(1, Math.round(target.height / 2)));
  fu.uAOStrength.value = ao ? AO_STRENGTH : 0;
  fu.uAspect.value = w / Math.max(1, h);
  // Dev builds and ?bench: the final pass uniforms, for before/after comparisons (__post.uAOStrength.value = -1 turns
  // the occlusion off, -2 also skips its pass, 2 shows it alone).
  if (import.meta.env?.DEV || (typeof location !== 'undefined' && /[?&]bench\b/.test(location.search))) (globalThis as { __post?: unknown }).__post = fu;
  const quad = new FullScreenQuad(finalMat);
  const bloomQuad = new FullScreenQuad();
  const oldClear = new THREE.Color();
  const blurX = new THREE.Vector2(1, 0), blurY = new THREE.Vector2(0, 1);

  /** UnrealBloomPass steps 1–3 (bright pass, blurred mips, composite into renderTargetsHorizontal[0]). */
  function renderBloom(b: UnrealBloomPass) {
    renderer.getClearColor(oldClear);
    const oldAlpha = renderer.getClearAlpha();
    const oldAuto = renderer.autoClear;
    renderer.autoClear = false;
    renderer.setClearColor(b.clearColor, 0);

    const hp = b.highPassUniforms as Record<string, THREE.IUniform>;
    hp.tDiffuse.value = target.texture;
    hp.luminosityThreshold.value = b.threshold;
    bloomQuad.material = b.materialHighPassFilter;
    renderer.setRenderTarget(b.renderTargetBright);
    renderer.clear();
    bloomQuad.render(renderer);

    let input: THREE.WebGLRenderTarget = b.renderTargetBright;
    for (let i = 0; i < b.nMips; i++) {
      const m = b.separableBlurMaterials[i];
      bloomQuad.material = m;
      m.uniforms.colorTexture.value = input.texture;
      m.uniforms.direction.value = blurX;
      renderer.setRenderTarget(b.renderTargetsHorizontal[i]);
      renderer.clear();
      bloomQuad.render(renderer);
      m.uniforms.colorTexture.value = b.renderTargetsHorizontal[i].texture;
      m.uniforms.direction.value = blurY;
      renderer.setRenderTarget(b.renderTargetsVertical[i]);
      renderer.clear();
      bloomQuad.render(renderer);
      input = b.renderTargetsVertical[i];
    }

    bloomQuad.material = b.compositeMaterial;
    b.compositeMaterial.uniforms.bloomStrength.value = b.strength;
    b.compositeMaterial.uniforms.bloomRadius.value = b.radius;
    b.compositeMaterial.uniforms.bloomTintColors.value = b.bloomTintColors;
    renderer.setRenderTarget(b.renderTargetsHorizontal[0]);
    renderer.clear();
    bloomQuad.render(renderer);

    renderer.setClearColor(oldClear, oldAlpha);
    renderer.autoClear = oldAuto;
  }

  return {
    target,
    render(_dt, t) {
      fu.uTime.value = t;
      if (camera instanceof THREE.PerspectiveCamera) fu.uNearFar.value.set(camera.near, camera.far);
      fu.toneMappingExposure.value = renderer.toneMappingExposure;
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      if (ao && fu.uAOStrength.value > -1.5) ao.render(renderer, camera as THREE.PerspectiveCamera); // dev: -2 skips the pass
      if (bloom) renderBloom(bloom);
      renderer.setRenderTarget(null);
      quad.render(renderer);
    },
    setSize(nw, nh, ndpr) {
      target.setSize(Math.max(1, Math.round(nw * ndpr)), Math.max(1, Math.round(nh * ndpr)));
      dofSetup(!!target.depthTexture, ndpr, target.width, target.height);
      ao?.setSize(target.width, target.height);
      if (ao) fu.uAOSize.value.set(Math.max(1, Math.round(target.width / 2)), Math.max(1, Math.round(target.height / 2)));
      if (bloom) {
        const [bw, bh] = bloomSize(nw, nh, ndpr, tier.bloomScale);
        bloom.setSize(bw, bh);
      }
      fu.uAspect.value = nw / Math.max(1, nh);
    },
    setNight(n) {
      // Night: a little more bloom so lamp heads glow, but a threshold above lit windows and floodlit stone
      // (they stay crisp) and a tighter radius (modest halos, never a white disc).
      if (bloom) {
        bloom.strength = 0.32 + 0.12 * n;
        bloom.threshold = 1.15 - 0.2 * n;
        bloom.radius = 0.55 - 0.2 * n;
      }
      // Colour script (env.ts): split toning, saturation and contrast for the time of day.
      const g = currentGrade;
      fu.uSaturation.value = g.sat;
      fu.uContrast.value = g.contrast;
      fu.uShadowTint.value.set(g.shadow[0], g.shadow[1], g.shadow[2]);
      fu.uHighTint.value.set(g.high[0], g.high[1], g.high[2]);
      ao?.setNight(n);
      // Night: the dim ambient already reads dark; keep lit windows and lamp pools from being dulled.
      // (Dev: a value above 1.5 shows the occlusion alone, a negative one turns it off; both are left alone.)
      if (ao && fu.uAOStrength.value >= 0 && fu.uAOStrength.value <= 1.5) fu.uAOStrength.value = AO_STRENGTH * (1 - 0.45 * n);
    },
    dispose() {
      dofSetup(false, 1, 1, 1);
      target.dispose();
      bloom?.dispose();
      black.dispose();
      white.dispose();
      ao?.dispose();
      target.depthTexture?.dispose();
      finalMat.dispose();
      quad.dispose();
      bloomQuad.dispose();
    },
  };
}
