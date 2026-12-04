/**
 * California Memorial Stadium.
 *
 * Facts (https://en.wikipedia.org/wiki/California_Memorial_Stadium): opened 24 November 1923, architects John Galen Howard, Baker &
 * Carpenter and George E. Cunningham, its west side after the Colosseum in Rome; rebuilt inside from 2010 to 2012 with a new press
 * box over the west stands. The Hayward Fault passes under the field, nearly from goal post to goal post.
 *
 * Placement and sizes: plan.ts (lidar of 2021, aerial of 2022). Outline of the outside wall: OpenStreetMap relation 1734979, whose baked
 * shell this replaces. What the seats and the field look like: aerials of August 2024 and photographs from the stands of 2014, 2024 and
 * November 2025 (Wikimedia Commons, Category:California Memorial Stadium). Trademarks on field and walls are left out.
 */
import type * as THREE from 'three';
import type { Landmark, LandmarkCtx } from '../types';
import { buildLevels, Frame, hallMaterials, HallKit, Solids, type UV } from '../halls/kit';
import { bowlColliders, drawBowl, layout } from './bowl';
import { drawField, goalposts, wallLine } from './field';
import { bays, endBlocks, facade, outsideColliders, pressBox, rimPosts, southClub } from './outside';
import { BEARING, CENTRE, PARAPET, RIM, ROW0, ROWS } from './plan';
import { yard } from './yard';

const SHELL_ID = 'r1734979', HUT_ID = 'w1013176542';
/** Heights over the sea, with the turf at 123.85 m in the lidar. */
export const STADIUM_CONST = { FIELD_C: CENTRE, FIELD_ANGLE: (BEARING * Math.PI) / 180, ROW0_Y: 123.85 + ROW0, RIM_Y: 123.85 + RIM, PARAPET_Y: 123.85 + PARAPET, ROWS };

function build(ctx: LandmarkCtx): THREE.Object3D {
  const shell = ctx.building(SHELL_ID);
  if (!shell) throw new Error(`memorial-stadium: shell ${SHELL_ID} not found`);
  const turf = ctx.heightAt(...CENTRE) + 0.12, frame = new Frame(...CENTRE, (BEARING * Math.PI) / 180, turf);
  const k0 = new HallKit(frame, 0), solids = new Solids(ctx, k0), ring = shell.footprint.map(([x, z]): UV => frame.uv(x, z));
  const ground = (p: UV) => ctx.heightAt(...frame.xz(...p)) - turf;
  const bowl = layout(ctx, k0, ring), list = bays(ctx, k0, ring), south = ground([119.5, 0]), walls = wallLine();

  bowlColliders(k0, solids, bowl);
  outsideColliders(solids, list, bowl, south);
  solids.prism(walls, -2, 0);
  goalposts(new HallKit(frame, 2), solids);
  rimPosts(new HallKit(frame, 2), ctx, ground);
  yard(k0, ground, solids);
  for (const u of [-112, -98, -86]) { const [x, z] = frame.xz(u, 0); ctx.addLamp(x, turf + 4.6, z, { intensity: 0.8 }); } // in the tunnel

  return buildLevels('memorial-stadium', frame, 120, hallMaterials(ctx), (k) => {
    drawBowl(k, bowl);
    drawField(k, walls);
    goalposts(k, null);
    facade(k, list);
    endBlocks(k, bowl, south);
    southClub(k);
    pressBox(k);
    rimPosts(k, null, ground);
    yard(k, ground);
  }, 90, 260);
}

const stadium: Landmark = {
  id: 'memorial-stadium',
  name: 'California Memorial Stadium',
  replaces: [SHELL_ID, HUT_ID],
  // False lidar trees detected on the stands.
  clearTrees: [{ x: 622.7, z: 112.3, r: 80 }, { x: 672, z: 159, r: 8 }],
  views: [
    { name: 'stadium from the hill above', pos: [700, 230, -60], target: [612, 135, 120] },
    { name: 'inside the stadium bowl', pos: [674.7, 140.8, 64.7], target: [585, 124, 145] },
    { name: 'west facade arches', pos: [494, 126.0, 46], target: [548, 140.0, 100] },
    { name: 'north gate of the stadium', pos: [521, 128.5, 8], target: [546, 137, 28] },
  ],
  build,
};

export default stadium;
