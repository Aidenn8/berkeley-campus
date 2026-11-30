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

export function createLampMap(rect: Rect, metresPerPixel = 1.25, heightAt: (x: number, z: number) => number = () => 0,
  range: [number, number] = [0, 512]): LampMap {
  const w = Math.max(4, Math.round((rect.maxX - rect.minX) / metresPerPixel));
  const h = Math.max(4, Math.round((rect.maxZ - rect.minZ) / metresPerPixel));
  const acc = new Float32Array(w * h);
  const yw = new Float32Array(w * h);
  const bytes = new Uint8Array(w * h * 2);
  const texture = new THREE.DataTexture(bytes, w, h, THREE.RGFormat, THREE.UnsignedByteType);
  texture.flipY = false;
  texture.unpackAlignment = 1;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.name = 'lamp pools';
  // Row 0 of the buffer is the north edge; the shaders use v = 1 - (z - z0) / depth, so flip rows on upload.
  const upload = () => {
    for (let j = 0; j < h; j++) {
      const src = j * w, dst = (h - 1 - j) * w;
      for (let i = 0; i < w; i++) {
        const v = acc[src + i];
        // Soft saturation so overlapping pools don't clip to a flat plateau.
        bytes[(dst + i) * 2] = Math.round(255 * (1 - Math.exp(-1.6 * v)));
        const y = v > 1e-6 ? yw[src + i] / v : range[0];
        bytes[(dst + i) * 2 + 1] = Math.round(255 * Math.min(1, Math.max(0, (y - range[0]) / (range[1] - range[0]))));
      }
    }
    texture.needsUpdate = true;
  };
  upload();
  return {
    texture,
    rect: new THREE.Vector4(rect.minX, rect.minZ, rect.maxX - rect.minX, rect.maxZ - rect.minZ),
    range: new THREE.Vector2(range[0], range[1]),
    add(points) {
      splatLamps(acc, w, h, rect, points, { yw, ys: points.map((p) => heightAt(p.x, p.z)) });
      upload();
    },
    dispose() { texture.dispose(); },
  };
}
