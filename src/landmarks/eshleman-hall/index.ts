/**
 * Eshleman Hall (2015), between Lower Sproul and Bancroft Way.
 *
 * Facts
 * - Student offices and meeting rooms, opened in 2015 in place of the 1965 hall of the same name; part of the Lower
 *   Sproul project by Moore Ruble Yudell with Santos Prescott. https://www.archdaily.com/804376 (photos by Bruce
 *   Damonte and Colins Lozada, looked at only), https://www.berkeley.edu/map/eshleman-hall/
 *
 * Shape and size (plan frame of sproul-hall/frame.ts; heights in metres above sea level)
 * - Plan from the OSM footprint: 70 x 18 m, the plaza side bowed outward, the Bancroft side in three facets that step
 *   out at their west ends. Heights from the 2021 lidar surface: roof 99.9 in the middle rising to 101.7 at the east
 *   end, parapet of the Bancroft wall 96.9, west end stepping down to 95.7, 91.9 and 88.1, plant on the roof to 103.
 * - Five floors of 4.15 m from 79.8 (read off photos against those heights): buff rainscreen with ribbon windows,
 *   sunshades and louvres; glass floors toward the plaza between blue-grey panels; orange undersides; ribbed concrete at
 *   street level; a passage two floors high from Bancroft Way through to the plaza.
 */
import * as THREE from 'three';
import type { Landmark, LandmarkCtx, LandmarkView } from '../types';
import { wx, wz } from '../sproul-hall/frame';
import { Model, Solids, Wall, assemble, southMats, warmGlass, type P3, type UV } from '../south/model';
import { Ground } from '../south/ground';
import { louvre, oriel, railing, relief, text } from '../south/parts';

/** Ground floor, upper floors, parapet of the Bancroft wall. */
export const F1 = 79.8, F2 = 83.95, F3 = 88.1, F4 = 92.25, F5 = 96.4, PAR = 96.95;
/** Passage through the building. */
export const PASS = { u0: -146, u1: -137 };

const BUFF = 0xcabfa8, LINE = 0xa79c86, REVEAL = 0x9a9281, GREY = 0x9b9d9d, FRAME = 0x84898c, PANEL = 0xb9c6d4, WHITE = 0xdfe3e4, ORANGE = 0xd8582a;
const LOUVRE = 0x8c8577, SHADE = 0xb4b5b2, SOFFIT = 0xcdbb98, CONC = 0xb2ada1, RELIEF = 0xaaa493, ROOF = 0xd6d8d6;

const view = (name: string, u: number, v: number, y: number, tu: number, tv: number, ty: number): LandmarkView => ({ name, pos: [wx(u, v), y, wz(u, v)], target: [wx(tu, tv), ty, wz(tu, tv)] });
const views: LandmarkView[] = [
  view('Eshleman Hall from Lower Sproul', -112, 14, 81.5, -124, 58, 89),
  view('Eshleman Hall from Bancroft Way', -166, 99, 80.4, -130, 76, 90),
  view('Eshleman Hall, the street corner', -92, 90, 82, -112, 72, 90),
];

type Row = { y0: number; y1: number; at: [number, number][] };
const ribbon = (floor: number, ...at: [number, number][]): Row => ({ y0: floor + 1.15, y1: floor + 2.95, at });

