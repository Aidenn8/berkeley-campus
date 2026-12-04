/**
 * Downtown Berkeley BART station: the plaza of 2018 with the glass and steel canopy over the escalators, the four small
 * glass entrances on Shattuck Avenue, and the older brick stair and lift at Center Street. Every way down ends at a closed
 * grille a short flight below the street.
 *
 * Evidence
 * - 0.5 m lidar surface (2021): place, size, roof lines and depths of every entrance but the brick one, kerb, masts, shelters.
 * - Photographs (Commons): 23 July 2026 "Downtown Berkeley station" set (all entrances, sails, shelters, paving), the canopy
 *   by day and night in 2018, the entrance on Allston Way in 2019, the lift tower in 2022. NAIP aerial of 2022.
 * - OpenStreetMap: entrance nodes with their numbers, the ring of glass pavers (way 633246345), shelters.
 * - bart.gov, "Downtown Berkeley BART Plaza and Transit Area Improvement Project": glass floor lit at night, pavers, shelters.
 * Approximate: the brick stair (trees hide it from the lidar), café tables, the inside of the stairwells below the landings,
 * the sails' corners. Left out: the operator's logo, notices, map boards.
 */
import * as THREE from 'three';
import type { Landmark, LandmarkCtx } from '../types';
import { HallKit, buildLevels, hallMaterials } from '../halls/kit';
import { CUT_ORDER, Sheets, cutMaterial, floorAt, glowMaterial, paneMaterial } from './parts';
import { WAYS, type Way } from './entrances';
import { NOT_TREES, PLAZA, drawPlaza } from './plaza';

/** The ground over a stairwell, left out: shown with the levels of detail that have the stairs under it. */
function cutOut(w: Way, mat: THREE.Material): THREE.Mesh {
  const s = new Sheets(), k = new HallKit(w.frame), [a, b, c, d] = w.cut, up = 0.06;
  s.add(k, [a, d, c, b].map(([u, v]) => [u, up, v]));
  const m = s.mesh(`${w.id} cut-out`, mat);
  m.renderOrder = CUT_ORDER;
  return m;
}

function build(ctx: LandmarkCtx): THREE.Object3D {
  const root = new THREE.Group();
  root.name = 'downtown-berkeley-station';
  const site = { ctx, glass: new Sheets(), light: new Sheets() }, sails = new Sheets(), mats = hallMaterials(ctx), cut = cutMaterial();
  for (const w of WAYS) {
    const lod = buildLevels(`station ${w.id}`, w.frame, w.size, mats, (k) => w.draw(k, site), 50, 150);
    for (const i of [0, 1]) { const m = cutOut(w, cut); m.position.set(-w.frame.cx, -w.frame.base, -w.frame.cz); lod.levels[i].object.add(m); }
    root.add(lod);
  }
  let hung = false;
  root.add(buildLevels('station plaza', PLAZA, 45, hallMaterials(ctx, { bearing: -PLAZA.theta, slab: 0.3 }), (k) => { drawPlaza(k, site, WAYS, hung ? new Sheets() : sails); hung = true; }, 45, 150));
  const glass = site.glass.mesh('station glass', paneMaterial()), glow = glowMaterial(ctx), light = site.light.mesh('station light', glow.mat);
  glass.receiveShadow = false;
  light.onBeforeRender = glow.hook;
  // the sun shines through the cloth
  const sail = new THREE.MeshStandardMaterial({ name: 'sail cloth', vertexColors: true, roughness: 0.8, side: THREE.DoubleSide, emissive: new THREE.Color(0x1aa5b0) }), cloth = sails.mesh('station sails', sail);
  cloth.userData.castShadow = true;
  cloth.onBeforeRender = () => { sail.emissiveIntensity = 0.32 * (1 - THREE.MathUtils.smoothstep(ctx.env.night, 0, 0.6)); };
  // what cannot join the shared batches goes when it is too far to see
  const extra = new THREE.LOD(), near = new THREE.Group();
  near.add(glass, light, cloth);
  for (const m of near.children) m.position.set(-PLAZA.cx, -PLAZA.base, -(PLAZA.cz - 50));
  extra.position.set(PLAZA.cx, PLAZA.base, PLAZA.cz - 50);
  extra.name = 'station glass';
  extra.addLevel(near, 0, 0.03); extra.addLevel(new THREE.Group(), 330, 0.03);
  root.add(extra);
  return root;
}

const pit = (w: Way) => ({
  ring: w.cut.map(([u, v]) => w.frame.xz(Math.max(-w.s.hw, Math.min(w.s.hw, u)), Math.min(w.s.end, v))),
  height: (x: number, z: number) => w.frame.base + floorAt(w.s.line, w.frame.uv(x, z)[1]),
});

const station: Landmark = {
  id: 'downtown-berkeley-station',
  name: 'Downtown Berkeley BART station',
  replaces: ['w635531127', 'w635531128', 'w635531129'],
  views: [
    { name: 'canopy from the west side of the plaza', pos: [-926.5, 58.9, 231.5], target: [-908, 60, 224] },
    { name: 'plaza from Allston Way', pos: [-899.5, 58.2, 300.5], target: [-906, 59.5, 280] },
    { name: 'entrance on Addison Street', pos: [-904.5, 59.4, 112.5], target: [-905.3, 59.6, 124] },
  ],
  clearShops: true,
  pits: WAYS.map(pit),
  clearTrees: [...NOT_TREES, ...WAYS.map((w) => { const [x, z] = w.frame.xz(0, (w.cut[0][1] + w.cut[2][1]) / 2); return { x, z, r: 3.2 }; })],
  clearProps: [{ x: -908, z: 225, r: 9 }, { x: -908.7, z: 235.7, r: 1, art: true }, ...WAYS.map((w) => { const [x, z] = w.frame.xz(0, 4); return { x, z, r: 4.5 }; })],
  build,
};
export default station;
