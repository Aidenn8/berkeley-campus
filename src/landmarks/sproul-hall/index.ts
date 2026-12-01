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
 * - Plan from the OSM footprint (way 24025028): a centre block 21.6 x 52.5 m with wings projecting 10 m toward
 *   the plaza at both ends, a lower range along the east side, and a portico pavilion 15 m wide.
 * - Heights from the USGS 3DEP 2021 lidar surface (0.5 m): centre-block eave 102.3-102.6 and ridge 109.0 m,
 *   wing eave 97.4 and ridge 100.3 m, east range 91.8 m, pediment apex 104.1-104.2 m; ground 83.2 m at the foot
 *   of the steps, landings at 83.9 and 84.7 m, top landing 86.5-86.6 m.
 * - Portico: four unfluted Ionic columns in antis (photos), about 1.36 m diameter and 12 m to the top of the
 *   capital; three bays of windows behind, small wrought-iron balconies on the second floor, bronze doors.
 * - Fountain: lidar shows a 7.2 m ring with a rim 0.45 m above the brick, centred at (-144.4, 277.3).
 * - Plaza paving: herringbone brick with a 7.2 m grid of concrete bands and diagonals around the fountain;
 *   grey pavers on Upper Sproul; salmon tiles on the landings (aerial imagery and photos).
 */
import * as THREE from 'three';
import type { Landmark, LandmarkCtx, LandmarkView } from '../types';
import { buildHall } from './building';
import { buildPlaza } from './plaza';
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
  const plaza = buildPlaza(ctx, hall.levels, hall.lamps);

  const stone = (ctx.mats.granite as THREE.MeshStandardMaterial).clone();
  stone.vertexColors = true;
  const roof = (ctx.mats.redTile as THREE.MeshStandardMaterial).clone();
  roof.vertexColors = true;
  const plant = (ctx.mats.grass as THREE.MeshStandardMaterial).clone();
  plant.vertexColors = true;
  plant.color.set(0x5f7f3c);
  const paving = (ctx.mats.paving as THREE.MeshStandardMaterial | undefined)?.clone()
    ?? new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.93, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  // Herringbone square to the hall, 0.6 m pavers on Upper Sproul.
  paving.userData.pave = { bearing: TH, slab: 0.6 };
  // Panes that never light at night: the same reflective glass with its night glow off.
  const glassUnlit = (ctx.mats.glass as THREE.MeshStandardMaterial).clone();
  glassUnlit.emissiveIntensity = 0;
  glassUnlit.name = 'sproul glass (unlit)';
  const mats: Record<string, THREE.Material> = {
    stone, roof, plant, paving, glass: ctx.mats.glass, glassUnlit, dark: ctx.mats.metalDark, water: ctx.mats.water,
  };

  const group = new THREE.Group();
  group.name = 'sproul-hall';
  const building = new THREE.Group();
  building.name = 'sproul-hall-building';
  for (const m of hall.kit.meshes(mats)) building.add(m);
  const plazaGroup = new THREE.Group();
  plazaGroup.name = 'sproul-plaza';
  for (const m of plaza.kit.meshes(mats)) {
    if (m.material === paving) m.castShadow = false;
    plazaGroup.add(m);
  }
  group.add(building, plazaGroup);
  group.userData.tris = hall.kit.tris + plaza.kit.tris;

  for (const c of [...hall.colliders, ...plaza.colliders]) ctx.addCollider(c);
  for (const w of hall.walkables) ctx.addWalkable(w);
  for (const [u, v, y] of plaza.lamps) ctx.addLamp(wx(u, v), y, wz(u, v), { intensity: 1 });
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
    { x: -156.58, z: 238.89, r: 1.5 },
    { x: -130.77, z: 214.25, r: 1.5 },
    { x: -108.71, z: 288.37, r: 1.5 },
    { x: -143.28, z: 277.72, r: 3 },
  ],
  views,
  build,
};

export default sproulHall;
