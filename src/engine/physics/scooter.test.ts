import { describe, expect, it } from 'vitest';
import { createPhysics } from './world';
import { PlayerController, type ControlInput } from './controller';
import { flatSource, rect } from './testWorld';
import { SCOOTER, ScooterRide } from './scooter';

const DT = 1 / 60;
const inp = (p: Partial<ControlInput> = {}): ControlInput => ({ moveX: 0, moveY: 0, sprint: false, jumpHeld: false, jumpPressed: false, camYaw: 0, ...p });

function setup(build?: (ph: ReturnType<typeof createPhysics>) => void) {
  const ph = createPhysics(flatSource());
  build?.(ph);
  const pc = new PlayerController(ph);
  const ride = new ScooterRide(pc);
  ride.begin();
  return { ph, pc, ride };
}

function run(ride: ScooterRide, seconds: number, input: ControlInput | ((k: number) => ControlInput)): void {
  const n = Math.round(seconds / DT);
  for (let k = 0; k < n; k++) ride.step(DT, typeof input === 'function' ? input(k) : input);
}

describe('scooter ride', () => {
  it('gets to its top speed quickly and reports the bike mode for the rig', () => {
    const { pc, ride } = setup();
    run(ride, 2, inp({ moveY: 1 }));
    expect(ride.speed).toBeCloseTo(SCOOTER.top, 1);
    expect(pc.state.mode).toBe('bike');
    expect(pc.state.grounded).toBe(true);
    expect(pc.position.z).toBeLessThan(-10);
  });

  it('brakes hard', () => {
    const { ride } = setup();
    run(ride, 2, inp({ moveY: 1 }));
    run(ride, 0.7, inp({ moveY: -1 }));
    expect(ride.speed).toBe(0);
  });

  it('turns, leans into the turn, and drifts with Shift (heading leads travel)', () => {
    const { pc, ride } = setup();
    run(ride, 2, inp({ moveY: 1 }));
    let maxLean = 0, maxSlip = 0;
    run(ride, 0.8, () => {
      maxLean = Math.max(maxLean, Math.abs(pc.state.lean));
      return inp({ moveX: 1, moveY: 0.3, camYaw: 0 });
    });
    expect(maxLean).toBeGreaterThan(0.1);
    run(ride, 2, inp({ moveY: 1 }));
    run(ride, 0.8, () => {
      maxSlip = Math.max(maxSlip, Math.abs(((pc.yaw - ride.travel + 3 * Math.PI) % (2 * Math.PI)) - Math.PI));
      return inp({ moveX: 1, sprint: true, camYaw: pc.yaw });
    });
    expect(maxSlip).toBeGreaterThan(0.2);
  });

  it('hops with Space and lands', () => {
    const { pc, ride } = setup();
    run(ride, 1, inp({ moveY: 1 }));
    ride.step(DT, inp({ moveY: 1, jumpPressed: true }));
    expect(ride.air).toBe(true);
    let landed = 0, top = 0;
    run(ride, 1.2, () => { top = Math.max(top, pc.position.y); if (ride.events.landed > 0) landed = ride.events.landed; return inp({ moveY: 1 }); });
    expect(top).toBeGreaterThan(0.4);
    expect(landed).toBeGreaterThan(0.3);
    expect(ride.air).toBe(false);
  });

  it('bounces off a wall at speed instead of passing through', () => {
    const { pc, ride } = setup((ph) => ph.addCollider({ kind: 'prism', polygon: rect(-5, -12, 5, -10), yMin: 0, yMax: 4 }));
    let bonk = 0;
    run(ride, 2.5, () => { bonk = Math.max(bonk, ride.events.bonk); return inp({ moveY: 1 }); });
    expect(bonk).toBeGreaterThan(3);
    expect(pc.position.z).toBeGreaterThan(-10 + SCOOTER.radius - 0.05);
  });

  it('flies off a ledge', () => {
    const { pc, ride } = setup((ph) => ph.addCollider({ kind: 'prism', polygon: rect(-20, -40, 20, 5), yMin: 0, yMax: 0.4, walkableTop: true }));
    pc.teleport(0, 0, 0);
    ride.begin();
    let launched = false;
    run(ride, 6, () => { if (ride.events.launched) launched = true; return inp({ moveY: 1 }); });
    expect(launched).toBe(true);
    expect(pc.position.y).toBeCloseTo(0, 3);
  });

  it('a car bump knocks it back and makes the rider wobble', () => {
    const { pc, ride } = setup();
    run(ride, 2, inp({ moveY: 1 }));
    const z0 = pc.position.z;
    ride.bounce(0, 1, 6);
    expect(ride.wobble).toBeGreaterThan(0);
    run(ride, 0.15, inp());
    expect(pc.position.z).toBeGreaterThan(z0 - 0.5);
  });
});
