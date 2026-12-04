/**
 * Bus service by the timetable: each line sends off as many buses an hour as its table says (BusRoute.trips), evenly spaced
 * with a little jitter, and every trip has its place along the line at any time. The simulation puts a bus on the road where a
 * trip is due and nobody is looking.
 */
import type { BusRoute } from '../../data/types';
import { busLevel } from './specs';

/** Metres a second along the line, stops and lights included: AC Transit's timetable takes 3 to 4.5 through the map. */
export const BUS_PACE = 4;

export interface Trip {
  /** Simulation time it left the line's first point (s). */
  at: number;
  /** A bus drives it now. */
  onRoad: boolean;
  /** Its bus has finished or was taken away. */
  done: boolean;
}

/** Buses an hour on a line at an hour of the day; lines without a timetable run every 20 minutes. */
export function busesPerHour(r: BusRoute, hours: number): number {
  const h = ((hours % 24) + 24) % 24;
  return r.trips ? r.trips[Math.floor(h)] ?? 0 : 3 * busLevel(h);
}

export class BusService {
  /** Trips under way, per line. */
  readonly trips: Trip[][];
  private readonly next: number[];
  private readonly rate: number[];
  private hours = NaN;

  constructor(private readonly routes: readonly BusRoute[], private readonly length: readonly number[], private readonly rand: () => number) {
    this.trips = routes.map(() => []);
    this.next = routes.map(() => Infinity);
    this.rate = routes.map(() => 0);
  }

  /** Where a trip is along its line by the timetable (m). */
  place(t: Trip, clock: number): number { return (clock - t.at) * BUS_PACE; }

  /** Departures up to now. A jump of the clock draws the trips under way anew; returns true then. */
  update(clock: number, hours: number, share: number): boolean {
    const jump = !(Math.abs(((hours - this.hours + 36) % 24) - 12) < 0.5);
    this.hours = hours;
    this.routes.forEach((r, i) => {
      const rate = busesPerHour(r, hours) * share;
      const gap = () => (3600 / rate) * (0.85 + 0.3 * this.rand());
      const trips = this.trips[i];
      if (jump) {
        trips.length = 0;
        this.next[i] = Infinity;
        if (rate > 0) {
          const first = this.rand() * gap();
          this.next[i] = clock + first;
          for (let at = this.next[i] - gap(); clock - at < this.length[i] / BUS_PACE; at -= gap()) if (at <= clock) trips.push({ at, onRoad: false, done: false });
        }
      } else if (rate !== this.rate[i]) {
        this.next[i] = rate > 0 ? Math.min(this.next[i], clock + this.rand() * gap()) : Infinity;
      }
      this.rate[i] = rate;
      while (this.next[i] <= clock) {
        trips.push({ at: this.next[i], onRoad: false, done: false });
        this.next[i] += gap();
      }
      for (let k = trips.length - 1; k >= 0; k--) {
        const t = trips[k];
        if (!t.onRoad && (t.done || this.place(t, clock) > this.length[i])) trips.splice(k, 1);
      }
    });
    return jump;
  }

  running(route: number): boolean { return this.rate[route] > 0; }
}
