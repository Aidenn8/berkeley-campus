/**
 * Suburbs: generated low-detail houses (and a few apartment blocks) with pitched roofs, plus sparse trees, in a
 * band around the playable core, so the 3D city doesn't stop at the edge of the data. Houses sit on the same
 * street grid the outer terrain shader draws (115 m x 95 m blocks, streets on the block edges), only where the
 * outer land use is town (East Bay flats and hill neighbourhoods; not water, steep slopes or the wild ridge).
 * Drawn with the facade material, so they get windows and night lights like the real buildings.
 */
import * as THREE from 'three';
import { indexGeometry } from './indexGeometry';
import { SPECIES, type Building, type Traffic, type XZ } from '../data/types';
import { hash1, linearRGB } from './glsl';
import type { Rect } from './heights';
import { outerStreets } from './streetsSides';
import { COMP_ROOFS, CRAFTSMAN_WALLS, SHINGLE_WALLS, STUCCO_WALLS, TILE_ROOFS, TRIMS, VICTORIAN_WALLS } from './houses';

export const BLOCK_X = 115;
export const BLOCK_Z = 95;

export interface House {
  x: number; z: number; base: number;
  /** Size along x and z, eave height above base, ridge rise (0 = flat roof). */
  w: number; d: number; eave: number; rise: number;
  /** Ridge runs along x when true, else along z. */
  ridgeX: boolean;
  wall: number; roof: number; mat: number; seed: number;
  /** House kit, cheaper (houses.ts): trim colour, eave overhang, a porch on the street side (+1 / -1 along z, 0 =
   * none), a chimney. */
  trim?: number; overhang?: number; porch?: number; chimney?: boolean;
}

/** A Berkeley house look for a generated house (same palettes as the real houses). */
export function suburbLook(s: number, wood: boolean): Pick<House, 'wall' | 'roof' | 'trim' | 'mat'> {
  const q = hash1(s + 21);
  const pick = (a: readonly number[], k: number) => a[Math.min(a.length - 1, Math.floor(hash1(s + k) * a.length))];
  if (wood || q < 0.3) return { wall: pick(SHINGLE_WALLS, 22), roof: pick(COMP_ROOFS, 23), trim: pick(TRIMS.shingle, 24), mat: 5 };
  if (q < 0.6) return { wall: pick(CRAFTSMAN_WALLS, 22), roof: pick(COMP_ROOFS, 23), trim: pick(TRIMS.craftsman, 24), mat: 5 };
  if (q < 0.82) return { wall: pick(VICTORIAN_WALLS, 22), roof: pick(COMP_ROOFS, 23), trim: pick(TRIMS.victorian, 24), mat: 5 };
  return { wall: pick(STUCCO_WALLS, 22), roof: pick(TILE_ROOFS, 23), trim: 0xf2ece0, mat: 3 };
}

export interface SuburbTree { x: number; z: number; y: number; h: number; r: number; species: number }

const WALLS = [0xe8dcc3, 0xefe9dc, 0xd6bd96, 0xcdb891, 0xb9c0a6, 0xb2bcc0, 0xd9a98f, 0xe3cf98, 0xcac6bd, 0xf2efe6, 0xa7b4a1, 0x7d5c3d, 0x6e5038];
const ROOFS = [0x5d5a57, 0x6b5e52, 0x8e8a83, 0x4f4c4a, 0x75695c, 0xa8533a, 0xb0603f];

