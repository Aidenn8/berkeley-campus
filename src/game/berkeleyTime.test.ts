import { describe, expect, it } from 'vitest';
import type { Place, XZ } from '../data/types';
import { createStore } from './save';
import {
  CLASS_SPEC, MIN_DISTANCE, RUN_SECONDS, SECONDS_PER_GAME_MINUTE, TICK_FROM, classClock, classStore,
  createBerkeleyTime, formatGameTime, gameMinutes, pickDestination, spareText, type RunEvent,
} from './berkeleyTime';

function place(id: string, center: XZ, opts: { radius?: number; polygon?: XZ[]; bt?: boolean } = {}): Place {
  return {
    id, name: id, caption: `${id} fact`, kind: 'building', center, radius: opts.radius ?? 20,
    polygon: opts.polygon, berkeleyTime: opts.bt ?? true, source: 'test',
  };
}

/** In-memory Storage with optional failure modes (same shape as the one in save.test.ts). */
function memoryStorage(opts: { failGet?: boolean; failSet?: boolean } = {}): Storage & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return {
    map,
    get length() { return map.size; },
    clear() { map.clear(); },
    key(i: number) { return [...map.keys()][i] ?? null; },
    getItem(k: string) {
      if (opts.failGet) throw new DOMException('blocked', 'SecurityError');
      return map.has(k) ? map.get(k)! : null;
    },
    setItem(k: string, v: string) {
      if (opts.failSet) throw new DOMException('full', 'QuotaExceededError');
      map.set(k, String(v));
    },
    removeItem(k: string) { map.delete(k); },
  };
}

/** Small deterministic generator so draws are repeatable. */
function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const origin = { x: 0, z: 0 };

// Places around the origin: some too close, one not a class building, a few valid ones.
const near = place('near', [120, 0]);
const notClass = place('library', [0, 400], { bt: false });
const east = place('east', [300, 0]);
const north = place('north', [0, -450]);
const west = place('west', [-600, 0]);
const far = place('far', [1400, 0]);
const all = [near, notClass, east, north, west, far];

/** Steps the run in 0.1 s frames (the engine's largest dt) and collects every event. */
function advance(run: ReturnType<typeof createBerkeleyTime>, seconds: number, at: { x: number; z: number }, paused = false): RunEvent[] {
  const out: RunEvent[] = [];
  const steps = Math.round(seconds / 0.1);
  for (let i = 0; i < steps; i++) out.push(...run.update(0.1, at, paused));
  return out;
}

describe('class clock', () => {
  it('10 game-minutes are 150 real seconds', () => {
    expect(RUN_SECONDS).toBe(150);
    expect(SECONDS_PER_GAME_MINUTE).toBe(15);
    expect(gameMinutes(150)).toBe(10);
    expect(gameMinutes(15)).toBe(1);
  });

  it('counts game time from the hour to ten past', () => {
    expect(classClock(10, 0)).toBe('10:00');
    expect(classClock(10, 14.9)).toBe('10:00');
    expect(classClock(10, 15)).toBe('10:01');
    expect(classClock(10, 45)).toBe('10:03');
    expect(classClock(10, RUN_SECONDS)).toBe('10:10');
    // 12-hour clock face, past the hour when late.
    expect(classClock(13, 0)).toBe('1:00');
    expect(classClock(0, 0)).toBe('12:00');
    expect(classClock(23, 60 * 15)).toBe('12:00');
  });

  it('says how early or late you were in minutes that match the clock', () => {
    // In your seat at 10:06 (92.9 s): four minutes before 10:10.
    expect(classClock(10, 92.9)).toBe('10:06');
    expect(spareText({ onTime: true, elapsed: 92.9 })).toBe('with 4 minutes to spare');
    expect(spareText({ onTime: true, elapsed: 136 })).toBe('with a minute to spare');
    expect(spareText({ onTime: true, elapsed: 150 })).toBe('with seconds to spare');
    // Slipped in at 10:12 (191.4 s): two minutes late, not three.
    expect(classClock(10, 191.4)).toBe('10:12');
    expect(spareText({ onTime: false, elapsed: 191.4 })).toBe('2 minutes late');
    expect(spareText({ onTime: false, elapsed: 165 })).toBe('a minute late');
    expect(spareText({ onTime: false, elapsed: 152 })).toBe('just after the bell');
  });

  it('formats a duration in class-clock minutes and seconds', () => {
    expect(formatGameTime(150)).toBe('10:00');
    expect(formatGameTime(78)).toBe('5:12');
    expect(formatGameTime(0)).toBe('0:00');
  });
});

