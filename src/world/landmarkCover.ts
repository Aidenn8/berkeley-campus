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
  /** Cells i0 to i1 of row j. */
  row(i0: number, i1: number, j: number) {
    const bj = Math.floor(j / BLOCK), lj = (j - bj * BLOCK) * BLOCK;
    for (let bi = Math.floor(i0 / BLOCK), to = Math.floor(i1 / BLOCK); bi <= to; bi++) {
      const k = this.key(bi, bj), from = bi * BLOCK;
      let b = this.blocks.get(k);
      if (!b) { b = new Uint8Array((BLOCK * BLOCK) >> 3); this.blocks.set(k, b); }
      for (let bit = lj + Math.max(i0, from) - from, end = lj + Math.min(i1, from + BLOCK - 1) - from; bit <= end; bit++) b[bit >> 3] |= 1 << (bit & 7);
    }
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
export function rasterTriangle(bits: { set(i: number, j: number): void; row?(i0: number, i1: number, j: number): void }, ax: number, az: number, bx: number, bz: number, cx: number, cz: number, cell = COVER_CELL, grow = COVER_GROW): void {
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
  // Along a row of cells every edge is one bound on x: (distance to its line, positive inside) >= -grow.
  const lab = Math.hypot(bx - ax, bz - az) || 1, lbc = Math.hypot(cx - bx, cz - bz) || 1, lca = Math.hypot(ax - cx, az - cz) || 1;
  const ux = (bx - ax) / lab, uz = (bz - az) / lab, vx = (cx - bx) / lbc, vz = (cz - bz) / lbc, wx = (ax - cx) / lca, wz = (az - cz) / lca;
  for (let j = j0; j <= j1; j++) {
    const pz = (j + 0.5) * cell;
    let lo = minX, hi = maxX, ex = ux * (pz - az) + grow;
    if (uz > 1e-12) hi = Math.min(hi, ax + ex / uz); else if (uz < -1e-12) lo = Math.max(lo, ax + ex / uz); else if (ex < 0) continue;
    ex = vx * (pz - bz) + grow;
    if (vz > 1e-12) hi = Math.min(hi, bx + ex / vz); else if (vz < -1e-12) lo = Math.max(lo, bx + ex / vz); else if (ex < 0) continue;
    ex = wx * (pz - cz) + grow;
    if (wz > 1e-12) hi = Math.min(hi, cx + ex / wz); else if (wz < -1e-12) lo = Math.max(lo, cx + ex / wz); else if (ex < 0) continue;
    const a = Math.ceil(lo / cell - 0.5), b = Math.floor(hi / cell - 0.5);
    if (b < a) continue;
    if (bits.row) bits.row(a, b, j); else for (let i = a; i <= b; i++) bits.set(i, j);
  }
}

const isGrass = (m: THREE.Material | undefined) => !!m && /grass/i.test(m.name);

/** x, y, z in a row, whatever way the attribute is stored. */
function flatArray(a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute): ArrayLike<number> {
  if (!(a as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute && a.itemSize === 3 && !a.normalized) return a.array;
  const out = new Float32Array(a.count * 3);
  for (let i = 0; i < a.count; i++) { out[i * 3] = a.getX(i); out[i * 3 + 1] = a.getY(i); out[i * 3 + 2] = a.getZ(i); }
  return out;
}

/** Scans every (non-instanced) mesh under `root` once. */
export function createLandmarkCover(root: THREE.Object3D, heightAt: (x: number, z: number) => number): LandmarkCover {
  const bits = new CoverBits();
  let triangles = 0;
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || (o as THREE.InstancedMesh).isInstancedMesh) return;
    const g = mesh.geometry;
    const pos = g.getAttribute('position');
    if (!pos) return;
    const idx = g.getIndex(), P = flatArray(pos), I = idx?.array;
    const n = idx ? idx.count : pos.count;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const groups = g.groups.length ? g.groups : [{ start: 0, count: n, materialIndex: 0 }];
    const [m0, m1, m2, , m4, m5, m6, , m8, m9, m10, , m12, m13, m14] = mesh.matrixWorld.elements;
    for (const gr of groups) {
      if (isGrass(mats[gr.materialIndex ?? 0])) continue;
      const end = Math.min(n, gr.start + gr.count);
      for (let t = gr.start; t + 2 < end; t += 3) {
        const a = 3 * (I ? I[t] : t), b = 3 * (I ? I[t + 1] : t + 1), c = 3 * (I ? I[t + 2] : t + 2);
        // Edges first: most triangles are walls, and drop out here.
        let x = P[b] - P[a], y = P[b + 1] - P[a + 1], z = P[b + 2] - P[a + 2];
        const ux = m0 * x + m4 * y + m8 * z, uy = m1 * x + m5 * y + m9 * z, uz = m2 * x + m6 * y + m10 * z;
        x = P[c] - P[a]; y = P[c + 1] - P[a + 1]; z = P[c + 2] - P[a + 2];
        const wx = m0 * x + m4 * y + m8 * z, wy = m1 * x + m5 * y + m9 * z, wz = m2 * x + m6 * y + m10 * z;
        const ny = uz * wx - ux * wz;
        if (!(ny > 0)) continue;
        const nx = uy * wz - uz * wy, nz = ux * wy - uy * wx, l = Math.sqrt(nx * nx + ny * ny + nz * nz);
        if (!(l > 1e-9) || ny / l < UP) continue;
        x = P[a]; y = P[a + 1]; z = P[a + 2];
        const ax = m0 * x + m4 * y + m8 * z + m12, ay = m1 * x + m5 * y + m9 * z + m13, az = m2 * x + m6 * y + m10 * z + m14;
        const cx = ax + (ux + wx) / 3, cy = ay + (uy + wy) / 3, cz = az + (uz + wz) / 3, above = cy - heightAt(cx, cz);
        if (!(above > -BELOW && above < ABOVE)) continue;
        triangles++;
        rasterTriangle(bits, ax, az, ax + ux, az + uz, ax + wx, az + wz);
      }
    }
  });
  return {
    triangles,
    covered: (x, z) => bits.get(Math.floor(x / COVER_CELL), Math.floor(z / COVER_CELL)),
  };
}
