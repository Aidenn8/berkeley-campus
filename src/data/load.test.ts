import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { decodeGrid, decodeWorld, gunzip, loadWorld, resolveUrl, sampleHeight, type WorldFile } from './load';
import type { World } from './types';

const dir = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'tiny');
const file = (p: string) => readFileSync(join(dir, p));
const json = JSON.parse(file('world.json').toString()) as WorldFile;
const expected = JSON.parse(file('expected.json').toString());

function ab(b: Buffer): ArrayBuffer {
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
}

async function decodeFixture(): Promise<World> {
  const packs: Record<string, ArrayBuffer> = {};
  for (const [name, p] of Object.entries(json.packs)) packs[name] = await gunzip(ab(file(p.file)));
  return decodeWorld(json, packs, 'https://example.org/game/data/');
}

describe('decodeGrid (pred16)', () => {
  it('inverts a hand-made residual stream, including 16-bit wrap-around', () => {
    // q = [[0, 65535], [1, 2]] -> residuals [[0, -1], [1, 2 - (1 + 65535 - 0)]] (mod 2^16)
    const res = [0, -1, 1, 2 - (1 + 65535 - 0)];
    const zz = res.map((r) => {
      const s = ((r & 0xffff) << 16) >> 16; // to int16
      return ((s << 1) ^ (s >> 15)) & 0xffff;
    });
    const lo = Uint8Array.from(zz.map((v) => v & 0xff));
    const hi = Uint8Array.from(zz.map((v) => v >> 8));
    expect(Array.from(decodeGrid(lo, hi, 2, 2, 0, 1))).toEqual([0, 65535, 1, 2]);
  });
});

