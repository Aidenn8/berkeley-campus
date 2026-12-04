/**
 * Roofs of the Haas School in its plan frame (metres above 108.71 m), read off the 0.5 m lidar surface of 2021. All the
 * main slopes rise 0.67 per metre; `envelope` works out hips, valleys and dormers.
 */
import { envelope, pE, pN, pS, pW, plane, rect, type Wing } from '../north/parts';

const S = 0.67;

// ---- Student Services Building (south)
const N1 = pN(21.2, 17.5, S), S1 = pS(44.9, 17.4, S), W1 = pW(-9.1, 17.5, S), E1 = pE(37, 16.1, S);
export const SERVICES: Wing[] = [
  { poly: rect(-9.1, 17.5, 21.2, 44.9), planes: [N1, S1, W1, E1] },
  { poly: rect(17.5, 37, 23.8, 44.9), planes: [N1, S1, W1, E1] },
  { poly: rect(-13.4, 0.9, 39.4, 47.8), planes: [S1, W1] },
  { poly: rect(15.6, 57, 44, 48.8), planes: [S1, pW(15.6, 14.5, S)] },
  { poly: rect(26, 55.4, 32.3, 44.9), planes: [pN(32.3, 16.4, S), S1, pE(55.4, 16.2, S)] },
  { poly: rect(50, 59.6, 38.2, 48.8), planes: [pN(38.2, 15.5, S), S1, pE(59.6, 15.3, S)] },
  { poly: [[-33.4, 20.4], [-33.4, 39.6], [-5, 39.6], [-5, 23], [-11.5, 16.5], [-27, 15.6]], planes: [pN(15.6, 13.95, S), pS(39.6, 13.2, S), pW(-33.4, 12.8, S)] },
  // dormers: three to the south, one to the east
  ...[26.2, 35.2, 44.3].map((u) => ({ poly: rect(u - 3.6, u + 3.6, 38, 49.3), planes: [pW(u - 3.6, 16.5, S), pE(u + 3.6, 16.5, S)] })),
  { poly: rect(26, 37.6, 25, 31.4), planes: [pN(25, 17.85, S), pS(31.4, 17.85, S)] },
];
/** Louvred cupolas: centre, half width, eave and top of their metal hip. */
export const CUPOLAS: [number, number][] = [[3.2, 33.2], [23.5, 33.2]];

// ---- Faculty Building (north and east)
const FN = pN(-54.96, 17.86, S), FW = pW(-18.2, 18.7, S), FE = pE(1.9, 20.75, 0.62), FS = pS(-4.7, 19.1, S), FN2 = pN(-24.3, 20.1, S), FE2 = pE(36.2, 15.7, S);
const FS4 = pS(10.9, 17.6, S);
export const FACULTY: Wing[] = [
  { poly: rect(-18.4, 1.9, -53.2, -4.7), planes: [FN, FW, FE, FS] },
  { poly: rect(-6.9, 1.9, -55.9, -53.2), planes: [FN, FE] },
  { poly: rect(-20.9, -7, -50.6, -40.8), planes: [FN, pS(-40.8, 20.9, S)] },
  { poly: rect(-18.4, 36.3, -24.3, -4.7), planes: [FN2, FS, FE2, FW] },
  { poly: rect(16.3, 30.7, -25.9, -24.3), planes: [FN2] },
  { poly: [[1.9, -29.2], [8.2, -22.9], [8.2, -20], [0, -20], [0, -29.2]], planes: [plane(5.3, -26, 21.0, -1, 1, S), FW] },
  { poly: rect(26, 36.9, -20.1, -11.4), planes: [pN(-20.1, 18.5, S), pS(-11.4, 18.5, S)] },
  { poly: rect(18.1, 30.2, -15, 10.9), planes: [pW(18.1, 19.5, S), pE(30.3, 19.4, S), FS4] },
  { poly: rect(24, 49.6, -5, 10.9), planes: [pN(-5, 17.9, S), FS4, pE(49.6, 17.1, S)] },
  { poly: rect(44, 55.1, -0.5, 10.9), planes: [pN(-0.5, 18.0, S), FS4] },
  ...[36.8, 42.9].map((u) => ({ poly: rect(u - 3, u + 3, 0, 11.3), planes: [pW(u - 3, 19.2, S), pE(u + 3, 19.2, S)] })),
  { poly: rect(18.1, 22.6, 2, 11.2), planes: [pW(18.1, 19.5, S), pE(22.6, 18.9, S)] },
];
/** Low glazed range along the quad, and the pavilion at the corner of the two courtyards. */
export const GALLERY: Wing[] = [
  { poly: [[-30.4, -50.6], [-27.6, -54.6], [-17, -54.6], [-17, -35.4], [-26.6, -35.4], [-30.4, -39.4]], planes: [pW(-30.4, 4.2, 0.36)] },
  { poly: rect(-24.9, -17, -35.4, -30.2), planes: [pW(-30.4, 4.2, 0.36)] },
  { poly: rect(-22.6, -17, -30.2, -16), planes: [pW(-30.4, 4.2, 0.36)] },
];
const PW = pW(-22.4, 11.75, 0.27), PS = pS(0.4, 11.75, 0.26);
export const PAVILION: Wing[] = [
  { poly: [[-22.4, -16.2], [-22.4, -5.9], [-16.6, 0.4], [-16.6, -16.2]], planes: [PW, PS] },
  { poly: [[-16.6, 0.4], [-7.9, 0.4], [-1.6, -4.6], [-16.6, -4.6]], planes: [PW, PS] },
];

// ---- Cheit Hall (west) and the link over the Fisher Gate
const CW = pW(-59, 12.65, S), CE = pE(-44.2, 12.8, S), CS = pS(10.3, 13.0, S);
export const CHEIT: Wing[] = [
  { poly: rect(-59, -44.2, -26.7, 10.3), planes: [CW, CE, CS] },
  { poly: rect(-63.1, -51, -26.7, -14.8), planes: [CW, CE] },
  { poly: rect(-51, -40.9, -26.7, -14.8), planes: [CW, CE] },
  { poly: [[-46, -4.1], [-40.8, -4.1], [-36.7, 0], [-36.7, 4.2], [-42.8, 10.3], [-46, 10.3]], planes: [pN(-4.1, 13.1, S), CS, pE(-36.7, 13.3, S), plane(-38.75, -2.05, 12.9, -1, 1, S)] },
  // lean-to across the north gable and the lecture room's polygonal end
  { poly: rect(-62.1, -41, -28.9, -26.7), planes: [pN(-28.9, 10.6, 0.55)] },
  { poly: [[-52.4, -31.6], [-52.4, -36], [-49.4, -39.2], [-45.1, -39.2], [-42.3, -36], [-42.3, -28.6], [-49.6, -28.6]], planes: [pN(-39.2, 3.95, S)] },
];
/** Link in its own frame (a along it, t out towards the street): ridge 15.9. */
export const LINK_HALF = 7.4;
export const LINK: Wing[] = [
  { poly: rect(-LINK_HALF - 2, LINK_HALF + 2, -4.2, 4.2), planes: [pN(-4.2, 13.0, 0.69), pS(4.2, 13.0, 0.69)] },
  { poly: rect(-2.3, 2.3, 1, 5.3), planes: [pS(5.3, 13.0, 0.56)] },
  { poly: rect(-2.3, 2.3, -5.3, -1), planes: [pN(-5.3, 13.0, 0.56)] },
];

export const faces = { services: envelope(SERVICES), faculty: envelope(FACULTY), gallery: envelope(GALLERY), pavilion: envelope(PAVILION), cheit: envelope(CHEIT), link: envelope(LINK) };
