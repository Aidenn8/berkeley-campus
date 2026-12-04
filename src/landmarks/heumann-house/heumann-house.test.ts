import { describe, expect, it } from 'vitest';
import house from './index';
import { checkHall, colliderTop } from '../halls/check';
import { hasRealData } from '../wheeler-hall/testkit';

describe.skipIf(!hasRealData)('Judith E. Heumann House', () => {
  it('has the twelve-floor wing, the lift tower and the red wing on pillars, in budget', async () => {
    const { colliders, levels } = await checkHall(house, [], { near: 40_000, mid: 14_000, far: 5_000, draws: 6, newer: ['w1433636686'] });
    const a = (-9.606 * Math.PI) / 180, C = Math.cos(a), S = Math.sin(a), P = (u: number, v: number): [number, number] => [80.63 + u * C - v * S, 667.51 + u * S + v * C];
    expect(colliderTop(colliders, ...P(-30, 0))! - 80.2).toBeCloseTo(39.1, 1); // roof of the long wing
    expect(colliderTop(colliders, ...P(4, 8))! - 80.2).toBeCloseTo(44.8, 1); // lift tower
    expect(colliderTop(colliders, ...P(9, 45))! - 80.2).toBeCloseTo(26.85, 1); // roof of the red wing
    expect(levels[0].box.max.y - 80.2).toBeLessThan(50);
    // the passage under the red wing is open
    const under = (u: number, v: number) => colliders.some((c) => c.kind === 'box' && c.center[1] - c.half[1] < 82 && (() => { const [x, z] = P(u, v), y = c.yaw ?? 0, dx = x - c.center[0], dz = z - c.center[2]; return Math.abs(dx * Math.cos(y) - dz * Math.sin(y)) < c.half[0] && Math.abs(dx * Math.sin(y) + dz * Math.cos(y)) < c.half[2]; })());
    expect(under(9, 45)).toBe(false);
    expect(under(1.9, 37.45)).toBe(true);
  });
});
