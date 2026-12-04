import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import stadium from './index';
import { checkHall } from '../halls/check';
import { hasRealData, walkableHeight } from '../wheeler-hall/testkit';
import { Frame } from '../halls/kit';

const F = new Frame(-612, 352, (-9.7 * Math.PI) / 180, 65.9);

describe.skipIf(!hasRealData)('Edwards Stadium', () => {
  it('has both stands on their footprints, in budget, with the seats at the measured heights', async () => {
    const { walkables, obj } = await checkHall(stadium, ['w109189912', 'w109189909'], { near: 60_000, mid: 22_000, far: 8_000 });
    // lidar over the track (65.9): west stand 5.5 twelve metres up the rows, east stand 8.6 at eighteen
    for (const [u, h] of [[-59.7, 5.5], [65.2, 8.6]]) expect(Math.abs(walkableHeight(walkables, F.x(u, 20), F.z(u, 20))! - 65.9 - h)).toBeLessThan(0.5);
    // no slit where the side walls meet the outer walls: looking at each corner from outside, 15 cm in, there is concrete
    for (const [side, low, high] of [[-1, [-75.9, 81.4], [-58.4, 64.2]], [1, [-76, 84], [-58.3, 64.5]]] as const) for (const e of [0, 1]) {
      for (const [v, d, h] of [[low[e], 17.6, 5], [high[e], 25.3, 11.5]]) {
        const u = side * (47.5 + d), z = v + (e ? 0.15 : -0.15);
        const from = new THREE.Vector3(F.x(u + side * 4, z), 65.9 + h, F.z(u + side * 4, z)), dir = new THREE.Vector3(F.x(u, z), 65.9 + h, F.z(u, z)).sub(from);
        const hit = new THREE.Raycaster(from, dir.normalize(), 0, 4.8).intersectObject(obj, true)[0];
        expect(hit, `corner ${side} ${v}`).toBeTruthy();
      }
    }
  });
});
