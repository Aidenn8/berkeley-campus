import { describe, expect, it } from 'vitest';
import { createPhysics, type PhysicsWorld } from './world';
import { PlayerController, type ControlInput } from './controller';
import { flatSource, rect } from './testWorld';
import { PLAYER_HEIGHT as H, PLAYER_RADIUS as R } from './constants';

const DT = 1 / 60;

function inp(p: Partial<ControlInput> = {}): ControlInput {
  return { moveX: 0, moveY: 0, sprint: false, jumpHeld: false, jumpPressed: false, camYaw: 0, ...p };
}

function run(pc: PlayerController, seconds: number, input: ControlInput | ((i: number) => ControlInput)): void {
  const n = Math.round(seconds / DT);
  for (let i = 0; i < n; i++) pc.step(DT, typeof input === 'function' ? input(i) : input);
}

function setup(build?: (ph: PhysicsWorld) => void): { ph: PhysicsWorld; pc: PlayerController } {
  const ph = createPhysics(flatSource());
  build?.(ph);
  const pc = new PlayerController(ph);
  return { ph, pc };
}

describe('player controller: ground', () => {
  it('walks forward at 4.5 m/s relative to the camera', () => {
    const { pc } = setup();
    run(pc, 1, inp({ moveY: 1 }));
    expect(pc.state.speed).toBeCloseTo(4.5, 3);
    expect(pc.state.mode).toBe('walk');
    expect(pc.state.grounded).toBe(true);
    expect(pc.position.z).toBeLessThan(-4.0); // north is -z
    expect(pc.position.z).toBeGreaterThan(-4.5);
    expect(Math.abs(pc.position.x)).toBeLessThan(1e-6);
    expect(pc.yaw).toBeCloseTo(0, 6);
    // Camera turned to face east: forward now moves +x and the body turns to face it.
    run(pc, 1, inp({ moveY: 1, camYaw: -Math.PI / 2 }));
    expect(pc.velocity.x).toBeCloseTo(4.5, 3);
    expect(pc.yaw).toBeCloseTo(-Math.PI / 2, 3);
  });

  it('sprints at 8.5 m/s and reports run', () => {
    const { pc } = setup();
    run(pc, 1, inp({ moveY: 1, sprint: true }));
    expect(pc.state.speed).toBeCloseTo(8.5, 3);
    expect(pc.state.mode).toBe('run');
  });

  it('stops and reports idle with no input', () => {
    const { pc } = setup();
    run(pc, 1, inp({ moveY: 1 }));
    run(pc, 1, inp());
    expect(pc.state.speed).toBe(0);
    expect(pc.state.mode).toBe('idle');
  });

  it('clamps a huge dt to 0.1 s', () => {
    const { pc } = setup();
    run(pc, 1, inp({ moveY: 1 }));
    const z0 = pc.position.z;
    pc.step(5, inp({ moveY: 1 }));
    expect(z0 - pc.position.z).toBeLessThanOrEqual(4.5 * 0.1 + 1e-9);
    expect(z0 - pc.position.z).toBeGreaterThan(0.4);
  });

  it('jumps about 1.2 m and lands', () => {
    const { pc } = setup();
    let maxY = 0;
    run(pc, 2, (i) => {
      maxY = Math.max(maxY, pc.position.y);
      return inp({ jumpPressed: i === 0, jumpHeld: i < 30 });
    });
    expect(maxY).toBeGreaterThan(1.0);
    expect(maxY).toBeLessThan(1.4);
    expect(pc.position.y).toBe(0);
    expect(pc.state.grounded).toBe(true);
  });

  it('steps up 0.45 m onto walkable boxes and prisms', () => {
    for (const kind of ['box', 'prism'] as const) {
      const { pc } = setup((ph) => {
        if (kind === 'box') ph.addCollider({ kind: 'box', center: [0, 0.225, -4], half: [5, 0.225, 2], yaw: 0, walkableTop: true });
        else ph.addCollider({ kind: 'prism', polygon: rect(-5, -6, 5, -2), yMin: -1, yMax: 0.45, walkableTop: true });
      });
      run(pc, 1.2, inp({ moveY: 1 }));
      expect(pc.position.z).toBeLessThan(-3);
      expect(pc.position.y).toBeCloseTo(0.45, 6);
      expect(pc.state.grounded).toBe(true);
    }
  });

  it('is blocked by a 0.6 m ledge', () => {
    const { pc } = setup((ph) => ph.addCollider({ kind: 'prism', polygon: rect(-5, -6, 5, -2), yMin: -1, yMax: 0.6, walkableTop: true }));
    run(pc, 2, inp({ moveY: 1 }));
    expect(pc.position.z).toBeGreaterThanOrEqual(-2 + R - 1e-3);
    expect(pc.position.y).toBe(0);
  });

  it('slides along a wall when walking into it at 45 degrees', () => {
    const { pc } = setup((ph) => ph.addCollider({ kind: 'prism', polygon: rect(-50, -10, 50, -3), yMin: -1, yMax: 10 }));
    run(pc, 3, inp({ moveX: Math.SQRT1_2, moveY: Math.SQRT1_2 }));
    expect(pc.position.z).toBeGreaterThanOrEqual(-3 + R - 1e-3);
    expect(pc.position.x).toBeGreaterThan(5);
  });

  it('walks off a roof edge and falls, then lands on the terrain', () => {
    const { pc } = setup((ph) => ph.addCollider({ kind: 'prism', polygon: rect(-5, -5, 5, 5), yMin: -1, yMax: 4, walkableTop: true }));
    pc.position.set(0, 4, 0);
    run(pc, 0.3, inp({ moveY: 1 }));
    expect(pc.position.y).toBe(4);
    run(pc, 0.6, inp({ moveY: 1 }));
    expect(['fall', 'idle', 'walk']).toContain(pc.state.mode);
    run(pc, 1, inp({ moveY: 1 }));
    expect(pc.position.y).toBe(0);
    expect(pc.state.grounded).toBe(true);
  });

  it('stays inside the world bounds', () => {
    const { pc } = setup();
    pc.teleport(495, 0);
    run(pc, 3, inp({ moveY: 1, camYaw: -Math.PI / 2, sprint: true }));
    expect(pc.position.x).toBeLessThanOrEqual(500 - R + 1e-9);
  });
});

