/**
 * Memorial Glade: what the ground map cannot show, kept light. The lawn, paths and trees come from the world
 * renderer; this adds the World War II Memorial Pool at the glade's north-west corner with its two curved
 * stone benches and the bronze plaque in the pavement at the east opening.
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
 *   7 m radius with openings to the east and west, plaque node 12233615945.
 */
import * as THREE from 'three';
import type { Landmark, LandmarkCtx } from '../types';
import { Bucket, assemble, colliders, painted, type Frame, type V2 } from '../doe-library/kit';

const POOL: V2 = [-210.6, -110.2];
const POOL_R = 3.05;
const BENCH_R = 7.0;
// bench arcs (angles in the x-z plane, from OSM): south side 25..179 deg, north side -157..-3 deg
const ARCS: [number, number][] = [[25, 179], [-157, -3]];

const GRANITE = 0xcfc8ba;
const COPING = 0xddd7cb;
const BASIN = 0x55605f;
const BRONZE = 0x6e5434;

function buildGlade(ctx: LandmarkCtx): THREE.Object3D {
  // the module works in world axes (yaw 0) round the pool centre
  const frame: Frame = { ox: POOL[0], oz: POOL[1], yaw: 0 };
  const C = colliders(ctx, frame);
  const g = (u: number, v: number) => ctx.heightAt(POOL[0] + u, POOL[1] + v);
  let gLo = Infinity, gHi = -Infinity;
  for (let a = 0; a < 16; a++) {
    for (const r of [0, POOL_R, BENCH_R + 0.5]) {
      const h = g(Math.cos((a / 16) * Math.PI * 2) * r, Math.sin((a / 16) * Math.PI * 2) * r);
      gLo = Math.min(gLo, h); gHi = Math.max(gHi, h);
    }
  }
  const stone = new Bucket(), water = new Bucket(), metal = new Bucket();
  const rim = gHi + 0.42; // coping top
  const level = rim - 0.14; // water surface

  // pool: coping ring, inner basin wall, water
  const seg = 40;
  const ringPoly = (r: number): V2[] => Array.from({ length: seg }, (_, i) => [Math.cos((i / seg) * Math.PI * 2) * r, Math.sin((i / seg) * Math.PI * 2) * r] as V2);
  for (let i = 0; i < seg; i++) {
    const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
    const quad: V2[] = [
      [Math.cos(a0) * POOL_R, Math.sin(a0) * POOL_R], [Math.cos(a0) * (POOL_R + 0.45), Math.sin(a0) * (POOL_R + 0.45)],
      [Math.cos(a1) * (POOL_R + 0.45), Math.sin(a1) * (POOL_R + 0.45)], [Math.cos(a1) * POOL_R, Math.sin(a1) * POOL_R],
    ];
    stone.prism(quad, gLo - 0.5, rim, GRANITE, { topColor: COPING });
  }
  stone.prism(ringPoly(POOL_R), gLo - 0.5, level - 0.6, BASIN, { sides: false });
  water.prism(ringPoly(POOL_R), level - 0.05, level, 0xffffff, { sides: false });
  C.cylinder(0, 0, POOL_R + 0.45, gLo - 0.5, rim, true);

  // two curved stone benches on the 7 m circle
  for (const [d0, d1] of ARCS) {
    const n = Math.max(4, Math.round((d1 - d0) / 6));
    for (let i = 0; i < n; i++) {
      const a0 = THREE.MathUtils.degToRad(d0 + ((d1 - d0) * i) / n), a1 = THREE.MathUtils.degToRad(d0 + ((d1 - d0) * (i + 1)) / n);
      const r0 = BENCH_R - 0.28, r1 = BENCH_R + 0.28;
      const piece: V2[] = [[Math.cos(a0) * r0, Math.sin(a0) * r0], [Math.cos(a0) * r1, Math.sin(a0) * r1], [Math.cos(a1) * r1, Math.sin(a1) * r1], [Math.cos(a1) * r0, Math.sin(a1) * r0]];
      const am = (a0 + a1) / 2;
      const base = g(Math.cos(am) * BENCH_R, Math.sin(am) * BENCH_R);
      stone.prism(piece, base - 0.4, base + 0.46, GRANITE, { topColor: COPING });
      C.prism(piece, base - 0.4, base + 0.46, true);
    }
  }
  // bronze plaque set in the pavement at the east opening (OSM node 12233615945)
  const pu = -203.8 - POOL[0], pv = -109.9 - POOL[1];
  metal.boxMM(pu - 0.45, g(pu, pv) - 0.02, pv - 0.3, pu + 0.45, g(pu, pv) + 0.03, pv + 0.3, BRONZE, 'b');

  const waterMat = (ctx.mats.water as THREE.Material) ?? new THREE.MeshStandardMaterial({ color: 0x3e6c7b });
  const group = assemble(frame, [
    [stone, painted(ctx.mats.granite), 'memorial pool stone'],
    [water, waterMat, 'memorial pool water'],
    [metal, painted(ctx.mats.bronze), 'memorial pool plaque'],
  ]);
  group.name = 'memorial-glade';
  group.userData.levels = { rim, level };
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
  build: buildGlade,
};

export default glade;
