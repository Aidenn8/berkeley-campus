/**
 * Blocks of flats between the houses, by type (Building.flats, from pipeline/bake/lots.py): the parts that tell one from the
 * other, on the walls that face a street. The walls, windows and colours are the facade shader's (the flats-* kits of styles.json).
 *
 * - dingbat: the 1950s-70s stucco box over parking: carports and garage doors between posts, balconies or an open gallery,
 *   aluminium sliders, a shake or plaster band at the roof;
 * - fifties: the plain walk-up: a thin roof slab, a recessed stair with its landings, a few small balconies;
 * - prewar: the 1910s-20s block: stacks of square or canted bays, or a fire escape, a moulding on brackets, a hood at the door;
 * - medit: plaster under a clay tile eave, iron balconets, a tiled hood;
 * - revival: pitched roof, corner boards, shutters, a portico on columns;
 * - infill: 1990s-2020s: coloured volumes in front of the wall, metal balconies, a gate at the foot.
 *
 * Everything is a box in building detail's instanced lists, so it costs no draws and only exists near the camera.
 */
import { ROOF, type FlatsType } from '../data/types';
import { hash1, linearRGB } from './glsl';
import {
  BAND, SURF, runPoint, runWindows, type BuildingStyle, type DoorSpec, type PieceList, type RGB, type SegmentGrid, type WallRun, type WindowCell,
} from './buildingDetail';

/** A street side of a building: a point on the wall and its outward normal. */
export interface StreetSide { x: number; z: number; nx: number; nz: number }

export interface FlatsPlan {
  type: FlatsType;
  /** The parts it has, when photos show it: words from the tables below; otherwise seeded picks. */
  parts?: string;
  /** Street sides, the front first. */
  sides: StreetSide[];
}

export interface PieceApi {
  /** A box on a run: centred at u, v0..v1 above the base, o0..o1 out of the wall. */
  box(band: number, r: WallRun, u: number, v0: number, v1: number, w: number, o0: number, o1: number, c: RGB, surf: number): void;
  /** A box anywhere (world centre, yaw, size along the run / up / out). */
  raw(band: number, x: number, y: number, z: number, yaw: number, sx: number, sy: number, sz: number, c: RGB, surf: number): void;
  layers: PieceList[];
  heightAt(x: number, z: number): number;
  /** Shop fronts on a run. */
  shops?(r: WallRun): readonly { u0: number; u1: number; top: number }[];
}

/**
 * The sides of a footprint that look on a street: the edge nearest one, and an edge round the corner when that is as near to
 * another. `roads` holds named streets only.
 */
export function streetSides(ring: readonly (readonly [number, number])[], roads: Pick<SegmentGrid, 'nearest'>, reach = 26): StreetSide[] {
  let area = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) area += ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
  const sg = area > 0 ? 1 : -1;
  const edges: (StreetSide & { d: number; len: number })[] = [];
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, az] = ring[j], [bx, bz] = ring[i];
    const len = Math.hypot(bx - ax, bz - az);
    if (len < 3.5) continue;
    const nx = (sg * (bz - az)) / len, nz = (-sg * (bx - ax)) / len, x = (ax + bx) / 2, z = (az + bz) / 2;
    const d = roads.nearest(x + nx * 2, z + nz * 2, reach + 8);
    // A side wall's middle is farther from the street than points in front of it: look whether the street lies ahead.
    const ahead = roads.nearest(x + nx * 6, z + nz * 6, reach + 8);
    if (d < reach && (ahead < d - 2 || ahead < 0.5)) edges.push({ x, z, nx, nz, d, len });
  }
  edges.sort((a, b) => a.d - 0.1 * Math.min(a.len, 20) - (b.d - 0.1 * Math.min(b.len, 20)));
  const front = edges[0];
  if (!front) return [];
  const out: StreetSide[] = [{ x: front.x, z: front.z, nx: front.nx, nz: front.nz }];
  const other = edges.find((e) => Math.abs(e.nx * front.nx + e.nz * front.nz) < 0.35 && e.d < Math.max(front.d + 5, 11) && e.len > 5);
  if (other) out.push({ x: other.x, z: other.z, nx: other.nx, nz: other.nz });
  return out;
}

/** The runs on a street side: parallel to it and within `depth` of its line. */
export function sideRuns(runs: readonly WallRun[], side: StreetSide, depth = 5): WallRun[] {
  return runs.filter((r) => r.nx * side.nx + r.nz * side.nz > 0.96
    && Math.abs((r.x0 - side.x) * side.nx + (r.z0 - side.z) * side.nz) < depth && r.u1 - r.u0 > 2);
}

