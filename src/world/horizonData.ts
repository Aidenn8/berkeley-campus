/**
 * True positions for the horizon set, in world metres (x east, z south from the Campanile), converted from
 * WGS84 with the pipeline's UTM 10N frame. Heights in metres above ground (towers) or above water (bridges).
 *
 * Sources:
 * - Building heights: https://en.wikipedia.org/wiki/List_of_tallest_buildings_in_San_Francisco (CTBUH);
 *   positions are OSM outline centres (within ~15 m of Wikipedia's coordinates).
 * - Coit Tower 64 m on Telegraph Hill (87 m): https://en.wikipedia.org/wiki/Coit_Tower
 * - Sutro Tower 297.8 m on a ~254 m hill: https://en.wikipedia.org/wiki/Sutro_Tower
 * - Golden Gate Bridge (towers 227 m above water, 1,280 m main span, 343 m side spans, 67 m clearance,
 *   International Orange): https://www.goldengate.org/bridge/history-research/statistics-data/design-construction-stats/
 * - Bay Bridge west span piers W1-W7 from OSM pier tags; towers 160 m (526 ft); SAS tower 160 m (525 ft):
 *   https://mtc.ca.gov/node/4029857 and https://en.wikipedia.org/wiki/San_Francisco%E2%80%93Oakland_Bay_Bridge
 */

export type TowerKind = 'box' | 'taper' | 'pyramid' | 'salesforce' | 'cylinder' | 'slab';

export interface HorizonTower {
  name: string;
  x: number;
  z: number;
  /** Height above ground (m). */
  h: number;
  /** Footprint (m) along local x and z before rotation. */
  w: number;
  d: number;
  /** Rotation about y (radians). */
  rot: number;
  kind: TowerKind;
  /** Known ground elevation (m) where the DEM is too coarse (hilltops). */
  ground?: number;
  /** 0 granite-ish/stone, 2 concrete, 4 glass. */
  mat: 0 | 2 | 4;
  color: number;
}

const R45 = Math.PI / 4;

