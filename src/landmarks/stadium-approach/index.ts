/**
 * The two ways up to California Memorial Stadium from the west. At the north-west corner a plaza with a planted bed, where the California Golden
 * Bear stands up on its rock beside the stairs to the north gates; from Piedmont four flights climb to a smooth little plaza with a round marble
 * seat, the stone front of the Simpson Center (2012) and the stairs along it to the south gates.
 *
 * Sources, all looked at:
 * - The bear: a bronze of 1996 at the foot of the Haas Stairs (OpenStreetMap node 12167143802; the library's tour of campus bears, lib.berkeley.edu);
 *   its height, stance and surroundings from "University of California-Berkeley" by The West End, Flickr 14839919512, and two photographs of the
 *   tour and of the stadium's architects (studios.com). An own plain figure of that size and posture, not a copy of the artist's surface.
 * - Flights, landings, walls and kerbs (risers, heights to 5 cm): USGS lidar 2021; lines of walls, fences, seat: OpenStreetMap; paving: NAIP aerial.
 * - The front of the Simpson Center, its door, name and glass rails: photographs on studios.com.
 * Approximate: the rails' places to about 0.3 m, the shrubs, and everything printed on the signs (left blank).
 */
import * as THREE from 'three';
import type { Landmark, LandmarkCtx } from '../types';
import { HallKit, Solids, buildLevels } from '../halls/kit';
import { withBronze } from '../halls/figure';
import { NW, northWest, northWestSolids } from './north-west';
import { CUT, FOOT, SW, footHeight, southWest, southWestSolids } from './south-west';
import { lay, type Ground } from './parts';
import { sampleHeight } from '../../data/load';
import { CUT_ORDER, cutMaterial } from '../downtown-berkeley-station/parts';

/**
 * Leaves the drawn terrain out where it runs up the foot of the walls (as at the stairwells of the station): a sheet a little
 * higher than anything the survey has within half a metre, in front of nothing but the wall and the model's own paving.
 */
function cutOut(ctx: LandmarkCtx): THREE.Mesh {
  const raw = (u: number, v: number): number => sampleHeight(ctx.world.terrain, SW.x(u, v), SW.z(u, v)) - SW.base, N = [-0.6, 0, 0.6], h: Ground = (u, v) => Math.max(...N.flatMap((a) => N.map((b) => raw(u + a, v + b)))) + 0.06;
  const k = new HallKit(SW); lay(k, 'tile', CUT, h, 1, 0xffffff);
  const m = k.build({ tile: cutMaterial() } as never, 'cut-out').children[0] as THREE.Mesh;
  m.removeFromParent(); m.name = 'stadium cut-out'; m.renderOrder = CUT_ORDER; m.userData.castShadow = false; m.position.set(-SW.cx, -SW.base, -SW.cz); return m;
}

const lm: Landmark = {
  id: 'stadium-approach',
  name: 'Stadium stairs and the California Golden Bear',
  replaces: [],
  views: [{ name: 'California Golden Bear at the stadium', pos: [457.4, 119.6, 50], target: [464.5, 119.6, 48.4] }, { name: 'Simpson Center, the entrance', pos: [528, 121.9, 199], target: [535.5, 122.4, 188] }],
  // the bear is modelled here
  clearProps: [{ x: 464.04, z: 48.72, r: 2.5, art: true }],
  pits: [{ ring: FOOT.map(([u, v]) => SW.xz(u, v)), height: footHeight }],
  build(ctx: LandmarkCtx) {
    const group = new THREE.Group(); group.name = 'stadium-approach';
    for (const [F, name, size, make, solid, bearing] of [[NW, 'stadium north-west', 24, northWest, northWestSolids, 0.19], [SW, 'stadium south-west', 48, southWest, southWestSolids, 0.45]] as const) {
      const g: Ground = (u, v) => ctx.heightAt(F.x(u, v), F.z(u, v)) - F.base;
      const lod = buildLevels(name, F, size, withBronze(ctx, { bearing, slab: 1.5 }), (k) => make(k, g), 45, 150); group.add(lod);
      if (F === SW) { const c = cutOut(ctx); lod.levels[0].object.add(c); lod.levels[1].object.add(c.clone()); }
      const walk = new HallKit(F), s = new Solids(ctx, new HallKit(F)); solid(s, walk, g); s.walk(walk, `${name} walk`);
    }
    for (const [x, y, z] of [[534.6, 122.5, 188.9], [539.4, 122.5, 191.4]]) ctx.addLamp(x, y, z, { intensity: 0.5 });
    return group;
  },
};

export default lm;