const scale = (c: RGB, k: number): RGB => [Math.min(1, c[0] * k), Math.min(1, c[1] * k), Math.min(1, c[2] * k)];
const IN = -0.03;
/** Walls that start higher than this stand on a lower roof. */
const FOOT = 0.06;
const GLASS: RGB = [0.09, 0.12, 0.15];
const IRON: RGB = [0.045, 0.045, 0.05];
const ALU: RGB = [0.46, 0.47, 0.47];
const WHITE: RGB = [0.78, 0.76, 0.71];
const SHADE: RGB = [0.018, 0.018, 0.02];
const SHAKE = linearRGB(0x6b4a33);
const TILE = linearRGB(0xa8583c);
const TILE_LIT = linearRGB(0xbb6b49);
const SHUTTERS = [0x2f4436, 0x24303c, 0x5a2b26, 0x3a3a38].map(linearRGB);
const ACCENTS = [0xb65b35, 0x7b3e2c, 0xc79a4b, 0x47606b, 0x5f6b4c, 0x8c8f8e, 0x3f4547, 0xa97142].map(linearRGB);
const BOARDS = [0x7a5a3e, 0x5d4632, 0x8a7458, 0x4f5a55, 0xa4906f].map(linearRGB);
const CARS = [0x9fa4a8, 0x2c3138, 0x7c1f1c, 0xd8d8d4, 0x31496a, 0x6d675c].map(linearRGB);

/** Window columns of a run from a floor up: [column, its cells bottom to top]. */
function columns(cells: readonly WindowCell[], from = 1): WindowCell[][] {
  const m = new Map<number, WindowCell[]>();
  for (const c of cells) if (c.floor >= from) { const l = m.get(c.col); if (l) l.push(c); else m.set(c.col, [c]); }
  return [...m.values()].map((l) => l.sort((a, b) => a.floor - b.floor)).sort((a, b) => a[0].uc - b[0].uc);
}

const seeded = (index: number) => (k: number) => hash1(index * 389 + k * 6007);

/** Blocks of the 1910s-20s without bays: about half of them have a fire escape on the front. */
export const hasFireEscape = (plan: FlatsPlan, index: number, levels: number): boolean => (plan.parts !== undefined ? plan.parts.includes('escape')
  : plan.type === 'prewar' && levels >= 3 && seeded(index)(2) >= BAYS && seeded(index)(6) < 0.5);
const BAYS = 0.62;

