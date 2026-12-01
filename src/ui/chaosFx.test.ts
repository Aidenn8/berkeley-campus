import { describe, expect, it } from 'vitest';
import { burstAllowed, burstCurve } from './chaosFx';
import { lookPillOn } from './hud';
import { bladeClear } from '../world/shopfronts';

describe('chaos impact effects', () => {
  it('a burst eases in over a few frames (no instant full-brightness pop) and fades out', () => {
    expect(burstCurve(0).alpha).toBe(0);
    expect(burstCurve(0.05).alpha).toBeGreaterThan(0.3);
    expect(burstCurve(0.05).alpha).toBeLessThan(1);
    expect(burstCurve(0.4).alpha).toBe(1);
    expect(burstCurve(1).alpha).toBeCloseTo(0, 6);
    expect(burstCurve(0.18).scale).toBeGreaterThan(burstCurve(0).scale);
  });
  it('limits bursts to about two a second (no strobing in a chain of hits)', () => {
    expect(burstAllowed(1.0, 0.7)).toBe(false);
    expect(burstAllowed(1.2, 0.7)).toBe(true);
  });
});

describe('click-to-look pill', () => {
  it('shows after a moment, fades after a few seconds, never once the mouse was captured or off the follow camera', () => {
    expect(lookPillOn(0.5, false, true)).toBe(false);
    expect(lookPillOn(2, false, true)).toBe(true);
    expect(lookPillOn(7, false, true)).toBe(false);
    expect(lookPillOn(2, true, true)).toBe(false);
    expect(lookPillOn(2, false, false)).toBe(false);
  });
});

describe('blade signs', () => {
  it('keep 3.2 m apart', () => {
    expect(bladeClear([[0, 0]], 2, 2)).toBe(false);
    expect(bladeClear([[0, 0]], 3, 2)).toBe(true);
    expect(bladeClear([], 0, 0)).toBe(true);
  });
});
