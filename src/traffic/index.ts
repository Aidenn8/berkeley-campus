/**
 * Traffic: vehicles on the road network and people on the walking network, sharing light states and
 * crossings. Density follows the quality tier (phones carry fewer agents), also when the tier changes at runtime
 * (settings, or auto quality stepping down).
 */
import type { Engine, Quality } from '../engine/types';
import type { World } from '../data/types';
import { makeRoadCyclists, type TrafficShared, type TrafficView } from './types';
import { NO_SIGNALS } from './signals';
import { startVehicles } from './vehicles';
import { startPeople } from './people';

export const DENSITY: Record<Quality, number> = { low: 0.45, medium: 0.75, high: 1 };

export function startTraffic(engine: Engine, world: World): TrafficView | null {
  const t = world.traffic;
  if (!t) return null;
  const shared: TrafficShared = {
    signals: NO_SIGNALS,
    crossingUse: new Uint16Array(t.crossings.length),
    crossingTraffic: new Uint16Array(t.crossings.length),
    roadCyclists: makeRoadCyclists(),
  };
  let quality = engine.quality;
  const density = DENSITY[quality];
  const vehicles = startVehicles(engine, world, shared, density);
  const people = startPeople(engine, world, shared, density);
  const setDensity = (d: number) => { vehicles.setDensity(d); people.setDensity(d); };
  // A tier change (settings menu or an automatic step down) brings the tier's density with it.
  const off = engine.onUpdate(() => {
    if (engine.quality === quality) return;
    quality = engine.quality;
    setDensity(DENSITY[quality]);
  });
  return {
    vehicles,
    people,
    shared,
    setDensity,
    dispose() { off(); vehicles.dispose(); people.dispose(); },
  };
}