describe('pickDestination', () => {
  it('draws only class buildings at least 250 m away', () => {
    const rand = seeded(7);
    const seen = new Set<string>();
    for (let i = 0; i < 400; i++) {
      const p = pickDestination(all, origin, { rand });
      expect(p).not.toBeNull();
      expect(p!.berkeleyTime).toBe(true);
      expect(Math.hypot(p!.center[0], p!.center[1])).toBeGreaterThanOrEqual(MIN_DISTANCE);
      seen.add(p!.id);
    }
    expect(seen.has('near')).toBe(false);
    expect(seen.has('library')).toBe(false);
    // Every walkable class building comes up; the far one only when nothing nearer is left.
    expect([...seen].sort()).toEqual(['east', 'north', 'west']);
  });

  it('never picks the place you are standing in, even a big one whose centre is far away', () => {
    // A long lawn-like class area: its centre is 400 m away but the player stands at its western tip.
    const long = place('long', [400, 0], { polygon: [[-10, -10], [810, -10], [810, 10], [-10, 10]] });
    const rand = seeded(3);
    for (let i = 0; i < 200; i++) expect(pickDestination([long, east], origin, { rand })?.id).toBe('east');
    expect(pickDestination([long], origin, { rand })).toBeNull();
  });

  it('falls back to farther buildings, avoids repeating the last one when it can, and returns null when nothing fits', () => {
    expect(pickDestination([near, far], origin)?.id).toBe('far');
    const rand = seeded(11);
    for (let i = 0; i < 100; i++) expect(pickDestination([east, north], origin, { rand, avoid: 'east' })?.id).toBe('north');
    expect(pickDestination([east], origin, { avoid: 'east' })?.id).toBe('east');
    expect(pickDestination([near, notClass], origin)).toBeNull();
    expect(pickDestination([], origin)).toBeNull();
  });
});

