/**
 * Ground the hand-built landmarks pave over: every upward-facing landmark surface lying on or just above the
 * terrain (plaza pavers, terraces, steps, bridge decks, the stadium bowl), rasterised once into a fine bitmap.
 * The baked ground map often still says "lawn" under a landmark's paving (Upper Sproul is a lawn in it), so
 * layers that dress the ground from the map (grass tufts, kerbs and sidewalks) ask this instead.
 *
 * The landmarks' own lawns and beds (materials named "grass") don't count as paving.
 */
import * as THREE from 'three';

/** Bitmap cell (m). */
export const COVER_CELL = 0.25;
/** Triangles are grown by this much (m) before rasterising, so nothing pokes up along a paving edge. */
export const COVER_GROW = 0.15;
/** A surface counts as ground cover when its centre is this far below / above the terrain (m). */
const BELOW = 0.5, ABOVE = 0.9;
/** Up-facing: normal y at least this. */
const UP = 0.6;

const BLOCK = 256; // cells per block side (64 m at 0.25 m)

export interface LandmarkCover {
  /** True where a landmark surface covers the ground at (x, z). */
  covered(x: number, z: number): boolean;
  /** Ground-cover triangles found. */
  readonly triangles: number;
}

/** Blocks of bits keyed by block index. */
class CoverBits {
  private blocks = new Map<number, Uint8Array>();
  private key(bi: number, bj: number) { return (bi + 32768) * 65536 + (bj + 32768); }
  set(i: number, j: number) {
    const bi = Math.floor(i / BLOCK), bj = Math.floor(j / BLOCK);
    const k = this.key(bi, bj);
    let b = this.blocks.get(k);
    if (!b) { b = new Uint8Array((BLOCK * BLOCK) >> 3); this.blocks.set(k, b); }
    const li = i - bi * BLOCK, lj = j - bj * BLOCK, bit = lj * BLOCK + li;
    b[bit >> 3] |= 1 << (bit & 7);
  }
  get(i: number, j: number): boolean {
    const bi = Math.floor(i / BLOCK), bj = Math.floor(j / BLOCK);
    const b = this.blocks.get(this.key(bi, bj));
    if (!b) return false;
    const li = i - bi * BLOCK, lj = j - bj * BLOCK, bit = lj * BLOCK + li;
    return (b[bit >> 3] & (1 << (bit & 7))) !== 0;
  }
}

/** Marks every cell whose centre lies within `grow` of the triangle (xz). */
export function rasterTriangle(bits: { set(i: number, j: number): void }, ax: number, az: number, bx: number, bz: number, cx: number, cz: number, cell = COVER_CELL, grow = COVER_GROW): void {
  // Orient counter-clockwise (signed area > 0) so every edge function is positive inside.
  let area = (bx - ax) * (cz - az) - (bz - az) * (cx - ax);
  if (area < 0) { const tx = bx, tz = bz; bx = cx; bz = cz; cx = tx; cz = tz; area = -area; }
  const minX = Math.min(ax, bx, cx) - grow, maxX = Math.max(ax, bx, cx) + grow;
  const minZ = Math.min(az, bz, cz) - grow, maxZ = Math.max(az, bz, cz) + grow;
  const i0 = Math.ceil(minX / cell - 0.5), i1 = Math.floor(maxX / cell - 0.5);
  const j0 = Math.ceil(minZ / cell - 0.5), j1 = Math.floor(maxZ / cell - 0.5);
  // Slivers (or a triangle smaller than a cell): at least its centroid's cell.
  if (i1 < i0 || j1 < j0 || area < 1e-6) {
    bits.set(Math.floor((ax + bx + cx) / 3 / cell), Math.floor((az + bz + cz) / 3 / cell));
    if (area < 1e-6) return;
  }
  const e = [[ax, az, bx, bz], [bx, bz, cx, cz], [cx, cz, ax, az]].map(([x0, z0, x1, z1]) => {
    const l = Math.hypot(x1 - x0, z1 - z0) || 1;
    return [x0, z0, (x1 - x0) / l, (z1 - z0) / l];
  });
  for (let j = j0; j <= j1; j++) {
    const pz = (j + 0.5) * cell;
    for (let i = i0; i <= i1; i++) {
      const px = (i + 0.5) * cell;
      let inside = true;
      for (let k = 0; k < 3 && inside; k++) {
        const [x0, z0, dx, dz] = e[k];
        // Signed distance to the edge's line, positive inside (left of a counter-clockwise edge).
        if (dx * (pz - z0) - dz * (px - x0) < -grow) inside = false;
      }
      if (inside) bits.set(i, j);
    }
  }
}

const isGrass = (m: THREE.Material | undefined) => !!m && /grass/i.test(m.name);

/** Scans every (non-instanced) mesh under `root` once. */
export function createLandmarkCover(root: THREE.Object3D, heightAt: (x: number, z: number) => number): LandmarkCover {
  const bits = new CoverBits();
  let triangles = 0;
  root.updateMatrixWorld(true);
  const v = new Float64Array(9);
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || (o as THREE.InstancedMesh).isInstancedMesh) return;
    const g = mesh.geometry;
    const pos = g.getAttribute('position');
    if (!pos) return;
    const idx = g.getIndex();
    const n = idx ? idx.count : pos.count;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const groups = g.groups.length ? g.groups : [{ start: 0, count: n, materialIndex: 0 }];
    const e = mesh.matrixWorld.elements;
    for (const gr of groups) {
      if (isGrass(mats[gr.materialIndex ?? 0])) continue;
      const end = Math.min(n, gr.start + gr.count);
      for (let t = gr.start; t + 2 < end; t += 3) {
        for (let k = 0; k < 3; k++) {
          const vi = idx ? idx.getX(t + k) : t + k;
          const x = pos.getX(vi), y = pos.getY(vi), z = pos.getZ(vi);
          v[k * 3] = e[0] * x + e[4] * y + e[8] * z + e[12];
          v[k * 3 + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
          v[k * 3 + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
        }
        const ux = v[3] - v[0], uy = v[4] - v[1], uz = v[5] - v[2];
        const wx = v[6] - v[0], wy = v[7] - v[1], wz = v[8] - v[2];
        const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
        const l = Math.hypot(nx, ny, nz);
        if (!(l > 1e-9) || ny / l < UP) continue;
        const cx = (v[0] + v[3] + v[6]) / 3, cy = (v[1] + v[4] + v[7]) / 3, cz = (v[2] + v[5] + v[8]) / 3;
        const above = cy - heightAt(cx, cz);
        if (!(above > -BELOW && above < ABOVE)) continue;
        triangles++;
        rasterTriangle(bits, v[0], v[2], v[3], v[5], v[6], v[8]);
      }
    }
  });
  return {
    triangles,
    covered: (x, z) => bits.get(Math.floor(x / COVER_CELL), Math.floor(z / COVER_CELL)),
  };
}