export const SF_TOWERS: HorizonTower[] = [
  { name: 'Salesforce Tower', x: -12178, z: 9217, h: 326.1, w: 54, d: 54, rot: R45, kind: 'salesforce', mat: 4, color: 0xc9c2b4 },
  { name: 'Transamerica Pyramid', x: -12682, z: 8620, h: 260, w: 53, d: 53, rot: 0, kind: 'pyramid', mat: 2, color: 0xe4e0d6 },
  { name: '181 Fremont', x: -12036, z: 9213, h: 246.9, w: 38, d: 34, rot: R45, kind: 'taper', mat: 4, color: 0x9ea6ab },
  { name: '555 California', x: -12779, z: 8964, h: 237.4, w: 60, d: 40, rot: 0, kind: 'box', mat: 2, color: 0x5a3c38 },
  { name: '345 California', x: -12484, z: 8905, h: 211.8, w: 50, d: 38, rot: 0, kind: 'box', mat: 2, color: 0xb9b1a3 },
  { name: 'Millennium Tower', x: -12115, z: 9139, h: 196.6, w: 46, d: 32, rot: R45, kind: 'box', mat: 4, color: 0x8f9aa2 },
  { name: 'One Rincon Hill', x: -11754, z: 9660, h: 190, w: 32, d: 22, rot: R45, kind: 'box', mat: 4, color: 0x96a3ab },
  { name: '101 California', x: -12260, z: 8875, h: 182.9, w: 48, d: 48, rot: 0, kind: 'cylinder', mat: 4, color: 0x7d878d },
  { name: '50 Fremont', x: -12203, z: 9135, h: 182.9, w: 48, d: 36, rot: R45, kind: 'box', mat: 2, color: 0xa8a49a },
  { name: 'One Embarcadero Center', x: -12414, z: 8696, h: 173.4, w: 75, d: 30, rot: 0, kind: 'slab', mat: 2, color: 0xcfc8b8 },
  { name: 'Two Embarcadero Center', x: -12326, z: 8640, h: 126, w: 76, d: 30, rot: 0, kind: 'slab', mat: 2, color: 0xcfc8b8 },
  { name: 'Three Embarcadero Center', x: -12215, z: 8622, h: 126, w: 76, d: 30, rot: 0, kind: 'slab', mat: 2, color: 0xcfc8b8 },
  { name: 'Four Embarcadero Center', x: -12114, z: 8601, h: 173.7, w: 62, d: 34, rot: 0, kind: 'slab', mat: 2, color: 0xcfc8b8 },
  { name: 'Hyatt Regency', x: -12080, z: 8695, h: 77, w: 110, d: 70, rot: 0, kind: 'box', mat: 2, color: 0xb7ad9c },
  { name: 'Federal Reserve', x: -12045, z: 8867, h: 66, w: 70, d: 70, rot: R45, kind: 'box', mat: 0, color: 0xcbc3b1 },
  { name: 'The Avery', x: -11954, z: 9432, h: 188.4, w: 34, d: 30, rot: R45, kind: 'box', mat: 4, color: 0x9aa3a8 },
  { name: 'Park Tower at Transbay', x: -11944, z: 9144, h: 184.5, w: 40, d: 34, rot: R45, kind: 'box', mat: 4, color: 0x8c979e },
  { name: '575 Market', x: -12486, z: 9239, h: 174.7, w: 38, d: 32, rot: R45, kind: 'box', mat: 2, color: 0xb0a898 },
  { name: '44 Montgomery', x: -12607, z: 9231, h: 172.3, w: 40, d: 34, rot: 0, kind: 'box', mat: 2, color: 0xa29a8c },
  { name: 'Spear Tower', x: -11966, z: 8826, h: 171.9, w: 40, d: 34, rot: 0, kind: 'box', mat: 2, color: 0x8b8f8e },
  { name: 'One Sansome', x: -12555, z: 9143, h: 167.6, w: 36, d: 36, rot: 0, kind: 'box', mat: 2, color: 0xa59d8f },
  { name: 'One Front', x: -12337, z: 9006, h: 164, w: 38, d: 34, rot: 0, kind: 'box', mat: 2, color: 0xb8b0a2 },
  { name: 'First Market Tower', x: -12382, z: 9150, h: 161.2, w: 40, d: 32, rot: R45, kind: 'box', mat: 4, color: 0x7f8a90 },
  { name: 'McKesson Plaza', x: -12680, z: 9330, h: 161.2, w: 42, d: 32, rot: R45, kind: 'box', mat: 2, color: 0xa7a194 },
  { name: '706 Mission', x: -12690, z: 9629, h: 155.5, w: 32, d: 28, rot: R45, kind: 'box', mat: 4, color: 0x96a0a6 },
  { name: '77 Beale', x: -12077, z: 8994, h: 150, w: 44, d: 30, rot: 0, kind: 'box', mat: 2, color: 0xb2ac9f },
  { name: 'Hilton Union Square', x: -13408, z: 9711, h: 150.3, w: 40, d: 34, rot: 0, kind: 'box', mat: 2, color: 0xc4bcad },
  { name: '555 Mission', x: -12307, z: 9358, h: 148.4, w: 36, d: 30, rot: R45, kind: 'box', mat: 4, color: 0x8f99a0 },
  { name: 'Coit Tower', x: -12968, z: 7824, h: 64, w: 12, d: 12, rot: 0, kind: 'cylinder', ground: 87, mat: 0, color: 0xe8e2d4 },
];

/** Areas filled with generated mid-rises: centre, radius, count, height range. */
export const FILLER_CLUSTERS: { name: string; x: number; z: number; r: number; n: number; hMin: number; hMax: number; rot: number }[] = [
  { name: 'Financial District / SoMa', x: -12350, z: 9150, r: 1150, n: 240, hMin: 22, hMax: 140, rot: R45 },
  { name: 'Downtown Oakland', x: -980, z: 7390, r: 600, n: 40, hMin: 20, hMax: 115, rot: 0 },
  { name: 'Emeryville', x: -3250, z: 3550, r: 260, n: 7, hMin: 25, hMax: 95, rot: 0 },
];

export const SUTRO = { x: -17075, z: 13081, h: 297.8, ground: 254 };

export const GOLDEN_GATE = {
  south: { x: -19319, z: 6572 },
  north: { x: -19443, z: 5298 },
  towerH: 227,
  deckY: 70,
  sideSpan: 343,
  width: 27,
  color: 0xe0501e,
};

export const BAY_BRIDGE = {
  /** West span piers: W1 SF anchorage, W2 W3 towers, W4 centre anchorage, W5 W6 towers, W7 YBI anchorage. */
  west: [
    { id: 'W1', x: -11610, z: 9592 }, { id: 'W2', x: -11201, z: 9102 }, { id: 'W3', x: -10748, z: 8562 },
    { id: 'W4', x: -10504, z: 8281 }, { id: 'W5', x: -10262, z: 7982 }, { id: 'W6', x: -9809, z: 7442 },
    { id: 'W7', x: -9569, z: 7158 },
  ],
  towerH: 160,
  deckY: 62,
  ybiTunnel: { x: -9428, z: 7018 },
  sasTower: { x: -8809, z: 6367 },
  sasH: 160,
  oaklandTouchdown: { x: -6105, z: 5612 },
  tollPlaza: { x: -4884, z: 5281 },
  color: 0xa9afb4,
  eastColor: 0xe6e5df,
};