describe('player controller: climb and mantle', () => {
  const tower = (ph: PhysicsWorld, extra: { climbable?: boolean; walkableTop?: boolean } = { walkableTop: true }) =>
    ph.addCollider({ kind: 'prism', polygon: rect(-5, -12, 5, -2), yMin: -1, yMax: 6, ...extra });

  it('starts climbing with forward held + jump against a climbable wall, climbs at 2 m/s and mantles onto the roof', () => {
    const { pc } = setup((ph) => tower(ph));
    run(pc, 1, inp({ moveY: 1 })); // walk into the wall
    expect(pc.position.z).toBeCloseTo(-2 + R, 2);
    pc.step(DT, inp({ moveY: 1, jumpPressed: true, jumpHeld: true }));
    expect(pc.state.mode).toBe('climb');
    expect(pc.climbNormal).not.toBeNull();
    expect(pc.climbNormal!.z).toBeCloseTo(1, 6);
    expect(pc.yaw).toBeCloseTo(0, 6); // faces the wall (north)
    const y0 = pc.position.y;
    run(pc, 0.5, inp({ moveY: 1 }));
    expect(pc.position.y - y0).toBeCloseTo(1.0, 1);
    expect(pc.state.climbSpeed).toBeCloseTo(2, 6);
    let sawMantle = false;
    run(pc, 4, () => {
      if (pc.state.mode === 'mantle') sawMantle = true;
      return inp({ moveY: 1 });
    });
    expect(sawMantle).toBe(true);
    expect(pc.position.y).toBe(6);
    expect(pc.position.z).toBeLessThan(-2);
    expect(pc.state.grounded).toBe(true);
  });

  it('moves sideways along the wall and climbs back down to the ground', () => {
    const { pc } = setup((ph) => tower(ph));
    run(pc, 1, inp({ moveY: 1 }));
    pc.step(DT, inp({ moveY: 1, jumpPressed: true }));
    run(pc, 0.5, inp({ moveY: 1 }));
    const x0 = pc.position.x;
    run(pc, 1, inp({ moveX: 1 }));
    expect(pc.position.x - x0).toBeCloseTo(2, 1);
    expect(pc.state.mode).toBe('climb');
    run(pc, 2, inp({ moveY: -1 }));
    expect(pc.position.y).toBe(0);
    expect(pc.state.grounded).toBe(true);
  });

  it('lets go with jump while climbing', () => {
    const { pc } = setup((ph) => tower(ph));
    run(pc, 1, inp({ moveY: 1 }));
    pc.step(DT, inp({ moveY: 1, jumpPressed: true }));
    run(pc, 0.5, inp({ moveY: 1 }));
    pc.step(DT, inp({ jumpPressed: true }));
    expect(['jump', 'fall']).toContain(pc.state.mode);
    run(pc, 2, inp());
    expect(pc.state.grounded).toBe(true);
    expect(pc.position.z).toBeGreaterThan(-2 + R);
  });

  it('does not climb a wall marked climbable: false (jumps instead)', () => {
    const { pc } = setup((ph) => tower(ph, { climbable: false, walkableTop: true }));
    run(pc, 1, inp({ moveY: 1 }));
    pc.step(DT, inp({ moveY: 1, jumpPressed: true, jumpHeld: true }));
    expect(pc.state.mode).toBe('jump');
    run(pc, 0.4, inp({ moveY: 1, jumpHeld: true }));
    expect(pc.state.mode).not.toBe('climb');
  });

  it('stops at the top of a wall with nothing to stand on', () => {
    const { pc } = setup((ph) => tower(ph, {}));
    run(pc, 1, inp({ moveY: 1 }));
    pc.step(DT, inp({ moveY: 1, jumpPressed: true }));
    run(pc, 5, inp({ moveY: 1 }));
    expect(pc.state.mode).toBe('climb');
    expect(pc.position.y).toBeCloseTo(6 - 0.75 * H, 3);
  });

  it('mantles straight onto a 1 m ledge', () => {
    const { pc } = setup((ph) => ph.addCollider({ kind: 'prism', polygon: rect(-5, -6, 5, -2), yMin: -1, yMax: 1, walkableTop: true }));
    run(pc, 1, inp({ moveY: 1 }));
    pc.step(DT, inp({ moveY: 1, jumpPressed: true }));
    expect(pc.state.mode).toBe('mantle');
    run(pc, 0.6, inp({ moveY: 1 }));
    expect(pc.position.y).toBe(1);
    expect(pc.state.grounded).toBe(true);
  });

  it('grabs a wall when jumping into it with forward held', () => {
    const { pc } = setup((ph) => tower(ph));
    pc.teleport(0, 1);
    run(pc, 0.2, inp({ moveY: 1 }));
    let climbed = false;
    run(pc, 1, (i) => {
      if (pc.state.mode === 'climb') climbed = true;
      return inp({ moveY: 1, jumpPressed: i === 0, jumpHeld: true });
    });
    expect(climbed).toBe(true);
  });
});

