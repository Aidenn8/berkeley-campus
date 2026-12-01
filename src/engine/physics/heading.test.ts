import { describe, expect, it } from 'vitest';
import { createPhysics } from './world';
import { PlayerController, type ControlInput } from './controller';
import { flatSource } from './testWorld';
import { angleDiff } from './geom';
import { TURN_RATE_SPRINT, TURN_RATE_STILL, cornerFactor, isReversal, rotateXZ, steerHeading, turnLimits, type Heading } from './heading';

const DT = 1 / 60;
const inp = (p: Partial<ControlInput> = {}): ControlInput => ({ moveX: 0, moveY: 0, sprint: false, jumpHeld: false, jumpPressed: false, camYaw: 0, ...p });

describe('heading smoothing', () => {
  it('turns fast standing and slower at a sprint', () => {
    expect(turnLimits(0).maxRate).toBe(TURN_RATE_STILL);
    expect(turnLimits(8.5).maxRate).toBe(TURN_RATE_SPRINT);
    expect(turnLimits(4.5).maxRate).toBeLessThan(TURN_RATE_STILL);
    expect(turnLimits(4.5).maxRate).toBeGreaterThan(TURN_RATE_SPRINT);
  });

  it('never exceeds the rate or acceleration limits and settles on the target without overshoot', () => {
    for (const speed of [0, 4.5, 8.5]) {
      const { maxRate, maxAccel } = turnLimits(speed);
      const h: Heading = { yaw: 0, rate: 0 };
      let prevRate = 0;
      let crossed = false;
      for (let i = 0; i < 120; i++) {
        steerHeading(h, 2, speed, DT);
        expect(Math.abs(h.rate)).toBeLessThanOrEqual(maxRate + 1e-9);
        expect(Math.abs(h.rate - prevRate)).toBeLessThanOrEqual(maxAccel * DT + 1e-9);
        if (h.yaw > 2 + 1e-9) crossed = true;
        prevRate = h.rate;
      }
      expect(crossed).toBe(false);
      expect(h.yaw).toBeCloseTo(2, 4);
    }
  });

  it('takes the short way round across ±π', () => {
    const h: Heading = { yaw: 3, rate: 0 };
    steerHeading(h, -3, 0, DT);
    expect(h.rate).toBeGreaterThan(0);
  });

  it('keeps the full run for small corrections and slows for sharp ones', () => {
    expect(cornerFactor(0)).toBe(1);
    expect(cornerFactor(0.5)).toBe(1);
    expect(cornerFactor(Math.PI / 2)).toBeGreaterThan(0.4);
    expect(cornerFactor(Math.PI / 2)).toBeLessThan(0.7);
    expect(cornerFactor(Math.PI)).toBe(0);
  });

  it('treats a near-reversal only at speed as plant-and-turn', () => {
    expect(isReversal(Math.PI, 8.5)).toBe(true);
    expect(isReversal(Math.PI, 1)).toBe(false);
    expect(isReversal(Math.PI / 2, 8.5)).toBe(false);
  });

  it('rotates a velocity with the yaw convention', () => {
    const v = { x: 0, z: -1 }; // facing yaw 0
    rotateXZ(v, Math.PI / 2); // now facing yaw π/2 = (-1, 0)
    expect(v.x).toBeCloseTo(-1, 9);
    expect(v.z).toBeCloseTo(0, 9);
  });
});

