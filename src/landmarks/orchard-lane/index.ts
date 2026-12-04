/**
 * Orchard Lane, the stairs from Panoramic Way up to its next loop (Panoramic Hill, laid out by Henry Atkins from 1909).
 *
 * - Plan and heights: ground points of the 2021 lidar in sections across the lane every metre; they show the brick slope, the six flights
 *   and the level places between them. The way in OpenStreetMap runs one to two metres north of them in its lower half.
 * - Look: photographs on Wikimedia Commons of February 2023, from the foot, from the landing at Mosswood Lane, and down from the top: herringbone
 *   brick with concrete gutters, dark weathered concrete steps, solid cheek walls with a flat coping, piers with moulded caps, balustrades
 *   with turned balusters at the landings, a fence of dark boards to the north. Looked at only. The plaque is blank.
 * - Guessed: the number of balusters, the mouldings of the caps. The sleeper steps of Mosswood Lane and of the next stretch are not modelled.
 */
import * as THREE from 'three';
import { sampleHeight } from '../../data/load';
import type { Landmark, LandmarkCtx } from '../types';
import { buildLevels, hallMaterials, HallKit, Solids, type UV } from '../halls/kit';
import { CUT_ORDER, cutMaterial } from '../downtown-berkeley-station/parts';
import { F, floors, lane, PIECES, sheet, solids, WALL } from './lane';

/** Leaves the drawn terrain out over the treads, for its metre grid cannot follow them: a sheet a little over it, never higher than the walls. */
function cutOut(ctx: LandmarkCtx): THREE.Mesh {
  const raw = (u: number, v: number): number => sampleHeight(ctx.world.terrain, F.x(u, v), F.z(u, v)) - F.base, N = [-0.4, 0, 0.4];
  const k = new HallKit(F);
  for (const f of floors()) sheet(k, 'tile', f.ring, (u, v) => {
    const bank = f.open ? Math.min(f.bank, 0.02 + Math.max(0, Math.hypot(u - f.open[0], v - f.open[1]) - 1) * 0.8) : f.bank;
    return Math.min(Math.max(...N.flatMap((a) => N.map((b) => raw(u + a, v + b)))) + 0.08, f.at(u, v) + bank);
  }, 0.5, 0xffffff);
  const m = k.build({ tile: cutMaterial() } as never, 'cut-out').children[0] as THREE.Mesh;
  m.removeFromParent();
  m.name = 'lane cut-out'; m.renderOrder = CUT_ORDER; m.userData.castShadow = false; m.position.set(-F.cx, -F.base, -F.cz);
  return m;
}

const orchardLane: Landmark = {
  id: 'orchard-lane',
  name: 'Orchard Lane stairs',
  replaces: [],
  views: [
    { name: 'Orchard Lane from the landing', pos: [750.2, 148.9, 323.2], target: [759, 150.6, 324.3] },
    { name: 'Orchard Lane from Panoramic Way', pos: [731.5, 143.8, 331.9], target: [744, 145.2, 329.3] },
  ],
  pits: floors().map((f) => ({ ring: f.ring.map(([u, v]) => F.xz(u, v)), height: (x: number, z: number) => F.base + f.at(...(F.uv(x, z) as UV)) })),
  // The redwoods of the lower part stand north of the lane (photograph from its foot): its deck is measured from 1.5 m further south.
  decks: PIECES.map((p, i) => {
    const [dx, dz] = [p.b[0] - p.a[0], p.b[1] - p.a[1]], l = Math.hypot(dx, dz), s = i < 2 ? 1.5 : 0;
    const at = (q: readonly number[]): [number, number] => [q[0] - (dz / l) * s, q[1] + (dx / l) * s];
    return { a: at(p.a), b: at(p.b), half: Math.max(...p.w) / 2 + WALL + s };
  }),
  clearProps: [{ x: 732.6, z: 333.1, r: 1.5, art: true }], // the name board of the data stood in the lane
  build(ctx: LandmarkCtx) {
    const g = (u: number, v: number): number => sampleHeight(ctx.world.terrain, F.x(u, v), F.z(u, v)) - F.base;
    const lod = buildLevels('orchard-lane', F, 34, hallMaterials(ctx, { bearing: 14, slab: 1.5 }), (k) => lane(k, g), 45, 150);
    const c = cutOut(ctx);
    lod.levels[0].object.add(c); lod.levels[1].object.add(c.clone());
    const walk = new HallKit(F), s = new Solids(ctx, new HallKit(F));
    solids(s, walk, g);
    s.walk(walk, 'orchard-lane walk');
    return lod;
  },
};
export default orchardLane;
