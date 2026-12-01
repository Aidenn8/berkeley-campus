import { describe, expect, it } from 'vitest';
import { isDryTexel, isLawnTexel, isWoodTexel, tuftDensity, valueNoise } from './grass';

const hex = (h: number): [number, number, number] => [(h >> 16) & 255, (h >> 8) & 255, h & 255];

describe('tuft ground tests', () => {
  it('puts straw tufts on dry grass only, not on dirt paths, paving or lawns', () => {
    expect(isDryTexel(...hex(0xcdb36a))).toBe(true); // dryGrass
    expect(isDryTexel(...hex(0xb99a6c))).toBe(false); // dirt
    expect(isDryTexel(...hex(0xe6dccb))).toBe(false); // footway
    expect(isDryTexel(...hex(0xddd3c1))).toBe(false); // plaza
    expect(isDryTexel(...hex(0x86b552))).toBe(false); // lawn
    expect(isLawnTexel(...hex(0xcdb36a))).toBe(false);
    expect(isLawnTexel(...hex(0x86b552))).toBe(true);
  });
});

describe('tuft clumping', () => {
  it('knows the woodland floor and creek bank texels', () => {
    expect(isWoodTexel(...hex(0x5d6b3c))).toBe(true); // woodland
    expect(isWoodTexel(...hex(0x55613f))).toBe(true); // creekBank
    expect(isWoodTexel(...hex(0x86b552))).toBe(false); // lawn
    expect(isWoodTexel(...hex(0xe6dccb))).toBe(false); // footway
  });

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
