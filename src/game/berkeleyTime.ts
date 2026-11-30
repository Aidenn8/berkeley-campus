/**
 * Berkeley Time: at Berkeley, classes start ten minutes after the hour. A run says "your class starts in
 * 10 minutes at <building>" and you have to get inside that building's area before the bell.
 *
 * Game time runs four times faster than real time: 10 class-clock minutes are 150 real seconds. The clock
 * only moves while the game is running (paused menus, the map and a hidden tab stop it). After the bell
 * you are late but can still finish. Best times (real seconds, per destination), the on-time streak and a
 * few counts are saved locally and survive storage that is missing or throws.
 *
 * Pure logic: no DOM, no three.js. The UI (src/ui/berkeleyTime.ts) draws it and plays the sounds.
 */
import type { Place } from '../data/types';
import { placeDistance } from './places';
import { createStore, safeStorage, type Store, type StoreSpec } from './save';

/** Class-clock minutes from the start of a run to the bell. */
export const CLASS_MINUTES = 10;
/** Real seconds per class-clock minute. */
export const SECONDS_PER_GAME_MINUTE = 15;
/** Real seconds from the start of a run to the bell (150). */
export const RUN_SECONDS = CLASS_MINUTES * SECONDS_PER_GAME_MINUTE;
/** The clock ticks once a second through the last this-many real seconds. */
export const TICK_FROM = 30;
/** Destinations are at least this far (straight line, metres) from the player. */
export const MIN_DISTANCE = 250;
/** Preferred farthest destination: about what a sprint covers in 150 s on real paths. Farther ones are a fallback. */
export const MAX_DISTANCE = 750;
/** Standing this close to the area's edge counts as arrived (porches, steps and walls fill most of a building's area). */
export const ARRIVE_MARGIN = 1.5;

/** Class-clock minutes for real seconds. */
export function gameMinutes(realSeconds: number): number {
  return realSeconds / SECONDS_PER_GAME_MINUTE;
}

const two = (n: number) => String(n).padStart(2, '0');

