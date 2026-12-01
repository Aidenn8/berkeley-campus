import { describe, expect, it } from 'vitest';
import { gradeAt, makeGrade, makePalette, paletteAt } from './env';
import { trailLength, TRAIL_MAX } from '../traffic/vehicles/render';
import { arterialSpecks, cityCarpet } from '../world/horizon';

const lum = (c: number[]) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

describe('colour script (grade per time of day)', () => {
  it('keeps both tints at unit luminance: the grade moves hue, not exposure', () => {
    const g = makeGrade();
    for (const e of [-40, -12, -6, -3, 0, 2, 5, 9, 14, 20, 40]) {
      for (const m of [0, 0.5, 1]) {
        gradeAt(e, m, g);
        expect(lum(g.shadow)).toBeCloseTo(1, 5);
        expect(lum(g.high)).toBeCloseTo(1, 5);
      }
    }
  });

  it('reads as the script: amber/violet golden hour, teal blue hour, blue night, neutral noon, mint morning', () => {
    const g = makeGrade();
    gradeAt(5, 0, g);
    expect(g.high[0]).toBeGreaterThan(g.high[2] + 0.15);
    expect(g.shadow[2]).toBeGreaterThan(g.shadow[0] + 0.1);
    gradeAt(-4, 0, g);
    expect(g.shadow[1]).toBeGreaterThan(g.shadow[0]);
    expect(g.shadow[2]).toBeGreaterThan(g.shadow[0] + 0.15);
    gradeAt(-20, 0, g);
    expect(g.shadow[2]).toBeGreaterThan(g.shadow[0] + 0.15);
    gradeAt(40, 0, g);
    for (let k = 0; k < 3; k++) { expect(g.shadow[k]).toBeCloseTo(1, 2); expect(g.high[k]).toBeCloseTo(1, 2); }
    gradeAt(12, 1, g);
    expect(g.shadow[1]).toBeGreaterThan(g.shadow[0]);
    // The morning key only applies with the sun up: before sunrise morning and evening agree.
    const a = gradeAt(-8, 1, makeGrade()), b = gradeAt(-8, 0, makeGrade());
    expect(a.shadow).toEqual(b.shadow);
  });

  it('changes smoothly with the sun (no pops between keys)', () => {
    const g = makeGrade(), h = makeGrade();
    for (let e = -30; e < 40; e += 0.25) {
      gradeAt(e, 0.7, g);
      gradeAt(e + 0.25, 0.7, h);
      for (let k = 0; k < 3; k++) {
        expect(Math.abs(g.shadow[k] - h.shadow[k])).toBeLessThan(0.02);
        expect(Math.abs(g.high[k] - h.high[k])).toBeLessThan(0.02);
      }
      expect(Math.abs(g.sat - h.sat)).toBeLessThan(0.01);
    }
  });

  it('blue hour sky leans teal away from the sun, and night clouds are grey-blue, not brown', () => {
    const p = paletteAt(-5, makePalette());
    expect(p.hAway.g).toBeGreaterThan(p.hAway.r);
    expect(p.hAway.b).toBeGreaterThan(p.hAway.r);
    const n = paletteAt(-20, makePalette());
    expect(n.cloudLit.b).toBeGreaterThan(n.cloudLit.r);
  });
});

describe('vehicle light trails', () => {
  it('grow smoothly with speed from zero when stopped, capped', () => {
    expect(trailLength(0)).toBe(0);
    expect(trailLength(0.4)).toBe(0);
    expect(trailLength(10)).toBeGreaterThan(1);
    expect(trailLength(100)).toBe(TRAIL_MAX);
    for (let v = 0; v < 40; v += 0.5) expect(trailLength(v + 0.5)).toBeGreaterThanOrEqual(trailLength(v));
  });
});

describe('night aerial lights', () => {
  it('puts traffic specks on major roads only, both directions, at plausible speeds', () => {
    const paths = [
      { kind: 'major', width: 12, points: [[0, 0], [700, 0]] as [number, number][] },
      { kind: 'road', width: 8, points: [[0, 50], [700, 50]] as [number, number][] },
    ];
    const s = arterialSpecks(paths, () => 10, 70);
    expect(s.length).toBe(20);
    expect(s.every((q) => Math.abs(q.az) === 3 && q.ay === 10.9)).toBe(true);
    expect(s.filter((q) => q.bx > q.ax).length).toBe(10);
    for (const q of s) {
      expect(q.rate * 700).toBeGreaterThanOrEqual(10);
      expect(q.rate * 700).toBeLessThanOrEqual(15);
      expect(q.phase).toBeGreaterThanOrEqual(0);
      expect(q.phase).toBeLessThan(1);
    }
  });

  it('lays the San Francisco light carpet on land only, denser downtown', () => {
    const land = (x: number) => (x > -16000 ? 20 : 0);
    const pts = cityCarpet(land);
    expect(pts.length).toBeGreaterThan(300);
    expect(pts.every((q) => q.p[0] > -16100)).toBe(true);
    const near = pts.filter((q) => Math.hypot(q.p[0] + 12350, q.p[2] - 9150) < 1500).length / (Math.PI * 1.5 * 1.5);
    const far = pts.filter((q) => q.p[2] > 15000).length / (4.3 * 2.5);
    expect(near).toBeGreaterThan(far);
  });
});
