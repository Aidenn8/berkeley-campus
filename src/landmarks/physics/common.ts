/** Where the two physics halls stand: both share one outline on the map, one grid and one base height. */
import { Frame } from '../halls/kit';

export const BASE = 98.25;
const TH = (-16.91 * Math.PI) / 180, PLAN = new Frame(61.198, -60.3741, TH, BASE);
/** Middles of Physics South and Physics North on the common grid. */
export const SU = 17, SV = 17.3, NU = -24, NV = -17;
export const FS = new Frame(PLAN.x(SU, SV), PLAN.z(SU, SV), TH, BASE), FN = new Frame(PLAN.x(NU, NV), PLAN.z(NU, NV), TH, BASE);
export const at = (f: Frame, u: number, h: number, v: number): [number, number, number] => [f.x(u, v), BASE + h, f.z(u, v)];
