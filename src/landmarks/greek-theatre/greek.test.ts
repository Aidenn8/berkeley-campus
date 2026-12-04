import { describe, expect, it } from 'vitest';
import { checkHall, colliderTop } from '../halls/check';
import { hasRealData, walkableHeight } from '../wheeler-hall/testkit';
import { LAWN, PLAZA_Y } from './bowl';
import greek from './index';
import { W2 } from './stage';

/** World point at an angle from the axis (degrees, positive to the south-east) and a distance from the middle of the orchestra. */
const at = (a: number, r: number) => W2(Math.sin((a * Math.PI) / 180) * r, Math.cos((a * Math.PI) / 180) * r);

describe('greek-theatre', () => {
  it('has a lawn of nine kerbs that rise to the wall', () => {
    expect(LAWN.r + LAWN.n * LAWN.dr).toBeCloseTo(LAWN.wall, 1);
    expect(LAWN.y + LAWN.n * LAWN.dy).toBeLessThan(PLAZA_Y);
  });

  it.skipIf(!hasRealData)('stands within budget, and one can walk from the orchestra over the lawn to the plaza', async () => {
    const b = await checkHall(greek, [], { near: 22500, mid: 7500, far: 3000, draws: 3, shifted: 4 });
    const y = (a: number, r: number) => walkableHeight(b.walkables, ...at(a, r));
    // Seats at the lidar heights (128.2 m half way up, 132.8 m on the walk), then the lawn and the plaza.
    expect(Math.abs(y(0, 30)! - 128.2)).toBeLessThan(1);
    expect(Math.abs(y(40, 41)! - 132.8)).toBeLessThan(0.3);
    for (const a of [-16, -8, 8, 16]) {
      const r0 = Math.abs(a) === 16 ? 40 : 44.5; // from the walk one gets up by the two flights only
      let last = y(a, r0)!;
      for (let r = r0 + 0.5; r < 59.6; r += 0.5) {
        const h = y(a, r);
        expect(h, `lawn at ${a} degrees, ${r} m`).not.toBeNull();
        expect(h! - last, `step at ${a} degrees, ${r} m`).toBeLessThan(0.75);
        last = h!;
      }
      expect(Math.abs(y(a, 62)! - PLAZA_Y)).toBeLessThan(0.1);
    }
    // The wall at the top stops you, the steps through it do not.
    expect(colliderTop(b.colliders, ...at(8, LAWN.wall + 0.15))).toBeGreaterThan(PLAZA_Y + 0.9);
    expect(colliderTop(b.colliders, ...at(16, LAWN.wall + 0.15)) ?? -Infinity).toBeLessThan(PLAZA_Y);
    // The stage deck at its lidar height, and the ways in past both ends of the stage wall are open.
    expect(colliderTop(b.colliders, ...W2(0, -13))).toBeCloseTo(122.8, 0);
    for (const s of [-1, 1]) for (let v = -24; v < -8; v += 2) expect(colliderTop(b.colliders, ...W2(s * 25.6, v)) ?? -Infinity, `way in at u ${s * 25.6}, v ${v}`).toBeLessThan(124);
  });
});
