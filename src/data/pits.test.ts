import { describe, expect, it } from 'vitest';
import { fillPits } from './pits';

const flat = (n: number, h = 10) => new Float32Array(n * n).fill(h);

describe('fillPits', () => {
  it('fills a two-cell pit to the surrounding ground', () => {
    const d = flat(9);
    d[4 * 9 + 4] = 8;
    d[5 * 9 + 4] = 8.5;
    expect(fillPits(d, 9, 9)).toBe(2);
    expect(d[4 * 9 + 4]).toBe(10);
    expect(d[5 * 9 + 4]).toBe(10);
  });
  it('keeps a ditch running across the grid', () => {
    const d = flat(9);
    for (let z = 0; z < 9; z++) d[z * 9 + 4] = 9;
    expect(fillPits(d, 9, 9)).toBe(0);
    expect(d[4 * 9 + 4]).toBe(9);
  });
  it('keeps gentle dips and slopes', () => {
    const d = new Float32Array(81);
    for (let z = 0; z < 9; z++) for (let x = 0; x < 9; x++) d[z * 9 + x] = x * 0.5;
    d[4 * 9 + 4] -= 0.3;
    expect(fillPits(d, 9, 9)).toBe(0);
  });
});