/** The street pieces of a block of flats. */
export function flatsPieces(plan: FlatsPlan, s: BuildingStyle, runs: readonly WallRun[], doors: readonly DoorSpec[], api: PieceApi): void {
  const { b, p } = s;
  const { box } = api;
  const ground = runs.filter((r) => (r.bottom ?? 0) <= FOOT);
  const faces = plan.sides.map((sd) => sideRuns(ground, sd));
  const front = faces[0] ?? [];
  const street = faces.flat();
  if (!street.length) return;
  const rr = seeded(b.index);
  /** Has it this part? Known from photos, or else the seeded pick. */
  const has = (word: string, else_: boolean) => (plan.parts !== undefined ? plan.parts.includes(word) : else_);
  const wall = s.wall, wh = p.wh, fh = p.fh, top = wh + Math.max(0, s.parapet);
  const trim: RGB = p.look ? linearRGB(p.look.trim) : WHITE;
  const flat = b.roof === ROOF.flat;
  const shops = (r: WallRun) => api.shops?.(r) ?? [];
  /** Top of the shop fronts (glass, fascia and sign) within w about u: what stands out of the wall there starts above them. */
  const shopTop = (r: WallRun, u: number, w: number) => shops(r).reduce((m, h) => (u + w / 2 > h.u0 - 0.3 && u - w / 2 < h.u1 + 0.3 ? Math.max(m, h.top) : m), -Infinity);
  /** The floors of a window column whose foot (`below` under the floor line) clears the shops. */
  const aboveShops = (r: WallRun, col: WindowCell[], w: number, below: number) => {
    const t = col.length ? shopTop(r, col[0].uc, w) : -Infinity;
    return col.filter((c) => c.floor * fh - below > t + 0.05);
  };
  const gAt = (r: WallRun, u: number, o = 0.6) => { const [x, z] = runPoint(r, u, o); return api.heightAt(x, z) - b.base; };
  const near = (r: WallRun, u: number, half: number) => doors.some((d) => d.run === r && Math.abs(d.u - u) < half + d.w / 2 + 0.3);
  const main = [...front].sort((x, y) => (y.u1 - y.u0) - (x.u1 - x.u0))[0] ?? street[0];
  const floors = p.floors.filter((f) => f.floor >= 1);
  const level = street.filter((r) => r.level);

  // A slab along the top of the street walls.
  const along = (rs: readonly WallRun[], v0: number, v1: number, o: number, c: RGB, surf: number, o0 = IN) => {
    for (const r of rs) box(BAND.run, r, (r.u0 + r.u1) / 2, v0, v1, r.u1 - r.u0 + Math.max(0, o) * 2, o0, o, c, surf);
  };
  type Rail = 'bars' | 'solid' | 'glass' | 'board';
  const rails = (r: WallRun, uc: number, w: number, y: number, dep: number, kind: Rail, c: RGB, h = 1.0) => {
    if (kind === 'solid' || kind === 'board') {
      box(BAND.run, r, uc, y, y + h, w, dep - 0.1, dep, c, SURF.paint);
      for (const sg of [-1, 1]) box(BAND.run, r, uc + sg * (w / 2 - 0.05), y, y + h, 0.1, IN, dep, c, SURF.paint);
      if (kind === 'board') for (let k = 1; k < 4; k++) box(BAND.frame, r, uc, y + (h * k) / 4 - 0.012, y + (h * k) / 4 + 0.012, w, dep - 0.01, dep + 0.012, scale(c, 0.6), SURF.paint);
      return;
    }
    box(BAND.trim, r, uc, y + h - 0.06, y + h, w, dep - 0.06, dep, c, SURF.metal);
    for (const sg of [-1, 1]) {
      box(BAND.trim, r, uc + sg * (w / 2 - 0.02), y + h - 0.06, y + h, 0.04, IN, dep, c, SURF.metal);
      box(BAND.trim, r, uc + sg * (w / 2 - 0.02), y, y + h, 0.045, dep - 0.05, dep, c, SURF.metal);
    }
    if (kind === 'glass') { box(BAND.trim, r, uc, y + 0.08, y + h - 0.06, w - 0.1, dep - 0.04, dep - 0.02, [0.2, 0.27, 0.28], SURF.glass); return; }
    box(BAND.trim, r, uc, y + 0.08, y + 0.11, w, dep - 0.045, dep - 0.015, c, SURF.metal);
    const n = Math.min(40, Math.round(w / 0.2));
    for (let k = 1; k < n; k++) box(BAND.frame, r, uc - w / 2 + (w * k) / n, y + 0.1, y + h - 0.06, 0.018, dep - 0.04, dep - 0.02, c, SURF.metal);
    for (const sg of [-1, 1]) for (let o = 0.2; o < dep - 0.1; o += 0.2) box(BAND.frame, r, uc + sg * (w / 2 - 0.02), y, y + h - 0.06, 0.018, o, o + 0.02, c, SURF.metal);
  };
  /** A balcony over a window: slab, rail, and the window made a glass door down to the slab. */
  const balcony = (r: WallRun, c: WindowCell, w: number, dep: number, kind: Rail, col: RGB, slab: RGB = scale(wall, 0.98), thick = 0.16) => {
    const y = c.floor * fh + 0.02;
    if (!aboveShops(r, [c], w, thick).length) return;
    if (c.uc - w / 2 < r.u0 + 0.05 || c.uc + w / 2 > r.u1 - 0.05) w = 2 * Math.min(c.uc - r.u0 - 0.05, r.u1 - 0.05 - c.uc);
    if (w < 1.3) return;
    box(BAND.run, r, c.uc, y - thick, y, w, IN, dep, slab, SURF.stone);
    const dw = Math.min(w - 0.4, c.w + 0.25);
    box(BAND.trim, r, c.uc, y, c.v1 + 0.02, dw, IN, 0.025, GLASS, SURF.glass);
    box(BAND.trim, r, c.uc, c.v1 + 0.02, c.v1 + 0.08, dw + 0.12, IN, 0.05, ALU, SURF.metal);
    for (const u of [-dw / 2, 0, dw / 2]) box(BAND.trim, r, c.uc + u, y, c.v1 + 0.02, 0.06, IN, 0.05, ALU, SURF.metal);
    rails(r, c.uc, w, y, dep, kind, col);
  };

  switch (plan.type) {
    case 'dingbat': dingbat(); break;
    case 'fifties': fifties(); break;
    case 'prewar': prewar(); break;
    case 'medit': medit(); break;
    case 'revival': revival(); break;
    default: infill();
  }

  function dingbat() {
    const q = rr(1);
    // Parking under the block: bays between posts, open and dark or with doors, clear of the entrance and of any shops.
    const doorsToo = has('garage', rr(2) < 0.38), open = has('carport', true), post: RGB = rr(3) < 0.5 ? scale(wall, 0.96) : trim;
    if (open || doorsToo) for (const r of front) {
      const cut: [number, number][] = [...doors.filter((d) => d.run === r).map((d): [number, number] => [d.u - d.w / 2 - 0.7, d.u + d.w / 2 + 0.7]),
        ...shops(r).map((h): [number, number] => [h.u0 - 0.2, h.u1 + 0.2])].sort((x, y) => x[0] - y[0]);
      let a = r.u0 + 0.35;
      for (const [c0, c1] of [...cut, [r.u1 - 0.35, Infinity] as [number, number]]) {
        const z = Math.min(c0, r.u1 - 0.35);
        if (z - a >= 2.5) {
          const n = Math.max(1, Math.round((z - a) / 2.9)), w = (z - a) / n;
          const g = Math.min(gAt(r, a + 0.3), gAt(r, z - 0.3)), v1 = Math.max(g + 2.15, fh - 0.42);
          if (v1 < fh + 0.5 && v1 - g > 1.9) {
            box(BAND.run, r, (a + z) / 2, g - 0.2, v1, z - a, IN, 0.02, doorsToo ? SHADE : [0.03, 0.03, 0.032], SURF.paint);
            box(BAND.run, r, (a + z) / 2, v1, v1 + 0.3, z - a + 0.3, IN, 0.42, post, SURF.paint);
            for (let k = 0; k <= n; k++) box(BAND.run, r, a + w * k, g - 0.3, v1, doorsToo ? 0.3 : 0.2, IN, 0.34, post, SURF.paint);
            for (let k = 0; k < n; k++) {
              const u = a + w * (k + 0.5), car = rr(40 + k);
              if (doorsToo) {
                const dc = scale(trim, 0.92);
                box(BAND.run, r, u, g, v1 - 0.06, w - 0.36, IN, 0.1, dc, SURF.paint);
                for (let m = 1; m < 4; m++) box(BAND.trim, r, u, g + ((v1 - g) * m) / 4 - 0.015, g + ((v1 - g) * m) / 4 + 0.015, w - 0.36, 0.09, 0.112, scale(dc, 0.55), SURF.paint);
              } else if (car < 0.45) {
                // The tail of a parked car, in the shade.
                const cc = scale(CARS[Math.floor(car * 13) % CARS.length], 0.42), gu = gAt(r, u);
                box(BAND.trim, r, u, gu + 0.28, gu + 0.92, 1.72, IN, 0.2, cc, SURF.paint);
                box(BAND.trim, r, u, gu + 0.92, gu + 1.4, 1.4, IN, 0.1, [0.02, 0.025, 0.03], SURF.glass);
                box(BAND.trim, r, u, gu + 0.02, gu + 0.3, 1.6, IN, 0.16, [0.01, 0.01, 0.01], SURF.paint);
                for (const sg of [-1, 1]) box(BAND.frame, r, u + sg * 0.72, gu + 0.66, gu + 0.8, 0.22, 0.19, 0.215, [0.2, 0.01, 0.01], SURF.paint);
              }
            }
          }
        }
        a = Math.max(a, c1);
      }
    }
    // Upper floors: an open gallery along the front, balconies on every other window, or boards between the windows.
    const iron = rr(4) < 0.5 ? IRON : rr(5) < 0.5 ? ALU : trim;
    const kind: Rail = has('bars', rr(6) < 0.45) ? 'bars' : has('solid', rr(7) < 0.55) ? 'solid' : 'board';
    const railC = kind === 'bars' ? iron : kind === 'solid' ? scale(trim, 0.98) : BOARDS[Math.floor(rr(8) * BOARDS.length)];
    const gallery = has('gallery', q < 0.2);
    if (gallery) {
      const r = main, w = r.u1 - r.u0 - 0.2, uc = (r.u0 + r.u1) / 2, dep = 1.25;
      for (const f of floors) {
        const y = f.floor * fh;
        box(BAND.run, r, uc, y - 0.2, y, w, IN, dep, scale(wall, 0.97), SURF.stone);
        rails(r, uc, w, y, dep, kind, railC);
      }
      const n = Math.max(2, Math.round(w / 3.6));
      for (let k = 0; k <= n; k++) box(BAND.run, r, uc - w / 2 + 0.08 + ((w - 0.16) * k) / n, fh, wh - 0.1, 0.12, dep - 0.14, dep - 0.02, trim, SURF.paint);
    } else if (has('balconies', q < 0.72)) {
      const phase = rr(9) < 0.5 ? 0 : 1;
      for (const r of front) columns(runWindows(r, p, 0.3)).forEach((col, i) => {
        if (i % 2 === phase) for (const c of col) balcony(r, c, c.w + 1.5, 1.15, kind, railC);
      });
    } else if (has('boards', true)) {
      const bc = BOARDS[Math.floor(rr(10) * BOARDS.length)];
      for (const r of street) {
        const cs = columns(runWindows(r, p, 0.3));
        for (const col of cs) for (const c of col) {
          box(BAND.run, r, c.uc, c.floor * fh + 0.1, c.v0 - 0.02, c.w + 0.1, IN, 0.045, bc, SURF.paint);
          if (c.v1 < (c.floor + 1) * fh - 0.15) box(BAND.run, r, c.uc, c.v1 + 0.02, (c.floor + 1) * fh - 0.06, c.w + 0.1, IN, 0.045, bc, SURF.paint);
        }
      }
    }
    if (!flat) return;
    const e = rr(11);
    if (has('shake', e < 0.3)) along(level, wh - 0.75, top + 0.12, 0.4, SHAKE, SURF.stone);
    else if (has('slab', e < 0.6)) along(level, top - 0.06, top + 0.14, gallery ? 1.45 : 0.75, scale(trim, 0.96), SURF.paint);
    else along(level, top - 0.1, top + 0.1, 0.05, scale(trim, 0.9), SURF.metal);
  }

  function fifties() {
    // A recessed stair: a dark slot up the front with its landings, over the entrance when that is on this wall.
    const r = main, len = r.u1 - r.u0, d = doors.find((x) => x.run === r);
    const slot = len > 11 && floors.length > 0 && has('stair', rr(1) < 0.6);
    let su = d ? d.u : r.u0 + len * (rr(2) < 0.5 ? 0.3 : 0.62);
    su = Math.min(r.u1 - 1.8, Math.max(r.u0 + 1.8, su));
    const sw = 2.3;
    if (slot) {
      const v0 = Math.max(fh * 0.98, d ? d.sill + d.h + d.frame + 0.45 : 0);
      box(BAND.run, r, su, v0, wh - 0.35, sw, IN, 0.015, [0.05, 0.048, 0.045], SURF.paint);
      for (const f of floors) {
        const y = f.floor * fh;
        if (y < v0 - 0.2) continue;
        box(BAND.run, r, su, y - 0.14, y, sw, IN, 0.5, scale(wall, 0.98), SURF.stone);
        rails(r, su, sw, y, 0.5, rr(3) < 0.5 ? 'bars' : 'solid', rr(3) < 0.5 ? IRON : scale(wall, 1.02));
      }
      for (const sg of [-1, 1]) box(BAND.run, r, su + sg * (sw / 2 + 0.07), v0, wh - 0.3, 0.14, IN, 0.14, scale(wall, 1.02), SURF.paint);
    }
    const balconies = has('balconies', rr(4) < 0.4), metal = rr(5) < 0.6 ? IRON : ALU, solid = has('solid', rr(6) >= 0.6);
    for (const f of front) columns(runWindows(f, p, 0.3)).forEach((col, i, all) => {
      if (slot && f === r && Math.abs(col[0].uc - su) < sw / 2 + col[0].w / 2 + 0.9) return;
      if (balconies && (i === 0 || i === all.length - 1 || (all.length > 6 && i === all.length >> 1))) for (const c of col) balcony(f, c, c.w + 1.1, 0.95, solid ? 'solid' : 'bars', solid ? (plan.parts ? trim : scale(wall, 1.03)) : metal);
    });
    // Thin lines joining the sills and heads of each floor, on some.
    if (has('lines', rr(7) < 0.35)) for (const f of street) for (const fl of p.floors) {
      if (shops(f).length && fl.floor < 1) continue;
      const u = (f.u0 + f.u1) / 2, w = f.u1 - f.u0;
      for (const v of [fl.v0 - 0.1, fl.v1 + 0.02]) box(BAND.trim, f, u, v, v + 0.08, w, IN, 0.06, scale(trim, 0.98), SURF.paint);
    }
    if (!flat) return;
    if (has('slab', rr(8) < 0.6)) along(level, top - 0.05, top + 0.13, 0.6, scale(trim, 0.98), SURF.paint);
    else along(level, top - 0.08, top + 0.1, 0.05, scale(wall, 0.8), SURF.metal);
  }

  /** A stack of bays from the bottom of one floor to the top of another, square or canted, glass on its faces. */
  function bay(r: WallRun, col: WindowCell[], canted: boolean, dep: number, body: RGB, tc: RGB) {
    const c0 = col[0], c1 = col[col.length - 1], uc = c0.uc;
    const w = Math.min(c0.w + 1.25, 2 * Math.min(uc - r.u0, r.u1 - uc) - 0.1), fw = canted ? w - 1.1 : w;
    if (fw < 0.9) return;
    const v0 = c0.floor * fh - 0.1, v1 = Math.min(wh - 0.5, c1.v1 + 0.35), sideW = canted ? Math.hypot(dep, 0.55) + 0.05 : 0;
    box(BAND.run, r, uc, v0, v1, fw, IN, dep, body, SURF.paint);
    for (const c of col) {
      const gw = fw - 0.3;
      box(BAND.trim, r, uc, c.v0, c.v1, gw, dep - 0.02, dep + 0.015, GLASS, SURF.glass);
      box(BAND.trim, r, uc, c.v0 - 0.12, c.v0, fw + 0.06, dep - 0.02, dep + 0.07, tc, SURF.paint);
      box(BAND.trim, r, uc, c.v1, c.v1 + 0.12, fw + 0.02, dep - 0.02, dep + 0.05, tc, SURF.paint);
      const mv = (c.v0 + c.v1) / 2;
      box(BAND.frame, r, uc, mv - 0.03, mv + 0.03, gw, dep, dep + 0.035, tc, SURF.paint);
      for (const m of gw > 1.5 ? [-gw / 2, -gw / 6, gw / 6, gw / 2] : [-gw / 2, 0, gw / 2]) box(BAND.frame, r, uc + m, c.v0, c.v1, 0.07, dep, dep + 0.04, tc, SURF.paint);
      if (c.floor > c0.floor) box(BAND.trim, r, uc, c.floor * fh - 0.06, c.floor * fh + 0.06, fw + 0.04, dep - 0.02, dep + 0.05, tc, SURF.paint);
    }
    for (const sg of [-1, 1]) {
      if (!canted) continue;
      const a = Math.atan2(0.55, dep), ca = Math.cos(a), sa = Math.sin(a); // the side leans back over 0.55 m along the wall
      const nx = sg * r.dx * ca + r.nx * sa, nz = sg * r.dz * ca + r.nz * sa, yaw = Math.atan2(nx, nz);
      const [x, z] = runPoint(r, uc + sg * (fw / 2 + 0.275), dep / 2);
      api.raw(BAND.run, x - nx * 0.1, b.base + (v0 + v1) / 2, z - nz * 0.1, yaw, sideW, v1 - v0, 0.2, body, SURF.paint);
      for (const c of col) api.raw(BAND.trim, x + nx * 0.012, b.base + (c.v0 + c.v1) / 2, z + nz * 0.012, yaw, sideW - 0.3, c.v1 - c.v0, 0.03, GLASS, SURF.glass);
    }
    box(BAND.run, r, uc, v1, v1 + 0.14, w + 0.16, IN, dep + 0.12, tc, SURF.paint);
    box(BAND.trim, r, uc, v0 - 0.16, v0 + 0.02, fw + 0.1, IN, dep + 0.05, tc, SURF.paint);
  }

  function prewar() {
    const tc = rr(1) < 0.6 ? scale(trim, 1.02) : scale(wall, 1.12), bays = has('bays', rr(2) < BAYS), canted = has('canted', rr(3) < 0.55), phase = rr(4) < 0.5 ? 0 : 1;
    if (bays) for (const r of street) {
      const cs = columns(runWindows(r, p, 0.3));
      // Over shops every stack starts on the same floor, above the highest front.
      const low = Math.max(0, ...cs.filter((c) => c.length).map((c) => aboveShops(r, c, c[0].w + 1.6, 0.3)[0]?.floor ?? Infinity).filter(Number.isFinite));
      cs.forEach((all, i) => {
        const col = aboveShops(r, all, (all[0]?.w ?? 0) + 1.6, 0.3).filter((c) => c.floor >= low);
        const on = cs.length <= 3 ? i !== 1 || cs.length === 1 : cs.length <= 5 ? i === 0 || i === cs.length - 1 : i % 2 === phase;
        if (on && col.length) bay(r, col, canted, canted ? 0.7 : 0.6, scale(wall, 1.0), tc);
      });
    }
    if (flat) {
      const q = rr(5);
      if (has('cornice', q < 0.35)) { // a deeper cornice on brackets
        along(level, wh - 0.1, wh + 0.1, 0.5, tc, SURF.paint);
        for (const r of level) for (let u = r.u0 + 0.3; u < r.u1 - 0.1; u += 0.9) box(BAND.trim, r, u, wh - 0.38, wh - 0.1, 0.14, IN, 0.4, tc, SURF.paint);
      } else if (has('tiles', q < 0.55)) tiles(level, 0.4);
    }
    // Giant pilasters from the ground to the cornice, on some of the grander ones.
    if (has('pilasters', !bays && rr(7) < 0.2)) for (const r of front) {
      const n = Math.max(2, Math.round((r.u1 - r.u0) / 4.2));
      for (let k = 0; k <= n; k++) {
        const u = r.u0 + 0.35 + ((r.u1 - r.u0 - 0.7) * k) / n;
        if (near(r, u, 0.35) || shops(r).some((h) => u > h.u0 - 0.5 && u < h.u1 + 0.5)) continue;
        const g = gAt(r, u);
        box(BAND.run, r, u, g - 0.1, wh - 0.5, 0.62, IN, 0.3, WHITE, SURF.paint);
        for (const [v0, v1] of [[g - 0.1, g + 0.3], [wh - 0.82, wh - 0.48]]) box(BAND.run, r, u, v0, v1, 0.82, IN, 0.4, WHITE, SURF.paint);
      }
      box(BAND.run, r, (r.u0 + r.u1) / 2, wh - 0.5, wh - 0.1, r.u1 - r.u0, IN, 0.34, WHITE, SURF.paint);
    }
    // A hood on brackets over the door.
    for (const d of doors) if (d.main && street.includes(d.run)) {
      const v = d.sill + d.h + d.frame + 0.12;
      for (const sg of [-1, 1]) box(BAND.trim, d.run, d.u + sg * (d.w / 2 + 0.3), d.sill, v, 0.28, IN, 0.14, tc, SURF.paint);
      box(BAND.run, d.run, d.u, v, v + 0.22, d.w + 1.1, IN, 0.3, tc, SURF.paint);
    }
  }

  /** A short roof of clay tiles along the top of the wall, on little rafters. */
  function tiles(rs: readonly WallRun[], out: number) {
    along(rs, wh - 0.1, wh + 0.06, out, TILE, SURF.stone);
    along(rs, wh + 0.06, wh + 0.2, out * 0.45, TILE_LIT, SURF.stone, -0.2);
    along(rs, wh + 0.2, Math.max(wh + 0.34, top + 0.12), 0.02, TILE, SURF.stone, -0.34);
    for (const r of rs) for (let u = r.u0 + 0.2; u < r.u1; u += 0.62) box(BAND.frame, r, u, wh - 0.24, wh - 0.1, 0.09, IN, out - 0.08, SHAKE, SURF.paint);
  }

  function medit() {
    if (flat) tiles(level, 0.5);
    const phase = rr(1) < 0.5 ? 0 : 1;
    for (const r of street) columns(runWindows(r, p, 0.3)).forEach((col, i, all) => {
      if (i % 2 !== phase && all.length > 2) return;
      for (const c of col) {
        if (c.floor === 1) balcony(r, c, c.w + 0.7, 0.55, 'bars', IRON, scale(wall, 0.95), 0.12);
        else if (rr(2) < 0.4) rails(r, c.uc, c.w + 0.3, c.v0 - 0.12, 0.22, 'bars', IRON, 0.75);
      }
    });
    for (const d of doors) if (street.includes(d.run) && d.main) {
      const v = d.sill + d.h + d.frame + 0.25;
      box(BAND.run, d.run, d.u, v, v + 0.12, d.w + 1.3, IN, 0.7, TILE, SURF.stone);
      box(BAND.run, d.run, d.u, v + 0.12, v + 0.24, d.w + 1.1, IN, 0.35, TILE_LIT, SURF.stone);
    }
  }

  function revival() {
    const shutter = SHUTTERS[Math.floor(rr(1) * SHUTTERS.length)], shut = rr(2) < 0.6;
    for (const r of street) {
      for (const u of [r.u0 + 0.14, r.u1 - 0.14]) box(BAND.run, r, u, 0.3, wh - 0.02, 0.28, IN, 0.06, trim, SURF.paint);
      along([r], wh - 0.42, wh - 0.02, 0.07, trim, SURF.paint);
      if (shut) for (const c of runWindows(r, p, 0.6)) {
        if (shops(r).length && c.floor < 1 || near(r, c.uc, c.w / 2 + 0.5)) continue;
        for (const sg of [-1, 1]) box(BAND.trim, r, c.uc + sg * (c.w / 2 + 0.4), c.v0, c.v1, 0.4, IN, 0.05, shutter, SURF.paint);
      }
    }
    for (const d of doors) if (street.includes(d.run) && d.main) {
      const r = d.run, v = Math.min(fh + 0.1, d.sill + d.h + d.frame + 0.35), w = d.w + 2, dep = 1.5, g = gAt(r, d.u, dep);
      if (v - g < 2.2) continue;
      for (const sg of [-1, 1]) {
        box(BAND.run, r, d.u + sg * (w / 2 - 0.2), g - 0.1, v, 0.26, dep - 0.28, dep - 0.02, trim, SURF.paint);
        box(BAND.trim, r, d.u + sg * (w / 2 - 0.2), v - 0.16, v, 0.36, dep - 0.33, dep + 0.03, trim, SURF.paint);
      }
      box(BAND.run, r, d.u, v, v + 0.34, w, IN, dep, trim, SURF.paint);
      box(BAND.run, r, d.u, v + 0.34, v + 0.44, w + 0.24, IN, dep + 0.12, scale(trim, 1.04), SURF.paint);
    }
  }

  function infill() {
    const accent = ACCENTS[Math.floor(rr(1) * ACCENTS.length)], second = rr(2) < 0.5 ? scale(wall, 0.62) : WHITE, metal = rr(3) < 0.7 ? IRON : ALU;
    const q = rr(4), boxes = q < 0.65;
    for (const r of street) {
      const cs = columns(runWindows(r, p, 0.3));
      const step = cs.length > 8 ? 4 : 3, phase = Math.floor(rr(5) * step);
      cs.forEach((col, i) => {
        if (!col.length) return;
        if (boxes && i % step === phase) volume(r, col, i % (2 * step) === phase ? accent : second);
        else if (i % step === (phase + 2) % step) for (const c of col) balcony(r, c, c.w + 0.9, 1.0, rr(6) < 0.5 ? 'glass' : 'bars', metal, [0.2, 0.2, 0.21], 0.14);
      });
    }
    // At the foot: a gate to the garage and planters.
    const r = main, u = r.u0 + (r.u1 - r.u0) * (rr(7) < 0.5 ? 0.2 : 0.8);
    if (r.u1 - r.u0 > 14 && !near(r, u, 2.4) && !shops(r).some((h) => u + 2.4 > h.u0 && u - 2.4 < h.u1)) {
      const g = gAt(r, u), v1 = Math.min(fh - 0.3, g + 2.7);
      if (v1 - g > 1.9) {
        box(BAND.run, r, u, g - 0.1, v1, 4.6, IN, 0.03, SHADE, SURF.paint);
        for (let k = 0; k <= 15; k++) box(BAND.trim, r, u - 2.2 + (4.4 * k) / 15, g + 0.05, v1 - 0.05, 0.05, 0.03, 0.07, [0.16, 0.165, 0.17], SURF.metal);
        box(BAND.run, r, u, v1, v1 + 0.2, 4.9, IN, 0.14, [0.16, 0.165, 0.17], SURF.metal);
      }
    }
    if (flat) along(level, top - 0.06, top + 0.12, 0.08, [0.2, 0.205, 0.21], SURF.metal);
  }

  /** A coloured volume in front of one window column, its own windows on it. */
  function volume(r: WallRun, all: WindowCell[], c: RGB) {
    const col = aboveShops(r, all, (all[0]?.w ?? 0) + 1.4, 0.2);
    if (!col.length) return;
    const c0 = col[0], uc = c0.uc, dep = 0.7, w = Math.min(c0.w + 1.1, 2 * Math.min(uc - r.u0, r.u1 - uc) - 0.1);
    if (w < c0.w + 0.2) return;
    const v0 = c0.floor * fh - 0.15, v1 = Math.min(top + 0.35, wh + 0.5);
    box(BAND.run, r, uc, v0, v1, w, IN, dep, c, SURF.paint);
    for (const x of col) {
      box(BAND.trim, r, uc, x.v0, x.v1, x.w, dep - 0.02, dep + 0.012, GLASS, SURF.glass);
      for (const u of [-x.w / 2, x.w * 0.12, x.w / 2]) box(BAND.trim, r, uc + u, x.v0, x.v1, 0.06, dep, dep + 0.04, [0.06, 0.062, 0.065], SURF.metal);
      for (const v of [x.v0, x.v1]) box(BAND.trim, r, uc, v - 0.03, v + 0.03, x.w + 0.06, dep, dep + 0.04, [0.06, 0.062, 0.065], SURF.metal);
      if (x.floor > c0.floor) box(BAND.frame, r, uc, x.floor * fh - 0.012, x.floor * fh + 0.012, w, dep, dep + 0.008, scale(c, 0.6), SURF.paint);
    }
  }
}
