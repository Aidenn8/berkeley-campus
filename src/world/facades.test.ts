import { describe, expect, it } from 'vitest';
import { FACADE_FINISH, MAT, ROOF, type Building, type Facade } from '../data/types';
import { facadePieces, SURF } from './facades';

const b: Building = {
  index: 0, id: 'w0', mat: MAT.stucco, roof: ROOF.flat, roofColor: 0x888888, wallColor: 0xddccbb, base: 10, eave: 20, top: 20, levels: 3,
  footprint: [[0, 0], [0, 12], [20, 12], [20, 0]], holes: [], center: [10, 6],
};
// the south wall: a is its west end, c its east end, the street at z > 12
const wall = (o: Partial<Facade>): Facade => ({ building: 0, a: [0, 12], c: [20, 12], n: [0, 1], boxes: [], fine: [], quads: [], polys: [], signs: [], ...o });
const flat = () => 10.5; // the sidewalk is half a metre over the wall's foot

describe('walls described from photos', () => {
  it('places boxes along the wall, above the sidewalk or from the top of the wall', () => {
    const p = facadePieces(wall({ boxes: [5, 4, 5, 2, 0, 0.5, 0xff0000, 10, 1000 - 1, 1000 + 0.5, 20, 0.1, 0.3, 0x00ff00] }), b, flat);
    expect(p.boxes).toHaveLength(2);
    expect(p.boxes[0]).toMatchObject({ x: 5, y: expect.closeTo(15), z: expect.closeTo(12.25), sx: 2, sy: 1, sz: 0.5 });
    expect(p.boxes[0].c[0]).toBeGreaterThan(0.9);
    expect(p.boxes[1].y).toBeCloseTo(19.75);
    expect(p.boxes[1].sy).toBeCloseTo(1.5);
  });

  it('lets what stands on the sidewalk reach into it, for the slope', () => {
    const [q] = facadePieces(wall({ boxes: [5, 0, 3, 2, 0, 0.5, 0xff0000] }), b, flat).boxes;
    expect(q.y - q.sy / 2).toBeLessThan(10);
    expect(q.y + q.sy / 2).toBeCloseTo(13.5);
  });

  it('turns glass into window panes and faces into triangles that look at the street', () => {
    const p = facadePieces(wall({ boxes: [5, 4, 6, 1.5, 0, 0.03, 0x1000000 + 0x20272d], quads: [2, 4, 0.2, 6, 4, 0.2, 6, 7, 0.2, 2, 7, 0.2, 0xa8553a + 0x1000000 * FACADE_FINISH.tile] }), b, flat);
    expect(p.boxes).toHaveLength(0);
    expect(p.panes).toHaveLength(1);
    expect(p.panes[0]).toMatchObject({ x: 5, w: 1.5, h: 2 });
    for (let i = 0; i < p.nor.length; i += 3) expect(Math.hypot(p.nor[i], p.nor[i + 1], p.nor[i + 2])).toBeCloseTo(1, 3);
    for (let i = 0; i < p.pos.length; i += 3) expect(p.pos[i + 2]).toBeGreaterThan(11.9);
    const surfaces = new Set<number>();
    for (let i = 1; i < p.aw.length; i += 2) surfaces.add(p.aw[i]);
    for (const s of surfaces) expect(Object.values(SURF)).toContain(s);
  });

  it('keeps signs as plain text', () => {
    const p = facadePieces(wall({ signs: [{ s: 10, y: 5, o: 0.2, w: 4, h: 0.6, t: 'MOE’S BOOKS', bg: 0x202020, fg: 0xffffff }] }), b, flat);
    expect(p.signs).toHaveLength(1);
    expect(p.signs[0]).toMatchObject({ text: 'MOE’S BOOKS', x: 10 });
  });
});
