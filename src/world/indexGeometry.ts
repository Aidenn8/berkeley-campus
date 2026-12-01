/**
 * Indexed copy of a triangle-soup geometry: vertices whose attributes are all bit-identical are shared. The
 * triangles drawn are exactly the same, but the GPU runs the vertex shader once per shared vertex instead of once
 * per corner (a leaf card's six corners become four; smooth trunks share their rings), which matters for
 * instanced foliage whose vertex shaders do the card expansion, sway and lighting set-up.
 */
import * as THREE from 'three';

export function indexGeometry(g: THREE.BufferGeometry): THREE.BufferGeometry {
  if (g.index || Object.keys(g.morphAttributes).length) return g;
  const names = Object.keys(g.attributes);
  const attrs = names.map((n) => g.getAttribute(n) as THREE.BufferAttribute);
  if (attrs.some((a) => !(a.array instanceof Float32Array) || (a as unknown as { isInterleavedBufferAttribute?: boolean }).isInterleavedBufferAttribute)) return g;
  const count = attrs[0]?.count ?? 0;
  const bits = attrs.map((a) => new Uint32Array((a.array as Float32Array).buffer, (a.array as Float32Array).byteOffset, a.count * a.itemSize));
  const sizes = attrs.map((a) => a.itemSize);
  // Open-addressing hash of each vertex's attribute bits (exact compare on a hit): fast enough for the merged
  // suburb sectors (over a million corners) at load.
  let cap = 1;
  while (cap < count * 2) cap <<= 1;
  const table = new Int32Array(cap).fill(-1);
  const index = new Uint32Array(count);
  const keep: number[] = [];
  const same = (i: number, j: number) => {
    for (let k = 0; k < bits.length; k++) {
      const s = sizes[k], b = bits[k];
      for (let c = 0; c < s; c++) if (b[i * s + c] !== b[j * s + c]) return false;
    }
    return true;
  };
  for (let i = 0; i < count; i++) {
    let h = 0x811c9dc5;
    for (let k = 0; k < bits.length; k++) {
      const s = sizes[k], b = bits[k];
      for (let c = 0; c < s; c++) h = Math.imul(h ^ b[i * s + c], 0x01000193);
    }
    h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
    let slot = (h >>> 0) & (cap - 1);
    let v = -1;
    for (;;) {
      const t = table[slot];
      if (t < 0) break;
      if (same(keep[t], i)) { v = t; break; }
      slot = (slot + 1) & (cap - 1);
    }
    if (v < 0) { v = keep.length; keep.push(i); table[slot] = v; }
    index[i] = v;
  }
  const out = new THREE.BufferGeometry();
  names.forEach((n, k) => {
    const a = attrs[k], s = a.itemSize;
    const src = a.array as Float32Array;
    const dst = new Float32Array(keep.length * s);
    for (let j = 0; j < keep.length; j++) for (let c = 0; c < s; c++) dst[j * s + c] = src[keep[j] * s + c];
    out.setAttribute(n, new THREE.BufferAttribute(dst, s, a.normalized));
  });
  out.setIndex(keep.length > 65535 ? new THREE.BufferAttribute(index, 1) : new THREE.BufferAttribute(Uint16Array.from(index), 1));
  for (const gr of g.groups) out.addGroup(gr.start, gr.count, gr.materialIndex);
  out.setDrawRange(g.drawRange.start, g.drawRange.count);
  if (g.boundingSphere) out.boundingSphere = g.boundingSphere.clone();
  if (g.boundingBox) out.boundingBox = g.boundingBox.clone();
  out.name = g.name;
  out.userData = g.userData;
  g.dispose();
  return out;
}

/**
 * Indexes the big static meshes under `root` (merged landmark and building soups): plain meshes only (not instanced,
 * batched or skinned), at least `minCorners` corners, every attribute static (anything a script rewrites at run time,
 * such as the Campanile's clock hands, is left alone). A geometry shared by several meshes is indexed once.
 */
export function indexStaticMeshes(root: THREE.Object3D, minCorners = 3000): { meshes: number; before: number; after: number } {
  const done = new Map<THREE.BufferGeometry, THREE.BufferGeometry>();
  let meshes = 0, before = 0, after = 0;
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || (m as THREE.InstancedMesh).isInstancedMesh || (m as unknown as { isBatchedMesh?: boolean }).isBatchedMesh || (m as THREE.SkinnedMesh).isSkinnedMesh) return;
    const g = m.geometry;
    if (!g || g.index) return;
    const pos = g.getAttribute('position');
    if (!pos || pos.count < minCorners) return;
    if (Object.values(g.attributes).some((a) => (a as THREE.BufferAttribute).usage !== THREE.StaticDrawUsage)) return;
    let ig = done.get(g);
    if (!ig) {
      const n0 = pos.count;
      ig = indexGeometry(g);
      done.set(g, ig);
      if (ig !== g) { before += n0; after += ig.getAttribute('position').count; }
    }
    if (ig !== g) { m.geometry = ig; meshes++; }
  });
  return { meshes, before, after };
}