describe('player controller: bike', () => {
  it('reaches about 12 m/s, reports bike mode and cannot climb', () => {
    const { pc } = setup((ph) => ph.addCollider({ kind: 'prism', polygon: rect(-50, -80, 50, -70), yMin: -1, yMax: 10, walkableTop: true }));
    pc.setBike(true);
    expect(pc.onBike).toBe(true);
    run(pc, 3, inp({ moveY: 1 }));
    expect(pc.state.speed).toBeGreaterThan(11.5);
    expect(pc.state.speed).toBeLessThanOrEqual(12 + 1e-9);
    expect(pc.state.mode).toBe('bike');
    run(pc, 6, (i) => inp({ moveY: 1, jumpPressed: i % 20 === 0 }));
    expect(pc.state.mode).toBe('bike');
    expect(pc.position.y).toBeLessThan(1.5);
    expect(pc.position.z).toBeGreaterThanOrEqual(-70 + R - 1e-3);
  });

  it('turns wider than on foot and leans into the turn (positive = right)', () => {
    const { pc } = setup();
    pc.setBike(true);
    run(pc, 2.5, inp({ moveY: 1 }));
    pc.step(DT, inp({ moveX: 1 }));
    run(pc, 0.3, inp({ moveX: 1 }));
    expect(pc.state.turnRate).toBeLessThan(0); // turning right = yaw decreasing
    expect(pc.state.turnRate).toBeGreaterThan(-2.5);
    expect(pc.state.lean).toBeGreaterThan(0.05);
    run(pc, 0.3, inp({ moveX: -1 }));
    run(pc, 0.6, inp({ moveX: -1 }));
    expect(pc.state.lean).toBeLessThan(0);
  });

  it('brakes with back and can be dismounted', () => {
    const { pc } = setup();
    pc.setBike(true);
    run(pc, 3, inp({ moveY: 1 }));
    run(pc, 1.5, inp({ moveY: -1 }));
    expect(pc.state.speed).toBe(0);
    pc.setBike(false);
    expect(pc.onBike).toBe(false);
    run(pc, 1, inp({ moveY: 1 }));
    expect(pc.state.mode).toBe('walk');
  });
});

