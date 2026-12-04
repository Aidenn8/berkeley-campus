/**
 * Physics South and Physics North (both LeConte Hall until 2020), one outline on the map.
 * South (1924, John Galen Howard) faces the lane to Gilman Hall, its younger copy of a front: eight Ionic half columns between
 * pedimented pavilions, two tall oak doors, and the copper lantern of the old library on the roof. North (1950) faces the
 * Campanile's esplanade: a plain block with sunk windows between flat piers, and three doors under pierced concrete screens.
 *
 * Sources, all looked at:
 * - East front: "LeConte Hall (Berkeley, CA).JPG", Wikimedia Commons; its doors: "Steps to the Past" (Flickr, through Openverse).
 * - Roofs, court, link and the covered walk from the Campanile: "Le Conte Hall" (Flickr, through Openverse) and
 *   "UC Berkeley, as seen from the Campanile" (dllu), Wikimedia Commons.
 * - West entrance: two photographs at https://odac.berkeley.edu/wayfinding/campus-buildings/physics-building and
 *   "MUN Group Shot in front of Leconte Hall" (Flickr, through Openverse).
 * - Dimensions: USGS lidar 2021 and the aerial image (the map's outline lies about 2 m too far east). Over the base 98.25 m:
 *   eaves 18.8, gables of the south hall 21.5, lantern 22.5 to 25.4, north ridges 22, link 17.8 and 21, bridges 13.2 and 17.6.
 * - Years, architect and the change of name: https://en.wikipedia.org/wiki/LeConte_Hall
 */
import * as THREE from 'three';
import type { Landmark, LandmarkCtx } from '../types';
import { buildLevels, hallMaterials } from '../halls/kit';
import { FN, FS, at } from './common';
import { north, solidNorth } from './north';
import { solidSouth, south } from './south';

const N = (u: number, v: number, r: number) => ({ x: FN.x(u, v), z: FN.z(u, v), r });
const S = (u: number, v: number, r: number) => ({ x: FS.x(u, v), z: FS.z(u, v), r });

const physics: Landmark = {
  id: 'physics',
  name: 'Physics North and South',
  replaces: ['w24024500'],
  views: [
    { name: 'Physics North, the west doors', pos: at(FN, -34, 2.1, 3), target: at(FN, -11, 6, 0) },
    { name: 'Physics South, the colonnade', pos: at(FS, 40, 6.2, 2), target: at(FS, 14, 11, 0) },
    { name: 'Physics South, the library lantern', pos: at(FS, -44, 44, 40), target: at(FS, 0, 20, 0) },
  ],
  clearTrees: [N(-14, 0, 8), N(-16, -8, 4), N(-16, 8, 4), N(-22, -5, 6), N(-22, 5, 6), S(16, -16, 3), S(17, 16, 3.5)],
  clearProps: [N(-17.6, 3.1, 2.5), N(-14, 0, 8), N(-16.6, 9.4, 3.5), N(-16.6, -9.4, 3.5), S(17.5, -16, 3.5), S(18, 16, 4)],
  build(ctx: LandmarkCtx) {
    const mats = hallMaterials(ctx), g = new THREE.Group();
    g.name = 'physics';
    g.add(buildLevels('physics-south', FS, 32, mats, (k) => south(k, ctx), 65, 180), buildLevels('physics-north', FN, 33, mats, (k) => north(k, ctx), 65, 180));
    solidSouth(ctx); solidNorth(ctx);
    return g;
  },
};

export default physics;