describe('decodeWorld on the tiny fixture', async () => {
  const w = await decodeFixture();

  it('terrain and outer grids match the source heights within half a quantisation step', () => {
    expect(w.terrain.nx * w.terrain.nz).toBe(expected.terrain.data.length);
    expected.terrain.data.forEach((v: number, i: number) => expect(Math.abs(w.terrain.data[i] - v)).toBeLessThan(0.0101));
    expected.outer.data.forEach((v: number, i: number) => expect(Math.abs(w.outer.data[i] - v)).toBeLessThan(0.0501));
  });

  it('heightAt is bilinear on the core, falls back to the outer grid, and is never NaN', () => {
    const g = w.terrain;
    // a cell centre returns that cell's value
    expect(w.heightAt(g.x0 + 3 * g.cell, g.z0 + 2 * g.cell)).toBeCloseTo(g.data[2 * g.nx + 3], 5);
    // midway between two cells is their mean
    const mid = (g.data[5 * g.nx + 7] + g.data[5 * g.nx + 8]) / 2;
    expect(w.heightAt(g.x0 + 7.5 * g.cell, g.z0 + 5 * g.cell)).toBeCloseTo(mid, 5);
    // outside the core: the outer grid (sea floor west of x = -150 is negative)
    expect(w.heightAt(200, 0)).toBeCloseTo(sampleHeight(w.outer, 200, 0), 5);
    expect(w.heightAt(-250, 0)).toBeLessThan(0);
    // outside everything: open water
    expect(w.heightAt(1e6, -1e6)).toBe(0);
    for (const [x, z] of [[0, 0], [-10, -8], [10, 8], [100, 100], [-299, 299], [5e4, 5e4]]) {
      expect(Number.isFinite(w.heightAt(x, z))).toBe(true);
    }
  });

  it('shell chunks decode to the baked vertices (positions within the 16-bit quantisation)', () => {
    expect(w.shells.length).toBe(expected.shells.length);
    w.shells.forEach((s, k) => {
      const e = expected.shells[k];
      const nv = e.vertices;
      expect(s.position.length).toBe(nv * 3);
      expect(s.normal.length).toBe(nv * 3);
      expect(s.uv.length).toBe(nv * 2);
      expect(s.mat.length).toBe(nv);
      expect(s.part.length).toBe(nv);
      expect(s.bid.length).toBe(nv);
      expect(Array.from(s.index)).toEqual(e.index);
      expect(Array.from(s.part)).toEqual(e.part);
      expect(Array.from(s.bid)).toEqual(e.bid);
      expect(Array.from(s.mat)).toEqual(e.mat);
      for (let i = 0; i < 3; i++) {
        const tol = (s.max[i] - s.min[i]) / 65535 + 1e-4;
        for (let v = 0; v < nv; v++) expect(Math.abs(s.position[v * 3 + i] - e.position[v * 3 + i])).toBeLessThan(tol);
      }
      for (let v = 0; v < nv * 3; v++) expect(Math.abs(s.normal[v] - e.normal[v])).toBeLessThan(0.02);
      for (let v = 0; v < nv * 2; v++) expect(Math.abs(s.uv[v] - e.uv[v])).toBeLessThan(0.03);
      expect(Math.max(...s.index)).toBeLessThan(nv);
    });
  });

  it('walls face outward, roofs face up, and footprints are counter-clockwise seen from above', () => {
    for (const s of w.shells) {
      for (let v = 0; v < s.bid.length; v++) {
        const b = w.buildings[s.bid[v]];
        if (s.part[v] === 0) {
          const out = (s.position[v * 3] - b.center[0]) * s.normal[v * 3] + (s.position[v * 3 + 2] - b.center[1]) * s.normal[v * 3 + 2];
          expect(out).toBeGreaterThan(0);
        } else if (s.part[v] === 1) {
          expect(s.normal[v * 3 + 1]).toBeGreaterThan(0);
        }
      }
      // triangle winding agrees with the stored normals (front faces outward / up)
      for (let t = 0; t < s.index.length; t += 3) {
        const [a, b, c] = [s.index[t], s.index[t + 1], s.index[t + 2]];
        const p = (i: number) => [s.position[i * 3], s.position[i * 3 + 1], s.position[i * 3 + 2]];
        const [pa, pb, pc] = [p(a), p(b), p(c)];
        const u = [pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]], q = [pc[0] - pa[0], pc[1] - pa[1], pc[2] - pa[2]];
        const n = [u[1] * q[2] - u[2] * q[1], u[2] * q[0] - u[0] * q[2], u[0] * q[1] - u[1] * q[0]];
        const dot = n[0] * s.normal[a * 3] + n[1] * s.normal[a * 3 + 1] + n[2] * s.normal[a * 3 + 2];
        expect(dot).toBeGreaterThan(0);
      }
    }
    for (const b of w.buildings) {
      let area = 0;
      const f = b.footprint;
      for (let i = 0; i < f.length; i++) { const [ax, az] = f[i], [bx, bz] = f[(i + 1) % f.length]; area += ax * bz - bx * az; }
      expect(area).toBeLessThan(0);
    }
  });

  it('building table, trees, vectors and places come through', () => {
    expect(w.buildings.map((b) => b.name)).toEqual(['Flat Hall', 'Hip Hall']);
    expect(w.buildings[1].roof).toBe(1);
    expect(w.buildings[0].mat).toBe(2);
    expect(w.trees.count).toBe(3);
    expected.trees.x.forEach((v: number, i: number) => {
      expect(w.trees.x[i]).toBeCloseTo(v, 2);
      expect(w.trees.z[i]).toBeCloseTo(expected.trees.z[i], 2);
      expect(w.trees.y[i]).toBeCloseTo(expected.trees.y[i], 2);
      expect(w.trees.height[i]).toBeCloseTo(expected.trees.height[i], 2);
      expect(w.trees.radius[i]).toBeCloseTo(expected.trees.radius[i], 1);
      expect(w.trees.species[i]).toBe(expected.trees.species[i]);
    });
    expect(w.points.lamps[0]).toEqual([1.5, 2.5]);
    expect(w.creeks[0].points.length).toBeGreaterThanOrEqual(2);
    expect(w.ponds[0].level).toBeCloseTo(79.85, 2);
    expect(w.paths.map((p) => p.kind).sort()).toEqual(['footway', 'road']);
    expect(w.places[0].berkeleyTime).toBe(true);
    expect(w.meta.attributions.join(' ')).toContain('OpenStreetMap');
  });

  it('ground tile URLs are resolved against the data base folder', () => {
    expect(w.ground[0].url).toBe('https://example.org/game/data/ground/ground_0_0.webp');
  });
});

describe('resolveUrl', () => {
  it('joins absolute and relative bases', () => {
    expect(resolveUrl('https://a.b/x/data', 'world.json')).toBe('https://a.b/x/data/world.json');
    expect(resolveUrl('https://a.b/x/data/', 'ground/g.webp')).toBe('https://a.b/x/data/ground/g.webp');
  });
});

describe('loadWorld', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('fetches world.json and the packs under base, with monotonic progress ending at 1', async () => {
    const requested: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => {
      requested.push(url);
      const rel = url.replace('https://example.org/data/', '');
      const body = file(rel);
      // stream in two chunks so progress has intermediate values
      const half = Math.floor(body.length / 2);
      const stream = new ReadableStream<Uint8Array>({
        start(c) { c.enqueue(new Uint8Array(body.subarray(0, half))); c.enqueue(new Uint8Array(body.subarray(half))); c.close(); },
      });
      return new Response(stream, { status: 200 });
    });
    const seen: number[] = [];
    const w = await loadWorld('https://example.org/data/', (f) => seen.push(f));
    expect(requested[0]).toBe('https://example.org/data/world.json');
    expect(requested).toContain('https://example.org/data/terrain.bin.gz');
    expect(seen[0]).toBe(0);
    expect(seen[seen.length - 1]).toBe(1);
    for (let i = 1; i < seen.length; i++) expect(seen[i]).toBeGreaterThanOrEqual(seen[i - 1]);
    expect(seen.length).toBeGreaterThan(4);
    expect(w.buildings.length).toBe(2);
    expect(w.ground[0].url).toBe('https://example.org/data/ground/ground_0_0.webp');
  });

  it('rejects with a clear error when a file is missing', async () => {
    vi.stubGlobal('fetch', async () => new Response('nope', { status: 404 }));
    await expect(loadWorld('https://example.org/data/')).rejects.toThrow(/404/);
  });
});

