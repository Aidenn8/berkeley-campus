/**
 * Memorial Glade: what the ground map cannot show, kept light. The lawn, paths and trees come from the world
 * renderer; this adds the World War II Memorial Pool at the glade's north-west corner (low granite ring, dark
 * still water, a floor of granite setts, two curved benches and the clipped evergreens behind them) with its
 * plaque, and the three round bronze markers set in granite where the paths enter the glade.
 *
 * Facts used (checked):
 * - The glade was dedicated in 1997 in memory of those lost in World War II
 *   (https://newsarchive.berkeley.edu/news/berkeleyan/2001/09/18_marie.html); it became possible once the
 *   wartime "temporary" buildings were removed and the Gardner Stacks were built underground
 *   (https://www.berkeley.edu/map/memorial-glade/).
 * - The reflecting pool at the north-west corner honours members of the campus community who lost their lives
 *   in World War II (https://www.berkeley.edu/map/memorial-pool/); its plaque reads "Memorial Pool, dedicated
 *   by the classes of 1945, 1946 and 1947 ... 1997" (OpenStreetMap node 12233615945).
 * - Positions and sizes from OpenStreetMap: pool w128463532 (6.1 m across), stone benches w1023474283/84 on a
 *   7 m radius with openings to the east and west; the plaque is centred in the east opening as photographed. Heights from the 2021 lidar: floor
 *   85.7-85.8, ring and water edge 0.2-0.3 above it, benches 86.2, evergreens from 88 up right behind them.
 * - Markers found in the aerial image (NAIP, May 2022) and in "Tien around Memorial Glade.jpg" (Wikimedia
 *   Commons): a bronze disc in a ring of granite. The university's seal on them is left out.
 * - Look of the pool from openly licensed photographs (Wikimedia Commons and Flickr, "Berkeley - UC Berkeley:
 *   Memorial Pool", "Reflecting Annulus", "UC Berkeley memorial pool").
 */
import * as THREE from 'three';
import type { Landmark, LandmarkCtx } from '../types';
import { Frame, HallKit, Solids, buildLevels, hallMaterials, hash, type UV } from '../halls/kit';

const POOL: UV = [-210.6, -110.2];
const POOL_R = 3.0;
const RING_R = 3.68;
const BENCH_R = 7.0;
/** Bench arcs (angles in the x-z plane, from OSM): south side 25..179 deg, north side -157..-3 deg. */
const ARCS: [number, number][] = [[25, 179], [-157, -3]];
/** Round bronze markers in the paths (aerial image). */
const MARKERS: UV[] = [[-186.7, -129.6], [-86.0, -98.4], [-202.3, -78.9]];

const GRANITE = 0xbdb9b0, SLAB = 0xd6d2c9, SETT = 0xd9d6cf, BASIN = 0x0d1213, BRONZE = 0x6c5846, HEDGE = 0x2c4428;

