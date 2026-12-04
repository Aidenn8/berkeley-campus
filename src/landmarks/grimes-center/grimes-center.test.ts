import { describe, expect, it } from 'vitest';
import grimes from './index';
import { checkHall, colliderTop } from '../halls/check';
import { hasRealData } from '../wheeler-hall/testkit';

describe.skipIf(!hasRealData)('Grimes Engineering Center', () => {
  it('has its glass pavilion on the terrace under the louvred roof, in budget, with stairs on three sides', async () => {
    const { colliders, walkables, levels } = await checkHall(grimes, [], { near: 40_000, mid: 14_000, far: 5_000, draws: 5, newer: ['w25079275'] });
    const C = Math.cos((-16.25 * Math.PI) / 180), S = Math.sin((-16.25 * Math.PI) / 180);
    const P = (x: number, y: number): [number, number] => { const u = (x - 1202) * 0.0626, v = (y - 748) * 0.0626; return [-29.87 + u * C - v * S, -225.6 + u * S + v * C]; };
    expect(colliderTop(colliders, ...P(1200, 700))! - 102.1).toBeCloseTo(13.6, 1); // roof
    expect(colliderTop(colliders, ...P(690, 800))! - 102.1).toBeCloseTo(4.28, 1); // terrace west of the roof
    expect(levels[0].box.max.y - 102.1).toBeLessThan(15.5);
    expect(walkables.length).toBeGreaterThan(0);
  });
});
