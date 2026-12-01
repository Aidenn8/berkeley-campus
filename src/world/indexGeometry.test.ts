import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { indexGeometry } from './indexGeometry';
import { treeModels, SPECIES_IDS } from './treeShapes';

/** Every triangle as its three corners' attribute tuples (the picture the GPU draws). */
function soup(g: THREE.BufferGeometry): string[] {
  const names = Object.keys(g.attributes).sort();
  const n = g.index ? g.index.count : g.getAttribute('position').count;
  const out: string[] = [];
  for (let i = 0; i < n; i++) {
    const v = g.index ? g.index.getX(i) : i;
    out.push(names.map((k) => { const a = g.getAttribute(k); return Array.from({ length: a.itemSize }, (_, c) => a.getComponent(v, c)).join(' '); }).join('|'));
  }
  return out;
}

describe('indexGeometry', () => {
  it('shares identical corners and draws the same triangles', () => {
    const g = new THREE.BufferGeometry();
    // two triangles of a quad, corners repeated
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 0, 0, 1, 1, 0, 0, 1, 0], 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1], 2));
    const before = soup(g);
    const out = indexGeometry(g);
    expect(out.getAttribute('position').count).toBe(4);
    expect(out.index!.count).toBe(6);
    expect(soup(out)).toEqual(before);
  });

  it('keeps every tree model triangle for triangle, with fewer vertices to shade', () => {
    for (const sp of SPECIES_IDS) {
      const m = treeModels(sp);
      for (const g of [m.close, m.near, m.far]) {
        const before = soup(g);
        const n0 = g.getAttribute('position').count;
        const out = indexGeometry(g);
        expect(soup(out)).toEqual(before);
        expect(out.getAttribute('position').count).toBeLessThan(n0);
      }
    }
  });
});

describe('indexGeometry at scale', () => {
  it('indexes a million-corner soup quickly', () => {
    const n = 1_200_000;
    const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3);
    // quads of six corners over a grid: four unique each
    for (let q = 0; q < n / 6; q++) {
      const x = q % 1000, z = Math.floor(q / 1000);
      const c = [[x, z], [x + 1, z], [x + 1, z + 1], [x, z], [x + 1, z + 1], [x, z + 1]];
      c.forEach(([a, b], k) => { pos.set([a, 0, b], (q * 6 + k) * 3); nor.set([0, 1, 0], (q * 6 + k) * 3); });
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    const t0 = performance.now();
    const out = indexGeometry(g);
    const ms = performance.now() - t0;
    expect(out.index!.count).toBe(n);
    // shared grid corners: about one per quad plus the edges
    expect(out.getAttribute('position').count).toBeLessThan(n / 5);
    expect(ms).toBeLessThan(1500);
  });
});