function smooth(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/** CPU copy of the outer shader's "town" mask for the East Bay (0..1). */
export function townMask(x: number, h: number, slope: number): number {
  const beyond = smooth(2300, 3300, x);
  return (1 - beyond) * smooth(300, 240, h) * smooth(0.45, 0.3, slope) * smooth(1, 3, h);
}

function distToRect(x: number, z: number, r: Rect): number {
  const dx = Math.max(r.minX - x, 0, x - r.maxX), dz = Math.max(r.minZ - z, 0, z - r.maxZ);
  return Math.hypot(dx, dz);
}

/** Spatial index of path/road segments: is anything within `r` metres (plus the path's half width)? */
export function pathIndex(paths: readonly { width: number; points: [number, number][] }[], cell = 40) {
  const grid = new Map<string, [number, number, number, number, number][]>();
  for (const p of paths) {
    const hw = p.width / 2;
    for (let i = 0; i < p.points.length - 1; i++) {
      const [ax, az] = p.points[i], [bx, bz] = p.points[i + 1];
      const seg: [number, number, number, number, number] = [ax, az, bx, bz, hw];
      for (let gx = Math.floor((Math.min(ax, bx) - hw) / cell); gx <= Math.floor((Math.max(ax, bx) + hw) / cell); gx++) {
        for (let gz = Math.floor((Math.min(az, bz) - hw) / cell); gz <= Math.floor((Math.max(az, bz) + hw) / cell); gz++) {
          const k = `${gx},${gz}`;
          let l = grid.get(k);
          if (!l) { l = []; grid.set(k, l); }
          l.push(seg);
        }
      }
    }
  }
  return (x: number, z: number, r: number): boolean => {
    for (let gx = Math.floor((x - r) / cell); gx <= Math.floor((x + r) / cell); gx++) {
      for (let gz = Math.floor((z - r) / cell); gz <= Math.floor((z + r) / cell); gz++) {
        for (const [ax, az, bx, bz, hw] of grid.get(`${gx},${gz}`) ?? []) {
          const dx = bx - ax, dz = bz - az;
          const l2 = dx * dx + dz * dz || 1;
          const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
          if (Math.hypot(x - ax - dx * t, z - az - dz * t) < r + hw) return true;
        }
      }
    }
    return false;
  };
}

/** The outlines that reach out of `map`: is anything within `r` metres of one, or in it? */
export function overEdge(outlines: readonly XZ[][], map: Rect): (x: number, z: number, r: number) => boolean {
  const over = outlines.filter((o) => o.some(([x, z]) => distToRect(x, z, map) > 0));
  return (x, z, r) => over.some((o) => {
    let inside = false;
    for (let i = 0, j = o.length - 1; i < o.length; j = i++) {
      const [ax, az] = o[j], [bx, bz] = o[i], dx = bx - ax, dz = bz - az;
      if ((az > z) !== (bz > z) && x < ((bx - ax) * (z - az)) / (bz - az) + ax) inside = !inside;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
      if (Math.hypot(x - ax - dx * t, z - az - dz * t) < r) return true;
    }
    return inside;
  });
}

/**
 * Houses and trees in a band `band` metres wide around the ground-map rectangle `mapRect` (deterministic).
 * Between the lidar core `core` and `mapRect` (the map's margin: real streets, no building data) houses are
 * allowed too, but only clear of the real paths and roads (`nearPath`). Nothing stands on the main streets that run on past
 * the map, so the view along them stays open, nor in the real buildings that reach over its edge (`taken`).
 */
export function generateSuburbs(heightAt: (x: number, z: number) => number, mapRect: Rect, band: number,
  core: Rect = mapRect, nearPath: (x: number, z: number, r: number) => boolean = () => false,
  taken: (x: number, z: number, r: number) => boolean = () => false): { houses: House[]; trees: SuburbTree[] } {
  const hole = mapRect;
  const houses: House[] = [], trees: SuburbTree[] = [];
  const bx0 = Math.floor((hole.minX - band) / BLOCK_X), bx1 = Math.ceil((hole.maxX + band) / BLOCK_X);
  const bz0 = Math.floor((hole.minZ - band) / BLOCK_Z), bz1 = Math.ceil((hole.maxZ + band) / BLOCK_Z);
  const setback = 10.5;
  for (let bz = bz0; bz <= bz1; bz++) {
    for (let bx = bx0; bx <= bx1; bx++) {
      const cx = bx * BLOCK_X, cz = bz * BLOCK_Z;
      const key = (bx * 7919 + bz * 104729) | 0;
      // Blocks entirely inside the lidar core are skipped (real buildings there); others are checked per house.
      if (cx > core.minX + 70 && cx < core.maxX - 70 && cz > core.minZ + 60 && cz < core.maxZ - 60) continue;
      const dBlock = distToRect(cx, cz, hole);
      if (dBlock > band) continue;
      const keep = 1 - smooth(band * 0.55, band, dBlock);
      const hc = heightAt(cx, cz);
      const slope = Math.max(Math.abs(heightAt(cx + 20, cz) - heightAt(cx - 20, cz)), Math.abs(heightAt(cx, cz + 20) - heightAt(cx, cz - 20))) / 40;
      const town = townMask(cx, hc, slope);
      if (town < 0.5) continue;
      // Houses face the north and south streets of the block.
      const apartments = hash1(key + 3) < 0.18 && hc < 60;
      for (const side of [-1, 1]) {
        const fz = cz + side * (BLOCK_Z / 2 - setback);
        let x = cx - BLOCK_X / 2 + 9;
        let k = 0;
        while (x < cx + BLOCK_X / 2 - 9) {
          const s = key * 31 + side * 17 + k * 13;
          k++;
          const apt = apartments && hash1(s + 1) < 0.7;
          const w = apt ? 16 + 8 * hash1(s + 2) : 8 + 3.5 * hash1(s + 2);
          const d = apt ? 18 + 8 * hash1(s + 3) : 10 + 5 * hash1(s + 3);
          const hx = x + w / 2;
          x += w + (apt ? 4 : 3 + 3 * hash1(s + 4));
          if (hx + w / 2 > cx + BLOCK_X / 2 - 6) break;
          if (hash1(s + 5) > keep * 0.93) continue;
          const hz = fz - side * d / 2;
          // Never inside the lidar core; inside the map margin, stay off the real streets and paths.
          if (distToRect(hx, hz, core) < Math.max(w, d) / 2 + 3) continue;
          if (distToRect(hx, hz, hole) === 0 && nearPath(hx, hz, Math.max(w, d) / 2 + 2.5)) continue;
          if (taken(hx, hz, Math.hypot(w, d) / 2 + 4)) continue;
          const corners = [heightAt(hx - w / 2, hz - d / 2), heightAt(hx + w / 2, hz - d / 2), heightAt(hx - w / 2, hz + d / 2), heightAt(hx + w / 2, hz + d / 2)];
          const lo = Math.min(...corners), hi = Math.max(...corners);
          if (lo < 1.5 || hi - lo > 5) continue;
          const storeys = apt ? 3 + Math.floor(hash1(s + 6) * 2.5) : 1 + Math.floor(hash1(s + 6) * 2.2);
          const eave = (hi - lo) + storeys * 3.0 + 0.4;
          const wood = !apt && hash1(s + 7) < 0.2;
          // Near the core the houses get the kit (porch, chimney); far out only the look and the eaves.
          const near = distToRect(hx, hz, core) < 450;
          houses.push({
            x: hx, z: hz, base: lo - 0.4, w, d, eave, rise: apt ? 0 : 2.2 + 1.6 * hash1(s + 8),
            ridgeX: hash1(s + 9) < 0.25, wall: wood ? WALLS[11 + Math.floor(hash1(s + 10) * 2)] : WALLS[Math.floor(hash1(s + 10) * 11)],
            roof: ROOFS[Math.floor(hash1(s + 11) * ROOFS.length)], mat: wood ? 5 : 3, seed: hash1(s + 12),
            ...(apt ? {} : {
              ...suburbLook(s, wood), overhang: 0.45,
              porch: near && hash1(s + 13) < 0.65 ? side : 0, chimney: near && hash1(s + 14) < 0.5,
            }),
          });
        }
      }
      // Backyard and street trees.
      const nt = Math.round((6 + 6 * hash1(key + 9)) * keep);
      for (let t = 0; t < nt; t++) {
        const s = key * 13 + t * 7;
        const street = hash1(s + 1) < 0.4;
        const x = cx + (hash1(s + 2) - 0.5) * (BLOCK_X - 14);
        const z = street ? cz + (hash1(s + 3) < 0.5 ? -1 : 1) * (BLOCK_Z / 2 - 7.5) : cz + (hash1(s + 3) - 0.5) * 18;
        const y = heightAt(x, z);
        if (y < 1.5) continue;
        if (distToRect(x, z, core) < 3) continue;
        if ((distToRect(x, z, hole) === 0 && nearPath(x, z, 2)) || taken(x, z, 1)) continue;
        const r6 = hash1(s + 4);
        const species = r6 < 0.45 ? SPECIES.oak : r6 < 0.7 ? SPECIES.broadleaf : r6 < 0.82 ? SPECIES.streetPlane : r6 < 0.9 ? SPECIES.redwood : r6 < 0.95 ? SPECIES.pine : SPECIES.palm;
        const h = species === SPECIES.redwood ? 18 + 10 * hash1(s + 5) : 7 + 8 * hash1(s + 5);
        trees.push({ x, z, y, h, r: species === SPECIES.redwood ? 3 : 2.5 + 2.5 * hash1(s + 6), species });
      }
    }
  }
  return { houses, trees };
}

type V3 = [number, number, number];

/** Merged geometry for houses with facade attributes (walls, gable ends, pitched or flat roofs). */
export function suburbGeometry(houses: readonly House[]): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], fac: number[] = [], col: number[] = [], info: number[] = [];
  const push = (a: V3, b: V3, c: V3, ua: [number, number], ub: [number, number], uc: [number, number], rgb: [number, number, number], inf: [number, number, number, number], centre: V3) => {
    const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    let n: V3 = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    const l = Math.hypot(...n) || 1;
    n = [n[0] / l, n[1] / l, n[2] / l];
    const m = [(a[0] + b[0] + c[0]) / 3 - centre[0], (a[1] + b[1] + c[1]) / 3 - centre[1], (a[2] + b[2] + c[2]) / 3 - centre[2]];
    if (n[0] * m[0] + n[1] * m[1] + n[2] * m[2] < 0) { [b, c] = [c, b]; [ub, uc] = [uc, ub]; n = [-n[0], -n[1], -n[2]]; }
    for (const [p, u] of [[a, ua], [b, ub], [c, uc]] as [V3, [number, number]][]) { pos.push(...p); nor.push(...n); fac.push(...u); col.push(...rgb); info.push(...inf); }
  };
  for (const h of houses) {
    const wallC = linearRGB(h.wall), roofC = linearRGB(h.roof);
    const x0 = h.x - h.w / 2, x1 = h.x + h.w / 2, z0 = h.z - h.d / 2, z1 = h.z + h.d / 2;
    const y0 = h.base, y1 = h.base + h.eave, yr = y1 + h.rise;
    const centre: V3 = [h.x, (y0 + y1) / 2, h.z];
    const wall: [number, number, number, number] = [3.0, h.eave, h.mat, h.seed];
    const roof: [number, number, number, number] = [3.0, h.eave, h.mat + 8, h.seed];
    const ring: [number, number][] = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
    let u = 0;
    for (let i = 0; i < 4; i++) {
      const [ax, az] = ring[i], [bx, bz] = ring[(i + 1) % 4];
      const len = Math.hypot(bx - ax, bz - az);
      push([ax, y0, az], [bx, y0, bz], [bx, y1, bz], [u, 0], [u + len, 0], [u + len, h.eave], wallC, wall, centre);
      push([ax, y0, az], [bx, y1, bz], [ax, y1, az], [u, 0], [u + len, h.eave], [u, h.eave], wallC, wall, centre);
      u += len;
    }
    const rc: V3 = [h.x, y1 - 50, h.z]; // roof normals face up
    const trimC = h.trim !== undefined ? linearRGB(h.trim) : wallC;
    const trimInf: [number, number, number, number] = [3.0, h.eave, h.mat + 16, h.seed];
    // An axis-aligned box: the given faces (top and the four sides; never the bottom).
    const box = (bx0: number, bx1: number, by0: number, by1: number, bz0: number, bz1: number, c: [number, number, number], inf: [number, number, number, number], sides = true) => {
      const cc: V3 = [(bx0 + bx1) / 2, (by0 + by1) / 2, (bz0 + bz1) / 2];
      const q = (a: V3, b: V3, c2: V3, d2: V3) => { push(a, b, c2, [0, 0], [0, 0], [0, 0], c, inf, cc); push(a, c2, d2, [0, 0], [0, 0], [0, 0], c, inf, cc); };
      q([bx0, by1, bz0], [bx1, by1, bz0], [bx1, by1, bz1], [bx0, by1, bz1]);
      if (!sides) return;
      q([bx0, by0, bz0], [bx1, by0, bz0], [bx1, by1, bz0], [bx0, by1, bz0]);
      q([bx0, by0, bz1], [bx1, by0, bz1], [bx1, by1, bz1], [bx0, by1, bz1]);
      q([bx0, by0, bz0], [bx0, by0, bz1], [bx0, by1, bz1], [bx0, by1, bz0]);
      q([bx1, by0, bz0], [bx1, by0, bz1], [bx1, by1, bz1], [bx1, by1, bz0]);
    };
    if (h.porch) {
      // Porch on the street side: deck, roof slab, two posts.
      const fz = h.porch > 0 ? z1 : z0, sg = h.porch, pw = Math.min(h.w - 1, 4.2), pd = 2.2;
      const px = h.x + (hash1(Math.floor(h.seed * 1e6)) < 0.5 ? -1 : 1) * (h.w - pw) / 2 * 0.8;
      const za = Math.min(fz, fz + sg * pd), zb = Math.max(fz, fz + sg * pd);
      box(px - pw / 2, px + pw / 2, y0, y0 + 0.9, za, zb, trimC, trimInf);
      box(px - pw / 2 - 0.15, px + pw / 2 + 0.15, y0 + 3.3, y0 + 3.55, sg < 0 ? za - 0.25 : za, sg > 0 ? zb + 0.25 : zb, trimC, trimInf);
      for (const ex of [px - pw / 2 + 0.2, px + pw / 2 - 0.2]) {
        const zc = fz + sg * (pd - 0.2);
        box(ex - 0.13, ex + 0.13, y0 + 0.9, y0 + 3.3, zc - 0.13, zc + 0.13, trimC, trimInf);
      }
    }
    if (h.chimney && h.rise > 0) {
      const cx = h.ridgeX ? (hash1(Math.floor(h.seed * 1e6) + 3) < 0.5 ? x0 + 0.9 : x1 - 0.9) : h.x + h.w * 0.22;
      const cz = h.ridgeX ? h.z + h.d * 0.18 : (hash1(Math.floor(h.seed * 1e6) + 3) < 0.5 ? z0 + 0.9 : z1 - 0.9);
      box(cx - 0.4, cx + 0.4, y1, yr + 0.8, cz - 0.3, cz + 0.3, linearRGB(0x8a4a3a), trimInf);
    }
    if (h.rise <= 0) {
      push([x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [0, 0], [0, 0], [0, 0], roofC, roof, rc);
      push([x0, y1, z0], [x1, y1, z1], [x0, y1, z1], [0, 0], [0, 0], [0, 0], roofC, roof, rc);
      continue;
    }
    // Eaves overhang the walls (and the gable ends), with a soffit under them.
    const oh = h.overhang ?? 0, sl = h.rise / (h.ridgeX ? h.d / 2 : h.w / 2), yo = y1 - oh * sl;
    const soffit: [number, number, number] = [trimC[0] * 0.5, trimC[1] * 0.5, trimC[2] * 0.5];
    const under = (a: V3, b: V3, c: V3, d2: V3) => {
      const cc: V3 = [(a[0] + c[0]) / 2, a[1] + 5, (a[2] + c[2]) / 2];
      push(a, b, c, [0, 100], [0, 100], [0, 100], soffit, trimInf, cc); push(a, c, d2, [0, 100], [0, 100], [0, 100], soffit, trimInf, cc);
    };
    if (h.ridgeX) {
      const r0: V3 = [x0 - oh, yr, h.z], r1: V3 = [x1 + oh, yr, h.z];
      push([x0 - oh, yo, z0 - oh], [x1 + oh, yo, z0 - oh], r1, [0, 0], [0, 0], [0, 0], roofC, roof, rc);
      push([x0 - oh, yo, z0 - oh], r1, r0, [0, 0], [0, 0], [0, 0], roofC, roof, rc);
      push([x0 - oh, yo, z1 + oh], [x1 + oh, yo, z1 + oh], r1, [0, 0], [0, 0], [0, 0], roofC, roof, rc);
      push([x0 - oh, yo, z1 + oh], r1, r0, [0, 0], [0, 0], [0, 0], roofC, roof, rc);
      if (oh > 0) {
        under([x0 - oh, yo - 0.05, z0 - oh], [x1 + oh, yo - 0.05, z0 - oh], [x1 + oh, y1 - 0.05, z0], [x0 - oh, y1 - 0.05, z0]);
        under([x0 - oh, yo - 0.05, z1 + oh], [x1 + oh, yo - 0.05, z1 + oh], [x1 + oh, y1 - 0.05, z1], [x0 - oh, y1 - 0.05, z1]);
      }
      push([x0, y1, z0], [x0, y1, z1], [x0, yr, h.z], [0, h.eave], [h.d, h.eave], [h.d / 2, h.eave + h.rise], wallC, wall, centre);
      push([x1, y1, z0], [x1, y1, z1], [x1, yr, h.z], [0, h.eave], [h.d, h.eave], [h.d / 2, h.eave + h.rise], wallC, wall, centre);
    } else {
      const r0: V3 = [h.x, yr, z0 - oh], r1: V3 = [h.x, yr, z1 + oh];
      push([x0 - oh, yo, z0 - oh], [x0 - oh, yo, z1 + oh], r1, [0, 0], [0, 0], [0, 0], roofC, roof, rc);
      push([x0 - oh, yo, z0 - oh], r1, r0, [0, 0], [0, 0], [0, 0], roofC, roof, rc);
      push([x1 + oh, yo, z0 - oh], [x1 + oh, yo, z1 + oh], r1, [0, 0], [0, 0], [0, 0], roofC, roof, rc);
      push([x1 + oh, yo, z0 - oh], r1, r0, [0, 0], [0, 0], [0, 0], roofC, roof, rc);
      if (oh > 0) {
        under([x0 - oh, yo - 0.05, z0 - oh], [x0 - oh, yo - 0.05, z1 + oh], [x0, y1 - 0.05, z1 + oh], [x0, y1 - 0.05, z0 - oh]);
        under([x1 + oh, yo - 0.05, z0 - oh], [x1 + oh, yo - 0.05, z1 + oh], [x1, y1 - 0.05, z1 + oh], [x1, y1 - 0.05, z0 - oh]);
      }
      push([x0, y1, z0], [x1, y1, z0], [h.x, yr, z0], [0, h.eave], [h.w, h.eave], [h.w / 2, h.eave + h.rise], wallC, wall, centre);
      push([x0, y1, z1], [x1, y1, z1], [h.x, yr, z1], [0, h.eave], [h.w, h.eave], [h.w / 2, h.eave + h.rise], wallC, wall, centre);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('aFacade', new THREE.Float32BufferAttribute(fac, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('aInfo', new THREE.Float32BufferAttribute(info, 4));
  g.computeBoundingSphere();
  return g;
}

export interface Suburbs {
  group: THREE.Group;
  trees: SuburbTree[];
  houses: number;
  /** On one of the streets that go on past the edge of the map, where the ground map shows grass? */
  onStreet(x: number, z: number): boolean;
  dispose(): void;
}

/** Builds the suburb meshes (split into sectors for culling) with the given facade material. */
export function createSuburbs(heightAt: (x: number, z: number) => number, mapRect: Rect, core: Rect, band: number, material: THREE.Material,
  paths: readonly { width: number; points: [number, number][] }[] = [], traffic?: Traffic, buildings: readonly Pick<Building, 'footprint'>[] = []): Suburbs {
  const avenues = (traffic ? outerStreets(traffic, band + 100) : []).map((o) => {
    const mid = (o.left + o.right) / 2;
    return { width: o.right - o.left, points: [o.a, o.b].map(([x, z]): [number, number] => [x - o.dz * mid, z + o.dx * mid]) };
  });
  // The streets of the map go on a little past its edge, then only the avenues.
  const onAvenue = pathIndex([...avenues, ...(traffic?.edges ?? []).filter((e) => e.kind !== 'service').map((e) => ({ width: e.width, points: e.points as [number, number][] }))]);
  const onBuilding = overEdge(buildings.map((b) => b.footprint), core);
  const { houses, trees } = generateSuburbs(heightAt, mapRect, band, core, pathIndex(paths), (x, z, r) => onAvenue(x, z, r) || onBuilding(x, z, r));
  const group = new THREE.Group();
  group.name = 'suburbs';
  const sectors = new Map<string, House[]>();
  for (const h of houses) {
    const key = `${Math.floor(h.x / 900)},${Math.floor(h.z / 900)}`;
    let list = sectors.get(key);
    if (!list) { list = []; sectors.set(key, list); }
    list.push(h);
  }
  // Merge small sectors into fewer meshes: at most ~16 draw calls. Each small sector joins the nearest big one, so
  // every mesh stays compact and the view and shadow cameras can still cull it (one catch-all mesh spanning the
  // whole map was drawn in every view and every shadow pass).
  const centre = (l: House[]) => {
    let x = 0, z = 0;
    for (const h of l) { x += h.x; z += h.z; }
    return [x / l.length, z / l.length];
  };
  const lists = [...sectors.values()].sort((a, b) => b.length - a.length);
  const merged: House[][] = lists.slice(0, 16).map((l) => [...l]);
  const anchors = merged.map(centre);
  for (const l of lists.slice(16)) {
    const [x, z] = centre(l);
    let best = 0, bestD = Infinity;
    anchors.forEach(([ax, az], i) => { const d = (ax - x) ** 2 + (az - z) ** 2; if (d < bestD) { bestD = d; best = i; } });
    merged[best].push(...l);
  }
  const geos: THREE.BufferGeometry[] = [];
  for (const list of merged) {
    // Indexed: a sector is over a hundred thousand corners, about a third of them repeats (same triangles).
    const g = indexGeometry(suburbGeometry(list));
    geos.push(g);
    const m = new THREE.Mesh(g, material);
    m.name = 'suburb houses';
    m.castShadow = true;
    m.receiveShadow = true;
    m.matrixAutoUpdate = false;
    group.add(m);
  }
  return { group, trees, houses: houses.length, onStreet: (x, z) => distToRect(x, z, core) > 0 && onAvenue(x, z, 0.3), dispose() { geos.forEach((g) => g.dispose()); } };
}
