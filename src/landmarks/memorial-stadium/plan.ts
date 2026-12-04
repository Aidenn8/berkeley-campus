/**
 * Measured plan of the stadium, in metres from the middle of the field: u along the field towards the south-east goal,
 * v across it towards the press box (west), heights above the turf.
 *
 * - Field: goalposts in the 2021 lidar stand at (-55, 0) and (55, 0) of this frame, 110 m apart.
 * - Rows: aisles read from the 2022 NAIP aerial, the same in all four quarters to within 1.5 m. The first row is 41.3 m
 *   from the middle at the sides and 72.5 m at the ends; a walk 2.7 m wide lies in front of it, behind the field wall.
 * - Heights from the same lidar: field wall 2.35 (its top, 126.2 m over the sea), walk 1.6, first row 2.1, last row 19.7,
 *   rim 20.5 (144.4 m, level with the ground on the hill side), parapet 21.5.
 */
import type { UV } from '../halls/kit';

export const CENTRE: UV = [622.7, 112.3];
export const BEARING = 47.4;
export const WALL = 2.35, WALK = 1.6, ROW0 = 2.1, TOP = 19.7, RIM = 20.5, PARAPET = 21.5;
export const ROWS = 44;
export const WALK_W = 2.7;

/** Inner and outer end of the aisles of one quarter, from the middle of a side to the middle of an end. */
const QUARTER: [number, number, number, number][] = [
  [12.2, 41.3, 13.6, 86.2], [24.5, 41.0, 27.4, 85.6], [33.4, 39.8, 40.7, 84.0], [42.5, 38.4, 53.9, 80.0], [51.1, 34.9, 66.4, 74.6], [57.5, 31.0, 79.0, 67.0],
  [62.3, 27.6, 90.6, 58.5], [66.2, 24.6, 99.3, 49.2], [69.4, 20.6, 106.0, 38.2], [71.6, 14.6, 110.6, 27.0], [72.5, 7.2, 112.8, 13.5],
];

export interface Aisle { i: UV; o: UV; /** Outer end of the rows as built: short of the outside wall. */ q: 'E' | 'S' | 'W' | 'N'; n: number }

/**
 * The aisles round the bowl, clockwise seen from above: from the middle of the east side past the south end. `n` counts as in QUARTER
 * from the middle of the side (1 to 11), 12 is the middle of an end, 0 the middle of the west side.
 */
export const AISLES: Aisle[] = (() => {
  const out: Aisle[] = [];
  const put = (su: number, sv: number, n: number, q: Aisle['q']) => { const [a, b, c, d] = QUARTER[n - 1]; out.push({ i: [su * a, sv * b], o: [su * c, sv * d], q, n }); };
  for (let n = 1; n <= 11; n++) put(1, -1, n, 'E');
  out.push({ i: [72.6, 0], o: [113, 0], q: 'S', n: 12 });
  for (let n = 11; n >= 1; n--) put(1, 1, n, 'S');
  out.push({ i: [0, 41.3], o: [0, 86.3], q: 'W', n: 0 });
  for (let n = 1; n <= 11; n++) put(-1, 1, n, 'W');
  out.push({ i: [-72.6, 0], o: [-113, 0], q: 'N', n: 12 });
  for (let n = 11; n >= 1; n--) put(-1, -1, n, 'N');
  return out;
})();

/** Height of the rows at share f of the way up: they get steeper (lidar: 1 in 3 at the bottom, 1 in 2 at the top). */
export const rake = (f: number): number => ROW0 + (TOP - ROW0) * (0.82 * f + 0.18 * f * f);

export const along = (a: UV, b: UV, t: number): UV => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

/** Field side of the press box: its roof edge in the lidar (u, v). */
export const PRESS: UV[] = [[-58, 66.5], [-56, 64.1], [-50, 65.8], [-44, 66.6], [-36, 68.2], [-24, 69.6], [-12, 70.2], [0, 70.5], [12, 70.2], [24, 69.6], [36, 68.2], [44, 66.6], [50, 65.8], [56, 64.1], [58, 66.5]];
/** Back of its main roof, and of the terrace that hangs out over the old wall. */
export const PRESS_BACK = (u: number): number => 88.2 - 0.00165 * u * u - (Math.abs(u) > 50 ? 0.00025 * (Math.abs(u) - 50) ** 2 : 0);
export const TERRACE = (u: number): number => 92.7 - 0.00168 * u * u;

/** Posts on the rim, mirrored along the field: flagpoles, and the lower lamps (lidar, tops 32.3 and 26.9 above the field). */
export const FLAGPOLES: UV[] = [[36, -84.8], [46, -83.4], [75.6, -72.8], [84, -67.5], [104.8, -44.5], [109.1, -35.4], [109.5, 35.5], [105, 44.4], [84, 67.7], [76, 73]];
export const LAMPS: UV[] = [[20.7, -86.9], [34.5, -85.9], [48, -83], [61.5, -79.3], [72, -75], [85.4, -66.4], [95, -57], [103.4, -45.6], [109.4, -33.7], [113.4, -20], [112.9, 20.7], [108.8, 33.2], [103, 45.5], [94.5, 56.2], [84.7, 65.6], [73.4, 73]];
/** Floodlight masts on the hill side (lidar, tops 36.5). */
export const MASTS: UV[] = [[-72.8, -77.3], [-20.5, -89.1], [20.5, -89.1], [72.8, -77.3]];
