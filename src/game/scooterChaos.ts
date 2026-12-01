/**
 * Scooter Chaos: a timed run on an electric scooter through the busiest hour on campus, scoring every bit of
 * slapstick disruption: people bumped (harder hits, airborne hits, bowling chains and packed crowds score
 * more), close shaves, cars forced to stop, buses held up, jams, red lights run and cars bumped into.
 *
 * Scoring events inside COMBO_WINDOW seconds of each other build a combo; the multiplier grows every few links
 * (up to MAX_MULT). Close shaves score at the current multiplier but neither extend nor keep a combo alive. The best score, best combo and a few counts are saved locally and survive storage that is
 * missing or throws.
 *
 * Pure logic: no DOM, no three.js. The mode (src/ui/scooterChaos.ts) feeds it events and draws it.
 */
import { createStore, safeStorage, type Store, type StoreSpec } from './save';

/** Length of a run, seconds. */
export const ROUND_SECONDS = 90;
/** "3, 2, 1, go" before the clock starts, seconds. */
export const COUNTDOWN = 3;
/** Seconds after a scoring event in which the next one extends the combo. */
export const COMBO_WINDOW = 2.8;
/** Combo links per step up of the multiplier (x1, x1.5, x2 ...). */
export const LINKS_PER_STEP = 4;
export const MAX_MULT = 4;
/** The clock ticks through the last this-many seconds. */
export const TICK_FROM = 10;

export type ChaosKind = 'hit' | 'nearMiss' | 'carStop' | 'busHeld' | 'jam' | 'redLight' | 'carBump' | 'weave';

export interface ScoreEvent {
  kind: ChaosKind;
  /** hit: 0..1. */
  sev?: number;
  /** hit: the rider was airborne. */
  air?: boolean;
  /** hit: people within 4 m. */
  crowd?: number;
  /** hit: pins down a bowling chain (0 = hit directly). */
  chain?: number;
  /** jam: vehicles queued. */
  size?: number;
  /** hit: a cyclist. */
  bike?: boolean;
}

export interface Award {
  kind: ChaosKind;
  /** Points after the multiplier. */
  points: number;
  /** Points before it. */
  base: number;
  label: string;
  /** Combo length after this event. */
  combo: number;
  mult: number;
}

const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
const num = (v: number | undefined, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);

/** Points and the shout-out for one event, before the combo multiplier. */
export function basePoints(e: ScoreEvent): { points: number; label: string } {
  switch (e.kind) {
    case 'hit': {
      const sev = clamp(num(e.sev), 0, 1), chain = Math.max(0, Math.floor(num(e.chain))), crowd = Math.max(0, Math.floor(num(e.crowd)));
      let points = Math.round(100 + 200 * sev);
      let label = sev < 0.28 ? 'BUMP' : sev < 0.55 ? 'BONK!' : sev > 0.86 ? 'YEET!' : 'WIPEOUT!';
      if (e.bike) { points += 60; label = 'DISMOUNT!'; }
      if (chain > 0) { points += 80 * chain; label = chain >= 3 ? 'STRIKE!' : chain === 2 ? 'SPARE!' : 'PIN!'; }
      if (crowd >= 5) { points += Math.min(12, crowd) * 15; if (!chain) label = 'PACKED HOUSE!'; }
      if (e.air && !chain) { points *= 2; label = 'AIR ' + label.replace('!', '') + '!'; }
      return { points, label };
    }
    case 'nearMiss': return { points: 40, label: 'CLOSE SHAVE' };
    case 'carStop': return { points: 60, label: 'BRAKE CHECK' };
    case 'busHeld': return { points: 200, label: 'BUS BLOCKED!' };
    case 'jam': {
      const size = Math.max(0, Math.floor(num(e.size)));
      return { points: 50 * size, label: `GRIDLOCK x${size}` };
    }
    case 'redLight': return { points: 250, label: 'RED LIGHT!' };
    case 'carBump': return { points: 80, label: 'HONK HONK' };
    case 'weave': return { points: 30, label: 'LANE SPLIT' };
    default: return { points: 0, label: '' };
  }
}

/** Multiplier for a combo of `links` events in a row. */
export function multiplier(links: number): number {
  return Math.min(MAX_MULT, 1 + Math.floor(Math.max(0, links - 1) / LINKS_PER_STEP) * 0.5);
}

/** "1:05" for seconds left (rounded up, so 0.2 s shows 0:01 until it is really over). */
export function formatClock(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds - 1e-9));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/**
 * The hour to ride in: in the morning (and at night) the 10:52 class change on Sproul; in the afternoon and
 * evening Telegraph, at the 17:30 rush while it is still light then (April to September, `month` 1-12), else
 * the 15:52 class change (busy streets, before the winter dusk).
 */
export function chaosHour(currentHours: number, month = 6): number {
  const h = ((num(currentHours, 12) % 24) + 24) % 24;
  if (h < 14 || h >= 21) return 10 + 52 / 60;
  return month >= 4 && month <= 9 ? 17.5 : 15 + 52 / 60;
}