describe('player controller: water', () => {
  const pondSource = () => {
    const src = flatSource({ ponds: [{ ring: rect(-10, -30, 10, -10), level: -0.1 }] });
    src.heightAt = (x, z) => (x > -10 && x < 10 && z > -30 && z < -10 ? -3 : 0);
    return src;
  };

  it('swims in a deep pond with the head above water and gets out on the far side', () => {
    const ph = createPhysics(pondSource());
    const pc = new PlayerController(ph);
    pc.teleport(0, -20);
    pc.step(DT, inp());
    expect(pc.state.mode).toBe('swim');
    run(pc, 1, inp());
    expect(pc.position.y).toBeCloseTo(-0.1 - 1.25, 1);
    run(pc, 1, inp({ moveY: 1 }));
    expect(pc.state.speed).toBeCloseTo(2.2, 1);
    expect(pc.state.mode).toBe('swim');
    run(pc, 6, inp({ moveY: 1 }));
    expect(pc.position.z).toBeLessThan(-30);
    expect(pc.state.mode).toBe('walk');
    expect(pc.position.y).toBe(0);
  });

  it('walking into deep water starts swimming; a bike is dropped', () => {
    const ph = createPhysics(pondSource());
    const pc = new PlayerController(ph);
    pc.setBike(true);
    run(pc, 4, inp({ moveY: 1 }));
    expect(pc.state.mode).toBe('swim');
    expect(pc.onBike).toBe(false);
  });
});

describe('player controller: safety', () => {
  it('respawns at the last safe point when below the terrain', () => {
    const { pc } = setup();
    run(pc, 1, inp({ moveY: 1 }));
    run(pc, 1, inp());
    const safe = pc.lastSafe.clone();
    expect(safe.z).toBeLessThan(-3);
    pc.position.set(50, -10, 50);
    pc.step(DT, inp());
    expect(pc.position.distanceTo(safe)).toBeLessThan(1e-6);
    expect(pc.state.grounded).toBe(true);
  });

  it('recovers from NaN positions', () => {
    const { pc } = setup();
    pc.position.set(NaN, 0, 0);
    pc.step(DT, inp());
    expect(Number.isFinite(pc.position.x)).toBe(true);
  });

  it('teleporting into a building ends outside it', () => {
    const { ph, pc } = setup((p) => p.addCollider({ kind: 'prism', polygon: rect(-20, -15, 20, 15), yMin: -2, yMax: 12 }));
    pc.teleport(0, 0, 1);
    expect(Math.abs(pc.position.x) >= 20 + R - 1e-3 || Math.abs(pc.position.z) >= 15 + R - 1e-3).toBe(true);
    expect(ph.capsuleFree(pc.position.x, pc.position.y, pc.position.z)).toBe(true);
    expect(pc.yaw).toBe(1);
    expect(pc.lastSafe.equals(pc.position)).toBe(true);
  });

  it('the spawn itself is resolved out of buildings', () => {
    const ph = createPhysics(flatSource());
    ph.addCollider({ kind: 'prism', polygon: rect(-20, -15, 20, 15), yMin: -2, yMax: 12 });
    const pc = new PlayerController(ph);
    expect(ph.capsuleFree(pc.position.x, pc.position.y, pc.position.z)).toBe(true);
  });
});
