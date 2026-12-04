import { describe, expect, it } from 'vitest';
import lm from './index';
import { checkHall, colliderTop } from '../halls/check';
import { Frame } from '../halls/kit';
import { hasRealData, walkableHeight } from '../wheeler-hall/testkit';

describe.skipIf(!hasRealData)('Hearst Field Annex on the shipped data', async () => {
  const built = await checkHall(lm, ['w24025031', 'w24025032', 'w314522129', 'w314522130'], { near: 25_000, mid: 12_000, far: 3_500, draws: 5, shifted: 2.5 });
  const F = new Frame(-28.1204, 291.8441, (-10.809 * Math.PI) / 180, 88.59), top = (u: number, v: number): number => (colliderTop(built.colliders, F.x(u, v), F.z(u, v)) ?? -1e3) - 88.59;

  it('has the four roofs at the height of the lidar surface', () => {
    for (const [u, v, h] of [[-0.2, 4, 7.1], [5, 4, 5.9], [26, -28, 6.2], [26, -33, 4.9], [38, 6, 6.3], [33, 40, 8.5], [33, 46.5, 7.1]]) expect(Math.abs(walkableHeight(built.walkables, F.x(u, v), F.z(u, v))! - 88.59 - h), `at ${u}, ${v}`).toBeLessThan(0.35);
  });

  it('leaves the lawn, the lane and the way to door B open', () => {
    for (const [u, v] of [[16, 5], [20, 20], [52, 0], [53, -20]]) expect(top(u, v), `at ${u}, ${v}`).toBeLessThan(1);
  });
});
