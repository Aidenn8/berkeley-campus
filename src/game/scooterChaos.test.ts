import { describe, expect, it } from 'vitest';
import {
  CHAOS_SPEC, COMBO_WINDOW, COUNTDOWN, MAX_MULT, ROUND_SECONDS, basePoints, chaosHour, chaosStore, createChaosRun, formatClock,
  multiplier, sanitizeChaos, type ChaosRunEvent,
} from './scooterChaos';
import { createStore } from './save';

function memStorage(): Storage {
  const m = new Map<string, string>();
  return {
    get length() { return m.size; },
    clear: () => m.clear(),
    getItem: (k) => m.get(k) ?? null,
    key: (i) => [...m.keys()][i] ?? null,
    removeItem: (k) => { m.delete(k); },
    setItem: (k, v) => { m.set(k, String(v)); },
  };
}

const throwing: Storage = {
  get length(): number { throw new Error('denied'); },
  clear() { throw new Error('denied'); },
  getItem() { throw new Error('denied'); },
  key() { throw new Error('denied'); },
  removeItem() { throw new Error('denied'); },
  setItem() { throw new Error('quota'); },
};

function started(seconds = ROUND_SECONDS, storage: Storage | null = memStorage()) {
  const run = createChaosRun(chaosStore(storage), { seconds });
  run.start();
  run.update(COUNTDOWN + 0.01);
  return run;
}

describe('scoring', () => {
  it('scores harder hits more, airborne hits double, chains and crowds add', () => {
    const light = basePoints({ kind: 'hit', sev: 0.1 }).points;
    const hard = basePoints({ kind: 'hit', sev: 0.9 }).points;
    expect(hard).toBeGreaterThan(light);
    expect(basePoints({ kind: 'hit', sev: 0.9, air: true }).points).toBe(hard * 2);
    expect(basePoints({ kind: 'hit', sev: 0.5, chain: 3 }).label).toBe('STRIKE!');
    expect(basePoints({ kind: 'hit', sev: 0.5, chain: 2 }).points).toBeGreaterThan(basePoints({ kind: 'hit', sev: 0.5, chain: 1 }).points);
    expect(basePoints({ kind: 'hit', sev: 0.5, crowd: 8 }).points).toBeGreaterThan(basePoints({ kind: 'hit', sev: 0.5, crowd: 1 }).points);
    expect(basePoints({ kind: 'jam', size: 6 }).points).toBe(300);
    for (const k of ['nearMiss', 'carStop', 'busHeld', 'redLight', 'carBump', 'weave'] as const) expect(basePoints({ kind: k }).points).toBeGreaterThan(0);
    // Garbage in: still finite.
    expect(Number.isFinite(basePoints({ kind: 'hit', sev: Number.NaN, crowd: -3, chain: Number.POSITIVE_INFINITY }).points)).toBe(true);
  });

  it('builds a combo inside the window, steps the multiplier up and caps it', () => {
    expect(multiplier(1)).toBe(1);
    expect(multiplier(4)).toBe(1);
    expect(multiplier(5)).toBe(1.5);
    expect(multiplier(9)).toBe(2);
    expect(multiplier(1000)).toBe(MAX_MULT);
    const run = started();
    let last = null;
    for (let k = 0; k < 10; k++) { last = run.add({ kind: 'carStop' }); run.update(0.5); }
    expect(last!.combo).toBe(10);
    expect(last!.mult).toBe(multiplier(10));
    expect(last!.points).toBe(Math.round(60 * multiplier(10)));
    expect(run.totals.bestCombo).toBe(10);
    // Close shaves score at the multiplier but don't extend the combo or keep it alive.
    const shave = run.add({ kind: 'nearMiss' })!;
    expect(shave.combo).toBe(10);
    expect(shave.points).toBe(Math.round(40 * multiplier(10)));
    run.update(COMBO_WINDOW + 0.05);
    expect(run.combo).toBe(0);
    expect(run.add({ kind: 'nearMiss' })!.points).toBe(40);
  });

  it('drops the combo when the window runs out', () => {
    const run = started();
    run.add({ kind: 'hit', sev: 0.5 });
    run.add({ kind: 'hit', sev: 0.5 });
    expect(run.combo).toBe(2);
    const ev = run.update(COMBO_WINDOW + 0.05);
    expect(ev).toContainEqual({ type: 'comboEnd', combo: 2 });
    expect(run.combo).toBe(0);
    expect(run.add({ kind: 'hit', sev: 0.5 })!.combo).toBe(1);
  });

  it('counts people, cars, buses, jams and red lights', () => {
    const run = started();
    run.add({ kind: 'hit', sev: 0.4 });
    run.add({ kind: 'hit', sev: 0.4, chain: 2 });
    run.add({ kind: 'carStop' });
    run.add({ kind: 'busHeld' });
    run.add({ kind: 'jam', size: 4 });
    run.add({ kind: 'redLight' });
    const t = run.totals;
    expect(t.people).toBe(2);
    expect(t.cars).toBe(2);
    expect(t.buses).toBe(1);
    expect(t.jams).toBe(1);
    expect(t.reds).toBe(1);
    expect(t.bestChain).toBe(3);
  });

  it('scores nothing before the countdown ends or after the run', () => {
    const run = createChaosRun(chaosStore(memStorage()), { seconds: 5 });
    expect(run.add({ kind: 'hit', sev: 1 })).toBeNull();
    run.start();
    expect(run.phase).toBe('countdown');
    expect(run.add({ kind: 'hit', sev: 1 })).toBeNull();
    const ev: ChaosRunEvent[] = [];
    for (let k = 0; k < 40; k++) ev.push(...run.update(0.1));
    expect(ev.filter((e) => e.type === 'count').map((e) => (e as { n: number }).n)).toEqual([2, 1]);
    expect(ev.some((e) => e.type === 'go')).toBe(true);
    expect(run.phase).toBe('running');
    for (let k = 0; k < 60; k++) ev.push(...run.update(0.1));
    expect(run.phase).toBe('done');
    expect(run.add({ kind: 'hit', sev: 1 })).toBeNull();
  });
});

