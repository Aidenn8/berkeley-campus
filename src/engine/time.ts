/**
 * Berkeley time. "Live" time is always the real time in Berkeley (America/Los_Angeles), whatever time zone
 * the viewer's machine is in, so everyone sees the same sky.
 */
import type { TimeControl } from './types';

export const BERKELEY_TZ = 'America/Los_Angeles';
export const MAX_DT = 0.1;

export interface YMD { y: number; m: number; d: number }

const fmt = new Intl.DateTimeFormat('en-US', {
  timeZone: BERKELEY_TZ,
  hourCycle: 'h23',
  year: 'numeric', month: 'numeric', day: 'numeric',
  hour: 'numeric', minute: 'numeric', second: 'numeric',
});

interface Parts extends YMD { h: number; min: number; s: number }

function parts(date: Date): Parts {
  const out: Parts = { y: 0, m: 0, d: 0, h: 0, min: 0, s: 0 };
  for (const p of fmt.formatToParts(date)) {
    const v = Number(p.value);
    switch (p.type) {
      case 'year': out.y = v; break;
      case 'month': out.m = v; break;
      case 'day': out.d = v; break;
      case 'hour': out.h = v % 24; break;
      case 'minute': out.min = v; break;
      case 'second': out.s = v; break;
    }
  }
  return out;
}

/** Berkeley local time of day in hours, [0, 24). */
export function berkeleyHours(date: Date): number {
  const p = parts(date);
  const ms = date.getTime();
  const frac = (((ms % 1000) + 1000) % 1000) / 1000;
  return p.h + p.min / 60 + (p.s + frac) / 3600;
}

/** Berkeley calendar date (month 1–12). */
export function berkeleyDate(date: Date): YMD {
  const p = parts(date);
  return { y: p.y, m: p.m, d: p.d };
}

/** Offset of Berkeley local time from UTC at an instant, in ms (e.g. -7 h in summer). */
function offsetMs(ms: number): number {
  const p = parts(new Date(ms));
  const local = Date.UTC(p.y, p.m - 1, p.d, p.h, p.min, p.s);
  return local - Math.floor(ms / 1000) * 1000;
}

/** The UTC instant at which Berkeley's wall clock reads `hours` on the given Berkeley date. */
export function berkeleyInstant(day: YMD, hours: number): Date {
  const wall = Date.UTC(day.y, day.m - 1, day.d) + hours * 3_600_000;
  let t = wall - offsetMs(wall);
  t = wall - offsetMs(t); // second pass settles DST edges
  return new Date(t);
}

/** dt for the simulation: never negative/NaN, never more than 0.1 s (background tabs, debugger pauses). */
export function clampDt(dt: number): number {
  if (!(dt > 0)) return 0;
  return dt > MAX_DT ? MAX_DT : dt;
}

export interface TimeControlImpl extends TimeControl {
  /** The instant used for the sun and moon right now. */
  instant(): Date;
  /** Increments whenever mode or the fixed hour changes (for caches). */
  readonly version: number;
}

export function createTimeControl(now: () => number = Date.now): TimeControlImpl {
  let mode: 'live' | 'fixed' = 'live';
  let fixedHours = 12;
  let version = 0;
  return {
    get mode() { return mode; },
    get version() { return version; },
    setLive() { mode = 'live'; version++; },
    setHours(h: number) {
      if (!Number.isFinite(h)) return;
      fixedHours = ((h % 24) + 24) % 24;
      mode = 'fixed';
      version++;
    },
    getHours() {
      return mode === 'live' ? berkeleyHours(new Date(now())) : fixedHours;
    },
    instant() {
      const d = new Date(now());
      return mode === 'live' ? d : berkeleyInstant(berkeleyDate(d), fixedHours);
    },
  };
}
