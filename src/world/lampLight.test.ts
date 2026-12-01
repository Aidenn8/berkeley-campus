import { describe, expect, it } from 'vitest';
import { encodePool, POOL_GAIN, softenPools } from './lampLight';

describe('lamp pool softening', () => {
  it('keeps the total light and spreads a sharp pool into a soft tail', () => {
    const w = 41, h = 41;
    const src = new Float32Array(w * h);
    src[20 * w + 20] = 1;
    const out = new Float32Array(w * h);
    softenPools(src, out, w, h, 3);
    const sum = out.reduce((a, b) => a + b, 0);
    expect(sum).toBeCloseTo(1, 4);
    // Still peaks at the lamp, falls off symmetrically, reaches beyond the box radius (two passes).
    expect(out[20 * w + 20]).toBeGreaterThan(out[20 * w + 23]);
    expect(out[20 * w + 23]).toBeCloseTo(out[20 * w + 17], 6);
    expect(out[20 * w + 25]).toBeGreaterThan(0);
    expect(out[20 * w + 28]).toBe(0);
  });

  it('passes the input through with no radius', () => {
    const src = new Float32Array([0, 1, 2, 3]);
    const out = new Float32Array(4);
    softenPools(src, out, 2, 2, 0);
    expect(Array.from(out)).toEqual([0, 1, 2, 3]);
  });
});

describe('lamp pool encoding', () => {
  it('stores sqrt(gain x saturation) so the squared sample lights linearly in the saturation', () => {
    expect(encodePool(0)).toBe(0);
    const v = 0.7;
    expect(encodePool(v) ** 2).toBeCloseTo(POOL_GAIN * (1 - Math.exp(-1.6 * v)), 6);
    expect(encodePool(100)).toBeLessThanOrEqual(1);
    expect(encodePool(-1)).toBe(0);
  });
});