describe('a run', () => {
  it('ends on time with the totals, ticks the last seconds and saves the best score', () => {
    const storage = memStorage();
    const run = started(20, storage);
    run.add({ kind: 'hit', sev: 0.9 });
    const ev: ChaosRunEvent[] = [];
    while (run.phase === 'running') ev.push(...run.update(1 / 30));
    const ticks = ev.filter((e) => e.type === 'tick').map((e) => (e as { left: number }).left);
    expect(ticks).toEqual([10, 9, 8, 7, 6, 5, 4, 3, 2, 1]);
    const end = ev.find((e) => e.type === 'end') as { type: 'end'; result: { score: number; newBest: boolean; previousBest: number } };
    expect(end.result.score).toBeGreaterThan(0);
    expect(end.result.newBest).toBe(true);
    expect(end.result.previousBest).toBe(0);
    // Saved: a fresh store reads it back.
    expect(chaosStore(storage).value.bestScore).toBe(end.result.score);
    expect(chaosStore(storage).value.runs).toBe(1);
    // A worse run keeps the best.
    run.start();
    run.update(COUNTDOWN + 0.01);
    while ((run.phase as string) === 'running') run.update(0.5);
    expect(run.result!.newBest).toBe(false);
    expect(chaosStore(storage).value.bestScore).toBe(end.result.score);
    expect(chaosStore(storage).value.runs).toBe(2);
  });

  it('keeps the best score in memory when storage throws or is missing', () => {
    for (const storage of [throwing, null]) {
      const run = started(3, storage);
      run.add({ kind: 'redLight' });
      while (run.phase === 'running') run.update(0.5);
      expect(run.result!.score).toBe(250);
      expect(run.record.bestScore).toBe(250);
    }
  });

  it('reads back hand-edited or broken saves as valid records', () => {
    expect(sanitizeChaos({ bestScore: -4, bestCombo: 'x', runs: 2.7 })).toEqual({ bestScore: 0, bestCombo: 0, mostPeople: 0, runs: 2 });
    expect(sanitizeChaos(null)).toEqual(CHAOS_SPEC.defaults());
    const s = memStorage();
    s.setItem(CHAOS_SPEC.key, '{not json');
    expect(createStore(CHAOS_SPEC, s).value).toEqual(CHAOS_SPEC.defaults());
  });

  it('pauses with the game and can be cancelled', () => {
    const run = started(10);
    run.update(5, true);
    expect(run.left).toBe(10);
    run.cancel();
    expect(run.phase).toBe('idle');
    expect(run.update(20)).toEqual([]);
  });
});

describe('helpers', () => {
  it('formats the clock and picks a busy hour', () => {
    expect(formatClock(90)).toBe('1:30');
    expect(formatClock(0.2)).toBe('0:01');
    expect(formatClock(-1)).toBe('0:00');
    expect(chaosHour(9)).toBeCloseTo(10 + 52 / 60);
    expect(chaosHour(16)).toBe(17.5);
    expect(chaosHour(16, 12)).toBeCloseTo(15 + 52 / 60);
    expect(chaosHour(16, 7)).toBe(17.5);
    expect(chaosHour(23)).toBeCloseTo(10 + 52 / 60);
    expect(chaosHour(Number.NaN)).toBeCloseTo(10 + 52 / 60);
  });
});
