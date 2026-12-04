/**
 * Hearst Greek Theatre.
 *
 * Facts:
 * - https://en.wikipedia.org/wiki/Hearst_Greek_Theatre : built 1903 (first used 16 May 1903, dedicated 24 September
 *   1903), designed by John Galen Howard with Julia Morgan assisting, paid for by William Randolph Hearst, based on
 *   the theatre at Epidaurus, 8,500 seats. "Doric columns and entablatures" line high walls on three sides of the
 *   stage, closed at both ends by square piers; a central doorway in an aedicule with secondary doors at the sides.
 *   Seating: a grassy area at the top, then 19 rows of concrete benches in a semicircle with 11 aisles.
 * - https://calperformances.org/visit/venues/greek-theatre/ : main stage 127 ft x 28 ft (38.7 m x 8.5 m).
 * - https://www.enr.com/articles/10582 : 40-ft unreinforced concrete columns (column + entablature height here).
 * - The upper bowl was rebuilt from 2023 to April 2024 (UC Berkeley Capital Strategies): bowl.ts.
 *
 * Placement and sizes from data (the open-air bowl is not a baked building, so nothing is replaced):
 * - OSM way 24025050 (building=theatre) and the USGS 3DEP 2021 lidar surface: orchestra centre (306.1, -179.3) from
 *   circle fits to the bowl contours, stage axis 52 deg from the long stage wall, orchestra floor 120.9 m, stage
 *   122.8 m, stage wall top 135.5 m (end piers 136.1 m), wall 4.9 m thick, wings 4 m thick, stage 39.5 m between
 *   the wings and 8.5 m deep. Bowl profile along the axis: orchestra to r 8.6 m, shallow terraces to r 22 m
 *   (122.9 m), a 1.4 m wall, 19 concrete rows to r 39 m (132.8 m), a 4 m walk; the flat top behind the lawn at 139.3 m.
 * Reference photos (Wikimedia Commons, Category:Hearst Greek Theatre): the stage wall with fluted engaged Doric
 * columns on a tall dado, a frieze of roundels and a cornice; grey concrete benches.
 *
 * From Gayley Road one comes to the back of the stage wall, which has no way through; the theatre is entered round its two ends.
 */
import type { Landmark, LandmarkCtx } from '../types';
import { buildLevels, Frame, hallMaterials, HallKit, Solids } from '../halls/kit';
import { Bowl, bowlColliders, drawBowl } from './bowl';
import { buildStage, O, U, W2 } from './stage';

function build(ctx: LandmarkCtx) {
  const frame = new Frame(...O, Math.atan2(U[1], U[0]), ctx.heightAt(...O)), k0 = new HallKit(frame, 0), bowl = new Bowl(ctx);
  const ground = (u: number, v: number) => ctx.heightAt(...W2(u, v));
  bowlColliders(ctx, k0, new Solids(ctx, k0), bowl);
  buildStage(new HallKit(frame, 2), ctx.addCollider, ground);
  return buildLevels('greek-theatre', frame, 64, hallMaterials(ctx), (k) => { drawBowl(k, bowl); buildStage(k, null, ground); }, 80, 230);
}

/** Circles of 5 m on arcs round the orchestra: angles from a0 to a1 degrees, radii r0 to r1. */
const arc = (a0: number, a1: number, r0: number, r1: number) => {
  const out: { x: number; z: number; r: number }[] = [];
  for (let r = r0; r <= r1; r += 6) for (let a = a0, d = (6 / r) * (180 / Math.PI); a <= a1; a += d) { const t = (a * Math.PI) / 180, [x, z] = W2(Math.sin(t) * r, Math.cos(t) * r); out.push({ x, z, r: 5 }); }
  return out;
};
/** The lawn and the plaza: the trees the 2021 lidar still has there were gone in the aerials of 2024. */
const REBUILT = [...arc(-62, 62, 42, 66), ...arc(-58, 24, 72, 72)];

const greek: Landmark = {
  id: 'greek-theatre',
  name: 'Hearst Greek Theatre',
  replaces: [],
  clearTrees: [
    // False lidar trees detected on top of the stage wall.
    { x: 284, z: -190, r: 3 }, { x: 279, z: -184, r: 3 }, { x: 283, z: -177, r: 3 }, { x: 293, z: -163, r: 3 }, { x: 299, z: -157, r: 3 }, { x: 312, z: -156, r: 3 }, { x: 305, z: -152, r: 3 },
    ...REBUILT,
  ],
  clearProps: REBUILT,
  views: [
    { name: 'Greek Theatre stage from the seats', pos: [335.3, 133.4, -202.0], target: [294.3, 127.5, -170.1] },
    { name: 'Greek Theatre from above the grass', pos: [372, 165, -232], target: [300, 124, -176] },
    { name: 'Lawn of the Greek Theatre', pos: [326.5, 141.2, -232.5], target: [318, 133, -190] },
  ],
  build,
};

export default greek;