/**
 * Street walls described from photos (World.shops.facades): shaped parapets, tiled eaves, arches, bays, balconies, marquees,
 * painted signs in plain letters. The bake (pipeline/bake/fronts.py) has cut them into boxes, flat outlines and loose faces;
 * here they get their place in the world. Nothing is drawn from here: shopfronts.ts puts the boxes with its instanced boxes,
 * the faces with its awnings and the window panes and signs with the shops' own, so a described wall costs no draw call.
 */
import * as THREE from 'three';
import { FACADE_FINISH, type Building, type Facade } from '../data/types';
import { linearRGB } from './glsl';
import { zoneBehind, zoneView } from './zones';

/** Surface codes of the merged awning mesh (aAw.y): canvas, striped canvas, paint, clay tile, glass, shingle. */
export const SURF = { canvas: 0, stripes: 1, paint: 2, tile: 3, glass: 4, shingle: 5 } as const;
const FINISH_SURF: Record<number, number> = {
  [FACADE_FINISH.plain]: SURF.paint, [FACADE_FINISH.tile]: SURF.tile, [FACADE_FINISH.glass]: SURF.glass, [FACADE_FINISH.shingle]: SURF.shingle,
};

export interface FacadeBox { x: number; y: number; z: number; sx: number; sy: number; sz: number; yaw: number; c: readonly number[] }
export interface FacadePane { x: number; y: number; z: number; yaw: number; w: number; h: number; c: readonly number[]; key: number }
export interface FacadeSign { x: number; y: number; z: number; yaw: number; w: number; h: number; text: string; bg: readonly number[]; fg: readonly number[]; letters: boolean }
export interface FacadePieces {
  /** Middle of the wall, and half its length. */
  x: number;
  z: number;
  half: number;
  boxes: FacadeBox[];
  fine: FacadeBox[];
  panes: FacadePane[];
  signs: FacadeSign[];
  /** Triangles for the awning mesh: 3 floats position, normal and colour, 2 (u, surface) per vertex. */
  pos: Float32Array;
  nor: Float32Array;
  col: Float32Array;
  aw: Float32Array;
}

/** Described walls show their large parts this much farther than shop fronts show theirs. */
export const FACADE_FAR = 1.5;
/**
 * How far from the camera described walls are drawn now (a shared uniform): nearer than this the facade shader leaves out the
 * window pattern of the walls that bring their own windows, farther off it paints it.
 */
export const facadeReach = { value: 0 };
/** Nearer than this the shop fronts are modelled, and the storefront painted on such a wall for the distance is left out (it shows where a unit is plain wall). */
export const shopReach = { value: 0 };

/** Heights over this are measured from the top of the wall (1000 + offset). */
const FROM_TOP = 500;
/** Boxes that start at the sidewalk reach this far into it, for the slope of the street. */
const FOOT = 0.9;