// Saved record --------------------------------------------------------------------------------------

export interface ChaosRecord {
  bestScore: number;
  bestCombo: number;
  /** Most people bumped in one run. */
  mostPeople: number;
  runs: number;
}

const count = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0);

export function sanitizeChaos(raw: unknown): ChaosRecord {
  const r = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  return { bestScore: count(r.bestScore), bestCombo: count(r.bestCombo), mostPeople: count(r.mostPeople), runs: count(r.runs) };
}

export const CHAOS_SPEC: StoreSpec<ChaosRecord> = {
  key: 'berkeley.chaos',
  version: 1,
  defaults: () => ({ bestScore: 0, bestCombo: 0, mostPeople: 0, runs: 0 }),
  sanitize: sanitizeChaos,
};

export function chaosStore(storage: Storage | null = safeStorage()): Store<ChaosRecord> {
  return createStore(CHAOS_SPEC, storage);
}

// A run ---------------------------------------------------------------------------------------------

export type ChaosPhase = 'idle' | 'countdown' | 'running' | 'done';

export interface ChaosTotals {
  score: number;
  people: number;
  cars: number;
  buses: number;
  jams: number;
  reds: number;
  nearMisses: number;
  bestCombo: number;
  /** Longest bowling chain (pins). */
  bestChain: number;
}

export interface ChaosResult extends ChaosTotals {
  previousBest: number;
  newBest: boolean;
}

export type ChaosRunEvent =
  | { type: 'count'; n: number }
  | { type: 'go' }
  | { type: 'tick'; left: number }
  | { type: 'comboEnd'; combo: number }
  | { type: 'end'; result: ChaosResult };

export interface ChaosRun {
  readonly phase: ChaosPhase;
  readonly score: number;
  /** Seconds left on the clock (ROUND_SECONDS before the start). */
  readonly left: number;
  /** Countdown seconds left (0 once running). */
  readonly countdown: number;
  readonly combo: number;
  readonly mult: number;
  /** 0..1 of the combo window left. */
  readonly comboLeft: number;
  readonly totals: Readonly<ChaosTotals>;
  readonly result: ChaosResult | null;
  readonly record: ChaosRecord;
  /** Starts a run (from any phase) with the countdown. */
  start(): void;
  /** Ends a run in progress without a result. */
  cancel(): void;
  /** Scores an event (only while running). */
  add(e: ScoreEvent): Award | null;
  /** Advances the clocks (unless paused). */
  update(dt: number, paused?: boolean): ChaosRunEvent[];
}

const zero = (): ChaosTotals => ({ score: 0, people: 0, cars: 0, buses: 0, jams: 0, reds: 0, nearMisses: 0, bestCombo: 0, bestChain: 0 });

export function createChaosRun(store: Store<ChaosRecord>, opts: { seconds?: number } = {}): ChaosRun {
  const seconds = opts.seconds ?? ROUND_SECONDS;
  let phase: ChaosPhase = 'idle';
  let left = seconds, cd = 0;
  let combo = 0, comboT = 0;
  let totals = zero();
  let result: ChaosResult | null = null;

  const finish = (): ChaosResult => {
    const rec = sanitizeChaos(store.value);
    const previousBest = rec.bestScore;
    const newBest = totals.score > previousBest;
    store.update(() => ({
      bestScore: Math.max(rec.bestScore, totals.score),
      bestCombo: Math.max(rec.bestCombo, totals.bestCombo),
      mostPeople: Math.max(rec.mostPeople, totals.people),
      runs: rec.runs + 1,
    }));
    return { ...totals, previousBest, newBest };
  };

  const run: ChaosRun = {
    get phase() { return phase; },
    get score() { return totals.score; },
    get left() { return left; },
    get countdown() { return cd; },
    get combo() { return combo; },
    get mult() { return multiplier(combo); },
    get comboLeft() { return combo > 0 ? clamp(comboT / COMBO_WINDOW, 0, 1) : 0; },
    get totals() { return totals; },
    get result() { return phase === 'done' ? result : null; },
    get record() { return store.value; },
    start() {
      phase = 'countdown';
      cd = COUNTDOWN;
      left = seconds;
      combo = 0; comboT = 0;
      totals = zero();
      result = null;
    },
    cancel() {
      if (phase === 'idle') return;
      phase = 'idle';
      combo = 0; comboT = 0;
      result = null;
    },
    add(e) {
      if (phase !== 'running') return null;
      const { points: base, label } = basePoints(e);
      if (base <= 0) return null;
      const shave = e.kind === 'nearMiss';
      if (!shave) {
        combo = comboT > 0 ? combo + 1 : 1;
        comboT = COMBO_WINDOW;
      }
      const mult = combo > 0 ? multiplier(combo) : 1;
      const points = Math.round(base * mult);
      totals.score += points;
      totals.bestCombo = Math.max(totals.bestCombo, combo);
      switch (e.kind) {
        case 'hit':
          totals.people++;
          totals.bestChain = Math.max(totals.bestChain, Math.floor(num(e.chain)) + (num(e.chain) > 0 ? 1 : 0));
          break;
        case 'carStop': case 'carBump': totals.cars++; break;
        case 'busHeld': totals.buses++; totals.cars++; break;
        case 'jam': totals.jams++; break;
        case 'redLight': totals.reds++; break;
        case 'nearMiss': totals.nearMisses++; break;
        default: break;
      }
      return { kind: e.kind, points, base, label, combo, mult };
    },
    update(dt, paused = false) {
      const out: ChaosRunEvent[] = [];
      if (paused || !(dt > 0)) return out;
      if (phase === 'countdown') {
        const before = cd;
        cd = Math.max(0, cd - dt);
        for (let n = Math.ceil(before) - 1; n >= 1 && n >= cd; n--) if (before > n) out.push({ type: 'count', n });
        if (cd <= 0) { phase = 'running'; out.push({ type: 'go' }); }
        return out;
      }
      if (phase !== 'running') return out;
      if (comboT > 0) {
        comboT -= dt;
        if (comboT <= 0) { comboT = 0; out.push({ type: 'comboEnd', combo }); combo = 0; }
      }
      const before = left;
      left = Math.max(0, left - dt);
      for (let k = Math.min(TICK_FROM, Math.ceil(before) - 1); k >= 1 && k >= left; k--) if (before > k) out.push({ type: 'tick', left: k });
      if (left <= 0) {
        result = finish();
        phase = 'done';
        combo = 0; comboT = 0;
        out.push({ type: 'end', result });
      }
      return out;
    },
  };
  return run;
}

