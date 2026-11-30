/**
 * Adaptive resolution: picks the render pixel ratio inside a range so the frame time holds a target.
 *
 * Pure (no WebGL, no clocks of its own) so it can be unit-tested: feed it frame intervals, it answers with
 * a new pixel ratio when one is due. Rules that keep it calm on screen:
 *  - it only acts on a full window of frames, and throws the window away after every change;
 *  - going down is quick and sized to the miss (pixels cost roughly with the square of the ratio);
 *  - going up is one small step after a long steady stretch; a step up that has to be taken back soon
 *    doubles the wait before the next try, so it never flips back and forth;
 *  - ratios are quantised, so tiny changes never resize the targets.
 */

export interface AdaptiveOptions {
  /** Lowest and highest pixel ratio it may pick. */
  min: number;
  max: number;
  /** Where to start (clamped into the range). */
  start: number;
  /** Frame time to hold, ms (default 60 fps). */
  targetMs?: number;
  /** Frames per decision window (default 45). */
  window?: number;
  /** Steady time before a step up, ms (default 6000). */
  upDelayMs?: number;
  /** Size of one step up, in pixel ratio (default 0.1). */
  upStep?: number;
  /** Pixel ratios snap to this grid (default 0.05). */
  quantum?: number;
}

/** Longest wait between steps up after repeated failed tries. */
const MAX_UP_DELAY = 60_000;

export class ResolutionController {
  readonly min: number;
  readonly max: number;
  readonly targetMs: number;
  private readonly win: number;
  private readonly baseUpDelay: number;
  private readonly upStep: number;
  private readonly quantum: number;
  private ratio: number;
  private samples: number[] = [];
  private skip = 0;
  /** Since when the frame time has been comfortably on target (ms clock of the caller), or -1. */
  private steadySince = -1;
  private upDelay: number;
  /** When the last step up happened (-1: none pending a verdict). */
  private lastUpAt = -1;
  /** Consecutive windows that are slow while already at the minimum. */
  private slowAtMin = 0;

  constructor(o: AdaptiveOptions) {
    this.quantum = o.quantum ?? 0.05;
    this.min = Math.min(o.min, o.max);
    this.max = Math.max(o.min, o.max);
    this.targetMs = o.targetMs ?? 1000 / 60;
    this.win = Math.max(8, Math.round(o.window ?? 45));
    this.baseUpDelay = o.upDelayMs ?? 6000;
    this.upDelay = this.baseUpDelay;
    this.upStep = o.upStep ?? 0.1;
    this.ratio = this.clamp(o.start);
  }

  /** The pixel ratio to render at now. */
  get value(): number { return this.ratio; }

  /** Windows in a row that clearly missed the target while already at the minimum ratio (a tier drop may help). */
  get strugglingAtMin(): number { return this.slowAtMin; }

  /** Forget the history (after a quality change, a resize or a pause). Frames right after are skipped too. */
  reset(skipFrames = 10): void {
    this.samples.length = 0;
    this.skip = skipFrames;
    this.steadySince = -1;
    this.slowAtMin = 0;
  }

  /**
   * One frame interval (ms) at time nowMs. Returns the new pixel ratio when it should change, else null.
   */
  update(frameMs: number, nowMs: number): number | null {
    // Hitches (tab switches, shader compiles, GC) say nothing about the steady cost of a pixel.
    if (!(frameMs > 0) || frameMs > 250) return null;
    if (this.skip > 0) { this.skip--; return null; }
    this.samples.push(frameMs);
    if (this.samples.length < this.win) return null;

    const sorted = this.samples.slice().sort((a, b) => a - b);
    this.samples.length = 0;
    const med = sorted[Math.floor(sorted.length * 0.5)];
    const p80 = sorted[Math.floor(sorted.length * 0.8)];
    const t = this.targetMs;

    // Too slow: the median misses (under ~58 fps at 60), or one frame in five is late by a fifth or more.
    const slow = med > t * 1.04 || p80 > t * 1.2;
    if (slow) {
      this.steadySince = -1;
      if (this.ratio <= this.min + 1e-6) {
        // Only a clear miss (under ~52 fps at 60) counts toward a tier drop; a near miss resets the count.
        this.slowAtMin = med > t * 1.15 ? this.slowAtMin + 1 : 0;
        return null;
      }
      // A step up that didn't hold: wait longer before the next try.
      if (this.lastUpAt >= 0 && nowMs - this.lastUpAt < this.upDelay + 4000) {
        this.upDelay = Math.min(MAX_UP_DELAY, this.upDelay * 2);
      }
      this.lastUpAt = -1;
      // Pixel cost ~ ratio²; aim a little under the target. At least one quantum, at most a quarter down.
      const cost = Math.max(med, p80 / 1.2);
      const want = this.ratio * Math.sqrt((t * 0.92) / cost);
      const next = this.clamp(Math.min(this.ratio - this.quantum, Math.max(this.ratio * 0.75, want)));
      return this.change(next);
    }
    this.slowAtMin = 0;

    // A step up that held for a while: back to the normal wait.
    if (this.lastUpAt >= 0 && nowMs - this.lastUpAt > this.upDelay + 4000) {
      this.lastUpAt = -1;
      this.upDelay = Math.max(this.baseUpDelay, this.upDelay / 2);
    }

    const steady = med <= t * 1.02 && p80 <= t * 1.08;
    if (!steady || this.ratio >= this.max - 1e-6) { this.steadySince = steady ? this.steadySince : -1; return null; }
    if (this.steadySince < 0) { this.steadySince = nowMs; return null; }
    // Plenty of headroom (high-refresh displays show it directly): step up sooner.
    const headroom = med < t * 0.75;
    if (nowMs - this.steadySince < (headroom ? this.upDelay * 0.4 : this.upDelay)) return null;
    this.steadySince = -1;
    this.lastUpAt = nowMs;
    return this.change(this.clamp(this.ratio + this.upStep));
  }

  private change(next: number): number | null {
    if (Math.abs(next - this.ratio) < 1e-6) return null;
    this.ratio = next;
    this.reset();
    return next;
  }

  private clamp(r: number): number {
    const q = Math.round(r / this.quantum) * this.quantum;
    return Math.min(this.max, Math.max(this.min, +q.toFixed(4)));
  }
}
