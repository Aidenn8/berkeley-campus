import { describe, expect, it } from 'vitest';
import type { World } from '../data/types';
import { sampleHeight } from '../data/load';
import { digCreekBeds } from './creekBed';
import { CREEK_LIFT, creekCrossings, creekRibbon } from './water';

/** A creek running east along z = 20 in a 1 m deep valley, with whatever `hump` adds to the ground. */
function makeWorld(hump: (x: number, z: number) => number, paths: World['paths'] = []): Pick<World, 'terrain' | 'creeks' | 'paths' | 'traffic' | 'heightAt'> {
  const nx = 101, nz = 41, data = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) data[j * nx + i] = 80 - 0.01 * i + Math.min(1, Math.max(0, Math.abs(j - 20) - 1) * 0.5) + hump(i, j);
  const terrain = { x0: 0, z0: 0, cell: 1, nx, nz, data };
  return { terrain, creeks: [{ points: [[2, 20], [98, 20]], width: 2.5 }], paths, traffic: undefined, heightAt: (x, z) => sampleHeight(terrain, x, z) };
}
const within = (a: number, b: number) => (x: number) => x >= a && x <= b;
const shown = (w: ReturnType<typeof makeWorld>, x0: number, x1: number) => {
  const P = creekRibbon(w.creeks[0], w.heightAt, creekCrossings(w))!, pos = P.getAttribute('position'), wet = new Set(Array.from(P.index!.array));
  let n = 0, ok = 0;
  for (let k = 1; k < pos.count; k += 3) {
    if (pos.getX(k) < x0 || pos.getX(k) > x1) continue;
    n++;
    if (wet.has(k) && pos.getY(k) > w.heightAt(pos.getX(k), pos.getZ(k))) ok++;
  }
  return ok / n;
};

describe('creek beds', () => {
  it('digs a low hump out of the bed so the water runs through', () => {
    const w = makeWorld((x) => (within(45, 48)(x) ? 0.5 : 0));
    expect(shown(w, 45, 48)).toBeLessThan(0.4);
    expect(digCreekBeds(w)).toBeGreaterThan(10);
    expect(shown(w, 42, 50)).toBe(1);
    // The ground away from the creek is untouched.
    expect(w.heightAt(46, 25)).toBeCloseTo(80 - 0.46 + 1 + 0.5, 3);
  });

  it('leaves a road fill and a path that crosses at ground level alone', () => {
    const fill = makeWorld((x) => (within(40, 52)(x) ? 2 : 0));
    digCreekBeds(fill);
    expect(fill.heightAt(46, 20)).toBeCloseTo(81.54, 2);
    const path = makeWorld((x) => (within(44, 48)(x) ? 0.4 : 0), [{ kind: 'footway', width: 3, points: [[46, 0], [46, 40]] }] as unknown as World['paths']);
    digCreekBeds(path);
    expect(path.heightAt(46, 20)).toBeCloseTo(79.94, 2);
  });

  it('changes nothing where the water already shows', () => {
    const w = makeWorld(() => 0), before = w.terrain.data.slice();
    digCreekBeds(w);
    for (let i = 0; i < before.length; i++) expect(before[i] - w.terrain.data[i]).toBeLessThan(CREEK_LIFT);
  });
});
