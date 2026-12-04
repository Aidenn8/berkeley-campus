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

  it('reads the understorey map when the trees pack has one, and does without', async () => {
    expect(w.trees.under).toBeUndefined();
    const t = JSON.parse(JSON.stringify(json)) as WorldFile;
    const packs: Record<string, ArrayBuffer> = {};
    for (const [name, p] of Object.entries(t.packs)) packs[name] = await gunzip(ab(file(p.file)));
    const old = new Uint8Array(packs[t.trees.pack]), more = new Uint8Array(old.length + 6);
    more.set(old);
    more.set([0, 12, 0, 30, 5, 0], old.length);
    packs[t.trees.pack] = more.buffer;
    t.packs[t.trees.pack].arrays.under = { type: 'u8', offset: old.length, length: 6 };
    t.trees.under = { x0: -2, z0: 4, cell: 2, nx: 3, nz: 2 };
    const u = decodeWorld(t, packs, 'https://example.org/').trees.under!;
    expect({ ...u, height: Array.from(u.height) }).toEqual({ x0: -2, z0: 4, cell: 2, nx: 3, nz: 2, height: [0, 12, 0, 30, 5, 0] });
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

  it('traffic and street detail round-trip: road graph, crossings, bus lines, walking graph, doors', () => {
    const t = w.traffic!;
    const e = expected.traffic;
    expect(t).toBeDefined();
    expect(t.nodes.length).toBe(e.nodes.length);
    t.nodes.forEach((n, i) => {
      expect(Math.abs(n.x - e.nodes[i].x)).toBeLessThan(0.051);
      expect(Math.abs(n.z - e.nodes[i].z)).toBeLessThan(0.051);
      expect(Math.abs(n.y - e.nodes[i].y)).toBeLessThan(0.006);
      expect(n.control).toBe(e.nodes[i].control);
    });
    expect(t.edges.length).toBe(e.edges.length);
    t.edges.forEach((g, i) => {
      const x = e.edges[i];
      expect([g.a, g.b, g.lanesAB, g.lanesBA, g.kind, g.parkingAB, g.parkingBA])
        .toEqual([x.a, x.b, x.lanesAB, x.lanesBA, x.kind, x.parkingAB, x.parkingBA]);
      expect(g.points.length).toBe(x.points.length);
      g.points.forEach((p, k) => {
        expect(Math.abs(p[0] - x.points[k][0])).toBeLessThan(0.051);
        expect(Math.abs(p[1] - x.points[k][1])).toBeLessThan(0.051);
      });
      expect(g.speed).toBeCloseTo(x.speed, 1);
      expect(g.width).toBeCloseTo(x.width, 2);
      if (x.name) expect(g.name).toBe(x.name);
      else expect('name' in g).toBe(false);
    });
    t.crossings.forEach((c, i) => {
      const x = e.crossings[i];
      expect([c.edge, c.signal, c.paint]).toEqual([x.edge, x.signal, x.paint]);
      expect(Math.abs(c.x - x.x) + Math.abs(c.z - x.z)).toBeLessThan(0.1);
      expect(c.t).toBeCloseTo(x.t, 4);
      expect(c.width).toBeCloseTo(x.width, 1);
    });
    expect(t.busStops).toEqual(e.busStops);
    expect(t.busRoutes).toEqual(e.busRoutes);
    expect(t.ped.nodes).toBeInstanceOf(Float32Array);
    expect(t.ped.edges).toBeInstanceOf(Uint32Array);
    expect(t.ped.nodes.length).toBe(e.ped.nodes.length);
    t.ped.nodes.forEach((v, i) => expect(Math.abs(v - e.ped.nodes[i])).toBeLessThan(i % 3 === 1 ? 0.006 : 0.051));
    // edges come back sorted by node, each as (lower, higher) with its kind
    const triples = (ed: ArrayLike<number>, kd: ArrayLike<number>) => Array.from({ length: kd.length }, (_, i) => {
      const a = ed[i * 2], b = ed[i * 2 + 1];
      return `${Math.min(a, b)}-${Math.max(a, b)}:${kd[i]}`;
    }).sort();
    expect(triples(t.ped.edges, t.ped.kind)).toEqual(triples(e.ped.edges, e.ped.kind));
    t.entrances.forEach((d, i) => {
      const x = e.entrances[i];
      expect([d.building, d.main]).toEqual([x.building, x.main]);
      expect(Math.abs(d.x - x.x) + Math.abs(d.z - x.z)).toBeLessThan(0.1);
      expect(d.yaw).toBeCloseTo(x.yaw, 3);
    });
    expect(w.details).toEqual(expected.details);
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
        const own = bl.zones?.[s.zone?.[a] ?? 0]; // a wing's walls can face over a lower wing of the same building
        const inside = inRing(own?.ring ?? bl.footprint, cx, cz) && !(own?.holes ?? bl.holes).some((h) => inRing(h, cx, cz));
        if (!inside) outside++;
      }
    }
    // a point 1 m in front of a wall is outside its footprint (its zone's, when it has zones; pitched roofs on very busy outlines use a
    // slightly simplified outline, so allow a small share of misses)
    expect(outside / walls).toBeGreaterThan(0.97);
  });

  it('carries the road and walking networks and street detail with sane counts', () => {
    const t = w.traffic!;
    expect(t).toBeDefined();
    const pack = rj.packs.traffic;
    expect(pack.bytes).toBeLessThan(1_200_000);
    expect(t.nodes.length).toBeGreaterThan(400);
    expect(t.edges.length).toBeGreaterThan(500);
    for (const e of t.edges) {
      expect(e.a).toBeLessThan(t.nodes.length);
      expect(e.b).toBeLessThan(t.nodes.length);
      expect(e.lanesAB + e.lanesBA).toBeGreaterThan(0);
      expect(e.speed).toBeGreaterThan(2);
      expect(e.speed).toBeLessThan(20);
      const [a, b] = [t.nodes[e.a], t.nodes[e.b]];
      expect(Math.hypot(e.points[0][0] - a.x, e.points[0][1] - a.z)).toBeLessThan(0.15);
      const last = e.points[e.points.length - 1];
      expect(Math.hypot(last[0] - b.x, last[1] - b.z)).toBeLessThan(0.15);
    }
    expect(t.edges.filter((e) => (e.lanesAB === 0) !== (e.lanesBA === 0)).length).toBeGreaterThan(100);
    expect(t.nodes.filter((n) => n.control === 'signal').length).toBeGreaterThan(50);
    for (const c of t.crossings) {
      expect(c.edge).toBeLessThan(t.edges.length);
      expect(c.t).toBeGreaterThanOrEqual(0);
      expect(c.t).toBeLessThanOrEqual(1);
    }
    expect(t.crossings.length).toBeGreaterThan(400);
    // bus lines drive connected edges, the right way down one-way streets
    expect(new Set(t.busRoutes.map((r) => r.ref))).toContain('51B');
    for (const r of t.busRoutes) {
      let prev = -1;
      r.edges.forEach((ei, i) => {
        const e = t.edges[ei];
        const [from, to] = r.reversed[i] ? [e.b, e.a] : [e.a, e.b];
        if (prev >= 0) expect(from).toBe(prev);
        expect(r.reversed[i] ? e.lanesBA : e.lanesAB).toBeGreaterThan(0);
        prev = to;
      });
      for (const s of r.stops) expect(r.edges).toContain(t.busStops[s].edge);
    }
    // walking graph: valid indices and kinds, heights on the ground (bridge decks aside)
    const n = t.ped.nodes.length / 3;
    expect(n).toBeGreaterThan(5000);
    expect(t.ped.kind.length).toBe(t.ped.edges.length / 2);
    expect(Math.max(...t.ped.edges)).toBeLessThan(n);
    expect(Math.max(...t.ped.kind)).toBeLessThanOrEqual(5);
    let near = 0;
    for (let i = 0; i < n; i++) {
      const y = t.ped.nodes[i * 3 + 1];
      if (Math.abs(y - w.heightAt(t.ped.nodes[i * 3], t.ped.nodes[i * 3 + 2])) < 0.5) near++;
    }
    expect(near / n).toBeGreaterThan(0.97);
    for (const d of t.entrances) expect(w.buildings[d.building]).toBeDefined();
    expect(t.entrances.length).toBeGreaterThan(200);
    const det = w.details!;
    expect(det.signs.length).toBeGreaterThan(300);
    expect(det.hedges.length + det.beds.length + det.trashCans.length + det.artwork.length).toBeGreaterThan(100);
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

  it('decodes the signed approaches of stop junctions', async () => {
    const realDir = join(dirname(fileURLToPath(import.meta.url)), '../../public/data');
    const rj = JSON.parse(readFileSync(join(realDir, 'world.json'), 'utf8')) as WorldFile;
    if (!rj.traffic?.approaches) return;
    const packs: Record<string, ArrayBuffer> = {};
    for (const [name, p] of Object.entries(rj.packs)) packs[name] = await gunzip(ab(readFileSync(join(realDir, p.file))));
    const w = decodeWorld(rj, packs, 'http://x/');
    const a = w.traffic!.approaches!;
    expect(a.length).toBe(rj.traffic.approaches.length);
    for (const ap of a) {
      expect(['stop', 'yield']).toContain(ap.control);
      const e = w.traffic!.edges[ap.edge];
      expect(e.a === ap.node || e.b === ap.node).toBe(true);
    }
  });
});
