import { describe, expect, it } from 'vitest';
import lm, { FRONT, HALL, LOBBY_ROOF, TOWER } from './index';
import { buildForTest, hasRealData } from '../sproul-hall/testctx';
import { commonChecks, footprintMisfit, stand, walk } from '../south/checks';

describe.skipIf(!hasRealData)('Zellerbach Hall on the shipped data', async () => {
  const built = await buildForTest(lm);
  commonChecks(lm, built, { tris: 45000, far: 12000, calls: 16, farCalls: 10, lamps: [4, 8] });

  it('stands on the footprints of the hall and the playhouse', () => {
    const [, e, n, s] = footprintMisfit(built, 'Zellerbach Hall', 90);
    for (const m of [e, s]) expect(Math.abs(m)).toBeLessThan(1.6); // the flagpoles stand on the parapet
    expect(Math.abs(n)).toBeLessThan(4.2); // the low range in front of the north side
    const [w] = footprintMisfit(built, 'Zellerbach Playhouse', 80);
    expect(Math.abs(w)).toBeLessThan(5); // lower steps west of it in the footprint
  });

  it('you can walk in under the lobby', () => {
    for (const v of [12, 22, 37]) {
      const w = walk(built, [FRONT + 4, v], [FRONT - 4.8, v], stand(built, FRONT + 4, v, 81));
      expect(w.max).toBeLessThan(0.41);
      expect(Math.abs(w.end - 79.85)).toBeLessThan(0.2);
    }
  });

  it('roofs stand at the lidar heights', () => {
    for (const [u, v, y] of [[-145, 25, LOBBY_ROOF], [-165, 25, 99.1], [-189, 25, TOWER.top], [-212, 12, 88.1], [-212, 28, 97.5], [-212, 41, 88.1]]) expect(Math.abs(stand(built, u, v) - y), `${u},${v}`).toBeLessThan(0.6);
  });

  it('you can climb to the doors of the Playhouse from the north, the west and the east', () => {
    for (const [from, to, y0] of [[[-207, -25], [-207, -21], 76.4], [[-203.8, -20], [-212.2, -19], 76.9], [[-212.2, -19], [-209, -7], 78.4], [[-232, -12], [-220, -13], 76.3], [[-182, -14.2], [-200, -14], 77]] as [[number, number], [number, number], number][]) {
      const w = walk(built, from, to, stand(built, from[0], from[1], y0 + 0.3));
      expect(w.max, `${from}`).toBeLessThan(0.41);
      expect(Math.abs(w.end - (to[1] === -21 ? 76.86 : HALL.floor)), `${from}`).toBeLessThan(0.2);
    }
  });
});
