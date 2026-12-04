import { describe, expect, it } from 'vitest';
import type { Building } from '../data/types';
import { createRoofFields, fieldOutline, onRoofField, ROOF_FIELDS } from './roofFields';

// Outlines of the two garages (OSM), world x, z.
const GARAGE: Record<string, [number, number][]> = {
  w1013176600: [[424, -96], [418, -94], [378, -60], [456, 30], [500, -8], [495, -17], [493, -16], [487, -24]],
  w109192577: [[204, 536], [205, 543], [208, 542], [219, 607], [315, 591], [303, 519]],
};
const inside = (r: [number, number][], x: number, z: number) => {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) if (r[i][1] > z !== r[j][1] > z && x < ((r[j][0] - r[i][0]) * (z - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) c = !c;
  return c;
};
const fake = (id: string, eave: number) => ({ id, eave } as Building);

describe('playing fields on garage roofs', () => {
  it('lie within their garages', () => {
    for (const f of ROOF_FIELDS) for (const [x, z] of fieldOutline(f)) {
      const cx = f.x + (x - f.x) * 0.985, cz = f.z + (z - f.z) * 0.985;  // outlines above are rounded to a metre
      expect(inside(GARAGE[f.building], cx, cz), `${f.building} ${x.toFixed(1)} ${z.toFixed(1)}`).toBe(true);
    }
  });
  it('face up, at the height of the roof', () => {
    const m = createRoofFields({ buildings: [fake('w1013176600', 124.12), fake('w109192577', 93.03)] })!;
    const p = m.geometry.getAttribute('position'), ix = m.geometry.getIndex()!;
    for (let i = 0; i < ix.count; i += 3) {
      const [a, b, c] = [ix.getX(i), ix.getX(i + 1), ix.getX(i + 2)];
      const ny = (p.getZ(b) - p.getZ(a)) * (p.getX(c) - p.getX(a)) - (p.getX(b) - p.getX(a)) * (p.getZ(c) - p.getZ(a));
      expect(ny).toBeGreaterThan(0);
    }
    for (let i = 0; i < p.count; i++) expect(Math.min(Math.abs(p.getY(i) - 124.14), Math.abs(p.getY(i) - 93.05))).toBeLessThan(0.02);
    expect(ix.count / 3).toBeLessThan(4000);
  });
  it('need their garage', () => expect(createRoofFields({ buildings: [fake('w1', 3)] })).toBeNull());
  it('clear the survey\'s roof units', () => {
    const world = { buildings: [fake('w109192577', 93)], roofUnits: [{ x: 262, z: 563 }, { x: 262, z: 525 }] };
    createRoofFields(world);
    expect(world.roofUnits).toEqual([{ x: 262, z: 525 }]);
  });
  it('know where they are', () => {
    expect(onRoofField(438, -36)).toBe(true);
    expect(onRoofField(262, 563)).toBe(true);
    expect(onRoofField(262, 525)).toBe(false);
    expect(onRoofField(0, 0)).toBe(false);
  });
});
