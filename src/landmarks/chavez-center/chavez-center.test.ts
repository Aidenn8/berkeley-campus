import { describe, expect, it } from 'vitest';
import lm, { CAFE, FLOOR, TERRACE } from './index';
import { STRIPS, end, roofTop } from './roof';
import { buildForTest, hasRealData } from '../sproul-hall/testctx';
import { toU, toV } from '../sproul-hall/frame';
import { commonChecks, stand, walk } from '../south/checks';

describe.skipIf(!hasRealData)('Chavez Center on the shipped data', async () => {
  const built = await buildForTest(lm);
  commonChecks(lm, built, { tris: 60000, far: 16000, calls: 20, farCalls: 10, lamps: [8, 16] });

  it('the roof covers the footprint', () => {
    const b = built.world.buildings.find((x) => x.name === lm.replaces[0])!, fu = b.footprint.map(([x, z]) => toU(x, z)), fv = b.footprint.map(([x, z]) => toV(x, z));
    expect(Math.abs(STRIPS[0].a - Math.min(...fu))).toBeLessThan(1.5);
    expect(Math.abs(Math.min(...STRIPS.map((s) => s.v0)) - Math.min(...fv))).toBeLessThan(1.5);
    expect(STRIPS.every((s) => s.b > s.a && end(s) > s.v0)).toBe(true);
    for (const [u, v, y] of [[-97.6, -33.5, 87.71], [-127, -33.5, 87.71], [-119.6, -33.5, 88.88]]) expect(Math.abs(roofTop(STRIPS.find((s) => u > s.a && u < s.b)!, u, v) - y)).toBeLessThan(0.2);
    expect(Math.abs(stand(built, -112.3, -33.5) - 87.75)).toBeLessThan(0.2);
  });

  it('the walkway runs level from Upper Sproul to the terrace, and stairs lead down to Lower Sproul', () => {
    let w = walk(built, [-54, -18], [-104, -18.2], stand(built, -54, -18, 84));
    expect(w.max).toBeLessThan(0.3);
    expect(w.end).toBeCloseTo(FLOOR, 1);
    w = walk(built, [-112, -18.2], [-112, -11.6], FLOOR);
    expect(w.max).toBeLessThan(0.41);
    expect(w.end).toBeCloseTo(TERRACE.y, 1);
    w = walk(built, [-130.8, -15], [-130.8, -6.4], TERRACE.y);
    expect(w.max).toBeLessThan(0.41);
    expect(Math.abs(w.end - 79.95)).toBeLessThan(0.25);
  });

  it('steps lead up to the cafe', () => {
    const w = walk(built, [-53, -30.2], [CAFE.u0 + 0.9, -32], stand(built, -53, -30.2, 84));
    expect(w.max).toBeLessThan(0.41);
    expect(w.end).toBeCloseTo(83.85, 1);
  });
});
