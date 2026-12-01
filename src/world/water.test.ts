import { describe, expect, it } from 'vitest';
import { channelOffsets, ribbonGeometry } from './water';

describe('creek ribbon fitted to its channel', () => {
  // A creek mapped along z = 0, running east; the real channel (a 1 m deep V) runs along z = 2.
  const h = (x: number, z: number) => 80 - 0.01 * x + Math.min(1, Math.abs(z - 2) * 0.5);
  const pts: [number, number][] = [[0, 0], [60, 0]];

  it('finds the channel bottom beside the mapped line', () => {
    const st = Array.from({ length: 20 }, (_, i) => ({ x: i * 3, z: 0, nx: 0, nz: 1 }));
    const off = channelOffsets(st, h, 3);
    for (const o of off) expect(Math.abs(o - 2)).toBeLessThan(0.3);
  });

  it('centres the water in the channel and pulls the edges in from the banks', () => {
    const g = ribbonGeometry(pts, 2.5, h, 0.12, { snap: 3, bank: 0.12 })!;
    const P = g.getAttribute('position');
    for (let i = 0; i < P.count; i++) {
      const x = P.getX(i), y = P.getY(i), z = P.getZ(i);
      // never more than a few cm under the bank it stands on (no water lying over the slope)
      expect(h(x, z) - y).toBeLessThan(0.15);
      expect(Math.abs(z - 2)).toBeLessThan(1.3);
    }
    expect(g.getAttribute('aEdge').count).toBe(P.count);
  });

  it('leaves the creek dry where a path crosses it', () => {
    const all = ribbonGeometry(pts, 2.5, h, 0.12, { snap: 3 })!;
    const cut = ribbonGeometry(pts, 2.5, h, 0.12, { snap: 3, avoid: (x) => x > 20 && x < 25 })!;
    expect(cut.index!.count).toBeLessThan(all.index!.count);
    const P = cut.getAttribute('position');
    const idx = cut.index!.array;
    for (let t = 0; t < idx.length; t++) {
      const x = P.getX(idx[t]);
      expect(x <= 19.6 || x >= 25.4).toBe(true);
    }
  });
});
