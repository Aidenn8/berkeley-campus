import { describe, expect, it, vi } from 'vitest';
import type { Engine, Quality } from '../engine/types';
import type { World } from '../data/types';

const calls: { who: string; d: number }[] = [];
const view = (who: string) => ({ group: {}, count: () => 0, setDensity: (d: number) => calls.push({ who, d }), dispose: () => {} });
vi.mock('./vehicles', () => ({ startVehicles: vi.fn((_e, _w, _s, d: number) => { calls.push({ who: 'vehicles-start', d }); return view('vehicles'); }) }));
vi.mock('./people', () => ({ startPeople: vi.fn((_e, _w, _s, d: number) => { calls.push({ who: 'people-start', d }); return view('people'); }) }));

const { startTraffic, DENSITY } = await import('./index');

function fakeEngine(q: Quality) {
  const fns = new Set<(dt: number, t: number) => void>();
  const engine = {
    quality: q,
    onUpdate(fn: (dt: number, t: number) => void) { fns.add(fn); return () => fns.delete(fn); },
  };
  return { engine: engine as unknown as Engine & { quality: Quality }, tick: () => fns.forEach((f) => f(1 / 60, 0)), fns };
}

const world = { traffic: { crossings: [{}, {}], nodes: [], edges: [] } } as unknown as World;

describe('startTraffic', () => {
  it('starts both simulations at the tier density and shares a road cyclist buffer', () => {
    calls.length = 0;
    const { engine } = fakeEngine('medium');
    const t = startTraffic(engine, world)!;
    expect(calls).toEqual([{ who: 'vehicles-start', d: DENSITY.medium }, { who: 'people-start', d: DENSITY.medium }]);
    expect(t.shared.crossingUse).toHaveLength(2);
    expect(t.shared.roadCyclists?.count).toBe(0);
  });

  it('follows a runtime quality change (settings or auto step-down) with the new tier density', () => {
    calls.length = 0;
    const { engine, tick, fns } = fakeEngine('high');
    const t = startTraffic(engine, world)!;
    calls.length = 0;
    tick();
    expect(calls).toEqual([]);
    engine.quality = 'medium';
    tick();
    expect(calls).toEqual([{ who: 'vehicles', d: DENSITY.medium }, { who: 'people', d: DENSITY.medium }]);
    tick();
    expect(calls).toHaveLength(2);
    engine.quality = 'low';
    tick();
    expect(calls.slice(2)).toEqual([{ who: 'vehicles', d: DENSITY.low }, { who: 'people', d: DENSITY.low }]);
    t.dispose();
    expect(fns.size).toBe(0);
  });
});
