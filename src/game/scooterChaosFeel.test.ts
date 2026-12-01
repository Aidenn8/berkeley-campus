import { describe, expect, it } from 'vitest';
import {
  PULSES_PER_SECOND, PUNCH_IN, PUNCH_OUT, kickPunch, newPunch, punchDegrees, stackPopups, stepPunch, vignetteEnvelope,
} from './scooterChaos';

describe('hit punch', () => {
  it('narrows the view 4-6 degrees by severity', () => {
    expect(punchDegrees(0)).toBe(4);
    expect(punchDegrees(1)).toBe(6);
    expect(punchDegrees(5)).toBe(6);
    expect(punchDegrees(Number.NaN)).toBe(4);
  });
  it('rises quickly, eases back, and never steps between frames (even when kicked again mid-way)', () => {
    const p = newPunch();
    kickPunch(p);
    let prev = 0, maxStep = 0, peakAt = -1;
    const dt = 1 / 120;
    for (let i = 0; i < 120; i++) {
      if (i === 30) kickPunch(p);
      const v = stepPunch(p, dt);
      maxStep = Math.max(maxStep, Math.abs(v - prev));
      if (v === 1 && peakAt < 0) peakAt = i * dt;
      prev = v;
    }
    expect(peakAt).toBeGreaterThan(0);
    expect(peakAt).toBeLessThanOrEqual(PUNCH_IN + dt);
    // At most the attack's slope per frame: no jump.
    expect(maxStep).toBeLessThanOrEqual(dt / PUNCH_IN + 1e-9);
    // Fully back well after the second kick.
    for (let i = 0; i < 120; i++) stepPunch(p, dt);
    expect(p.level).toBe(0);
    expect(PUNCH_IN + PUNCH_OUT).toBeLessThan(0.6);
  });
});

describe('hit vignette', () => {
  it('eases in and out (no instant change) and is over within about two thirds of a second', () => {
    expect(vignetteEnvelope(0)).toBe(0);
    let prev = 0, maxStep = 0;
    for (let t = 0; t <= 1; t += 1 / 120) {
      const v = vignetteEnvelope(t);
      maxStep = Math.max(maxStep, Math.abs(v - prev));
      prev = v;
    }
    expect(maxStep).toBeLessThan(0.15);
    expect(vignetteEnvelope(0.7)).toBe(0);
    expect(PULSES_PER_SECOND).toBeLessThanOrEqual(2);
  });
});

describe('score popups', () => {
  const overlap = (a: { x: number; y: number; w: number; h: number }, la: number, b: { x: number; y: number; w: number; h: number }, lb: number) =>
    Math.abs(a.x - b.x) < (a.w + b.w) / 2 && Math.abs((a.y - la) - (b.y - lb)) < (a.h + b.h) / 2;
  it('keeps the newest on its anchor and lifts older ones clear above it', () => {
    const boxes = [{ x: 500, y: 400, w: 80, h: 34 }, { x: 510, y: 404, w: 90, h: 34 }, { x: 495, y: 398, w: 70, h: 34 }];
    const lift = stackPopups(boxes, 4);
    expect(lift[0]).toBe(0);
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) expect(overlap(boxes[i], lift[i], boxes[j], lift[j])).toBe(false);
    expect(lift.every((l) => l >= 0)).toBe(true);
  });
  it('leaves popups that do not touch where they are', () => {
    expect(stackPopups([{ x: 100, y: 300, w: 60, h: 30 }, { x: 400, y: 300, w: 60, h: 30 }])).toEqual([0, 0]);
  });
});