const real = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'public', 'data');
let hasReal = false;
try { readFileSync(join(real, 'world.json')); hasReal = true; } catch { /* not built yet */ }

describe.skipIf(!hasReal)('the shipped world (public/data)', async () => {
  const rj = JSON.parse(readFileSync(join(real, 'world.json')).toString()) as WorldFile;
  const packs: Record<string, ArrayBuffer> = {};
  for (const [name, p] of Object.entries(rj.packs)) packs[name] = await gunzip(ab(readFileSync(join(real, p.file))));
  const w = decodeWorld(rj, packs, 'https://example.org/data/');

  it('stays under the 20 MB download budget and lists every file with its size', () => {
    let total = readFileSync(join(real, 'world.json')).length;
    for (const f of rj.files) {
      expect(readFileSync(join(real, f.path)).length).toBe(f.bytes);
      total += f.bytes;
    }
    expect(total).toBeLessThan(20_000_000);
  });

  it('has the Campanile at the origin, about 94 m tall', () => {
    const c = w.buildings.find((b) => b.name === 'The Campanile (Sather Tower)')!;
    expect(Math.hypot(c.center[0], c.center[1])).toBeLessThan(0.5);
    expect(c.top - c.base).toBeGreaterThan(92);
    expect(c.top - c.base).toBeLessThan(96);
  });

  it('heightAt is finite everywhere and plausible on campus and in the Bay', () => {
    for (let x = -40000; x <= 20000; x += 2500) for (let z = -26000; z <= 26000; z += 2500) {
      expect(Number.isFinite(w.heightAt(x, z))).toBe(true);
    }
    const glade = w.heightAt(-137, -123); // Memorial Glade
    expect(glade).toBeGreaterThan(80);
    expect(glade).toBeLessThan(100);
    expect(w.heightAt(-9000, 0)).toBeLessThanOrEqual(0); // the Bay off Berkeley
  });

  it('every shell vertex belongs to a building and walls face out of the footprint', () => {
    const inRing = (r: [number, number][], x: number, z: number) => {
      let inside = false;
      for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
        const [xi, zi] = r[i], [xj, zj] = r[j];
        if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
      }
      return inside;
    };
    let walls = 0, outside = 0;
    for (const s of w.shells) {
      expect(s.index.length % 3).toBe(0);
      for (let v = 0; v < s.bid.length; v++) expect(w.buildings[s.bid[v]]).toBeDefined();
      for (let t = 0; t < s.index.length; t += 3) {
        const a = s.index[t], b = s.index[t + 1], c = s.index[t + 2];
        if (s.part[a] !== 0) continue;
        const bl = w.buildings[s.bid[a]];
        const cx = (s.position[a * 3] + s.position[b * 3] + s.position[c * 3]) / 3 + s.normal[a * 3];
        const cz = (s.position[a * 3 + 2] + s.position[b * 3 + 2] + s.position[c * 3 + 2]) / 3 + s.normal[a * 3 + 2];
        walls++;
        const inside = inRing(bl.footprint, cx, cz) && !bl.holes.some((h) => inRing(h, cx, cz));
        if (!inside) outside++;
      }
    }
    // a point 1 m in front of a wall is outside its footprint (pitched roofs on very busy outlines use a
    // slightly simplified outline, so allow a small share of misses)
    expect(outside / walls).toBeGreaterThan(0.97);
  });

  it('places carry a caption and a source, and Berkeley Time has destinations', () => {
    expect(w.places.length).toBeGreaterThanOrEqual(40);
    for (const p of w.places) {
      expect(p.caption.length).toBeGreaterThan(0);
      expect(p.source.startsWith('https://')).toBe(true);
    }
    expect(w.places.filter((p) => p.berkeleyTime).length).toBeGreaterThanOrEqual(20);
  });
});

describe('gunzip', () => {
  it('passes through bytes a server already inflated (Content-Encoding: gzip)', async () => {
    const plain = new Uint8Array([1, 2, 3, 4, 5]).buffer;
    expect(new Uint8Array(await gunzip(plain))).toEqual(new Uint8Array([1, 2, 3, 4, 5]));
  });
});
