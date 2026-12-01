import { describe, expect, it } from 'vitest';
import { ChaosTraffic, signalNodes, type RiderLike, type VehicleLike } from './chaosTraffic';

const spec = { length: 4.6, width: 1.85, height: 1.45 };
const car = (o: Partial<VehicleLike> = {}): VehicleLike => ({ x: 0, y: 0, z: -20, yaw: Math.PI, v: 8, blocked: 0, atRed: false, kind: 'sedan', spec, ...o });
const rider = (o: Partial<RiderLike> = {}): RiderLike => ({ x: 0, y: 0, z: 0, vx: 0, vz: 0, onRoad: true, ...o });
const none = () => 'green';

describe('traffic disruption', () => {
  it('scores a moving car brought to a stop by the rider once, and it honks', () => {
    const ct = new ChaosTraffic(new Map(), none, () => 0.5);
    const v = car();
    ct.update(0.1, rider(), [v]);
    v.v = 0.2; v.blocked = 1;
    const f = ct.update(0.1, rider(), [v]);
    expect(f.events).toEqual([{ kind: 'carStop' }]);
    expect(f.honks.length).toBe(1);
    expect(ct.update(0.1, rider(), [v]).events).toEqual([]);
  });

  it('a bus held up scores as a bus', () => {
    const ct = new ChaosTraffic(new Map(), none);
    const v = car({ kind: 'bus' });
    ct.update(0.1, rider(), [v]);
    v.v = 0; v.blocked = 1;
    expect(ct.update(0.1, rider(), [v]).events).toEqual([{ kind: 'busHeld' }]);
  });

  it('a parked car or one waiting at a red light is not a stop the rider caused', () => {
    const ct = new ChaosTraffic(new Map(), none);
    const v = car({ v: 0, blocked: 1 });
    for (let k = 0; k < 20; k++) expect(ct.update(0.1, rider(), [v]).events.filter((e) => e.kind === 'carStop')).toEqual([]);
  });

  it('scores a jam as the queue grows, not cars waiting at a red', () => {
    const ct = new ChaosTraffic(new Map(), none);
    const q = [0, 1, 2, 3, 4, 5].map((k) => car({ z: -15 - k * 7, v: 0 }));
    const red = [0, 1, 2, 3].map((k) => car({ x: 30, z: -15 - k * 7, v: 0, atRed: true }));
    const f = ct.update(0.1, rider({ x: 200 }), [...q.slice(0, 2), ...red]);
    expect(f.events.filter((e) => e.kind === 'jam')).toEqual([]);
    expect(ct.update(0.1, rider(), q.slice(0, 3)).events).toContainEqual({ kind: 'jam', size: 3 });
    expect(ct.update(0.1, rider(), q.slice(0, 4)).events.filter((e) => e.kind === 'jam')).toEqual([]);
    expect(ct.update(0.1, rider(), q).events).toContainEqual({ kind: 'jam', size: 6 });
  });

  it('riding into a car bounces the rider back out and stops the car', () => {
    const ct = new ChaosTraffic(new Map(), none);
    const v = car({ z: -2.9, v: 5 });
    const f = ct.update(0.1, rider({ vz: -8 }), [v]);
    expect(f.events).toContainEqual({ kind: 'carBump' });
    expect(f.bump).not.toBeNull();
    expect(f.bump!.nz).toBeGreaterThan(0.9); // back the way the rider came (south)
    expect(v.v).toBe(0);
    expect(f.honks.length).toBe(1);
    // Ramming it again bounces again but doesn't score again for a while.
    const g = ct.update(1.6, rider({ vz: -8 }), [v]);
    expect(g.bump).not.toBeNull();
    expect(g.events).toEqual([]);
  });

  it('bounces off parked cars too', () => {
    const ct = new ChaosTraffic(new Map(), none);
    const f = ct.update(0.1, rider({ x: 0, z: 0, vx: 7 }), [], [{ x: 1.5, y: 0, z: 0, yaw: 0, kind: 'sedan' }], () => spec);
    expect(f.bump).not.toBeNull();
    expect(f.bump!.nx).toBeLessThan(-0.9);
  });

  it('lane splitting past a moving car counts once a while', () => {
    const ct = new ChaosTraffic(new Map(), none);
    const v = car({ x: 2, z: 0, yaw: 0, v: 6 });
    expect(ct.update(0.1, rider({ vz: -9 }), [v]).events).toEqual([{ kind: 'weave' }]);
    expect(ct.update(0.1, rider({ vz: -9 }), [v]).events).toEqual([]);
  });

  it('running a red: entering a signalised junction from an approach showing red', () => {
    const nodes = [{ x: 0, z: 0, control: 'signal' }, { x: 0, z: 60, control: 'none' }, { x: 60, z: 0, control: 'none' }];
    const edges = [
      { a: 0, b: 1, points: [[0, 0], [0, 60]] as [number, number][], width: 10 },
      { a: 0, b: 2, points: [[0, 0], [60, 0]] as [number, number][], width: 10 },
    ];
    const sig = signalNodes(nodes, edges);
    expect(sig.size).toBe(1);
    // The south approach (edge 0) is red, the east one green.
    const light = (_n: number, e: number) => (e === 0 ? 'red' : 'green');
    const ct = new ChaosTraffic(sig, light);
    // From the south, northbound (-z): edge 0 is behind the rider.
    expect(ct.update(0.1, rider({ z: 20, vz: -9 }), []).events).toEqual([]);
    expect(ct.update(0.1, rider({ z: 3, vz: -9 }), []).events).toEqual([{ kind: 'redLight' }]);
    expect(ct.update(0.1, rider({ z: 1, vz: -9 }), []).events).toEqual([]);
    // From the east, westbound: green, nothing.
    const ct2 = new ChaosTraffic(sig, light);
    expect(ct2.update(0.1, rider({ x: 3, vx: -9 }), []).events).toEqual([]);
  });
});
