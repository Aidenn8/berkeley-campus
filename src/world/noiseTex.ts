/**
 * Value noise from a texture: the same smooth value noise as wNoise / wFbm3 in glsl.ts (hash values on an integer
 * lattice, smoothstep-blended), but the lattice is a 512 x 512 table read with one bilinear fetch instead of four
 * hashes. The ground shader calls noise dozens of times per pixel, so this is most of its arithmetic.
 *
 * The fetch position is the lattice cell plus the smoothstepped fraction, so the hardware's bilinear blend gives
 * exactly mix(mix(a, b, u.x), mix(c, d, u.x), u.y). The table repeats every 512 cells (lattice values inside it
 * are the GLSL hash of the cell, so the pattern near the origin is the hash noise's own); at the finest grain
 * that's ~13 m, under the domain warps every user applies, so no repeat shows.
 */
import * as THREE from 'three';

export const NOISE_LATTICE = 512;

/** wHash12 from glsl.ts, in float32 like the GPU. */
export function hash12(x: number, y: number): number {
  const f = Math.fround;
  const fr = (v: number) => f(v - Math.floor(v));
  let a = fr(f(x * f(0.1031))), b = fr(f(y * f(0.1031))), c = fr(f(x * f(0.1031)));
  const d = f(f(f(a * f(b + f(33.33))) + f(b * f(c + f(33.33)))) + f(c * f(a + f(33.33))));
  a = f(a + d); b = f(b + d); c = f(c + d);
  return fr(f(f(a + b) * c));
}

let lattice: THREE.DataTexture | null = null;

/** The shared lattice table (R8, repeat, bilinear, no mipmaps). */
export function noiseLatticeTexture(): THREE.DataTexture {
  if (lattice) return lattice;
  const n = NOISE_LATTICE;
  const data = new Uint8Array(n * n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) data[y * n + x] = Math.round(hash12(x, y) * 255);
  const t = new THREE.DataTexture(data, n, n, THREE.RedFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearFilter;
  t.generateMipmaps = false;
  t.name = 'noise lattice';
  t.needsUpdate = true;
  lattice = t;
  return t;
}

/**
 * gNoise / gFbm3: drop-in replacements for wNoise / wFbm3 (include after NOISE_GLSL; `uNoiseLat` must be bound to
 * noiseLatticeTexture()). textureLod: these are called inside branches, where implicit derivatives are undefined.
 */
export const TEX_NOISE_GLSL = /* glsl */ `
uniform sampler2D uNoiseLat;
float gNoise(vec2 p) {
  vec2 i = floor(p), f = p - i;
  vec2 u = f * f * (3.0 - 2.0 * f);
  return textureLod(uNoiseLat, (mod(i, ${NOISE_LATTICE.toFixed(1)}) + u + 0.5) * ${(1 / NOISE_LATTICE).toFixed(8)}, 0.0).r;
}
float gFbm3(vec2 p) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 3; i++) { s += a * gNoise(p); p = p * 2.07 + vec2(11.3, 5.1); a *= 0.5; }
  return s / 0.875;
}
`;

/** TEX_NOISE_GLSL plus defines that point wNoise / wFbm3 at it (for shaders that include NOISE_GLSL first). */
export const TEX_NOISE_SWAP_GLSL = `${TEX_NOISE_GLSL}
#define wNoise gNoise
#define wFbm3 gFbm3
`;
