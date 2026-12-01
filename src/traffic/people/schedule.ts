/**
 * When campus is busy. Classes at Berkeley start ten minutes after the hour ("Berkeley Time"), so from :50 to
 * :10 the doors of the academic buildings pour students out and onto the paths; between classes the flow is
 * lighter and steady; evenings thin out; late at night only a few people are about. Weekends are lighter
 * and have no class changes.
 */
import { berkeleyDate } from '../../engine/time';

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Class-change surge, 0..1, by minute past the hour: rises from :48, full :53 to :05, gone by :12. */
export function classChange(hours: number): number {
  const m = ((((hours % 1) + 1) % 1) * 60);
  if (m >= 48) return smooth(48, 53, m);
  if (m < 12) return 1 - smooth(5, 12, m);
  return 0;
}

/** Whether classes run at this hour (most from 8 to 6, a few evening classes). */
function classDay(hours: number): number {
  return smooth(7.6, 7.9, hours) * (1 - smooth(18.2, 21.5, hours));
}

/** Weekday baseline share of the crowd cap by hour (smooth, wraps at midnight). */
const BASE: readonly [number, number][] = [
  [0, 0.06], [2, 0.035], [5, 0.025], [6.5, 0.06], [7.5, 0.2], [8.5, 0.42], [12, 0.5], [16.5, 0.5],
  [18, 0.4], [19.5, 0.27], [21, 0.17], [22.5, 0.1], [24, 0.06],
];

function baseline(hours: number): number {
  const h = ((hours % 24) + 24) % 24;
  for (let i = 0; i < BASE.length - 1; i++) {
    const [h0, v0] = BASE[i], [h1, v1] = BASE[i + 1];
    if (h <= h1) return v0 + (v1 - v0) * smooth(h0, h1, h);
  }
  return BASE[0][1];
}

export const isWeekend = (weekday: number): boolean => weekday === 0 || weekday === 6;

/** Share (0..1) of the crowd cap that should be out at this Berkeley hour and weekday (0 = Sunday). */
export function crowdFraction(hours: number, weekday: number): number {
  const h = ((hours % 24) + 24) % 24;
  if (isWeekend(weekday)) return baseline(h) * 0.45;
  return Math.min(1, baseline(h) + 0.5 * classChange(h) * classDay(h));
}

/** Surge at the doors right now (0..1): the class change on a weekday during class hours. */
export function doorSurge(hours: number, weekday: number): number {
  if (isWeekend(weekday)) return 0;
  const h = ((hours % 24) + 24) % 24;
  return classChange(h) * classDay(h);
}

/** Most people the simulation keeps for a tier density (400 on high, 150 on phones). */
export function capacityFor(density: number): number {
  const d = Math.min(1, Math.max(0, density));
  return Math.round(Math.min(400 * d, d <= 0.5 ? 150 : 400));
}

/** Day of the week (0 = Sunday) on the Berkeley calendar at this instant. */
export function weekdayOf(date: Date): number {
  const d = berkeleyDate(date);
  return new Date(Date.UTC(d.y, d.m - 1, d.d)).getUTCDay();
}