/** The class clock ("10:03", 12-hour face) a run that began at `startHour` o'clock shows after `elapsed` real seconds. */
export function classClock(startHour: number, elapsed: number): string {
  const total = Math.floor(startHour) * 60 + Math.floor(gameMinutes(Math.max(0, elapsed)) + 1e-9);
  const h24 = ((Math.floor(total / 60) % 24) + 24) % 24;
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${two(total % 60)}`;
}

/** A real-seconds duration as class-clock minutes and seconds ("5:12"). */
export function formatGameTime(realSeconds: number): string {
  const s = Math.max(0, Math.round(realSeconds * (60 / SECONDS_PER_GAME_MINUTE)));
  return `${Math.floor(s / 60)}:${two(s % 60)}`;
}

/**
 * "with 4 minutes to spare" / "2 minutes late", counted on the class clock (whole minutes it shows) so the
 * sentence always agrees with the arrival time printed next to it.
 */
export function spareText(r: { onTime: boolean; elapsed: number }): string {
  const shown = Math.floor(gameMinutes(Math.max(0, r.elapsed)) + 1e-9);
  const mins = (n: number) => (n === 1 ? 'a minute' : `${n} minutes`);
  if (r.onTime) {
    const m = CLASS_MINUTES - shown;
    return m >= 1 ? `with ${mins(m)} to spare` : 'with seconds to spare';
  }
  const m = shown - CLASS_MINUTES;
  return m >= 1 ? `${mins(m)} late` : 'just after the bell';
}

/** True when (x, z) is inside the place's area (polygon, else centre + radius), give or take ARRIVE_MARGIN. */
export function hasArrived(place: Place, x: number, z: number): boolean {
  return placeDistance(place, x, z) <= ARRIVE_MARGIN;
}

export interface PickOptions {
  rand?: () => number;
  minDistance?: number;
  maxDistance?: number;
  /** Id to avoid (the last destination) when anything else fits. */
  avoid?: string | null;
}

/**
 * A random class building (`berkeleyTime: true`) at least `minDistance` from the player, never the place they
 * are standing in. Prefers ones within `maxDistance`; falls back to farther ones; null when nothing fits.
 */
export function pickDestination(places: readonly Place[], at: { x: number; z: number }, opts: PickOptions = {}): Place | null {
  const rand = opts.rand ?? Math.random;
  const min = opts.minDistance ?? MIN_DISTANCE;
  const max = opts.maxDistance ?? MAX_DISTANCE;
  const ok = places.filter((p) => p.berkeleyTime
    && Math.hypot(p.center[0] - at.x, p.center[1] - at.z) >= min
    && placeDistance(p, at.x, at.z) > 0);
  if (!ok.length) return null;
  const within = ok.filter((p) => Math.hypot(p.center[0] - at.x, p.center[1] - at.z) <= max);
  let pool = within.length ? within : ok;
  if (opts.avoid && pool.length > 1) pool = pool.filter((p) => p.id !== opts.avoid);
  return pool[Math.min(pool.length - 1, Math.floor(rand() * pool.length))];
}

// Saved record --------------------------------------------------------------------------------------

export interface ClassRecord {
  /** Fastest arrival per destination id, real seconds. */
  best: Record<string, number>;
  /** On-time arrivals in a row. */
  streak: number;
  bestStreak: number;
  /** Classes reached (on time or late). */
  attended: number;
  onTime: number;
}

const count = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0);

export function sanitizeRecord(raw: unknown): ClassRecord {
  const r = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const best: Record<string, number> = {};
  if (r.best && typeof r.best === 'object' && !Array.isArray(r.best)) {
    for (const [id, v] of Object.entries(r.best as Record<string, unknown>)) {
      if (typeof v === 'number' && Number.isFinite(v) && v > 0) best[id] = v;
    }
  }
  return { best, streak: count(r.streak), bestStreak: count(r.bestStreak), attended: count(r.attended), onTime: count(r.onTime) };
}

export const CLASS_SPEC: StoreSpec<ClassRecord> = {
  key: 'berkeley.classes',
  version: 1,
  defaults: () => ({ best: {}, streak: 0, bestStreak: 0, attended: 0, onTime: 0 }),
  sanitize: sanitizeRecord,
};

export function classStore(storage: Storage | null = safeStorage()): Store<ClassRecord> {
  return createStore(CLASS_SPEC, storage);
}

// A run ---------------------------------------------------------------------------------------------

export type RunPhase = 'idle' | 'running' | 'late' | 'done';

export interface RunResult {
  place: Place;
  onTime: boolean;
  /** Real seconds from the start to arriving. */
  elapsed: number;
  /** Real seconds left before the bell (0 when late). */
  spare: number;
  /** Real seconds after the bell (0 when on time). */
  late: number;
  /** Best time for this destination before this run, or null. */
  previousBest: number | null;
  newBest: boolean;
  /** On-time streak after this run. */
  streak: number;
  /** Class clock at arrival ("10:06"). */
  arrivedAt: string;
}

export type RunEvent =
  /** The clock ticked; `left` whole seconds remain before the bell (30 … 1). */
  | { type: 'tick'; left: number }
  | { type: 'bell' }
  | { type: 'arrive'; result: RunResult };

export interface BerkeleyTime {
  readonly phase: RunPhase;
  /** A run is in progress (before or after the bell, not yet arrived). */
  readonly active: boolean;
  readonly place: Place | null;
  /** Real seconds the clock has run. */
  readonly elapsed: number;
  /** Real seconds until the bell; negative once late. */
  readonly remaining: number;
  /** Hour (0–23) the class clock started at. */
  readonly startHour: number;
  /** The last arrival, while phase is "done". */
  readonly result: RunResult | null;
  readonly record: ClassRecord;
  /**
   * Starts a run (also from "done", or replacing one in progress) toward a destination picked from `at`;
   * the clock starts at the nearest hour to `hours` (Berkeley time). Null when no destination fits.
   */
  start(at: { x: number; z: number }, hours: number): Place | null;
  /** Ends a run in progress without a result (it ends the streak). False when there was none. */
  cancel(): boolean;
  /** Advances the clock by dt (unless paused) and checks for arrival. */
  update(dt: number, at: { x: number; z: number }, paused?: boolean): RunEvent[];
  /** Class clock now, e.g. "10:03". */
  clock(): string;
  /** When class starts, e.g. "10:10". */
  classTime(): string;
}

export function createBerkeleyTime(places: readonly Place[], store: Store<ClassRecord>, opts: { rand?: () => number } = {}): BerkeleyTime {
  const rand = opts.rand ?? Math.random;
  let phase: RunPhase = 'idle';
  let place: Place | null = null;
  let elapsed = 0;
  let startHour = 0;
  let result: RunResult | null = null;
  let last: string | null = null;

  const save = (fn: (r: ClassRecord) => ClassRecord) => { store.update((r) => fn(sanitizeRecord(r))); };

  const finish = (p: Place): RunResult => {
    const onTime = elapsed <= RUN_SECONDS;
    const prev = store.value.best[p.id];
    const previousBest = typeof prev === 'number' ? prev : null;
    const newBest = previousBest === null || elapsed < previousBest;
    save((r) => {
      const streak = onTime ? r.streak + 1 : 0;
      return {
        best: newBest ? { ...r.best, [p.id]: elapsed } : r.best,
        streak,
        bestStreak: Math.max(r.bestStreak, streak),
        attended: r.attended + 1,
        onTime: r.onTime + (onTime ? 1 : 0),
      };
    });
    return {
      place: p,
      onTime,
      elapsed,
      spare: Math.max(0, RUN_SECONDS - elapsed),
      late: Math.max(0, elapsed - RUN_SECONDS),
      previousBest,
      newBest,
      streak: store.value.streak,
      arrivedAt: classClock(startHour, elapsed),
    };
  };

  const run: BerkeleyTime = {
    get phase() { return phase; },
    get active() { return phase === 'running' || phase === 'late'; },
    get place() { return place; },
    get elapsed() { return elapsed; },
    get remaining() { return RUN_SECONDS - elapsed; },
    get startHour() { return startHour; },
    get result() { return phase === 'done' ? result : null; },
    get record() { return store.value; },
    start(at, hours) {
      const p = pickDestination(places, at, { rand, avoid: last });
      if (!p) return null;
      place = p;
      last = p.id;
      elapsed = 0;
      startHour = Number.isFinite(hours) ? ((Math.round(hours) % 24) + 24) % 24 : 12;
      result = null;
      phase = 'running';
      return p;
    },
    cancel() {
      if (!run.active) return false;
      phase = 'idle';
      place = null;
      result = null;
      save((r) => ({ ...r, streak: 0 }));
      return true;
    },
    update(dt, at, paused = false) {
      if (!run.active || !place || paused || !(dt > 0)) return [];
      const out: RunEvent[] = [];
      const before = RUN_SECONDS - elapsed;
      elapsed += dt;
      const after = RUN_SECONDS - elapsed;
      if (phase === 'running') {
        for (let k = Math.min(TICK_FROM, Math.ceil(before) - 1); k >= 1 && k >= after; k--) {
          if (before > k) out.push({ type: 'tick', left: k });
        }
        if (after <= 0) { phase = 'late'; out.push({ type: 'bell' }); }
      }
      if (hasArrived(place, at.x, at.z)) {
        result = finish(place);
        phase = 'done';
        out.push({ type: 'arrive', result });
      }
      return out;
    },
    clock: () => classClock(startHour, elapsed),
    classTime: () => classClock(startHour, RUN_SECONDS),
  };
  return run;
}
