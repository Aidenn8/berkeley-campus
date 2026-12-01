/**
 * Lidar pits: a few ground cells the bake left far below their surroundings (utility vaults, light wells, lost
 * returns), which draw as dark square holes in paths. A cell lower than every cell on the ring two cells out by
 * more than `depth` metres is raised to that ring's median height. Pits up to 3 x 3 cells are filled; ditches
 * and creek beds keep their low cells on the ring, so they stay. A second, finer pass round each filled pit
 * levels the shoulders the first pass leaves.
 */
const RING: [number, number][] = [];
for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) if (Math.abs(dx) === 2 || Math.abs(dz) === 2) RING.push([dx, dz]);

function pass(data: Float32Array, nx: number, nz: number, depth: number, only?: Uint8Array): number[] {
  const src = data.slice();
  const ring: number[] = [];
  const filled: number[] = [];
  for (let z = 2; z < nz - 2; z++) {
    for (let x = 2; x < nx - 2; x++) {
      const i = z * nx + x;
      if (only && !only[i]) continue;
      const h = src[i];
      if (Number.isNaN(h)) continue;
      ring.length = 0;
      let low = false;
      for (const [dx, dz] of RING) {
        const v = src[i + dz * nx + dx];
        if (Number.isNaN(v)) continue;
        if (v <= h + depth) { low = true; break; }
        ring.push(v);
      }
      if (low || ring.length < 8) continue;
      ring.sort((a, b) => a - b);
      data[i] = ring[ring.length >> 1];
      filled.push(i);
    }
  }
  return filled;
}

export function fillPits(data: Float32Array, nx: number, nz: number, depth = 0.4): number {
  const first = pass(data, nx, nz, depth);
  if (!first.length) return 0;
  const near = new Uint8Array(data.length);
  for (const i of first) {
    const x = i % nx, z = (i - x) / nx;
    for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
      const xx = x + dx, zz = z + dz;
      if (xx >= 0 && zz >= 0 && xx < nx && zz < nz) near[zz * nx + xx] = 1;
    }
  }
  return first.length + pass(data, nx, nz, depth * 0.4, near).length;
}
