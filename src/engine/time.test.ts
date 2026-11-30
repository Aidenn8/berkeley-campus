import { afterEach, describe, expect, it } from 'vitest';
import { berkeleyHours, berkeleyDate, berkeleyInstant, clampDt, createTimeControl } from './time';
import { moonPosition, sunPosition } from './astro';

const LAT = 37.87207, LON = -122.25779;
const origTZ = process.env.TZ;
afterEach(() => { process.env.TZ = origTZ; });

describe('berkeleyHours', () => {
  // 2026-06-21T19:00:00Z is 12:00 PDT in Berkeley.
  const summer = new Date(Date.UTC(2026, 5, 21, 19, 0, 0));
  // 2026-11-29T06:30:00Z is 22:30 PST on Nov 28.
  const winter = new Date(Date.UTC(2026, 10, 29, 6, 30, 0));

  it('returns Los Angeles local hours whatever the viewer time zone is', () => {
    for (const tz of ['UTC', 'Asia/Tokyo', 'Europe/Berlin', 'America/New_York', 'Pacific/Kiritimati', 'America/Los_Angeles']) {
      process.env.TZ = tz;
      expect(berkeleyHours(summer)).toBeCloseTo(12, 6);
      expect(berkeleyHours(winter)).toBeCloseTo(22.5, 6);
    }
  });

  it('gives the Berkeley calendar date, not the viewer one', () => {
    process.env.TZ = 'Asia/Tokyo'; // already Nov 29 15:30 in Tokyo
    expect(berkeleyDate(winter)).toEqual({ y: 2026, m: 11, d: 28 });
  });

  it('builds the instant for a Berkeley local hour, across DST', () => {
    process.env.TZ = 'Europe/Berlin';
    expect(berkeleyInstant({ y: 2026, m: 6, d: 21 }, 12).toISOString()).toBe('2026-06-21T19:00:00.000Z');
    expect(berkeleyInstant({ y: 2026, m: 11, d: 29 }, 16.5).toISOString()).toBe('2026-11-30T00:30:00.000Z');
    for (const h of [0, 1.25, 7.5, 12, 23.99]) {
      expect(berkeleyHours(berkeleyInstant({ y: 2026, m: 3, d: 9 }, h))).toBeCloseTo(h, 4);
    }
  });
});

describe('clampDt', () => {
  it('caps at 0.1 s and never goes negative or NaN', () => {
    expect(clampDt(5)).toBe(0.1);
    expect(clampDt(0.016)).toBeCloseTo(0.016);
    expect(clampDt(-1)).toBe(0);
    expect(clampDt(Number.NaN)).toBe(0);
  });
});

describe('sunPosition (NOAA)', () => {
  it('peaks at about 75.6 degrees at solar noon on the June solstice (13:11 PDT)', () => {
    const solarNoon = new Date(Date.UTC(2026, 5, 21, 20, 11, 0));
    expect(sunPosition(solarNoon, LAT, LON).elevation).toBeCloseTo(75.6, 0);
    expect(Math.abs(sunPosition(solarNoon, LAT, LON).elevation - 75.6)).toBeLessThan(0.5);
  });

  it('is about 69.0 degrees at 12:00 PDT that day (independent PSA algorithm gives 68.99)', () => {
    const noonPdt = new Date(Date.UTC(2026, 5, 21, 19, 0, 0));
    const p = sunPosition(noonPdt, LAT, LON);
    expect(Math.abs(p.elevation - 69.0)).toBeLessThan(0.5);
    // Late morning: the sun is in the south-east, azimuth between 90 and 180 (clockwise from north).
    expect(p.azimuth).toBeGreaterThan(90);
    expect(p.azimuth).toBeLessThan(180);
  });

  it('is below the horizon at 23:00 Berkeley time', () => {
    const late = berkeleyInstant({ y: 2026, m: 6, d: 21 }, 23);
    expect(sunPosition(late, LAT, LON).elevation).toBeLessThan(-10);
  });

  it('sets around 16:50 PST in late November', () => {
    const before = berkeleyInstant({ y: 2026, m: 11, d: 29 }, 16.6);
    const after = berkeleyInstant({ y: 2026, m: 11, d: 29 }, 17.0);
    expect(sunPosition(before, LAT, LON).elevation).toBeGreaterThan(0);
    expect(sunPosition(after, LAT, LON).elevation).toBeLessThan(0);
  });

  it('gives a unit direction vector in engine axes (x east, y up, z south)', () => {
    const p = sunPosition(new Date(Date.UTC(2026, 5, 21, 19, 0, 0)), LAT, LON);
    expect(Math.hypot(p.dir[0], p.dir[1], p.dir[2])).toBeCloseTo(1, 6);
    expect(p.dir[1]).toBeGreaterThan(0.9); // high sun
    expect(p.dir[0]).toBeGreaterThan(0); // east of the meridian before solar noon
    expect(p.dir[2]).toBeGreaterThan(0); // south (+z)
  });
});

describe('moonPosition', () => {
  it('returns a unit direction and an illuminated fraction in [0, 1]', () => {
    for (let d = 0; d < 30; d += 3) {
      const m = moonPosition(new Date(Date.UTC(2026, 10, 1 + d, 6)), LAT, LON);
      expect(Math.hypot(m.dir[0], m.dir[1], m.dir[2])).toBeCloseTo(1, 6);
      expect(m.illumination).toBeGreaterThanOrEqual(0);
      expect(m.illumination).toBeLessThanOrEqual(1);
    }
  });

  it('is near full on 2026-11-24 and near new on 2026-11-09', () => {
    // Full moon 2026-11-24 14:53 UTC, new moon 2026-11-09 07:02 UTC.
    expect(moonPosition(new Date(Date.UTC(2026, 10, 24, 15)), LAT, LON).illumination).toBeGreaterThan(0.95);
    expect(moonPosition(new Date(Date.UTC(2026, 10, 9, 7)), LAT, LON).illumination).toBeLessThan(0.05);
  });
});

describe('createTimeControl', () => {
  it('follows the clock in live mode and freezes in fixed mode', () => {
    let now = Date.UTC(2026, 5, 21, 19, 0, 0);
    const tc = createTimeControl(() => now);
    expect(tc.mode).toBe('live');
    expect(tc.getHours()).toBeCloseTo(12, 6);
    now += 3600_000;
    expect(tc.getHours()).toBeCloseTo(13, 6);
    tc.setHours(17.5);
    expect(tc.mode).toBe('fixed');
    now += 3600_000;
    expect(tc.getHours()).toBeCloseTo(17.5, 6);
    expect(berkeleyHours(tc.instant())).toBeCloseTo(17.5, 4);
    tc.setHours(25);
    expect(tc.getHours()).toBeCloseTo(1, 6);
    tc.setLive();
    expect(tc.mode).toBe('live');
    expect(tc.getHours()).toBeCloseTo(14, 6);
  });
});
