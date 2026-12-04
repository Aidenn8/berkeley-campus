import { describe, expect, it } from 'vitest';
import { growthOn, tuftDensity, valueNoise } from './grass';
import { SURFACE } from './surface';

describe('tuft ground tests', () => {
  it('puts straw tufts on dry grass, lawn tufts on lawns, sparse clumps under trees, nothing on paving', () => {
    for (const c of [SURFACE.lawn, SURFACE.field]) expect(growthOn(c)).toBe('lawn');
    for (const c of [SURFACE.dry, SURFACE.scrub]) expect(growthOn(c)).toBe('dry');
    for (const c of [SURFACE.woodland, SURFACE.creekBank]) expect(growthOn(c)).toBe('wood');
    for (const c of [SURFACE.asphalt, SURFACE.concrete, SURFACE.brick, SURFACE.road, SURFACE.turf, SURFACE.mulch, SURFACE.bare, undefined, null]) expect(growthOn(c)).toBeNull();
  });
});

describe('tuft clumping', () => {
  it('grows in clumps with bare spots, thicker along edges and in shade', () => {
    let lo = 0, hi = 0, sum = 0, sumEdge = 0, sumShade = 0;
    const n = 4000;
    for (let i = 0; i < n; i++) {
      const x = (i % 63) * 0.37, z = Math.floor(i / 63) * 0.41;
      const d = tuftDensity(x, z, 0, 0);
      if (d < 0.15) lo++;
      if (d > 0.7) hi++;
      sum += d;
      sumEdge += tuftDensity(x, z, 1, 0);
      sumShade += tuftDensity(x, z, 0, 1);
    }
    // patchy, not an even carpet: both sparse and dense ground is common
    expect(lo / n).toBeGreaterThan(0.1);
    expect(hi / n).toBeGreaterThan(0.1);
    expect(sumEdge).toBeGreaterThan(sum * 1.3);
    expect(sumShade).toBeGreaterThan(sum * 1.15);
  });

  it('value noise is smooth and in range', () => {
    for (let i = 0; i < 200; i++) {
      const x = i * 0.137, z = i * 0.071;
      const a = valueNoise(x, z), b = valueNoise(x + 0.01, z);
      expect(a).toBeGreaterThanOrEqual(0);
      expect(a).toBeLessThanOrEqual(1);
      expect(Math.abs(a - b)).toBeLessThan(0.05);
    }
  });
});