export function facadePieces(f: Facade, b: Building, heightAt: (x: number, z: number) => number): FacadePieces {
  const L = Math.hypot(f.c[0] - f.a[0], f.c[1] - f.a[1]) || 1e-6;
  const dx = (f.c[0] - f.a[0]) / L, dz = (f.c[1] - f.a[1]) / L, [nx, nz] = f.n;
  const mx = (f.a[0] + f.c[0]) / 2, mz = (f.a[1] + f.c[1]) / 2;
  const ground = heightAt(mx + nx * 1.2, mz + nz * 1.2);
  const eave = (b.zones ? zoneView(b, zoneBehind(b, mx, mz, nx, nz)) : b).eave;
  const Y = (v: number) => (v > FROM_TOP ? eave + v - 1000 : ground + v);
  const at = (s: number, o: number): [number, number] => [f.a[0] + dx * s + nx * o, f.a[1] + dz * s + nz * o];
  const yaw = Math.atan2(nx, nz);
  const rgb = new Map<number, readonly number[]>();
  const lin = (c: number) => {
    const h = c % 0x1000000;
    let v = rgb.get(h);
    if (!v) rgb.set(h, v = linearRGB(h));
    return v;
  };
  const out: FacadePieces = { x: mx, z: mz, half: L / 2, boxes: [], fine: [], panes: [], signs: [], pos: new Float32Array(0), nor: new Float32Array(0), col: new Float32Array(0), aw: new Float32Array(0) };
  const readBoxes = (a: number[], to: FacadeBox[]) => {
    for (let i = 0; i + 6 < a.length; i += 7) {
      const [s, b0, b1, w, o0, o1, c] = a.slice(i, i + 7);
      const y0 = b0 <= 0.01 ? ground - FOOT : Y(b0), y1 = Y(b1);
      if (!(y1 > y0 && w > 0)) continue;
      if (c >= 0x1000000) {
        const [x, z] = at(s, o1);
        out.panes.push({ x, y: y0, z, yaw, w, h: y1 - y0, c: lin(c), key: Math.abs(Math.round(x * 13 + z * 7 + y0 * 31)) });
        continue;
      }
      const [x, z] = at(s, (o0 + o1) / 2);
      to.push({ x, y: (y0 + y1) / 2, z, sx: w, sy: y1 - y0, sz: o1 - o0, yaw, c: lin(c) });
    }
  };
  readBoxes(f.boxes, out.boxes);
  readBoxes(f.fine, out.fine);

  const pos: number[] = [], nor: number[] = [], col: number[] = [], aw: number[] = [];
  type P = readonly [number, number, number]; // s, height (world), out
  const tri = (p: readonly P[], c: readonly number[], surf: number, flip = false) => {
    const w = p.map(([s, y, o]) => { const [x, z] = at(s, o); return [x, y, z]; });
    const [a, b1, c1] = w;
    const ux = b1[0] - a[0], uy = b1[1] - a[1], uz = b1[2] - a[2], vx = c1[0] - a[0], vy = c1[1] - a[1], vz = c1[2] - a[2];
    let n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    const l = Math.hypot(...n);
    if (l < 1e-7) return;
    n = n.map((v) => (flip ? -v : v) / l);
    w.forEach((v, i) => { pos.push(...v); nor.push(...n); col.push(c[0], c[1], c[2]); aw.push(p[i][0], surf); });
  };
  for (let i = 0; i + 12 < f.quads.length; i += 13) {
    const q = f.quads.slice(i, i + 13);
    const p = [0, 1, 2, 3].map((k): P => [q[k * 3], Y(q[k * 3 + 1]), q[k * 3 + 2]]);
    const surf = FINISH_SURF[Math.floor(q[12] / 0x1000000)] ?? SURF.paint;
    tri([p[0], p[1], p[2]], lin(q[12]), surf);
    tri([p[0], p[2], p[3]], lin(q[12]), surf);
  }
  for (const g of f.polys) {
    let pts: [number, number][] = [];
    for (let i = 0; i + 1 < g.p.length; i += 2) pts.push([g.p[i], Y(g.p[i + 1])]);
    let area = 0;
    pts.forEach(([x, y], i) => { const [x1, y1] = pts[(i + 1) % pts.length]; area += x * y1 - x1 * y; });
    if (Math.abs(area) < 1e-4) continue;
    if (area < 0) pts = pts.reverse();
    const c = lin(g.c), glass = g.c >= 0x1000000, [o0, o1] = g.o;
    const surf = glass ? SURF.glass : SURF.paint;
    const faces = THREE.ShapeUtils.triangulateShape(pts.map(([x, y]) => new THREE.Vector2(x, y)), []);
    for (const [i, j, k] of faces) {
      tri([pts[i], pts[j], pts[k]].map(([s, y]): P => [s, y, o1]), c, surf);
      if (o0 < -0.1) tri([pts[i], pts[k], pts[j]].map(([s, y]): P => [s, y, o0]), c, surf);
    }
    if (o1 - o0 > 0.045) {
      pts.forEach(([s0, y0], i) => {
        const [s1, y1] = pts[(i + 1) % pts.length];
        tri([[s0, y0, o1], [s0, y0, o0], [s1, y1, o0]], c, surf);
        tri([[s0, y0, o1], [s1, y1, o0], [s1, y1, o1]], c, surf);
      });
    }
  }
  out.pos = new Float32Array(pos); out.nor = new Float32Array(nor); out.col = new Float32Array(col); out.aw = new Float32Array(aw);

  for (const g of f.signs) {
    const base = { y: Y(g.y), w: g.w, h: g.h, text: g.t, bg: lin(g.bg), fg: lin(g.fg), letters: g.m === 2 };
    const [x, z] = at(g.s, g.o);
    if (!g.d) out.signs.push({ ...base, x, z, yaw });
    else for (const t of [-1, 1]) out.signs.push({ ...base, x: x + dx * t * 0.05, z: z + dz * t * 0.05, yaw: Math.atan2(dx * t, dz * t) });
  }
  return out;
}
