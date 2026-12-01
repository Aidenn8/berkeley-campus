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
  [0, 0.06], [2, 0.035], [5, 0.025], [6.5, 0.07], [7.5, 0.24], [8.5, 0.5], [12, 0.62], [16.5, 0.6],
  [18, 0.46], [19.5, 0.3], [21, 0.18], [22.5, 0.1], [24, 0.06],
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

/**
 * Kinds of place a walkway is in, for how many people walk it: the campus core (Sproul Plaza, Sather Gate,
 * the glades), the commercial sidewalks (Telegraph, Bancroft, Durant, downtown), other campus paths, and the
 * residential streets.
 */
export const ZONE = { core: 0, commercial: 1, campus: 2, residential: 3 } as const;
export const ZONES = 4;

/**
 * People per metre of walkway (wide walks count for more, see PeopleSim) at a full weekday hour: Sproul is
 * busy, the shopping streets steady, side paths lighter and the residential streets have a few people.
 */
export const ZONE_DENSITY: readonly number[] = [0.085, 0.075, 0.018, 0.009];

/** Commercial sidewalks by hour: steady through the day, a thinner crowd out to dinner and the late bars. */
const SHOPS: readonly [number, number][] = [
  [0, 0.22], [2, 0.08], [4.5, 0.03], [7, 0.25], [9, 0.6], [11.5, 0.95], [13, 1], [17.5, 0.95], [19.5, 0.8],
  [21.5, 0.65], [23, 0.4], [24, 0.22],
];
/** Residential streets: people leaving in the morning and coming home, quiet at night. */
const HOMES: readonly [number, number][] = [
  [0, 0.12], [4, 0.05], [7, 0.5], [8.5, 1], [12, 0.8], [17.5, 1], [20, 0.6], [22.5, 0.25], [24, 0.12],
];

function curve(c: readonly [number, number][], hours: number): number {
  const h = ((hours % 24) + 24) % 24;
  for (let i = 0; i < c.length - 1; i++) {
    const [h0, v0] = c[i], [h1, v1] = c[i + 1];
    if (h <= h1) return v0 + (v1 - v0) * smooth(h0, h1, h);
  }
  return c[0][1];
}

/**
 * How busy a zone is at an hour, relative to a full weekday hour (the class change on campus goes above 1).
 * Campus follows the class schedule; the shops and homes keep their own day and are fuller at weekends than
 * campus is.
 */
export function zoneActivity(zone: number, hours: number, weekday: number): number {
  const weekend = isWeekend(weekday);
  if (zone === ZONE.commercial) return curve(SHOPS, hours) * (weekend ? 0.9 : 1);
  if (zone === ZONE.residential) return curve(HOMES, hours) * (weekend ? 0.8 : 1);
  return crowdFraction(hours, weekday) / 0.62;
}
