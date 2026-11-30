/**
 * Sather Tower dimensions. Heights are metres above the tower base (the OSM footprint base, 98.56 m; the
 * Esplanade around the tower is 98.5–98.7 m). Horizontal sizes are half-widths from the tower axis.
 *
 * Sources
 * - Height 307 ft (93.6 m), observation deck 200 ft (61 m) above the base, completed 1914, John Galen Howard,
 *   modelled on St Mark's Campanile, Venice: https://en.wikipedia.org/wiki/Sather_Tower and
 *   https://visit.berkeley.edu/campus-attractions/campanile-sather-tower/history-campanile/about
 *   (granite walls, white marble spire; 61-bell carillon).
 * - Shaft 33 ft square at the base, tapering to 30 ft 6 in square at 189 ft 6 in; crowning pyramid begins at
 *   224 ft 2 in (frame level): Engineering News 1914, quoted at https://pcad.lib.washington.edu/building/1687
 * - Clock faces 17 ft across, cast bronze numerals, wooden hands:
 *   https://visit.berkeley.edu/campus-attractions/campanile-sather-tower/history-campanile/clocks
 * - USGS 3DEP lidar (CA_AlamedaCo_3_2021, the same cache the world bake uses), profiled around the tower:
 *   deck floor seen through the arches at 60.1–60.3 m, cornice top 70.2 m, attic/roof 71.5–72.7 m, pyramid
 *   half-width 3.3 m at 73 m narrowing ~0.18 m per metre to the lantern collar at ~87 m, lantern top ~90.5 m,
 *   finial points to 92.9 m.
 * - Proportions of the stages, the three arches per side, balustrade, frieze, pinnacles, lantern, slit windows
 *   (seven per face) and the radial bronze numerals from Wikimedia Commons photos (Category:Sather_Tower,
 *   esp. "UCB Sather Tower dllu.jpg", "Campanile NW.jpg", "Sather Tower looking up.JPG",
 *   "Sather Tower at Night.jpg"). The entrance is on the north face (OSM footway and Esplanade outline).
 */
export const FT = 0.3048;

/** Shaft half-width at the base and at the top of the taper (33 ft and 30 ft 6 in squares). */
export const SHAFT_HW0 = (33 * FT) / 2;
export const SHAFT_HW1 = (30.5 * FT) / 2;
/** Top of the tapering shaft, 189 ft 6 in. */
export const SHAFT_TOP = 189.5 * FT;

export function shaftHw(y: number): number {
  const t = Math.min(1, Math.max(0, y / SHAFT_TOP));
  return SHAFT_HW0 + (SHAFT_HW1 - SHAFT_HW0) * t;
}

export const H = {
  footing: -0.8, // below ground, hides terrain variation
  baseMould: 0.36,
  plinthTop: 1.3,
  fasciaTop: 58.35,
  friezeTop: 59.0,
  coveTop: 59.7,
  ledgeTop: 60.1,
  /** Observation deck floor (lidar 60.1–60.3; 200 ft = 60.96 m). */
  deck: 60.3,
  parapetTop: 61.35,
  springing: 65.6,
  crown: 66.35,
  arcadeTop: 67.2,
  architraveTop: 67.65,
  friezeTop2: 68.45,
  dentilTop: 68.75,
  corniceTop: 70.2,
  ceiling: 68.3,
  atticTop: 72.0,
  pedestalTop: 72.25,
  pinnacleTop: 75.45,
  finialTop: 76.4,
  pyrBase: 72.8,
  pyrTop: 87.2,
  collarTop: 88.25,
  lanternTop: 90.25,
  capTop: 90.75,
  /** Tip of the finial: 307 ft is 93.57 m; lidar sees the needle to 92.9 m. */
  apex: 93.35,
} as const;

/** Belfry plan. */
export const B = {
  pierHw: 4.58, // face of the corner piers
  arcadeHw: 4.46, // recessed arcade plane between the piers
  innerHw: 3.38, // inside face of the 1.2 m walls
  pierInner: 3.05, // |u| where the corner pier starts
  bay: 2.03, // centre spacing of the three openings
  openHalf: 0.75, // half-width of an opening (1.5 m)
  colHalf: 0.265, // columns between the openings
  ledgeHw: 4.95,
  corniceHw: 5.15,
  atticHw: 4.5,
} as const;

/** Clock: 17 ft dial centred on the upper shaft panel. */
export const CLOCK = {
  y: 55.1,
  r: (17 * FT) / 2,
  numeralR: 2.18,
  numeralH: 0.62,
} as const;

/** Slit windows: seven per face, evenly spaced up the shaft. */
export const SLITS = { first: 3.0, step: 7.8, count: 7, halfW: 0.17, halfH: 0.75, depth: 0.3 } as const;

/** Pyramid half-widths. */
export const PYR = { hw0: 3.3, hw1: 0.68 } as const;

/** Observation deck height above the base that the tests check against (200 ft). */
export const DECK_SOURCED = 200 * FT;
