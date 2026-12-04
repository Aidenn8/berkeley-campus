import { describe, expect, it } from 'vitest';
import { FINISH, MAT, PART, ROOF, ROOF_KIND, type Building, type FacadeLook } from '../data/types';
import { facadeCode, lookRow, lookTable, LOOK_ROW_GLSL } from './looks';
import { linearRGB } from './glsl';
import { wallColorFor, shopStreetColor } from './buildings';
import { classify, houseStyle, styleFromPhoto } from './houses';
import { facadeParams } from './buildingDetail';

const look = (o: Partial<FacadeLook> = {}): FacadeLook => ({
  finish: FINISH.brick, bay: 3.6, ww: 0.36, wb: 0.24, wt: 0.78, plinth: 0.8, corn: 0.7, edge: 0.3, depth: 0.2,
  trim: 0xcfc6b4, base: 0x806050, frame: 0xd8d2c4, panes: 2, transom: 0.5, surround: 1, cornice: 1, fins: 0, ...o,
});
const house = (o: Partial<Building> = {}): Building => ({
  index: 0, id: 'w7', mat: MAT.generic, roof: ROOF.gabled, roofColor: 0x55504b, wallColor: 0xcfc8ba, base: 10, eave: 16, top: 19, levels: 2,
  footprint: [[300, 600], [312, 600], [312, 611], [300, 611]], holes: [], center: [306, 605.5], ...o,
});

describe('curated looks', () => {
  it('packs material, part and look into one exact float', () => {
    for (const m of [0, 3, 7]) for (const p of [PART.wall, PART.roof]) for (const k of [0, 1, 170, 1023]) {
      const c = Math.fround(facadeCode(m, p, k));
      expect([c % 8, Math.floor(c / 8) % 4, Math.floor(c / 32)]).toEqual([m, p, k]);
    }
  });

  it('gives buildings with the same look one row and keeps row 0 for none', () => {
    const a = look(), b = look({ bay: 5, glass: 0x1c2c3a, spandrel: 0xa5523e, surround: 2 });
    const t = lookTable([{}, { look: a }, { look: b }, { look: a }]);
    expect([t.row({}), t.row({ look: a }), t.row({ look: b })]).toEqual([0, 1, 2]);
    const d = t.texture.image.data as Float32Array;
    const row = 7 * 4;
    expect(d.slice(0, row).every((v) => v === 0)).toBe(true);
    expect(d[2 * row]).toBe(5);
    expect(d[2 * row + 5 * 4 + 3]).toBe(3); // spandrel + surround
    expect(Array.from(d.slice(2 * row + 24, 2 * row + 28))).toEqual([...linearRGB(0x1c2c3a).map(Math.fround), 1]);
  });

  it('rows that meet the base course or the cornice are trimmed, not dropped', () => {
    const k = look({ wb: 0.1, wt: 0.9, plinth: 1, corn: 0.5 }); // floors of 4 m: windows 0.4 to 3.6
    const near = (row: [number, number] | null, want: [number, number]) => { row!.forEach((v, i) => expect(v).toBeCloseTo(want[i], 6)); };
    near(lookRow(k, 4, 12, 0), [1.15, 3.6]);
    near(lookRow(k, 4, 12, 1), [4.4, 7.6]);
    near(lookRow(k, 4, 12, 2), [8.4, 11.45]);
    near(lookRow({ ...k, plinth: 4.2 }, 4, 12, 0), [0.4, 3.6]); // a whole floor of base course keeps its windows
    near(lookRow({ ...k, plinth: 3.2 }, 4, 12, 0), [0.4, 3.0]); // ends below it
    expect(lookRow(k, 4, 9.5, 2)).toBeNull(); // no room under the cornice
    expect(lookRow({ ...k, wb: 0.3, wt: 0.3 }, 4, 12, 1)).toBeNull(); // a blank wall
    const p = facadeParams({ ...house({ levels: 1, eave: 13 }), look: look({ wb: 0.1, wt: 0.94, plinth: 0.8, corn: 0.1 }) }, 0.3);
    expect(p.floors.length).toBe(1); // a greenhouse is glass, not a shed
    expect(LOOK_ROW_GLSL).toContain('0.40 * rowLen');
  });

  it('building detail uses the look\'s window layout as given', () => {
    const p = facadeParams({ ...house(), look: look({ bay: 4.4 }) }, 0.3);
    expect(p.bay).toBeCloseTo(4.4, 5);
    expect(p.style.ww).toBe(0.36);
  });
});

describe('unnamed buildings', () => {
  it('keeps walls that were seen, paints the others', () => {
    const b = { mat: MAT.stucco, wallColor: 0x998877 } as const;
    expect(wallColorFor({ ...b, wallSeen: true }, 0.4)).toEqual(linearRGB(0x998877));
    expect(shopStreetColor({ ...b, wallSeen: true }, 0.4)).toEqual(linearRGB(0x998877));
  });

  it('curated houses are left alone', () => {
    expect(classify(house())).toBe('house');
    expect(classify(house({ look: look() }))).toBeNull();
  });

  it('house styles follow the roof and wall in the photo', () => {
    const share = (b: Partial<Building>, north = false) => {
      const n: Record<string, number> = {};
      for (let i = 0; i < 200; i++) { const s = styleFromPhoto(house(b), north, (i + 0.5) / 200) ?? 'none'; n[s] = (n[s] ?? 0) + 1 / 200; }
      return n;
    };
    expect(share({}).none).toBeCloseTo(1);
    expect(share({ roofKind: ROOF_KIND.tile, roofColor: 0xa0583f }).stucco).toBeGreaterThan(0.8);
    expect(share({ roofKind: ROOF_KIND.shingle, roofColor: 0x7a5a44 }).shingle).toBeGreaterThan(0.45);
    expect(share({ roofKind: ROOF_KIND.shingle, roofColor: 0x7a5a44 }, true).shingle).toBeGreaterThan(0.6);
    expect(share({ wallSeen: true, wallColor: 0x6b4a2f }).shingle).toBeGreaterThan(0.7);
    expect(share({ wallSeen: true, wallColor: 0xe8e2d4 }).shingle ?? 0).toBe(0);
  });

  it('a tile roof in the photo keeps its colour; a pale flat one becomes grey shingles', () => {
    const t = houseStyle(house({ roofKind: ROOF_KIND.tile, roofColor: 0xa0583f }), 'house');
    expect([t.roof, t.tiled]).toEqual([0xa0583f, true]);
    const f = houseStyle(house({ roof: ROOF.flat, roofKind: ROOF_KIND.membrane, roofColor: 0xd0cfc8 }), 'house');
    expect(f.tiled).toBe(false);
    expect((f.roof >> 8) & 255).toBeLessThan(0x90);
  });
});