describe('a run', () => {
  const square = (cx: number, cz: number, r: number): XZ[] => [[cx - r, cz - r], [cx + r, cz - r], [cx + r, cz + r], [cx - r, cz + r]];
  const hall = place('hall', [400, 0], { polygon: square(400, 0, 20) });
  const inside = { x: 400, z: 0 };
  const outside = { x: 0, z: 0 };

  it('starts at the hour, rings the bell after 150 s and ticks through the last 30 s', () => {
    const run = createBerkeleyTime([hall], classStore(memoryStorage()));
    expect(run.phase).toBe('idle');
    expect(run.start(outside, 9.8)?.id).toBe('hall');
    expect(run.phase).toBe('running');
    expect(run.clock()).toBe('10:00');
    expect(run.classTime()).toBe('10:10');
    const early = advance(run, 119, outside);
    expect(early).toEqual([]);
    expect(run.clock()).toBe('10:07');
    const late = advance(run, 31.5, outside);
    const ticks = late.filter((e) => e.type === 'tick');
    expect(ticks).toHaveLength(TICK_FROM);
    expect(late.filter((e) => e.type === 'bell')).toHaveLength(1);
    // The bell comes after the last tick.
    expect(late[late.length - 1].type).toBe('bell');
    expect(run.phase).toBe('late');
    expect(run.remaining).toBeLessThan(0);
    expect(run.clock()).toBe('10:10');
  });

  it('arriving inside the area before the bell wins', () => {
    const store = classStore(memoryStorage());
    const run = createBerkeleyTime([hall], store);
    run.start(outside, 10);
    advance(run, 100, outside);
    const ev = run.update(0.1, inside);
    const arrive = ev.find((e) => e.type === 'arrive');
    expect(arrive?.type).toBe('arrive');
    if (arrive?.type !== 'arrive') return;
    expect(arrive.result.onTime).toBe(true);
    expect(arrive.result.elapsed).toBeCloseTo(100.1, 5);
    expect(arrive.result.spare).toBeCloseTo(49.9, 5);
    expect(arrive.result.late).toBe(0);
    expect(arrive.result.streak).toBe(1);
    expect(run.phase).toBe('done');
    // Once arrived, nothing more happens.
    expect(advance(run, 60, inside)).toEqual([]);
    expect(store.value.onTime).toBe(1);
  });

  it('arriving after the bell is late, and you can still finish', () => {
    const run = createBerkeleyTime([hall], classStore(memoryStorage()));
    run.start(outside, 10);
    advance(run, 160, outside);
    expect(run.phase).toBe('late');
    const ev = run.update(0.1, inside);
    const arrive = ev.find((e) => e.type === 'arrive');
    if (arrive?.type !== 'arrive') throw new Error('expected an arrival');
    expect(arrive.result.onTime).toBe(false);
    expect(arrive.result.late).toBeCloseTo(10.1, 5);
    expect(arrive.result.spare).toBe(0);
    expect(arrive.result.streak).toBe(0);
    expect(arrive.result.arrivedAt).toBe('10:10');
  });

  it('counts the edge of the area as arrived (buildings fill most of it)', () => {
    const run = createBerkeleyTime([hall], classStore(memoryStorage()));
    run.start(outside, 10);
    expect(run.update(0.1, { x: 379, z: 0 }).some((e) => e.type === 'arrive')).toBe(true);
    const circle = place('circle', [400, 0], { radius: 30 });
    const run2 = createBerkeleyTime([circle], classStore(memoryStorage()));
    run2.start(outside, 10);
    expect(run2.update(0.1, { x: 360, z: 0 }).length).toBe(0);
    expect(run2.update(0.1, { x: 371, z: 0 }).some((e) => e.type === 'arrive')).toBe(true);
  });

  it('pausing the engine pauses the clock', () => {
    const run = createBerkeleyTime([hall], classStore(memoryStorage()));
    run.start(outside, 10);
    advance(run, 30, outside);
    const before = run.elapsed;
    expect(advance(run, 500, outside, true)).toEqual([]);
    expect(run.elapsed).toBe(before);
    expect(run.phase).toBe('running');
    // Standing in the hall while paused doesn't count either.
    expect(run.update(0.1, inside, true)).toEqual([]);
    expect(run.phase).toBe('running');
    advance(run, 10, outside);
    expect(run.elapsed).toBeCloseTo(before + 10, 5);
  });

  it('can be cancelled, which ends the streak', () => {
    const store = classStore(memoryStorage());
    const run = createBerkeleyTime([hall], store);
    run.start(outside, 10);
    advance(run, 20, outside);
    run.update(0.1, inside);
    expect(store.value.streak).toBe(1);
    expect(run.start(outside, 10)?.id).toBe('hall');
    expect(run.cancel()).toBe(true);
    expect(run.phase).toBe('idle');
    expect(run.place).toBeNull();
    expect(run.update(0.1, inside)).toEqual([]);
    expect(store.value.streak).toBe(0);
    expect(run.cancel()).toBe(false);
  });

  it('builds a streak of on-time classes and keeps the best one', () => {
    const store = classStore(memoryStorage());
    const run = createBerkeleyTime([hall], store);
    for (let i = 0; i < 3; i++) {
      run.start(outside, 10);
      advance(run, 20, outside);
      run.update(0.1, inside);
    }
    expect(store.value.streak).toBe(3);
    run.start(outside, 10);
    advance(run, 155, outside);
    run.update(0.1, inside);
    expect(store.value.streak).toBe(0);
    expect(store.value.bestStreak).toBe(3);
    expect(store.value.attended).toBe(4);
    expect(store.value.onTime).toBe(3);
  });

  it('returns null and stays idle when there is nowhere to go', () => {
    const run = createBerkeleyTime([near], classStore(memoryStorage()));
    expect(run.start(origin, 10)).toBeNull();
    expect(run.phase).toBe('idle');
  });
});

