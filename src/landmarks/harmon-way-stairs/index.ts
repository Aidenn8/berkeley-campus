/**
 * The broad stairs up the lawn between Valley Life Sciences and Moffitt Library, from the creekside path to Harmon Way: concrete treads between
 * low kerbs, a slim dark rail on either side.
 *
 * Sources, all looked at:
 * - Line and rails: OpenStreetMap way 38939546; outline (9.4 by 6.5 m of pale concrete): NAIP aerial; foot and head: USGS lidar 2021 along three lines.
 * - 18 risers, the kerbs, the rails with their level ends: "Green Stairway", Flickr (through Openverse, 990270d5), seen from the path to the south-west.
 */
import * as THREE from 'three';
import type { Landmark, LandmarkCtx } from '../types';
import { Frame, HallKit, Solids, buildLevels, hallMaterials, type UV, type V3 } from '../halls/kit';
import { parapet } from '../north/parts';
import { climb, even, lay, stop, type Ground, type Run } from '../stadium-approach/parts';

/** u up the stairs, v to the right of someone climbing; heights over 75 m. */
export const F = new Frame(-287.3, 39.35, -0.2968, 75);
export const RUN: Run = { p: [0, 0], deg: 0, s0: -3.9, s1: 3.75, h0: 0.33, h1: 2.68, n: 18 };
const W = 2.92, K = 3.1, HEAD = 5.2, LIFT = 0.035, TREAD = 0xbdb4a4, KERB = 0xcabfac, RAIL = 0x33393a;
const edge = (v: number): UV[] => [[-8, v], [8, v]];
const TOP: UV[] = [[RUN.s1, -W], [HEAD, -W], [HEAD, W], [RUN.s1, W]];

/** Kerbs beside the stairs: in plan, with the height of their tops over the nosings. */
const kerbs = (g: Ground): { line: UV[]; top: number[]; foot: number[] }[] => [-K, K].map((v) => {
  const line: UV[] = [[RUN.s0 - 0.35, v], [RUN.s0, v], [RUN.s1, v], [HEAD, v]];
  return { line, top: [RUN.h0 + 0.16, RUN.h0 + 0.3, RUN.h1 + 0.22, Math.max(RUN.h1 + 0.1, g(HEAD, v) + 0.08)], foot: line.map((p) => g(...p) - 0.35) };
});

function stairs(k: HallKit, g: Ground): void {
  const e = even(g);
  climb(k, [RUN], edge(-W), edge(W), LIFT, TREAD, TREAD, [0.05, 0.95], RAIL);
  lay(k, 'paving', TOP, (u, v) => Math.max(e(u, v), u < RUN.s1 + 0.1 ? RUN.h1 : -9) + LIFT, 1.5, TREAD);
  for (const q of kerbs(g)) parapet(k, q.line, q.foot, q.top, 0.36, KERB);
}

const lm: Landmark = {
  id: 'harmon-way-stairs',
  name: 'Stairs to Harmon Way',
  replaces: [],
  views: [{ name: 'Stairs up the lawn to Harmon Way', pos: [-300.5, 77.1, 51], target: [-287, 76.6, 39] }],
  clearProps: [{ x: F.x(0, 0), z: F.z(0, 0), r: 4 }],
  build(ctx: LandmarkCtx) {
    const g: Ground = (u, v) => ctx.heightAt(F.x(u, v), F.z(u, v)) - F.base, group = new THREE.Group(); group.name = 'harmon-way-stairs';
    group.add(buildLevels('harmon way stairs', F, 8, hallMaterials(ctx, { bearing: 0.2968, slab: 1.5 }), (k) => stairs(k, g), 45, 140));
    const walk = new HallKit(F), s = new Solids(ctx, new HallKit(F)), e = even(g);
    climb(walk, [RUN], edge(-W), edge(W), LIFT, 0, 0, [], 0, walk); lay(walk, 'tile', TOP, (u, v) => e(u, v) + LIFT, 1.5, 0xffffff);
    for (const q of kerbs(g)) parapet(walk, q.line, q.foot, q.top, 0.36, 0, undefined, s);
    for (const v of [-W + 0.29, W - 0.29]) stop(s, [0, 0.5, 1].map((t): V3 => [RUN.s0 + (RUN.s1 - RUN.s0) * t, RUN.h0 + (RUN.h1 - RUN.h0) * t, v]), 0.95);
    s.walk(walk, 'harmon way stairs walk');
    return group;
  },
};

export default lm;
