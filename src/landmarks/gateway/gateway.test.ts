import { describe, expect, it } from 'vitest';
import gateway from './index';
import { checkHall, colliderTop } from '../halls/check';
import { hasRealData } from '../wheeler-hall/testkit';

describe.skipIf(!hasRealData)('The Gateway', () => {
  it('stands on its plan, in budget, with the passage open and terrace and roofs at their heights', async () => {
    const { colliders } = await checkHall(gateway, ['w1460048471'], { near: 42_000, mid: 16_000, far: 6_000, draws: 5 });
    // terrace 21.6 and pavilion roofs 28.1 over the ground floor at 79.9
    expect(colliderTop(colliders, -520, -222)! - 79.9).toBeGreaterThan(21);
    expect(colliderTop(colliders, -440, -220)! - 79.9).toBeCloseTo(28.1, 1);
    // nothing stands in the Morgan Bikeway under the building
    for (const z of [-222, -214, -205]) for (const c of colliders) if (c.kind === 'prism' && c.yMin < 82) {
      const p = c.polygon, x = -536;
      let inside = false;
      for (let i = 0, j = p.length - 1; i < p.length; j = i++) if (p[i][1] > z !== p[j][1] > z && x < ((p[j][0] - p[i][0]) * (z - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) inside = !inside;
      expect(inside).toBe(false);
    }
  });
});
