/**
 * Sproul Hall, the Savio Steps and Upper Sproul Plaza with Ludwig's Fountain.
 *
 * Facts
 * - Sproul Hall: built 1941 (construction 1940-42) to designs by Arthur Brown Jr., the campus supervising
 *   architect from 1938; neoclassical; the administration building, occupied by Free Speech Movement students
 *   in December 1964. https://www.berkeley.edu/map/sproul-hall/ , https://pcad.lib.washington.edu/building/6782/
 *   https://en.wikipedia.org/wiki/Arthur_Brown_Jr.
 * - The hall "sits on a rise above Upper Sproul" with a broad terraced stairway to its entrance; Mario Savio
 *   spoke from these steps in 1964 and a small brass marker names them the Mario Savio Steps. The plaza was
 *   designed by Lawrence Halprin in 1962; Upper Sproul is lined with a double row of pollarded London plane
 *   trees and lies twelve feet above Lower Sproul. https://en.wikipedia.org/wiki/Sproul_Plaza
 * - Ludwig's Fountain: the Student Union plaza opened in 1960; a German short-haired pointer, Ludwig von
 *   Schwarenburg, played in the fountain every day until 1965 and the Regents named it after him (1961 per
 *   the campus traditions page). https://berkeleyplaques.org/?p=7241 , https://www.berkeley.edu/?p=111
 * - The Circle of Freedom (Free Speech Monument) sits in the brick plaza (OSM way 24026033).
 *
 * Shape and size (photos on Wikimedia Commons, Category:Sproul_Hall and Category:Sproul_Plaza, matched to data)
 * - Plan from the OSM footprint (way 24025028) and the 2021 lidar surface (0.5 m): a centre block 20 x 51.6 m, two
 *   wings 38.2 x 13.6 m projecting toward the plaza, a low range along the east side, a portico pavilion 15 m wide.
 * - Heights from the same surface: centre cornice 102.3, attic eave 104.6 behind it and ridge 109.0 m; wing eave 97.4
 *   and ridge 100.3 m; east range 91.8 m; pediment apex 104.1-104.2 m. The aerial shows the tiled roofs as hipped rings
 *   round flat wells with masts and ducts, and pale decks where the wings meet the centre block.
 * - Ground 83.2 m at the foot of the steps, landings at 83.9 and 84.7 m, top landing 86.5-86.6 m.
 * - Portico: four unfluted Ionic columns in antis (photos), about 1.36 m diameter and 12 m to the top of the capital;
 *   four window bays each side of it, set deep; small iron balconies on the second floor; light grey painted concrete.
 * - Fountain: lidar shows a 7.2 m ring with a rim 0.45 m above the brick, centred at (-144.4, 277.3).
 * - Plaza paving (2022-24 aerial image and photos): herringbone brick only between the steps and the Student Union, with
 *   a 7.4 m grid of pale concrete bands and thin dark diagonals; small dark grey pavers on the diagonal north and south
 *   of it; a round pale paving just south of Sather Gate; exposed-aggregate landings with brick lines.
 */
import * as THREE from 'three';
import type { Landmark, LandmarkCtx, LandmarkView } from '../types';
import { buildHall } from './building';
import { buildPlaza } from './plaza';
import { assemble, southMats } from '../south/model';
import { FOUNTAIN, TH, wx, wz } from './frame';

const view = (name: string, u: number, v: number, y: number, tu: number, tv: number, ty: number): LandmarkView => ({
  name,
  pos: [wx(u, v), y, wz(u, v)],
  target: [wx(tu, tv), ty, wz(tu, tv)],
});

const views: LandmarkView[] = [
  view('Sproul steps', -36, 11.5, 85.0, 2, -1.5, 93),
  { name: "Ludwig's Fountain", pos: [-132.6, 84.7, 279.6], target: [FOUNTAIN.x, 83.7, FOUNTAIN.z] },
  view('Sproul Hall from Upper Sproul', -40, -55, 84.5, 0, -5, 93.5),
  view('Sproul Plaza from above', -40, 26, 100.5, -2, -9, 88),
];

function build(ctx: LandmarkCtx): THREE.Object3D {
  const hall = buildHall(ctx);
  const plaza = buildPlaza(ctx, hall.kit, hall.fine, hall.levels, hall.lamps);

  const stone = (ctx.mats.granite as THREE.MeshStandardMaterial).clone();
  stone.vertexColors = true;
  stone.color.set(0xced0cd); // the painted concrete is a cool light grey, not the cream of the older granite halls
  const roof = (ctx.mats.redTile as THREE.MeshStandardMaterial).clone();
  roof.vertexColors = true;
  roof.color.set(0xb8654a);
  const south = southMats(ctx);
  const paving = south.paving as THREE.MeshStandardMaterial;
  // Small dark pavers on the diagonal.
  const pavers = paving.clone();
  pavers.userData.pave = { bearing: TH + Math.PI / 4, slab: 0.46 };
  // Panes that never light at night: the same reflective glass with its night glow off.
  const glassUnlit = (ctx.mats.glass as THREE.MeshStandardMaterial).clone();
  glassUnlit.emissiveIntensity = 0;
  glassUnlit.name = 'sproul glass (unlit)';
  const mats: Record<string, THREE.Material> = { ...south, stone, roof, pavers, glassUnlit, water: ctx.mats.water };

  const group = assemble('sproul-hall', hall.kit, hall.fine, mats, [-12, 0], 90, 160);
  for (const c of [...hall.colliders, ...plaza.solids.list]) ctx.addCollider(c);
  for (const w of hall.walkables) ctx.addWalkable(w);
  for (const [u, v, y] of plaza.lamps) ctx.addLamp(wx(u, v), y, wz(u, v), { intensity: 0.75 });
  group.userData.walkables = hall.walkables;
  return group;
}

const sproulHall: Landmark = {
  id: 'sproul-hall',
  name: 'Sproul Hall',
  replaces: ['Sproul Hall'],
  // Generated path lamps that fall on the plaza and the Savio Steps (this landmark places the real ones),
  // and the data's generic Ludwig's Fountain basin (modelled here at full size).
  clearProps: [
    { x: -137.98, z: 237.21, r: 1.5 },
    { x: -137.39, z: 260.82, r: 1.5 },
    { x: -129.85, z: 283.17, r: 1.5 },
    { x: -127.23, z: 280.29, r: 1.5 },
    { x: -144.17, z: 286.6, r: 1.5 },
    { x: -148.45, z: 264.13, r: 1.5 },
    { x: -149.66, z: 256.7, r: 1.5 },
    { x: -154.96, z: 221.34, r: 1.5 },
    { x: -156, z: 225.9, r: 3 },
    { x: -156.58, z: 238.89, r: 1.5 },
    { x: -130.77, z: 214.25, r: 1.5 },
    { x: -108.71, z: 288.37, r: 1.5 },
    { x: -143.28, z: 277.72, r: 3 },
  ],
  views,
  build,
};

export default sproulHall;