function build(ctx: LandmarkCtx): THREE.Object3D {
  const k = new Model(), f = new Model(), sol = new Solids(), gr = new Ground(ctx);

  /** Buff wall with ribbon windows, its thin horizontal joints, and a sunshade over every window. */
  const face = (w: Wall, s0: number, s1: number, y0: number, y1: number, rows: Row[], shade = true) => {
    w.punched(k, 'paint', s0, s1, y0, y1, rows, 0.24, BUFF, REVEAL);
    for (const r of rows) for (const [a, b] of r.at) {
      w.glazing(k, f, a, b, r.y0, r.y1, { o: -0.22, glass: 'pale', cols: Math.max(1, Math.round((b - a) / 1.15)), tint: 0x5d6265, bar: 0.07 });
      if (shade) { w.box(k, 'metal', Math.max(s0, a - 0.3), b + 0.4, r.y1 + 0.02, r.y1 + 0.12, 0, 0.75, SHADE, 'flrtb'); for (let s = a; s <= b; s += 1.8) w.box(f, 'metal', s - 0.03, s + 0.03, r.y1 + 0.1, r.y1 + 0.35, 0, 0.5, SHADE, 'lrf'); }
    }
    for (let y = y0 + 0.5; y < y1 - 0.2; y += 0.52) {
      const row = rows.find((r) => y > r.y0 - 0.03 && y < r.y1 + 0.03), gaps = row ? [...row.at].sort((a, b) => a[0] - b[0]) : [];
      let s = s0;
      for (const [a, b] of [...gaps, [s1, s1] as [number, number]]) { w.rect(f, 'paint', s, a, y - 0.014, y + 0.014, 0.006, LINE); s = b; }
    }
  };
  const ORI = { glass: 'pale', frame: FRAME, panel: WHITE, soffit: ORANGE, top: GREY };

  // ---- masses for collision ---------------------------------------------------------------------------------------
  const { u0: P0, u1: P1 } = PASS, low = 74.2;
  const N: UV[] = [[-104.65, 58.6], [-115.2, 59], [-124.6, 57.3], [-138.3, 57.15], [-147.6, 59], [-164.7, 59.1], [-164.8, 60.3], [-171.5, 60.3]];
  const S: UV[] = [[-171.6, 70.1], [-175.6, 69.9], [-175.7, 77], [-158.3, 76.7], [-158.3, 78.9], [-146.05, 77], [-145.8, 78.7], [-125.1, 77], [-125.1, 78.4], [-105, 75.6]];
  const inGround: UV[][] = [
    [[-171.4, 61.5], [-171.4, 75.6], [P0, 75.6], [P0, 60.8], [-164.8, 60.8]],
    [[P1, 60.2], [P1, 75.6], [-126.5, 75.4], [-106.2, 74.3], [-105.8, 60.4], [-115.2, 61.2], [-124.6, 59.6]],
  ];
  for (const g of inGround) sol.poly(g, low, F2, false);
  sol.poly([[-171.4, 60.5], [-171.4, 70], [-175.6, 70], [-175.6, 76.9], [P0, 75.8], [P0, 59.2]], F2 - 0.3, F3, false);
  sol.poly([[P1, 57.3], [P1, 77.8], [-125.1, 77], [-125.1, 78.2], [-105, 75.6], [-104.65, 58.6], [-115.2, 59], [-124.6, 57.3]], F2 - 0.3, F3, false);
  sol.poly([[P0, 58.8], [P0, 69], [P1, 69], [P1, 57.3]], F2 - 0.3, F3, false);
  sol.poly([...N.slice(0, 5), [-159, 59.1], [-159, 76.8], ...S.slice(4)], F3, PAR, true);
  sol.poly([[-159, 59.1], [-168.5, 60.3], [-168.5, 76.8], [-159, 76.8]], F3, 95.8, true);
  sol.poly([[-168.5, 60.3], [-171.5, 60.3], [-171.6, 70], [-168.5, 70]], F3, 95.8, true);
  sol.poly([[-168.5, 70], [-171.6, 70], [-171.6, 76.9], [-168.5, 76.9]], F3, 91.9, true);

  // ---- plaza side -----------------------------------------------------------------------------------------------------
  const n = N.slice(0, -1).map((a, i) => new Wall(a, N[i + 1]));
  // east end: a tall buff wall with ribbon windows; its ribbed base
  relief(k, f, n[0], 0, n[0].len, F1 - 0.4, F2 - 0.25, 0, RELIEF);
  face(n[0], 0, n[0].len, F2, F5, [{ y0: F2 + 0.75, y1: F3 - 0.75, at: [[1.6, n[0].len - 0.02]] }, ribbon(F3, [5.2, n[0].len - 0.02]), ribbon(F4, [4.2, n[0].len - 0.02])], false);
  louvre(f, n[0], 3.2, 5.1, F3 + 1.15, F3 + 2.95, 0, LOUVRE); louvre(f, n[0], 2.2, 4.1, F4 + 1.15, F4 + 2.95, 0, LOUVRE);
  // glass floors with blue-grey panels, the second floor running on under them
  const glass = (w: Wall, floors: [number, number][], o: number) => {
    for (const [a, b] of floors) {
      w.rect(k, 'metal', 0, w.len, a - 0.35, a + 0.75, o, PANEL); w.rect(k, 'metal', 0, w.len, b - 0.4, b, o, PANEL);
      const c = Math.round(w.len / 1.55);
      w.glazing(k, f, 0, w.len, a + 0.75, b - 0.4, { o, glass: 'lobby', cols: c, tint: 0x5c6367, bar: 0.08, out: 0.08, frame: false });
      for (let i = 0; i <= c; i += 2) w.box(f, 'paint', (w.len * i) / c - 0.02, (w.len * i) / c + 0.02, a - 0.35, b, o, o + 0.05, 0x5c6367, 'flr');
    }
  };
  const mid = [n[1], n[2], n[3]];
  for (const w of mid) glass(w, [[F2, F3 - 0.4], [F3, F4 - 0.35], [F4, F5 - 0.35]], 0.35);
  for (const [a, b] of [[N[1], N[2]], [N[2], N[3]], [N[3], N[4]]]) { // ledges over and under the glass
    for (const [y, o, h] of [[F2 - 0.35, 1.1, 0.2], [F3 - 0.42, 0.75, 0.1], [F4 - 0.4, 0.7, 0.1]] as const) { const w = new Wall(a, b); w.box(k, 'metal', -0.15, w.len + 0.15, y, y + h, 0, o, GREY, 'flrtb'); }
  }
  for (const w of [n[1], n[3]]) { const e = w === n[1]; const q = w.P(e ? 0 : w.len, F2, 0), r = w.P(e ? 0 : w.len, F2, 0.35); k.sheet('metal', q, r, [r[0], F5, r[2]], [q[0], F5, q[2]], PANEL); }
  // west part: buff again, down to the sunken service court
  face(n[4], 0, n[4].len, F2, F5, [ribbon(F2, [1.5, 9]), ribbon(F3, [1.5, 11]), ribbon(F4, [1.5, 11])], false);
  relief(k, f, n[4], 0, n[4].len, low, F2, 0, RELIEF);
  face(n[5], 0, n[5].len, low, 95.8, []); face(n[6], 0, n[6].len, low, 95.8, [ribbon(F2, [1, 5.6]), ribbon(F3, [1, 5.6])], false);
  // ground floor toward the plaza: lobby glass set back under an orange ceiling
  {
    const a: UV[] = [[-105.8, 60.4], [-115.2, 61.2], [-124.6, 59.6], [P1, 59.4]], w = [0, 1, 2].map((i) => new Wall(a[i], a[i + 1]));
    relief(k, f, w[0], 0, w[0].len, F1 - 0.4, F2 - 0.2, 0, RELIEF);
    for (const q of w.slice(1)) q.glazing(k, f, 0, q.len, F1 - 0.1, F2 - 0.2, { glass: 'lobby', cols: Math.round(q.len / 1.5), ys: [F1 + 2.4], tint: 0x8d9193, bar: 0.1, out: 0.1 });
    for (const s of [3.5, 8.6]) w[2].box(f, 'paint', s - 1, s + 1, F1, F1 + 2.35, 0.02, 0.14, 0xc3c6c6, 'lrt');
    k.slab('paint', [N[0], N[1], N[2], N[3], [P1, 60.5], [-124.6, 60.5], [-105.8, 62]], F2 - 0.22, F2 - 0.18, ORANGE, { bottom: ORANGE, top: null, sides: false });
    for (const [u, v] of [[-117.5, 59.9], [-124.6, 58.6], [-131, 58.5], [-137.2, 58.4]]) { k.post('paint', u, v, F1 - 0.3, F2 - 0.2, 0.32, 14, CONC); sol.round(u, v, 0.32, F1 - 0.3, F2); }
  }

  // ---- street side ------------------------------------------------------------------------------------------------------
  const s = S.slice(0, -1).map((a, i) => new Wall(a, S[i + 1]));
  const [sN, sW, s1, j1, s2, , s3, j3, s4] = s;
  const G = (u: number) => gr.lowest(u - 4, u + 4, 76, 80) - 0.3;
  // low west block
  face(new Wall([-171.5, 60.3], [-171.6, 70.1]), 0, 9.8, low, 95.8, [ribbon(F2, [1.2, 8.6]), ribbon(F3, [1.2, 8.6])], false);
  face(sN, 0, sN.len, low, F3, []);
  face(sW, 0, sW.len, low, F3, [{ y0: F2 + 0.6, y1: F3 - 0.6, at: [[0.8, sW.len - 0.6]] }], true);
  relief(k, f, s1, 0, 4.2, low, F2, 0, RELIEF);
  s1.glazing(k, f, 4.2, s1.len, F1 - 0.3, F2 - 0.2, { o: -0.3, glass: 'lobby', cols: 9, ys: [F1 + 2.6], tint: 0x55595b, bar: 0.1 });
  s1.rect(k, 'paint', 4.2, s1.len, low, F1 - 0.3, -0.28, CONC);
  face(s1, 0, 4.2, F2, F3, [{ y0: F2 + 0.6, y1: F3 - 0.6, at: [[0.4, 4.0]] }]);
  face(s1, 4.2, s1.len, F2, 91.9, [{ y0: F2 + 0.6, y1: F3 - 0.5, at: [[4.6, s1.len - 0.4]] }, ribbon(F3, [5.4, 11.4])]);
  louvre(f, s1, 11.5, 13.6, F3 + 1.15, F3 + 2.95, 0, LOUVRE);
  face(s1, 7.1, s1.len, 91.9, 95.8, [ribbon(F4, [8.4, 14.5])]);
  face(new Wall([-168.5, 70], [-168.5, 76.85]), 0, 6.85, 91.9, 95.8, []);
  face(new Wall([-171.6, 70.1], [-171.6, 76.9]), 0, 6.8, F3, 91.9, [ribbon(F3, [0.8, 6.2])]);
  face(j1, 0, j1.len, F2, PAR, []);
  // second facet: two floors over a glass corner set back under an orange ceiling
  face(s2, 0, s2.len, F3, PAR, [ribbon(F3, [4.2, 9.2]), ribbon(F4, [4.2, 9.2])]);
  louvre(f, s2, 9.3, 11.6, F3 + 1.15, F3 + 2.95, 0, LOUVRE); louvre(f, s2, 9.3, 11.6, F4 + 1.15, F4 + 2.95, 0, LOUVRE);
  oriel(k, f, s2, 0, 3.9, F3 - 0.2, PAR - 0.2, 0.45, { ...ORI, panels: [[F4 - 0.35, F4 + 0.6], [F5 - 0.4, PAR - 0.2]] });
  {
    const b = new Wall([-158.3, 75.6], [P0, 75.6]);
    b.glazing(k, f, 0, b.len, F1 - 0.2, F2 - 0.3, { glass: 'lobby', cols: 8, ys: [F1 + 2.6], tint: 0x55595b, bar: 0.1 }); b.rect(k, 'metal', 0, b.len, F2 - 0.3, F2 + 0.75, 0.02, WHITE);
    b.glazing(k, f, 0, b.len, F2 + 0.75, F3 - 0.1, { glass: 'lobby', cols: 8, tint: 0x55595b, bar: 0.1 }); b.rect(k, 'paint', 0, b.len, G(-152), F1 - 0.2, 0.02, CONC);
    b.box(k, 'metal', 0, b.len + 0.6, F1 + 2.95, F1 + 3.07, 0.1, 1.2, SHADE);
    const pw = new Wall([P0, 75.6], [P0, 59]); // passage, west wall (faces east)
    relief(k, f, pw, 6.6, pw.len, F1 - 1, F2, 0, RELIEF); pw.glazing(k, f, 0, 6.6, F1 - 0.4, F2 - 0.3, { glass: 'lobby', cols: 4, ys: [F1 + 2.6], tint: 0x55595b, bar: 0.1 });
    relief(k, f, pw, 0, 6.6, F2 - 0.3, F3, 0, RELIEF);
    const pe = new Wall([P1, 59], [P1, 77.9]); // east wall (faces west)
    relief(k, f, pe, 0, 12, F1 - 1, F2, 0, RELIEF); pe.glazing(k, f, 12, pe.len, F1 - 0.4, F2 - 0.2, { glass: 'lobby', cols: 4, ys: [F1 + 2.6], tint: 0x55595b, bar: 0.1 });
    pe.glazing(k, f, 10, pe.len, F2 + 0.5, F3 - 0.2, { glass: 'lobby', cols: 5, tint: 0x55595b, bar: 0.1 }); pe.rect(k, 'metal', 10, pe.len, F2 - 0.2, F2 + 0.5, 0.02, WHITE);
    const pb = new Wall([P0, 69], [P1, 69]); // second floor crossing the passage
    pb.glazing(k, f, 0, pb.len, F2 + 0.2, F3 - 0.2, { glass: 'lobby', cols: 6, tint: 0x55595b, bar: 0.1 }); pb.rect(k, 'metal', 0, pb.len, F2 - 0.3, F2 + 0.2, 0.02, GREY);
    // ceilings
    k.quad('paint', [P0, F2 - 0.3, 58], [P1, F2 - 0.3, 57.4], [P1, F2 - 0.3, 69], [P0, F2 - 0.3, 69], ORANGE);
    k.slab('paint', [[-158.3, 75.6], [-158.3, 78.9], [-146.05, 77], [-145.8, 78.7], [P1, 77.95], [P1, 69], [P0, 69], [P0, 75.6]], F3 - 0.02, F3, ORANGE, { bottom: ORANGE, top: null, sides: false });
    for (const [u, v] of [[-145, 77.5], [-140.4, 72.6], [-139, 77.1]]) { k.post('paint', u, v, F1 - 0.8, F3, 0.48, 18, 0xbdbab2); sol.round(u, v, 0.48, F1 - 0.8, F3); }
  }
  // third facet, over the passage and on to the east
  const q3 = (u: number) => u + 145.8;
  face(new Wall([-146.05, 77], [-145.8, 78.7]), 0, 1.72, F3, PAR, []);
  face(s3, 0, q3(-137), F3, PAR, [ribbon(F4, [0.6, 4.6])]);
  face(s3, q3(-137), s3.len, F2, PAR, [ribbon(F2, [q3(-131.6), q3(-127.6)]), ribbon(F3, [q3(-131.6), q3(-126.4)]), ribbon(F4, [q3(-135.4), q3(-129.5)])]);
  louvre(f, s3, q3(-134.1), q3(-131.8), F2 + 1.15, F2 + 2.95, 0, LOUVRE); louvre(f, s3, q3(-134.1), q3(-131.8), F3 + 1.15, F3 + 2.95, 0, LOUVRE); louvre(f, s3, q3(-129.3), q3(-126.6), F4 + 1.15, F4 + 2.95, 0, LOUVRE);
  oriel(k, f, s3, q3(-140.9), q3(-137.5), F4 - 1.0, PAR + 0.5, 1.2, { ...ORI, panels: [[F5 - 1.1, PAR + 0.5]] });
  oriel(k, f, s3, q3(-137.3), q3(-134.2), F2 - 0.1, F4 + 0.3, 1.0, { ...ORI, panels: [[F3 - 0.6, F3 + 0.6], [F4 - 0.6, F4 + 0.3]] });
  // street level of the third facet: shop glass, then the ribbed wall with the name
  {
    const a = s3.uv(q3(-137), -0.9), b = s3.uv(q3(-133), -0.9), w = new Wall(a, b);
    w.glazing(k, f, 0, w.len, F1 - 0.1, F2 - 0.1, { glass: 'lobby', cols: 3, ys: [F1 + 2.6], tint: 0x55595b, bar: 0.1 }); w.rect(k, 'paint', 0, w.len, G(-135), F1 - 0.1, 0.01, CONC);
    s3.box(k, 'paint', q3(-137), q3(-133), F2 - 0.1, F2, -0.9, 0, ORANGE, 'b');
    relief(k, f, s3, q3(-133), s3.len, G(-129), F2, -0.12, RELIEF);
    text(f, 'paint', s3, 'ESHLEMAN HALL', q3(-129), F1 + 2.35, 0.46, 0.02, 0x262523);
    k.post('paint', s3.P(q3(-135.8), 0, 0.2)[0], s3.P(q3(-135.8), 0, 0.2)[2], G(-136), F2 - 0.1, 0.36, 16, 0xbdbab2); sol.round(s3.P(q3(-135.8), 0, 0.2)[0], s3.P(q3(-135.8), 0, 0.2)[2], 0.36, G(-136), F2);
  }
  face(j3, 0, j3.len, F2, PAR, []);
  // fourth facet
  const q4 = (u: number) => u + 125.1;
  face(s4, 0, s4.len, F2, PAR, [ribbon(F2, [q4(-117.5), q4(-110.5)]), ribbon(F3, [q4(-118.4), q4(-113.4)]), ribbon(F4, [q4(-118.4), q4(-113.4)])]);
  louvre(f, s4, q4(-120.2), q4(-118.6), F3 + 1.15, F3 + 2.95, 0, LOUVRE); louvre(f, s4, q4(-120.2), q4(-118.6), F4 + 1.15, F4 + 2.95, 0, LOUVRE);
  oriel(k, f, s4, q4(-124.9), q4(-120.6), F2 - 0.1, F3 + 0.3, 1.1, { ...ORI, panels: [[F3 - 0.7, F3 + 0.3]] });
  oriel(k, f, s4, q4(-123.6), q4(-120.5), F3 + 0.32, PAR + 0.3, 0.8, { ...ORI, panels: [[F4 - 0.4, F4 + 0.6], [F5 - 0.7, PAR + 0.3]] });
  for (const [a, b, y] of [[-110.6, -107.6, F3], [-110.6, -107.6, F4]] as const) { s4.punched(f, 'paint', q4(a), q4(b), y + 1.14, y + 2.96, [{ y0: y + 1.15, y1: y + 2.95, at: [[q4(a) + 0.02, q4(b) - 0.02]] }], 0.02, BUFF, REVEAL, 0.012); s4.glazing(k, f, q4(a), q4(b), y + 1.15, y + 2.95, { o: 0.02, glass: 'pale', cols: 3, tint: 0x5d6265, bar: 0.07 }); s4.box(k, 'metal', q4(a) - 0.2, q4(b) + 0.3, y + 2.97, y + 3.07, 0, 0.75, SHADE); }
  {
    const a = s4.uv(0, -1.5), b = s4.uv(q4(-110.2), -1.5), w = new Wall(a, b);
    w.glazing(k, f, 0, w.len, F1 - 0.1, F2 - 0.1, { glass: 'lobby', cols: 10, ys: [F1 + 2.6], tint: 0x55595b, bar: 0.1 }); w.rect(k, 'paint', 0, w.len, G(-118), F1 - 0.1, 0.01, CONC);
    s4.box(k, 'paint', 0, q4(-110.2), F2 - 0.1, F2, -1.5, 0, ORANGE, 'b');
    for (const u of [-123.6, -117.2, -111.4]) { const p = s4.uv(q4(u), -0.55); k.post('paint', p[0], p[1], G(u), F2 - 0.05, 0.36, 16, 0xbdbab2); sol.round(p[0], p[1], 0.36, G(u), F2); }
    relief(k, f, s4, q4(-110.2), s4.len, G(-108), F2, 0, RELIEF);
    const r = new Wall(s4.uv(q4(-110.2), -1.5), s4.uv(q4(-110.2), 0)); relief(k, f, r, 0, r.len, G(-110), F2, 0, RELIEF);
    const e = new Wall([-105, 75.6], [-104.65, 58.6]);
    relief(k, f, e, 0, e.len, F1 - 0.4, F2, 0, RELIEF);
    text(f, 'paint', e, '2465', 1.6, F1 + 2.5, 0.42, 0.1, 0x262523);
    face(e, 0, e.len, F2, F5 + 0.02, [ribbon(F3, [0.9, 5.6], [8.2, 12.4]), ribbon(F4, [0.9, 5.6], [8.2, 12.4])]);
    // door of the bridge from the Student Union
    e.glazing(k, f, 13.4, 16.4, F2 - 0.15, F2 + 2.7, { o: 0.03, glass: 'lobby', cols: 2, tint: 0x55595b, bar: 0.1 });
  }

  // ---- top floor, set back from the street, and the roof over it -----------------------------------------------------------
  const roofY = (u: number) => { const t: [number, number][] = [[-159.6, 100.35], [-147, 99.95], [-137, 99.95], [-125, 100.1], [-115, 100.9], [-104.2, 101.75]]; let i = 0; while (i < t.length - 2 && u > t[i + 1][0]) i++; const [a, b] = [t[i], t[i + 1]]; return a[1] + ((b[1] - a[1]) * (u - a[0])) / (b[0] - a[0]); };
  {
    const rN: UV[] = [[-159.6, 58.6], [-147.6, 58.4], [-138.3, 56.6], [-124.6, 56.75], [-115.2, 58.4], [-104.2, 58.1]], rS: UV[] = [[-159.6, 75.5], [-147.6, 76.1], [-138.3, 76.5], [-124.6, 76.5], [-115.2, 75.6], [-104.2, 74.9]], T = 0.5;
    const at = (p: UV, d = 0): P3 => [p[0], roofY(p[0]) + d, p[1]];
    for (let i = 0; i < rN.length - 1; i++) {
      k.quad('paint', at(rS[i]), at(rS[i + 1]), at(rN[i + 1]), at(rN[i]), ROOF); k.quad('paint', at(rN[i], -T), at(rN[i + 1], -T), at(rS[i + 1], -T), at(rS[i], -T), SOFFIT);
      k.quad('metal', at(rS[i], -T), at(rS[i + 1], -T), at(rS[i + 1]), at(rS[i]), GREY); k.quad('metal', at(rN[i + 1], -T), at(rN[i], -T), at(rN[i]), at(rN[i + 1]), GREY);
      const uu = [rN[i][0], rN[i + 1][0]]; sol.poly([rN[i], rS[i], rS[i + 1], rN[i + 1]], F5, Math.max(roofY(uu[0]), roofY(uu[1])) - 0.05, true);
    }
    k.quad('metal', at(rN[0], -T), at(rS[0], -T), at(rS[0]), at(rN[0]), GREY); k.quad('metal', at(rS[5], -T), at(rN[5], -T), at(rN[5]), at(rS[5]), GREY);
    // deck behind the street parapet
    k.slab('paint', [[-159, 59.4], [-158.3, 78.7], [-146.05, 76.9], [-145.8, 78.5], [-125.1, 76.9], [-125.1, 78.2], [-105.1, 75.5], [-105, 59]], F5, F5 + 0.05, 0xb9bab6, { sides: false });
    const up = (w: Wall, gl: [number, number][]) => {
      const top = (x: number) => roofY(w.uv(x)[0]) - T, cut = [0, ...gl.flat(), w.len];
      for (let i = 0; i + 1 < cut.length; i++) {
        const [a, b] = [cut[i], cut[i + 1]]; if (b - a < 0.02) continue;
        const g = i % 2 === 1, y0 = F5;
        if (g) {
          k.quad('lobby', w.P(a, y0 + 0.5, 0), w.P(b, y0 + 0.5, 0), w.P(b, top(b), 0), w.P(a, top(a), 0), 0xffffff); w.rect(k, 'metal', a, b, y0, y0 + 0.5, 0.01, PANEL);
          const c = Math.max(1, Math.round((b - a) / 1.5)); for (let j = 0; j <= c; j++) { const x = a + ((b - a) * j) / c; w.box(f, 'paint', Math.max(a, x - 0.04), Math.min(b, x + 0.04), y0, top(x) - 0.01, 0, 0.08, 0x5c6367, 'flr'); }
        } else k.quad('paint', w.P(a, y0, 0), w.P(b, y0, 0), w.P(b, top(b), 0), w.P(a, top(a), 0), BUFF);
      }
    };
    up(new Wall([-104.9, 74], [-104.9, 59]), [[0.6, 6]]);
    up(n[0], [[8.2, n[0].len]]); for (const w of mid) up(w, [[0, w.len]]);
    up(new Wall([-147.6, 59], [-158.9, 59.1]), [[0, 5]]);
    up(new Wall([-158.9, 59.1], [-158.9, 73.9]), [[8, 14.2]]);
    up(new Wall([-158.9, 73.9], [-104.9, 74]), [[0, 8], [11, 17], [19.5, 27], [31, 38], [40.5, 49]]);
    for (let u = -156; u < -106; u += 8.2) k.post('paint', u, 75.2, F5, roofY(u) - T, 0.14, 8, 0xb4b5b2);
    // plant
    for (const [a, b, c, d, y] of [[-154.5, -151, 68.5, 72.5, 102.1], [-141.3, -137.1, 65, 69.5, 102.4], [-131.2, -124.4, 61.2, 66.3, 102.2], [-129, -124.4, 68.3, 72.6, 102], [-122, -118.9, 68.6, 72, 101.9], [-115.9, -112.4, 68.5, 72, 102.1], [-109, -104.9, 66.6, 72.6, 102.9]]) { k.block('metal', a, roofY((a + b) / 2) - 0.2, c, b, y, d, 0xb6b9ba); k.block('metal', a + 0.5, y, c + 0.5, b - 0.5, y + 0.35, d - 0.5, 0x8f9496); }
    k.quad('metal', [-147.5, 100.12, 68.4], [-144, 100.12, 68.4], [-144, 100.12, 62.6], [-147.5, 100.12, 62.6], 0x2c3850);
  }
  // ---- lower roofs at the west end ----------------------------------------------------------------------------------------------
  for (const [poly, y] of [[[[-159, 59.2], [-171.5, 60.3], [-171.6, 70], [-168.5, 70], [-168.5, 76.8], [-158.4, 76.7]], 95.5], [[[-168.5, 70], [-171.6, 70], [-171.6, 76.9], [-168.5, 76.85]], 91.6], [[[-171.6, 70], [-175.6, 69.9], [-175.7, 77], [-171.6, 76.95]], F3 - 0.3]] as [UV[], number][]) k.slab('paint', poly, y, y + 0.02, 0xc4c6c3, { sides: false });
  k.block('paint', -171.2, 95.4, 63.6, -163.2, 100.2, 69.4, BUFF); k.block('metal', -169.8, 100.2, 64.6, -165, 100.7, 68.6, 0x8f9496); sol.box(-171.2, -163.2, 95.4, 100.2, 63.6, 69.4);
  // cap along the street parapet
  for (const w of [s2, s3, s4]) w.box(k, 'metal', 0, w.len, PAR, PAR + 0.08, -0.35, 0.06, SHADE, 'ftk');
  railing(f, 'metal', [[-168.3, 95.55, 70.2], [-168.3, 95.55, 76.5], [-159, 95.55, 76.4]], 0xb8b6b0, { bars: false });

  // ---- planter walls in front of the passage --------------------------------------------------------------------------------------
  for (const [a, b] of [[-156.8, -146.6], [-138.4, -126.6]] as const) {
    const y = gr.highest(a, b, 79.2, 80.9) + 0.62;
    k.block('paint', a, G((a + b) / 2) - 0.2, 79.3, b, y, 80.8, 0xb9b5aa); k.quad('paint', [a + 0.12, y + 0.005, 80.68], [b - 0.12, y + 0.005, 80.68], [b - 0.12, y + 0.005, 79.42], [a + 0.12, y + 0.005, 79.42], 0x4a3d30);
    for (let u = a + 0.4; u < b - 0.2; u += 0.55) f.add('leaf', new THREE.IcosahedronGeometry(0.3, 0), new THREE.Matrix4().compose(new THREE.Vector3(u, y + 0.14, 80.05 + Math.sin(u * 7) * 0.3), new THREE.Quaternion(), new THREE.Vector3(1, 0.8 + 0.3 * Math.sin(u * 3), 1)), new THREE.Color(0x5f7a3e).multiplyScalar(0.85 + 0.2 * Math.sin(u * 5)));
    sol.box(a, b, G((a + b) / 2) - 0.2, y, 79.3, 80.8);
  }

  // ---- assembly --------------------------------------------------------------------------------------------------------------------------
  const lobby = warmGlass(ctx, 0x31424c, 0.62, 0xffd9a0), pale = warmGlass(ctx, 0x2c3a45, 0.28, 0xffd9a0);
  const group = assemble('eshleman-hall', k, f, { ...southMats(ctx), lobby: lobby.mat, pale: pale.mat }, [-138, 68], 90, 130);
  lobby.bind(group); pale.bind(group);
  sol.register(ctx);
  for (const [u, v, y] of [[-112, 59.6, F2 - 0.5], [-121, 58.8, F2 - 0.5], [-131, 58.2, F2 - 0.5], [-141.5, 63, F2 - 0.6], [-141.5, 74, F3 - 0.5], [-152, 77, F3 - 0.5], [-135, 77.4, F2 - 0.4], [-120.5, 77.2, F2 - 0.4], [-113, 76.4, F2 - 0.4]]) ctx.addLamp(wx(u, v), y, wz(u, v), { intensity: 0.45 });
  return group;
}

const eshlemanHall: Landmark = { id: 'eshleman-hall', name: 'Eshleman Hall', replaces: ['Eshleman Hall'], views, build };

export default eshlemanHall;
