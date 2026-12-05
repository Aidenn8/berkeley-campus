import { describe, expect, it } from 'vitest';
import { ResolutionController } from './adaptive';
import { dprRange } from './quality';

/** Feeds `seconds` of frames at a fixed interval; returns every change it asked for. */
function run(c: ResolutionController, frameMs: number, seconds: number, clock: { t: number }): number[] {
  const changes: number[] = [];
  const n = Math.round((seconds * 1000) / frameMs);
  for (let i = 0; i < n; i++) {
    clock.t += frameMs;
    const r = c.update(frameMs, clock.t);
    if (r !== null) changes.push(r);
  }
  return changes;
}

describe('adaptive resolution', () => {
  it('holds still at a steady 60 fps at the cap', () => {
    const c = new ResolutionController({ min: 1.2, max: 2, start: 2 });
    expect(run(c, 16.67, 20, { t: 0 })).toEqual([]);
    expect(c.value).toBe(2);
  });

  it('steps down quickly, sized to the miss, and never below the floor', () => {
    const c = new ResolutionController({ min: 1.2, max: 2, start: 2 });
    const clock = { t: 0 };
    const first = run(c, 33, 1.6, clock);
    expect(first.length).toBeGreaterThan(0);
    // 30 fps at 2.0 → about sqrt(0.92 * 16.7 / 33) * 2 ≈ 1.4, but at most a quarter per step.
    expect(first[0]).toBeCloseTo(1.5, 5);
    run(c, 33, 10, clock);
    expect(c.value).toBe(1.2);
    expect(c.strugglingAtMin).toBeGreaterThan(0);
  });

  it('only a clear miss at the floor counts toward a tier drop', () => {
    const c = new ResolutionController({ min: 1.2, max: 2, start: 1.2 });
    const clock = { t: 0 };
    run(c, 18.5, 5, clock); // ~54 fps: a near miss
    expect(c.strugglingAtMin).toBe(0);
    run(c, 20, 5, clock); // 50 fps: a hot laptop in the heaviest views keeps its tier
    expect(c.strugglingAtMin).toBe(0);
    run(c, 25, 5, clock); // 40 fps
    expect(c.strugglingAtMin).toBeGreaterThan(2);
    run(c, 16.7, 1, clock);
    expect(c.strugglingAtMin).toBe(0);
  });

  it('does not settle for 55–58 fps, but ordinary vsync jitter is not a miss', () => {
    const c = new ResolutionController({ min: 1.3, max: 2, start: 1.8 });
    const clock = { t: 0 };
    expect(run(c, 17.6, 2, clock).length).toBeGreaterThan(0); // ~57 fps
    const d = new ResolutionController({ min: 1.3, max: 2, start: 1.8 });
    const changes: number[] = [];
    for (let i = 0; i < 1200; i++) {
      const ms = i % 2 ? 16.1 : 17.2;
      clock.t += ms;
      const r = d.update(ms, clock.t);
      if (r !== null && r < 1.8) changes.push(r);
    }
    expect(changes).toEqual([]);
  });

  it('a 60 median with a dropped frame every second or so still steps down, and never steps up', () => {
    const c = new ResolutionController({ min: 1, max: 2, start: 1.6, upDelayMs: 2500 });
    const clock = { t: 0 };
    const changes: number[] = [];
    for (let i = 0; i < 1200; i++) {
      const ms = i % 12 === 0 ? 33.3 : 16.7; // ~8% dropped: p5 at 30 fps
      clock.t += ms;
      const r = c.update(ms, clock.t);
      if (r !== null) changes.push(r);
    }
    expect(changes.length).toBeGreaterThan(0);
    expect(changes.every((r) => r < 1.6)).toBe(true);
  });

  it('ignores hitches and the frames right after a change', () => {
    const c = new ResolutionController({ min: 1, max: 2, start: 2 });
    const clock = { t: 0 };
    for (let i = 0; i < 200; i++) {
      clock.t += 16.7;
      // one 400 ms stall (tab switch) among steady frames
      expect(c.update(i === 50 ? 400 : 16.7, clock.t)).toBeNull();
    }
  });

  it('a few dropped frames in five push it down', () => {
    const c = new ResolutionController({ min: 1, max: 2, start: 2 });
    const clock = { t: 0 };
    let changed: number | null = null;
    for (let i = 0; i < 200 && changed === null; i++) {
      const ms = i % 4 === 0 ? 33.3 : 16.7;
      clock.t += ms;
      changed = c.update(ms, clock.t);
    }
    expect(changed).not.toBeNull();
    expect(changed!).toBeLessThan(2);
  });

  it('steps up one small step after a steady stretch, and backs off after a failed try', () => {
    const c = new ResolutionController({ min: 1, max: 2, start: 1.5, upDelayMs: 2500 });
    const clock = { t: 0 };
    // Steady 60: one step up after ~2.5 s, not before.
    expect(run(c, 16.67, 2, clock)).toEqual([]);
    const up = run(c, 16.67, 2.5, clock);
    expect(up).toEqual([1.6]);
    // That step was too much: it comes back down at once…
    const down = run(c, 20, 1.5, clock);
    expect(down.length).toBe(1);
    expect(down[0]).toBeLessThan(1.6);
    // …and the next try up waits longer than the first one did (no flip-flopping).
    const t0 = clock.t;
    const low = c.value;
    let next: number[] = [];
    while (!next.some((r) => r > low) && clock.t - t0 < 30_000) next = run(c, 16.67, 0.5, clock);
    expect(clock.t - t0).toBeGreaterThan(4500);
  });

  it('a step up that misses at once goes straight back to where it was steady', () => {
    const c = new ResolutionController({ min: 1, max: 2, start: 1.5, upDelayMs: 2500 });
    const clock = { t: 0 };
    let up: number[] = [];
    while (!up.length && clock.t < 10_000) {
      clock.t += 16.67;
      const r = c.update(16.67, clock.t);
      if (r !== null) up = [r];
    }
    expect(up).toEqual([1.6]);
    // The new ratio is too much from its first frames: within ~0.5 s it is back at 1.5, not lower.
    const back = run(c, 22, 0.6, clock);
    expect(back).toEqual([1.5]);
  });

  it('steps up sooner with plenty of headroom (high-refresh screens)', () => {
    const c = new ResolutionController({ min: 1, max: 2, start: 1.2, upDelayMs: 2500 });
    const clock = { t: 0 };
    const ups = run(c, 8.33, 3, clock);
    expect(ups.length).toBeGreaterThan(0);
    expect(ups[0]).toBeCloseTo(1.3, 5);
  });

  it('never leaves its range and snaps to the grid', () => {
    const c = new ResolutionController({ min: 0.8, max: 1, start: 3 });
    expect(c.value).toBe(1);
    const clock = { t: 0 };
    run(c, 50, 20, clock);
    expect(c.value).toBe(0.8);
    const d = new ResolutionController({ min: 1.23, max: 1.77, start: 1.5, quantum: 0.05 });
    expect(d.value).toBe(1.5);
  });
});

describe('pixel-ratio ranges', () => {
  it('high on a retina laptop starts at 1.5 and may use 1.15–2', () => {
    expect(dprRange('high', 2)).toEqual({ min: 1.15, max: 2, start: 1.5 });
  });
  it('desktop tiers never go below 1; a 1× screen has nothing to adapt', () => {
    expect(dprRange('high', 1)).toEqual({ min: 1, max: 1, start: 1 });
    expect(dprRange('medium', 2)).toEqual({ min: 1.15, max: 1.5, start: 1.5 });
  });
  it('low (no post pass to scale with) stays at its cap', () => {
    expect(dprRange('low', 3)).toEqual({ min: 1, max: 1, start: 1 });
  });
});
