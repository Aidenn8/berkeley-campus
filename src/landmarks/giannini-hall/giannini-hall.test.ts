import { describe, expect, it } from 'vitest';
import lm from './index';
import { checkHall, colliderTop } from '../halls/check';
import { Frame } from '../halls/kit';
import { hasRealData, walkableHeight } from '../wheeler-hall/testkit';

describe.skipIf(!hasRealData)('Giannini Hall on the shipped data', async () => {
  const built = await checkHall(lm, ['w24025042'], { near: 34_000, mid: 12_000, far: 4_500, draws: 5, shifted: 2.5 });
  const F = new Frame(-402.6272, -160.27, (-28.05 * Math.PI) / 180, 79.64);
  const top = (u: number, v: number): number => (colliderTop(built.colliders, F.x(u, v), F.z(u, v)) ?? 0) - 79.64;

  it('has its roofs at the height of the lidar surface', () => {
    for (const [u, v, h] of [[6, 0, 18.5], [0, -10, 16.6], [12, 10, 16.1], [0, 10, 16.5], [-11, 36, 17.2], [-6, -38, 17.0]])
      expect(Math.abs(walkableHeight(built.walkables, F.x(u, v), F.z(u, v))! - 79.64 - h), `at ${u}, ${v}`).toBeLessThan(0.8);
  });

  it('can be entered up the tiled steps on the court', () => {
    let last = top(-10.4, 0);
    for (let u = -10.4; u < -5.2; u += 0.06) { const t = top(u, 0); expect(t - last).toBeLessThan(0.3); last = t; }
    expect(last).toBeCloseTo(4.5, 1);
  });

  it('has steps before the south-east entrance', () => {
    const a = (-62.2 * Math.PI) / 180, S = new Frame(F.x(5.85, 35.95), F.z(5.85, 35.95), a, 79.64), y = (v: number): number => (colliderTop(built.colliders, S.x(-0.9, v), S.z(-0.9, v)) ?? 0) - 79.64;
    expect(y(2.5)).toBeCloseTo(2.6, 1); expect(y(4.9)).toBeLessThan(2.1);
  });
});
