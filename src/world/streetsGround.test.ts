import { describe, expect, it } from 'vitest';
import { buildLaneGraph } from '../traffic/lanes';
import { crossTraffic } from '../traffic/vehicles/testNets';
import { buildGround, KERB_TOP, PLANTER_TO, planStreets, strips, walkCover } from './streetsPlan';

describe('strips of kerb and brick', () => {
  it('joins pieces that go on round a bend', () => {
    const s = strips([0, 0, 2, 0, 0.5, 2, 0, 4, 0.5, 0.5, 4, 0.5, 6, 1.5, 0.5]);
    expect(s).toEqual([{ pts: [[0, 0], [2, 0], [4, 0.5], [6, 1.5]], width: 0.5 }]);
  });
  it('starts anew at sharp corners, gaps and other widths', () => {
    expect(strips([0, 0, 2, 0, 0.5, 2, 0, 2, 3, 0.5]).length).toBe(2);
    expect(strips([0, 0, 2, 0, 0.5, 2.2, 0, 4, 0, 0.5]).length).toBe(2);
    expect(strips([0, 0, 2, 0, 0.5, 2, 0, 4, 0, 0.2]).length).toBe(2);
  });
});

describe('drives that the ground shows itself', () => {
  it('lay no asphalt of their own', () => {
    const t = crossTraffic();
    t.edges[0].kind = 'service';
    const g = buildLaneGraph(t), at = () => 0;
    const tris = (drivesInGround: boolean) => {
      const plan = planStreets(t, g, { heightAt: at, drivesInGround });
      expect(plan.ribbons[0] === null).toBe(drivesInGround);
      return buildGround(plan, at).reduce((a, m) => a + m.index.length, 0);
    };
    expect(tris(true)).toBeLessThan(tris(false));
  });
});

describe('the ground under the sidewalks', () => {
  it('has no grass on kerb and walk, and keeps the planter strip in front of houses', () => {
    const pts: [number, number][] = [[0, 0], [10, 0], [20, 0]]; // the walk lies to the south (z > 0)
    const run = (residential: boolean) => ({ pts, kerb: new Uint8Array([1, 1, 1]), walk: new Float32Array([3, 3, 3]), residential }) as never;
    const town = walkCover({ runs: [run(false)] }), homes = walkCover({ runs: [run(true)] });
    for (const z of [KERB_TOP / 2, 1, 2, 3]) expect(town(7, z)).toBe(true);
    expect(town(7, 3.5) || town(7, -0.5) || town(30, 1)).toBe(false);
    expect(homes(7, KERB_TOP) && homes(7, PLANTER_TO + 0.1) && homes(7, 2.5)).toBe(true);
    expect(homes(7, (KERB_TOP + PLANTER_TO) / 2)).toBe(false);
  });
});