// Hit feel --------------------------------------------------------------------------------------------

/** Camera punch on a hit: FOV narrowed by this much at the peak (degrees), by severity 0..1. */
export function punchDegrees(sev: number): number {
  return 4 + 2 * clamp(num(sev), 0, 1);
}

/** Punch timing: rise to the peak over PUNCH_IN seconds, ease back over PUNCH_OUT. */
export const PUNCH_IN = 0.07;
export const PUNCH_OUT = 0.42;

/** Ease back from the peak, `t` seconds after it (1 → 0, flat at both ends). */
function punchOut(t: number): number {
  const u = t / PUNCH_OUT;
  return u >= 1 ? 0 : (1 - u) * (1 - u) * (1 + 2 * u);
}

/** A camera punch in progress: `level` 0..1 is how far in it is. */
export interface Punch { level: number; rising: boolean; t: number }
export const newPunch = (): Punch => ({ level: 0, rising: false, t: 9 });

/** Starts (or re-starts) a punch: it rises from wherever it is now, so a quick second hit never jumps. */
export function kickPunch(p: Punch): void {
  p.rising = true;
}

/** Advances a punch; returns its level 0..1. Continuous: no step from one frame to the next. */
export function stepPunch(p: Punch, dt: number): number {
  if (!(dt > 0)) return p.level;
  if (p.rising) {
    p.level += dt / PUNCH_IN;
    if (p.level >= 1) { p.level = 1; p.rising = false; p.t = 0; }
    return p.level;
  }
  p.t += dt;
  p.level = Math.min(p.level, punchOut(p.t));
  return p.level;
}

/** Vignette pulse envelope (0..1): slower in and out than the punch, so the edge darkening never blinks. */
export const VIGNETTE_IN = 0.14;
export const VIGNETTE_OUT = 0.5;
export function vignetteEnvelope(t: number): number {
  if (!(t >= 0)) return 0;
  if (t < VIGNETTE_IN) { const u = t / VIGNETTE_IN; return u * u * (3 - 2 * u); }
  const u = (t - VIGNETTE_IN) / VIGNETTE_OUT;
  if (u >= 1) return 0;
  return 1 - u * u * (3 - 2 * u);
}
/** At most this many vignette pulses start per second. */
export const PULSES_PER_SECOND = 2;

export interface PopupBox {
  /** Anchor centre x and bottom y on screen (px). */
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Stacks score popups so none overlap: boxes are taken in order (the newest first, which stays on its anchor)
 * and each later one is lifted (screen up) just above every earlier box it would overlap. Returns each box's
 * lift in px (>= 0). Pure, for tests.
 */
export function stackPopups(boxes: readonly PopupBox[], gap = 4): number[] {
  const lift: number[] = [];
  const placed: { x0: number; x1: number; y0: number; y1: number }[] = [];
  for (const b of boxes) {
    const x0 = b.x - b.w / 2, x1 = b.x + b.w / 2;
    let bottom = b.y;
    // Lift past overlapping boxes until clear (each pass can only move it up, so it settles).
    for (let pass = 0; pass < boxes.length + 1; pass++) {
      let moved = false;
      for (const p of placed) {
        if (x1 <= p.x0 || x0 >= p.x1) continue;
        const top = bottom - b.h;
        if (top < p.y1 + gap && bottom > p.y0 - gap) { bottom = p.y0 - gap; moved = true; }
      }
      if (!moved) break;
    }
    placed.push({ x0, x1, y0: bottom - b.h, y1: bottom });
    lift.push(b.y - bottom);
  }
  return lift;
}
