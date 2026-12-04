import { describe, expect, it } from 'vitest';
import garage from './index';
import { checkHall, colliderTop } from '../halls/check';
import { hasRealData } from '../wheeler-hall/testkit';

describe.skipIf(!hasRealData)('Bancroft Parking Structure', () => {
  it('has level decks, the sloping west side, the raised north end and the lift tower, in budget', async () => {
    // the outline of the old garage in public/data is larger: the new one comes with the next bake
    const { colliders, walkables, levels } = await checkHall(garage, [], { near: 40_000, mid: 14_000, far: 5_000, draws: 5, newer: ['w24025044'] });
    const a = (-9.71 * Math.PI) / 180, C = Math.cos(a), S = Math.sin(a), P = (u: number, v: number): [number, number] => [183.1 + u * C - v * S, 272.13 + u * S + v * C];
    expect(colliderTop(colliders, ...P(5, 35.2))! - 91.6).toBeCloseTo(24.49, 1); // parapet on Bancroft Way
    expect(colliderTop(colliders, ...P(5, -35.2))! - 91.6).toBeCloseTo(27.83, 1); // one storey higher at the north end
    expect(colliderTop(colliders, ...P(-16, -25))! - 91.6).toBeCloseTo(33.5, 0); // lift tower
    expect(levels[0].box.max.y - 91.6).toBeLessThan(34.2);
    expect(walkables.length).toBeGreaterThan(0);
  });
});