function buildGlade(ctx: LandmarkCtx): THREE.Object3D {
  const rad = THREE.MathUtils.degToRad;
  const at = (r: number, a: number): UV => [Math.cos(a) * r, Math.sin(a) * r];
  const around = (r: number): number[] => Array.from({ length: 16 }, (_, a) => { const [u, v] = at(r, (a / 8) * Math.PI); return ctx.heightAt(POOL[0] + u, POOL[1] + v); });
  const gHi = Math.max(ctx.heightAt(POOL[0], POOL[1]), ...around(RING_R));
  const gLo = Math.min(...around(BENCH_R + 0.5));
  const frame = new Frame(POOL[0], POOL[1], 0, gHi);
  const g = (u: number, v: number): number => ctx.heightAt(POOL[0] + u, POOL[1] + v) - gHi;
  const bottom = gLo - gHi - 0.5, rim = 0.31, level = 0.16;

  /** The benches are level, about knee high above the ground they stand on. */
  const benchTop = (d0: number, d1: number): number => [0, 0.25, 0.5, 0.75, 1].reduce((m, f) => m + g(...at(BENCH_R, rad(d0 + (d1 - d0) * f))) / 5, 0) + 0.47;

  /** Ring sector between radii and angles, lying at the heights given by h. */
  const sector = (k: HallKit, m: 'paving' | 'stone', u0: number, v0: number, r0: number, r1: number, a0: number, a1: number, h: (u: number, v: number) => number, color: number): void => {
    const p = [at(r0, a0), at(r1, a0), at(r1, a1), at(r0, a1)].map(([u, v]) => [u0 + u, h(u0 + u, v0 + v), v0 + v] as [number, number, number]);
    if (r0 > 0) k.upPoly(m, [p[0], p[1], p[2], p[3]], color);
    else k.upPoly(m, [p[0], p[1], p[2]], color);
  };

  const make = (k: HallKit): void => {
    const d = k.detail, seg = [48, 32, 20][d];
    // floor of granite setts, following the ground
    const radii = d === 2 ? [RING_R - 0.1, 7.5] : [RING_R - 0.1, 4.6, 5.6, 6.6, 7.5];
    for (let i = 0; i < seg; i++) for (let j = 0; j + 1 < radii.length; j++) {
      sector(k, 'paving', 0, 0, radii[j], radii[j + 1], (i / seg) * Math.PI * 2, ((i + 1) / seg) * Math.PI * 2, (u, v) => g(u, v) + 0.06, SETT);
    }
    // the ring and the basin inside it
    k.lathe('stone', 0, 0, 0, [[RING_R, bottom], [RING_R, rim - 0.02], [RING_R - 0.03, rim], [POOL_R + 0.02, rim], [POOL_R, rim - 0.02], [POOL_R, level - 0.5]], GRANITE, seg);
    if (d < 2) for (let i = 0; i < 12; i++) { // joints in the coping
      const a = (i / 12) * Math.PI * 2 + 0.1;
      sector(k, 'stone', 0, 0, POOL_R + 0.02, RING_R - 0.02, a, a + 0.004, () => rim + 0.004, 0x77746d);
    }
    for (const [d0, d1] of ARCS) {
      const n = Math.max(4, Math.round((d1 - d0) / [5, 8, 16][d])), top = benchTop(d0, d1);
      for (let i = 0; i < n; i++) {
        const a0 = rad(d0 + ((d1 - d0) * i) / n), a1 = rad(d0 + ((d1 - d0) * (i + 1)) / n), am = (a0 + a1) / 2;
        const base = g(...at(BENCH_R, am));
        const slab = (r0: number, r1: number, y0: number, y1: number, color: number): void => {
          const q = [at(r0, a0), at(r1, a0), at(r1, a1), at(r0, a1)], P = (j: number, y: number): [number, number, number] => [q[j][0], y, q[j][1]];
          k.upPoly('stone', [P(0, y1), P(1, y1), P(2, y1), P(3, y1)], color);
          const side = (a: number, b: number): void => {
            k.poly('stone', [P(a, y0), P(a, y1), P(b, y1), P(b, y0)], color);
          };
          side(1, 2); side(3, 0);
          if (i === 0) side(0, 1);
          if (i === n - 1) side(2, 3);
        };
        // a thick slab overhanging a set-back base, with small dark light openings under it
        slab(BENCH_R - 0.2, BENCH_R + 0.2, base - 0.4, top - 0.14, 0xa7a49b);
        slab(BENCH_R - 0.32, BENCH_R + 0.3, top - 0.14, top, SLAB);
        if (d === 0 && i % 4 === 2) {
          const [u, v] = at(BENCH_R - 0.205, am), t: UV = [-Math.sin(am) * 0.11, Math.cos(am) * 0.11];
          k.poly('stone', [[u - t[0], top - 0.26, v - t[1]], [u - t[0], top - 0.17, v - t[1]], [u + t[0], top - 0.17, v + t[1]], [u + t[0], top - 0.26, v + t[1]]], 0x2c2c2a);
        }
      }
      // evergreens grown into a wall behind each bench: a dark lumpy body under sprigs of leaves
      const R0 = 7.75, R1 = 9.5, e0 = rad(d0 + 5), e1 = rad(d1 - d0 > 150 ? d1 - 5 : d1), L = (e1 - e0) * R0, nb = [26, 16, 8][d], nh = d === 2 ? 1 : 3;
      const H = (a: number): number => 2.7 + 0.5 * Math.sin(a * 5.3) + 0.35 * Math.sin(a * 13 + 1);
      const R = (a: number, f: number): number => R0 + 0.16 * Math.sin(a * 17 + f * 5) + 0.3 * f * f; // inner face at height fraction f
      const face = (a: number, f: number, inner: boolean): [number, number, number] => { const [u, v] = at(inner ? R(a, f) : R1 - 0.35 * f * f, a); return [u, g(u, v) - 0.1 + H(a) * f, v]; };
      for (let i = 0; i < nb; i++) {
        const a0 = e0 + ((e1 - e0) * i) / nb, a1 = e0 + ((e1 - e0) * (i + 1)) / nb;
        for (let j = 0; j < nh; j++) {
          const f0 = j / nh, f1 = (j + 1) / nh, sh = 0.55 + 0.35 * f1;
          k.poly('plant', [face(a1, f0, true), face(a0, f0, true), face(a0, f1, true), face(a1, f1, true)].reverse(), HEDGE, sh);
          k.poly('plant', [face(a0, f0, false), face(a1, f0, false), face(a1, f1, false), face(a0, f1, false)].reverse(), HEDGE, sh);
        }
        k.upPoly('plant', [face(a0, 1, true), face(a0, 1, false), face(a1, 1, false), face(a1, 1, true)], HEDGE);
      }
      k.poly('plant', [face(e0, 0, true), face(e0, 0, false), face(e0, 1, false), face(e0, 1, true)].reverse(), HEDGE, 0.7);
      k.poly('plant', [face(e1, 0, false), face(e1, 0, true), face(e1, 1, true), face(e1, 1, false)].reverse(), HEDGE, 0.7);
      if (d < 2) {
        const n0 = Math.round(L * [52, 18][d]), size = [0.3, 0.46][d];
        for (let i = 0; i < n0; i++) {
          const a = e0 + (e1 - e0) * hash(i, 1, d0), f = Math.sqrt(hash(i, 2, d0)), q = hash(i, 4, d0), c = q > 0.7 ? 0x47643a : q > 0.35 ? 0x38532f : 0x2d4628;
          const p = face(a, Math.max(0.06, f), true);
          k.sprig(p, [-Math.cos(a), 0, -Math.sin(a)], size * (0.8 + 0.5 * q), c, i * 3 + d0);
          if (i % 3 === 0) { const o = face(a, f, false); k.sprig(o, [Math.cos(a), 0, Math.sin(a)], size * 1.3, c, i * 3 + 1 + d0); }
          if (i % 4 === 0) { const s = hash(i, 6, d0), t = face(a, 1, true), o = face(a, 1, false); k.sprig([t[0] + (o[0] - t[0]) * s, t[1] - 0.05, t[2] + (o[2] - t[2]) * s], [Math.cos(i), 0.4, Math.sin(i)], size * 1.4, c, i * 3 + 2 + d0); }
        }
      }
    }
    // plaque in the floor, midway between the ends of the benches at the east opening
    const [pu, pv] = at(6.85, rad(11)), ph = g(pu, pv) + 0.06;
    k.sub(pu, pv, 11, () => {
      k.box('stone', -0.3, 0.3, ph - 0.05, ph + 0.02, -0.5, 0.5, 0x6f6658);
      k.box('stone', -0.22, 0.22, ph - 0.05, ph + 0.02, -0.6, 0.6, 0x6f6658);
      if (d > 0) return;
      for (let i = 0; i < 5; i++) k.box('stone', 0.15 - i * 0.085, (i ? 0.175 : 0.2) - i * 0.085, ph, ph + 0.027, i ? -0.42 : -0.26, i ? 0.42 : 0.26, 0xa39a86);
    });
  };
  // round bronze markers where the paths enter the glade: far from the pool, so one light mesh of their own
  const markers = (k: HallKit): void => {
    for (const [x, z] of MARKERS) {
      const u0 = x - POOL[0], v0 = z - POOL[1], h = (u: number, v: number): number => g(u, v) + 0.065, n = 32;
      for (let i = 0; i < n; i++) {
        const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2;
        sector(k, 'stone', u0, v0, 0.92, 1.56, a0, a1, h, i % 4 === 0 ? 0xc4c2bc : 0xcfcdc7);
        sector(k, 'stone', u0, v0, 0, 0.92, a0, a1, h, BRONZE);
        for (const [r, w] of [[0.9, 0.03], [0.63, 0.02], [0.44, 0.02]]) sector(k, 'stone', u0, v0, r - w, r, a0, a1, (p, q) => h(p, q) + 0.006, 0x8f7558);
        sector(k, 'stone', u0, v0, 0.05, 0.42, a0, a1, (p, q) => h(p, q) + 0.004, i % 2 ? 0x5f4c3b : 0x675342);
        if (i % 4 === 0) sector(k, 'stone', u0, v0, 0.93, 1.55, a0, a0 + 0.014, (p, q) => h(p, q) + 0.005, 0x6f6d68);
      }
    }
  };

  const mats = hallMaterials(ctx, { bearing: 0, slab: 0.17, circle: [POOL[0], POOL[1], 8], ring: 0.2 });
  const lod = buildLevels('memorial-glade', frame, 12, mats, make, 40, 110);
  const group = new THREE.Group();
  const discs = new HallKit(frame, 0);
  markers(discs);
  group.add(lod, discs.build(mats, 'memorial-glade-markers'));
  // still, nearly black water
  const water = new THREE.Mesh(new THREE.CircleGeometry(POOL_R + 0.01, 48).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: BASIN, roughness: 0.07, metalness: 0, name: 'memorial pool water' }));
  water.position.set(POOL[0], gHi + level, POOL[1]);
  water.receiveShadow = true;
  water.name = 'memorial pool water';
  group.add(water);

  // solids
  const C = new Solids(ctx, new HallKit(frame, 0));
  ctx.addCollider({ kind: 'cylinder', center: POOL, radius: RING_R, yMin: gHi + bottom, yMax: gHi + rim, walkableTop: true });
  for (const [d0, d1] of ARCS) {
    const n = Math.round((d1 - d0) / 9);
    for (let i = 0; i < n; i++) {
      const a0 = rad(d0 + ((d1 - d0) * i) / n), a1 = rad(d0 + ((d1 - d0) * (i + 1)) / n), base = g(...at(BENCH_R, (a0 + a1) / 2));
      C.prism([at(BENCH_R - 0.32, a0), at(BENCH_R + 0.3, a0), at(BENCH_R + 0.3, a1), at(BENCH_R - 0.32, a1)], base - 0.4, benchTop(d0, d1));
      if (i > 0 && i < n - 1) C.prism([at(7.85, a0), at(9.4, a0), at(9.4, a1), at(7.85, a1)], base - 0.4, base + 2.6, { walkableTop: false, climbable: false });
    }
  }
  group.name = 'memorial-glade';
  group.userData.levels = { rim: gHi + rim, level: gHi + level };
  return group;
}

const glade: Landmark = {
  id: 'memorial-glade',
  name: 'Memorial Glade',
  replaces: [],
  views: [
    { name: 'glade from the north at golden hour', pos: [-190.4, 89.3, -142.6], target: [-128.0, 98.0, -45.0] },
    { name: 'Memorial Pool', pos: [-199.5, 87.6, -110.4], target: [-212.0, 85.7, -110.2] },
  ],
  // the map data has a lamp standing in the open floor in front of the pool; the photographs show none there
  clearProps: [{ x: -206.4, z: -110.8, r: 1.6 }],
  build: buildGlade,
};

export default glade;
