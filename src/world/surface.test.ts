import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { classOfSurface } from './plants';
import { classIn, packTexel, SURFACE, SURFACE_COLORS, SURFACE_COUNT, SURFACE_REACH, surfaceAxes, surfacePalette, unpackTexel, type SurfaceId } from './surface';

describe('ground surface data', () => {
  it('packs class, direction and distance into two bytes and back', () => {
    const b = new Uint8Array(2);
    for (let cls = 0; cls < SURFACE_COUNT; cls++) {
      for (const dir of [0, 3, 4, 17, 31]) for (const dist of [0, 1, 40, 63]) {
        packTexel(cls, dir, dist, b, 0);
        expect(unpackTexel(b, 0)).toEqual({ cls, dir, dist: (dist * SURFACE_REACH) / 63 });
      }
    }
  });

  it('agrees with the bake on class numbers and colours', () => {
    const py = readFileSync('pipeline/bake/surfaces.py', 'utf8');
    const list = py.slice(py.indexOf('CLASSES = ['), py.indexOf(']', py.indexOf('CLASSES = ['))).match(/"(\w+)"/g)!.map((s) => s.slice(1, -1));
    expect(list).toHaveLength(SURFACE_COUNT);
    list.forEach((name, i) => expect(SURFACE[name as keyof typeof SURFACE], name).toBe(i));
    const pal = JSON.parse(readFileSync('pipeline/palette.json', 'utf8')) as Record<string, string>;
    expect(Object.keys(pal).sort()).toEqual([...list].sort());
    for (const name of list) expect(`#${SURFACE_COLORS[name as keyof typeof SURFACE].toString(16).padStart(6, '0')}`, name).toBe(pal[name]);
    expect(surfacePalette()).toHaveLength(SURFACE_COUNT);
  });

  it('finds the class under a point and clamps at the tile edge', () => {
    const tile = { url: '', surface: '', x0: 10, z0: 20, x1: 12, z1: 22 };
    const data = new Uint8Array(4 * 4 * 2);
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) packTexel(i < 2 ? SURFACE.lawn : SURFACE.brick, 0, 5, data, (j * 4 + i) * 2);
    const s = { tile, size: 4, data };
    expect(classIn(s, 10.1, 21)).toBe(SURFACE.lawn);
    expect(classIn(s, 11.1, 21)).toBe(SURFACE.brick);
    expect(classIn(s, 12.4, 23)).toBe(SURFACE.brick);
  });

  it('turns the bake directions into unit vectors and every class into a plant class', () => {
    const a = surfaceAxes([0, 90]);
    expect(a[0].x).toBeCloseTo(1);
    expect(a[1].y).toBeCloseTo(1);
    expect(a).toHaveLength(32);
    for (let c = 0; c < SURFACE_COUNT; c++) expect(classOfSurface(c as SurfaceId)).toBeTruthy();
    expect(classOfSurface(SURFACE.lawn)).toBe('lawn');
    expect(classOfSurface(SURFACE.asphalt)).toBe('footway');
  });
});