describe('best times', () => {
  const hall = place('hall', [400, 0], { radius: 20 });
  const other = place('other', [-400, 0], { radius: 20 });
  const finish = (run: ReturnType<typeof createBerkeleyTime>, seconds: number, at: { x: number; z: number }) => {
    run.start({ x: 0, z: 0 }, 10);
    advance(run, seconds, { x: 0, z: 0 });
    const ev = run.update(0.1, at).find((e) => e.type === 'arrive');
    if (ev?.type !== 'arrive') throw new Error('expected an arrival');
    return ev.result;
  };

  it('saves the best time per destination and reloads it', () => {
    const storage = memoryStorage();
    const run = createBerkeleyTime([hall], classStore(storage));
    const a = finish(run, 90, { x: 400, z: 0 });
    expect(a.previousBest).toBeNull();
    expect(a.newBest).toBe(true);
    const b = finish(run, 120, { x: 400, z: 0 });
    expect(b.previousBest).toBeCloseTo(90.1, 5);
    expect(b.newBest).toBe(false);
    const c = finish(run, 60, { x: 400, z: 0 });
    expect(c.newBest).toBe(true);
    // A fresh session reads the saved record.
    const again = classStore(storage).value;
    expect(again.best.hall).toBeCloseTo(60.1, 5);
    expect(again.best.other).toBeUndefined();
    // Per destination: another hall has its own best.
    const run2 = createBerkeleyTime([other], classStore(storage));
    const d = finish(run2, 100, { x: -400, z: 0 });
    expect(d.previousBest).toBeNull();
    expect(classStore(storage).value.best.hall).toBeCloseTo(60.1, 5);
    expect(classStore(storage).value.best.other).toBeCloseTo(100.1, 5);
  });

  it('keeps working when storage throws or is missing', () => {
    for (const st of [null, memoryStorage({ failGet: true }), memoryStorage({ failSet: true }), memoryStorage({ failGet: true, failSet: true })]) {
      let run!: ReturnType<typeof createBerkeleyTime>;
      expect(() => { run = createBerkeleyTime([hall], classStore(st)); }).not.toThrow();
      const r = finish(run, 50, { x: 400, z: 0 });
      expect(r.onTime).toBe(true);
      expect(run.record.best.hall).toBeCloseTo(50.1, 5);
      const r2 = finish(run, 70, { x: 400, z: 0 });
      expect(r2.previousBest).toBeCloseTo(50.1, 5);
    }
  });

  it('sanitises a hand-edited or broken record', () => {
    const storage = memoryStorage();
    storage.map.set(CLASS_SPEC.key, JSON.stringify({ v: 1, data: { best: { hall: 42, bad: -3, worse: 'x', nan: null }, streak: 'lots', bestStreak: 2 } }));
    const rec = createStore(CLASS_SPEC, storage).value;
    expect(rec.best).toEqual({ hall: 42 });
    expect(rec.streak).toBe(0);
    expect(rec.bestStreak).toBe(2);
    storage.map.set(CLASS_SPEC.key, '{oops');
    expect(createStore(CLASS_SPEC, storage).value).toEqual(CLASS_SPEC.defaults());
  });
});
