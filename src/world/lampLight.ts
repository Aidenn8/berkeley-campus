/**
 * Night light pools: street lamps splatted into a two-channel texture over the core, sampled by the ground,
 * facade, tree, grass and landmark shaders (x uNight). R: pool brightness. G: the ground height at the lamps
 * lighting that spot (0..1 over `range`), so raised surfaces far above a lamp (a cornice, a tower) stay unlit.
 * Hundreds of soft pools for the cost of one texture fetch.
 */
import * as THREE from 'three';
import type { Rect } from './heights';

export interface LampMap {
  texture: THREE.DataTexture;
  rect: THREE.Vector4;
  /** Height range (y0, y1) of the G channel. */
  range: THREE.Vector2;
  /** Adds more lights (e.g. landmark lamps) and re-uploads. */
  add(points: readonly { x: number; z: number; strength?: number; radius?: number }[]): void;
  dispose(): void;
}

/** Pool brightness at distance d from a lamp of radius r: 1 at the post, smooth to 0 at r. */
export function poolFalloff(d: number, r: number): number {
  if (d >= r) return 0;
  const t = 1 - (d / r) * (d / r);
  return t * t;
}

/** Splats lamps into a float buffer (w x h over rect, row 0 = north edge). Exported for tests. */
export function splatLamps(buf: Float32Array, w: number, h: number, rect: Rect,
  points: readonly { x: number; z: number; strength?: number; radius?: number }[],
  heights?: { yw: Float32Array; ys: readonly number[] }): void {
  const sx = w / (rect.maxX - rect.minX), sz = h / (rect.maxZ - rect.minZ);
  points.forEach((p, k) => {
    const r = p.radius ?? 10;
    const s = p.strength ?? 1;
    const cx = (p.x - rect.minX) * sx, cz = (p.z - rect.minZ) * sz;
    const rx = r * sx, rz = r * sz;
    const i0 = Math.max(0, Math.floor(cx - rx)), i1 = Math.min(w - 1, Math.ceil(cx + rx));
    const j0 = Math.max(0, Math.floor(cz - rz)), j1 = Math.min(h - 1, Math.ceil(cz + rz));
    for (let j = j0; j <= j1; j++) {
      const dz = (j + 0.5 - cz) / sz;
      for (let i = i0; i <= i1; i++) {
        const dx = (i + 0.5 - cx) / sx;
        const f = poolFalloff(Math.hypot(dx, dz), r);
        if (f > 0) {
          buf[j * w + i] += f * s;
          if (heights) heights.yw[j * w + i] += f * heights.ys[k];
        }
      }
    }
  });
}

/**
 * Stored R value for a splatted pool sum. Soft saturation so overlapping pools don't clip to a flat plateau, then
 * a square root with a gain below 1: the shaders square the sample, so what they light with is
 * POOL_GAIN x saturation, which keeps the pool's soft shoulder and long tail instead of sharpening it into a
 * hard-edged disc.
 */
export const POOL_GAIN = 0.75;
export function encodePool(v: number): number {
  return Math.sqrt(POOL_GAIN * (1 - Math.exp(-1.6 * Math.max(0, v))));
}

/** Blur radius (pixels) that softens the pool edges into long tails, so lit streets read as soft runs of light. */
export const POOL_SOFTEN_PX = 3;

/**
 * out = in, blurred by two box passes in each direction (close to a Gaussian, edges clamped), kept at the same
 * total; then mixed 50/50 with the sharp splat so a pool still peaks under its lamp. Running sums: O(w x h).
 */
export function softenPools(src: Float32Array, out: Float32Array, w: number, h: number, r: number): void {
  if (r < 1) { out.set(src); return; }
  const a = new Float32Array(src), b = new Float32Array(w * h);
  const n = 2 * r + 1;
  const passX = (from: Float32Array, to: Float32Array) => {
    for (let j = 0; j < h; j++) {
      const row = j * w;
      let s = 0;
      for (let k = -r; k <= r; k++) s += from[row + Math.min(w - 1, Math.max(0, k))];
      for (let i = 0; i < w; i++) {
        to[row + i] = s / n;
        s += from[row + Math.min(w - 1, i + r + 1)] - from[row + Math.max(0, i - r)];
      }
    }
  };
  const passZ = (from: Float32Array, to: Float32Array) => {
    for (let i = 0; i < w; i++) {
      let s = 0;
      for (let k = -r; k <= r; k++) s += from[Math.min(h - 1, Math.max(0, k)) * w + i];
      for (let j = 0; j < h; j++) {
        to[j * w + i] = s / n;
        s += from[Math.min(h - 1, j + r + 1) * w + i] - from[Math.max(0, j - r) * w + i];
      }
    }
  };
  passX(a, b); passX(b, a); passZ(a, b); passZ(b, a);
  for (let k = 0; k < out.length; k++) out[k] = 0.5 * src[k] + 0.5 * a[k];
}

export function createLampMap(rect: Rect, metresPerPixel = 1.25, heightAt: (x: number, z: number) => number = () => 0,
  range: [number, number] = [0, 512]): LampMap {
  const w = Math.max(4, Math.round((rect.maxX - rect.minX) / metresPerPixel));
  const h = Math.max(4, Math.round((rect.maxZ - rect.minZ) / metresPerPixel));
  const lamps: { x: number; z: number; strength?: number; radius?: number }[] = [], bytes = new Uint8Array(w * h * 2);
  const texture = new THREE.DataTexture(bytes, w, h, THREE.RGFormat, THREE.UnsignedByteType);
  texture.flipY = false;
  texture.unpackAlignment = 1;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.name = 'lamp pools';
  // Row 0 of the buffer is the north edge; the shaders use v = 1 - (z - z0) / depth, so flip rows on upload.
  // The float maps (13 MB each) only live while it is drawn; without lamps it is all zero, as it starts out.
  const draw = () => {
    const acc = new Float32Array(w * h), yw = new Float32Array(w * h), soft = new Float32Array(w * h), softY = new Float32Array(w * h);
    splatLamps(acc, w, h, rect, lamps, { yw, ys: lamps.map((p) => heightAt(p.x, p.z)) });
    softenPools(acc, soft, w, h, POOL_SOFTEN_PX);
    softenPools(yw, softY, w, h, POOL_SOFTEN_PX);
    for (let j = 0; j < h; j++) {
      const src = j * w, dst = (h - 1 - j) * w;
      for (let i = 0; i < w; i++) {
        const v = soft[src + i];
        if (v === 0) continue;
        bytes[(dst + i) * 2] = Math.round(255 * encodePool(v));
        const y = v > 1e-6 ? softY[src + i] / v : range[0];
        bytes[(dst + i) * 2 + 1] = Math.round(255 * Math.min(1, Math.max(0, (y - range[0]) / (range[1] - range[0]))));
      }
    }
  };
  // Drawn when three reads the pixels to upload them: once for all the lamps added while the world is built.
  const image = texture.source.data;
  let stale = false;
  Object.defineProperty(texture.source, 'data', { get: () => { if (stale) { stale = false; draw(); } return image; } });
  texture.needsUpdate = true;
  return {
    texture,
    rect: new THREE.Vector4(rect.minX, rect.minZ, rect.maxX - rect.minX, rect.maxZ - rect.minZ),
    range: new THREE.Vector2(range[0], range[1]),
    add(points) {
      if (!points.length) return;
      lamps.push(...points);
      stale = texture.needsUpdate = true;
    },
    dispose() { texture.dispose(); },
  };
}
