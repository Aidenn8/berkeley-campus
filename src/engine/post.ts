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

/**
 * One final full-screen pass: bloom, ACES tone mapping + sRGB (what OutputPass does), then a light grade
 * (saturation, gentle S-curve, split toning), vignette and dither.
 */
const FinalShader = {
  name: 'FinalShader',
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    tBloom: { value: null as THREE.Texture | null },
    toneMappingExposure: { value: 1 },
    uVignette: { value: 0.22 },
    uSaturation: { value: 1.06 },
    uContrast: { value: 0.12 },
    uShadowTint: { value: new THREE.Vector3(0.985, 1.0, 1.03) },
    uHighTint: { value: new THREE.Vector3(1.02, 1.0, 0.975) },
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
uniform float uVignette, uSaturation, uContrast, uAspect, uTime;
uniform vec3 uShadowTint, uHighTint;
#include <tonemapping_pars_fragment>
#include <colorspace_pars_fragment>
varying vec2 vUv;
float hash12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
void main() {
  vec3 scene = texture2D(tDiffuse, vUv).rgb, glow = texture2D(tBloom, vUv).rgb;
  // A NaN from any material must stay one dark pixel, never a block (GLSL ES 1.0 has no isnan: NaN != NaN).
  if (any(notEqual(scene, scene)) || any(greaterThan(abs(scene), vec3(1e30)))) scene = vec3(0.0);
  if (any(notEqual(glow, glow)) || any(greaterThan(abs(glow), vec3(1e30)))) glow = vec3(0.0);
  vec3 src = scene + glow;
  vec3 c = ACESFilmicToneMapping(src);
  c = sRGBTransferOETF(vec4(c, 1.0)).rgb;
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = mix(vec3(l), c, uSaturation);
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
 * hard-edged black block. Zero non-finite texels before they enter the blur.
 */
export const BLOOM_SCRUB_FROM = 'vec4 texel = texture2D( tDiffuse, vUv );';
export const BLOOM_SCRUB_TO = 'vec4 texel = texture2D( tDiffuse, vUv ); if ( any( notEqual( texel, texel ) ) || any( greaterThan( abs( texel ), vec4( 1e30 ) ) ) ) texel = vec4( 0.0 );';
export function scrubBloomInput(bloom: UnrealBloomPass): boolean {
  const m = bloom.materialHighPassFilter;
  if (!m.fragmentShader.includes(BLOOM_SCRUB_FROM)) return false;
  m.fragmentShader = m.fragmentShader.replace(BLOOM_SCRUB_FROM, BLOOM_SCRUB_TO);
  m.needsUpdate = true;
  return true;
}

export interface Post {
  render(dt: number, t: number): void;
  /** CSS size and the pixel ratio to render at. */
  setSize(w: number, h: number, dpr: number): void;
  /** 0 … 1: a little stronger, tighter bloom at night so lamp heads glow. */
  setNight(n: number): void;
  dispose(): void;
}

/** Bloom work in pixels for a render size and tier scale (the bright pass runs at half of this). */
export function bloomSize(w: number, h: number, dpr: number, scale: number): [number, number] {
  return [Math.max(2, Math.round(w * dpr * scale)), Math.max(2, Math.round(h * dpr * scale))];
}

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
    resolveDepthBuffer: false,
    storeMultisampledDepthBuffer: false,
  });
  target.texture.name = 'post.scene';

  let bloom: UnrealBloomPass | null = null;
  if (tier.bloomScale > 0) {
    const [bw, bh] = bloomSize(w, h, dpr, tier.bloomScale);
    bloom = new UnrealBloomPass(new THREE.Vector2(bw, bh), 0.32, 0.55, 1.15);
    scrubBloomInput(bloom);
  }
  const black = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
  black.needsUpdate = true;

  const finalMat = new THREE.RawShaderMaterial({
    name: FinalShader.name,
    uniforms: THREE.UniformsUtils.clone(FinalShader.uniforms),
    vertexShader: FinalShader.vertexShader,
    fragmentShader: FinalShader.fragmentShader,
    depthTest: false,
    depthWrite: false,
  });
  const fu = finalMat.uniforms as unknown as typeof FinalShader.uniforms;
  fu.tDiffuse.value = target.texture;
  fu.tBloom.value = bloom ? bloom.renderTargetsHorizontal[0].texture : black;
  fu.uAspect.value = w / Math.max(1, h);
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
    render(_dt, t) {
      fu.uTime.value = t;
      fu.toneMappingExposure.value = renderer.toneMappingExposure;
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      if (bloom) renderBloom(bloom);
      renderer.setRenderTarget(null);
      quad.render(renderer);
    },
    setSize(nw, nh, ndpr) {
      target.setSize(Math.max(1, Math.round(nw * ndpr)), Math.max(1, Math.round(nh * ndpr)));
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
      fu.uSaturation.value = 1.06 - 0.06 * n;
    },
    dispose() {
      target.dispose();
      bloom?.dispose();
      black.dispose();
      finalMat.dispose();
      quad.dispose();
      bloomQuad.dispose();
    },
  };
}
