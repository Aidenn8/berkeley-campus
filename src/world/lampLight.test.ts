import { describe, expect, it } from 'vitest';
import { createLampMap, encodePool, POOL_GAIN, softenPools, splatLamps } from './lampLight';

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

describe('lamp map', () => {
  const rect = { minX: 0, minZ: 0, maxX: 100, maxZ: 60 }, ground = (x: number, z: number) => 20 + x * 0.1 + z * 0.05;
  const px = (m: ReturnType<typeof createLampMap>) => Array.from(m.texture.image.data as Uint8Array);

  it('is the same however the lamps come in', () => {
    const a = [{ x: 20, z: 20 }, { x: 70, z: 40, strength: 0.6, radius: 14 }], b = [{ x: 24, z: 25 }];
    const one = createLampMap(rect, 1, ground, [0, 64]), two = createLampMap(rect, 1, ground, [0, 64]);
    one.add([...a, ...b]);
    two.add(a); two.add([]); two.add(b);
    expect(px(one)).toEqual(px(two));
    const late = createLampMap(rect, 1, ground, [0, 64]);
    late.add(a); px(late);
    const v = late.texture.version;
    late.add(b);
    expect(late.texture.version).toBeGreaterThan(v); // uploaded again
    expect(px(late)).toEqual(px(one));
  });

  it('holds pool brightness and the height of the ground under the lamps, north row last', () => {
    const m = createLampMap(rect, 1, ground, [0, 64]), p = [{ x: 30.5, z: 10.5 }];
    expect(px(m).every((x) => x === 0)).toBe(true);
    m.add(p);
    const acc = new Float32Array(6000), soft = new Float32Array(6000);
    splatLamps(acc, 100, 60, rect, p); softenPools(acc, soft, 100, 60, 3);
    const at = ((59 - 10) * 100 + 30) * 2, data = px(m);
    expect(data[at]).toBe(Math.max(...data.filter((_, i) => i % 2 === 0)));
    expect((data[at + 1] / 255) * 64).toBeCloseTo(ground(30.5, 10.5), 0);
  });
});