describe('player controller: turning while running', () => {
  const setup = () => new PlayerController(createPhysics(flatSource()));
  const slip = (pc: PlayerController) => Math.abs(angleDiff(pc.yaw, Math.atan2(-pc.velocity.x, -pc.velocity.z)));

  it('a 90° camera flick at a sprint carves: body and run turn together within the turn limit for its speed', () => {
    const pc = setup();
    for (let i = 0; i < 60; i++) pc.step(DT, inp({ moveY: 1, sprint: true }));
    let maxSlip = 0, maxRate = 0, minSpeed = 99;
    for (let i = 0; i < 60; i++) {
      const y0 = pc.yaw;
      const limit = turnLimits(pc.state.speed).maxRate;
      pc.step(DT, inp({ moveY: 1, sprint: true, camYaw: Math.PI / 2 }));
      maxRate = Math.max(maxRate, Math.abs(angleDiff(y0, pc.yaw)) / DT / limit);
      maxSlip = Math.max(maxSlip, slip(pc));
      minSpeed = Math.min(minSpeed, pc.state.speed);
    }
    expect(maxSlip).toBeLessThan(0.05); // was ~1.1 rad (63°) of sideways skating
    expect(maxRate).toBeLessThanOrEqual(1 + 1e-6); // within the limit for the speed it was running at (5 rad/s at a full sprint)
    expect(minSpeed).toBeGreaterThan(6); // slows a little in the corner, doesn't stop
    expect(pc.yaw).toBeCloseTo(Math.PI / 2, 3);
    expect(pc.state.speed).toBeCloseTo(8.5, 3);
  });

  it('a reversal at a sprint brakes along the line before the body turns, then runs back', () => {
    const pc = setup();
    for (let i = 0; i < 60; i++) pc.step(DT, inp({ moveY: 1, sprint: true }));
    let turnedAt = -1;
    for (let i = 0; i < 90; i++) {
      pc.step(DT, inp({ moveY: -1, sprint: true }));
      if (turnedAt < 0 && Math.abs(pc.yaw) > Math.PI / 2) turnedAt = pc.state.speed;
      expect(slip(pc)).toBeLessThan(0.05);
    }
    expect(turnedAt).toBeGreaterThanOrEqual(0);
    expect(turnedAt).toBeLessThan(3); // half way round only once slowed down
    expect(Math.abs(pc.yaw)).toBeCloseTo(Math.PI, 3);
    expect(pc.velocity.z).toBeCloseTo(8.5, 2);
  });

  it('strafing (A while sprinting) turns the body to face the run smoothly', () => {
    const pc = setup();
    for (let i = 0; i < 60; i++) pc.step(DT, inp({ moveY: 1, sprint: true }));
    let prev = pc.yaw;
    for (let i = 0; i < 60; i++) {
      const limit = turnLimits(pc.state.speed).maxRate;
      pc.step(DT, inp({ moveX: -1, sprint: true }));
      expect(Math.abs(angleDiff(prev, pc.yaw))).toBeLessThanOrEqual(limit * DT + 1e-6);
      expect(slip(pc)).toBeLessThan(0.05);
      prev = pc.yaw;
    }
    expect(pc.yaw).toBeCloseTo(Math.PI / 2, 3);
  });

  it('mouse-look noise does not shake the heading or the run', () => {
    const pc = setup();
    for (let i = 0; i < 60; i++) pc.step(DT, inp({ moveY: 1, sprint: true }));
    let maxTurn = 0;
    for (let i = 0; i < 120; i++) {
      pc.step(DT, inp({ moveY: 1, sprint: true, camYaw: i % 3 === 0 ? 0.04 : 0 }));
      maxTurn = Math.max(maxTurn, Math.abs(pc.state.turnRate));
      expect(pc.state.speed).toBeGreaterThan(8.4);
    }
    expect(maxTurn).toBeLessThan(0.6);
  });

  it('from standing, a key held the other way pivots nearly in place before setting off', () => {
    const pc = setup();
    const x0 = pc.position.x, z0 = pc.position.z;
    let i = 0;
    while (Math.abs(pc.yaw) < Math.PI / 2 && i++ < 60) pc.step(DT, inp({ moveY: -1 }));
    expect(Math.hypot(pc.position.x - x0, pc.position.z - z0)).toBeLessThan(0.1);
    for (let k = 0; k < 60; k++) pc.step(DT, inp({ moveY: -1 }));
    expect(Math.abs(pc.yaw)).toBeCloseTo(Math.PI, 3);
    expect(pc.velocity.z).toBeCloseTo(4.5, 2);
  });
});
