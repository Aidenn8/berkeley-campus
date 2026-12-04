import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { decodeWorld, gunzip, sampleHeight, type WorldFile } from '../data/load';
import { gridRect, makeRenderHeights } from './heights';
import { splitShell } from './shellFilter';
import { worldColliders } from './colliders';
import { fillerTowers } from './horizon';
import { SF_TOWERS, GOLDEN_GATE, BAY_BRIDGE } from './horizonData';
import { fillGrove, GROVE_PLACE_ID, pointInPolygon } from './grove';
import { creekCrossings, creekLevels, creekRibbon } from './water';
import { digCreekBeds } from './creekBed';

const real = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'public', 'data');
let hasReal = false;
try { readFileSync(join(real, 'world.json')); hasReal = true; } catch { /* not built yet */ }
const ab = (b: Buffer) => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;

describe.skipIf(!hasReal)('world view on the shipped data', async () => {
  const rj = JSON.parse(readFileSync(join(real, 'world.json')).toString()) as WorldFile;
  const packs: Record<string, ArrayBuffer> = {};
  for (const [name, p] of Object.entries(rj.packs)) packs[name] = await gunzip(ab(readFileSync(join(real, p.file))));
  const w = decodeWorld(rj, packs, 'https://example.org/data/');

  it('joins the lidar core and the outer DEM without a seam on all four edges', () => {
    const h = makeRenderHeights(w, 40);
    const c = gridRect(w.terrain);
    let worst = 0;
    for (let t = 0.02; t < 1; t += 0.02) {
      const x = c.minX + (c.maxX - c.minX) * t, z = c.minZ + (c.maxZ - c.minZ) * t;
      worst = Math.max(worst,
        Math.abs(h.at(x, c.minZ) - h.at(x, c.minZ - 0.05)), Math.abs(h.at(x, c.maxZ) - h.at(x, c.maxZ + 0.05)),
        Math.abs(h.at(c.minX, z) - h.at(c.minX - 0.05, z)), Math.abs(h.at(c.maxX, z) - h.at(c.maxX + 0.05, z)));
    }
    expect(worst).toBeLessThan(0.1);
  });

  it('the ground-map tiles cover the whole lidar core (the outer ring is cut out under them)', () => {
    const c = gridRect(w.terrain);
    const minX = Math.min(...w.ground.map((g) => g.x0)), maxX = Math.max(...w.ground.map((g) => g.x1));
    const minZ = Math.min(...w.ground.map((g) => g.z0)), maxZ = Math.max(...w.ground.map((g) => g.z1));
    expect(minX).toBeLessThanOrEqual(c.minX - 40);
    expect(maxX).toBeGreaterThanOrEqual(c.maxX + 40);
    expect(minZ).toBeLessThanOrEqual(c.minZ - 40);
    expect(maxZ).toBeGreaterThanOrEqual(c.maxZ + 40);
  });

  it('drops exactly the triangles of a replaced building', () => {
    const named = w.buildings.find((b) => b.name === 'Wheeler Hall') ?? w.buildings[0];
    const chunk = w.shells.find((s) => s.bid.includes(named.index))!;
    let own = 0;
    for (let t = 0; t < chunk.index.length; t += 3) if (chunk.bid[chunk.index[t]] === named.index) own++;
    named.landmark = 'test';
    const s = splitShell(w.buildings, chunk);
    named.landmark = undefined;
    expect(s.dropped).toBe(own);
  });

  it('registers a collider for every building, lamp, bench and tall tree', () => {
    const { counts } = worldColliders(w);
    expect(counts.buildings).toBe(w.buildings.length);
    expect(counts.lamps).toBe(w.points.lamps.length);
    expect(counts.trees).toBeGreaterThan(w.trees.count * 0.9);
  });

  it('puts the skyline and bridge towers in the right places: towers on land, bridge piers in the Bay', () => {
    for (const t of SF_TOWERS) expect(w.heightAt(t.x, t.z)).toBeGreaterThan(1);
    for (const t of fillerTowers((x, z) => w.heightAt(x, z))) expect(w.heightAt(t.x, t.z)).toBeGreaterThan(2.5);
    for (const id of ['W2', 'W3', 'W5', 'W6']) {
      const p = BAY_BRIDGE.west.find((q) => q.id === id)!;
      expect(w.heightAt(p.x, p.z)).toBeLessThan(1);
    }
    // Golden Gate towers are 1,275 m apart (main span 1,280 m between tower centres).
    expect(Math.hypot(GOLDEN_GATE.north.x - GOLDEN_GATE.south.x, GOLDEN_GATE.north.z - GOLDEN_GATE.south.z)).toBeCloseTo(1280, -1);
  });

  it('has the Eucalyptus Grove standing: the data\'s own gums, or 70–90 filled in where the data has only a few trees', () => {
    const place = w.places.find((p) => p.id === GROVE_PLACE_ID)!;
    expect(place.polygon!.length).toBeGreaterThan(5);
    const t = fillGrove(w, place.polygon!);
    let data = 0;
    for (let i = 0; i < w.trees.count; i++) if (pointInPolygon(w.trees.x[i], w.trees.z[i], place.polygon!)) data++;
    if (data > 12) {
      expect(t.length).toBe(0);
      return;
    }
    expect(t.length).toBeGreaterThanOrEqual(70);
    expect(t.length).toBeLessThanOrEqual(90);
    for (const a of t) expect(pointInPolygon(a.x, a.z, place.polygon!)).toBe(true);
  });

  it('keeps Strawberry Creek from climbing over road fills (Eshleman Road, West Circle, Sather Gate)', () => {
    let worst = 0;
    for (const c of w.creeks) {
      const st: [number, number, number][] = [];
      let along = 0;
      for (let i = 0; i < c.points.length - 1; i++) {
        const [ax, az] = c.points[i], [bx, bz] = c.points[i + 1];
        const L = Math.hypot(bx - ax, bz - az);
        const n = Math.max(1, Math.ceil(L / 1.5));
        for (let k = st.length ? 1 : 0; k <= n; k++) st.push([ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n, along + (L * k) / n]);
        along += L;
      }
      const g = st.map(([x, z]) => w.heightAt(x, z));
      const { level, covered } = creekLevels(g, st.map((p) => p[2]));
      // Visible water never stands more than a few decimetres above the ground under it.
      for (let i = 0; i < st.length; i++) if (!covered[i]) worst = Math.max(worst, level[i] - g[i]);
    }
    expect(worst).toBeLessThan(0.35);
  });

  it('shows the creek through campus as a stream, not puddles, once its bed is dug', () => {
    const terrain = { ...w.terrain, data: w.terrain.data.slice() };
    const dug = { ...w, terrain, heightAt: (x: number, z: number) => sampleHeight(terrain, x, z) };
    digCreekBeds(dug);
    const crossing = creekCrossings(dug);
    let n = 0, ok = 0;
    for (const c of dug.creeks) {
      const g = creekRibbon(c, dug.heightAt, () => false);
      if (!g) continue;
      const P = g.getAttribute('position'), wet = new Set(Array.from(g.index!.array));
      for (let k = 1; k < P.count; k += 3) {
        const x = P.getX(k), z = P.getZ(k);
        if (x < -700 || x > 300 || z < -300 || z > 300 || crossing(x, z)) continue;
        n++;
        if (wet.has(k) && P.getY(k) > dug.heightAt(x, z)) ok++;
      }
    }
    expect(n).toBeGreaterThan(800);
    expect(ok / n).toBeGreaterThan(0.93);
  });
});
