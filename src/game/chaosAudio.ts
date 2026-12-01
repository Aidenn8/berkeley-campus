/**
 * Scooter Chaos sounds, synthesised with Web Audio (no files): a cartoon "bonk" for a bump (lower and fuller
 * for harder hits), a slide-whistle "boing" for big air, a car horn, a rising chime as the combo grows,
 * countdown beeps and a little fanfare at the end. Everything is short and quiet next to the bells; it plays
 * only when the game's sound is on, at the master volume.
 *
 * Each voice is a plain function on a BaseAudioContext so it can be rendered offline for checks.
 */

function env(g: GainNode, when: number, level: number, attack: number, decay: number): void {
  g.gain.setValueAtTime(0, when);
  g.gain.linearRampToValueAtTime(level, when + attack);
  g.gain.setTargetAtTime(0, when + attack, decay);
}

function stopLater(src: AudioScheduledSourceNode, at: number, ...nodes: AudioNode[]): void {
  src.stop(at);
  src.onended = () => { for (const n of nodes) { try { n.disconnect(); } catch { /* gone */ } } };
}

/** A cartoon bonk: a pitch-dropping sine thump plus a woody click. sev 0..1. */
export function bonk(ctx: BaseAudioContext, out: AudioNode, when: number, sev: number, level = 1): void {
  const s = Math.min(1, Math.max(0, sev));
  const o = ctx.createOscillator();
  o.type = 'sine';
  const f0 = 520 - 260 * s;
  o.frequency.setValueAtTime(f0, when);
  o.frequency.exponentialRampToValueAtTime(f0 * 0.42, when + 0.16);
  const g = ctx.createGain();
  env(g, when, 0.55 * level, 0.004, 0.05 + 0.04 * s);
  o.connect(g); g.connect(out);
  o.start(when);
  stopLater(o, when + 0.5, o, g);
  const c = ctx.createOscillator();
  c.type = 'triangle';
  c.frequency.setValueAtTime(1500 - 400 * s, when);
  const cg = ctx.createGain();
  env(cg, when, 0.22 * level, 0.001, 0.012);
  c.connect(cg); cg.connect(out);
  c.start(when);
  stopLater(c, when + 0.15, c, cg);
}

/** Slide whistle up and down (airborne hit, big jump). */
export function boing(ctx: BaseAudioContext, out: AudioNode, when: number, level = 1): void {
  const o = ctx.createOscillator();
  o.type = 'sine';
  o.frequency.setValueAtTime(380, when);
  o.frequency.exponentialRampToValueAtTime(1100, when + 0.18);
  o.frequency.exponentialRampToValueAtTime(520, when + 0.36);
  const vib = ctx.createOscillator();
  vib.frequency.value = 18;
  const vg = ctx.createGain();
  vg.gain.value = 25;
  vib.connect(vg); vg.connect(o.frequency);
  const g = ctx.createGain();
  env(g, when, 0.22 * level, 0.02, 0.14);
  o.connect(g); g.connect(out);
  o.start(when); vib.start(when);
  stopLater(o, when + 0.7, o, g);
  stopLater(vib, when + 0.7, vib, vg);
}

/** A car horn: two detuned square-ish tones through a low-pass (lower for a bus). */
export function honk(ctx: BaseAudioContext, out: AudioNode, when: number, bus = false, level = 1): void {
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = bus ? 900 : 1500;
  const g = ctx.createGain();
  const len = bus ? 0.5 : 0.28;
  g.gain.setValueAtTime(0, when);
  g.gain.linearRampToValueAtTime(0.16 * level, when + 0.015);
  g.gain.setValueAtTime(0.16 * level, when + len);
  g.gain.linearRampToValueAtTime(0, when + len + 0.04);
  lp.connect(g); g.connect(out);
  const base = bus ? 220 : 392;
  for (const f of [base, base * 1.26]) {
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.value = f;
    o.connect(lp);
    o.start(when);
    stopLater(o, when + len + 0.06, o);
  }
  setTimeoutSafe(ctx, when + len + 0.1, () => { try { lp.disconnect(); g.disconnect(); } catch { /* gone */ } });
}

function setTimeoutSafe(ctx: BaseAudioContext, at: number, fn: () => void): void {
  if (typeof setTimeout === 'undefined') return;
  const ms = Math.max(0, (at - ctx.currentTime) * 1000 + 50);
  setTimeout(fn, ms);
}

/** A bright two-note chime that climbs with the combo multiplier. */
export function comboChime(ctx: BaseAudioContext, out: AudioNode, when: number, mult: number, level = 1): void {
  const step = Math.min(8, Math.max(0, Math.round((mult - 1) * 2)));
  const f = 660 * Math.pow(2, step / 12 * 2);
  [0, 0.07].forEach((dt, k) => {
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.value = f * (k ? 1.5 : 1);
    const g = ctx.createGain();
    env(g, when + dt, 0.12 * level, 0.004, 0.08);
    o.connect(g); g.connect(out);
    o.start(when + dt);
    stopLater(o, when + dt + 0.5, o, g);
  });
}

/** Countdown beep (high on "go"). */
export function beep(ctx: BaseAudioContext, out: AudioNode, when: number, go = false, level = 1): void {
  const o = ctx.createOscillator();
  o.type = 'square';
  o.frequency.value = go ? 1046 : 523;
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 2400;
  const g = ctx.createGain();
  env(g, when, 0.1 * level, 0.005, go ? 0.18 : 0.07);
  o.connect(lp); lp.connect(g); g.connect(out);
  o.start(when);
  stopLater(o, when + (go ? 0.9 : 0.4), o, lp, g);
}

/** End of the run: a short rising arpeggio. */
export function fanfare(ctx: BaseAudioContext, out: AudioNode, when: number, level = 1): void {
  [523, 659, 784, 1046].forEach((f, k) => {
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.value = f;
    const g = ctx.createGain();
    env(g, when + k * 0.1, 0.13 * level, 0.006, k === 3 ? 0.35 : 0.09);
    o.connect(g); g.connect(out);
    o.start(when + k * 0.1);
    stopLater(o, when + k * 0.1 + 1.5, o, g);
  });
}

export type ChaosSfx = 'bonk' | 'boing' | 'honk' | 'honkBus' | 'chime' | 'beep' | 'go' | 'fanfare';

export interface ChaosSound {
  play(kind: ChaosSfx, opts?: { sev?: number; mult?: number }): void;
  dispose(): void;
}

/**
 * Plays the voices on the game's audio context (once the player has interacted and while sound is on), at the
 * game's volume, through a gentle limiter.
 */
export function createChaosSound(source: { readonly context: AudioContext | null; readonly volume: number; readonly unlocked: boolean },
  soundOn: () => boolean): ChaosSound {
  let ctx: AudioContext | null = null;
  let bus: GainNode | null = null;
  let last = new Map<ChaosSfx, number>();
  const ensure = (): AudioNode | null => {
    const c = source.context;
    if (!c || !source.unlocked || !soundOn() || c.state !== 'running') return null;
    if (c !== ctx) {
      ctx = c;
      bus = c.createGain();
      const comp = typeof c.createDynamicsCompressor === 'function' ? c.createDynamicsCompressor() : null;
      if (comp) { comp.threshold.value = -14; comp.ratio.value = 6; bus.connect(comp); comp.connect(c.destination); } else bus.connect(c.destination);
      last = new Map();
    }
    bus!.gain.value = 0.7 * Math.max(0, Math.min(1, source.volume));
    return bus;
  };
  return {
    play(kind, o = {}) {
      const out = ensure();
      if (!out || !ctx) return;
      const now = ctx.currentTime;
      // No machine-gun stacking of the same voice.
      const gap = kind === 'bonk' ? 0.05 : kind === 'chime' ? 0.08 : 0.15;
      if ((last.get(kind) ?? -1) > now - gap) return;
      last.set(kind, now);
      const t = now + 0.01;
      switch (kind) {
        case 'bonk': bonk(ctx, out, t, o.sev ?? 0.5); break;
        case 'boing': boing(ctx, out, t); break;
        case 'honk': honk(ctx, out, t, false, 0.8); break;
        case 'honkBus': honk(ctx, out, t, true, 0.8); break;
        case 'chime': comboChime(ctx, out, t, o.mult ?? 1); break;
        case 'beep': beep(ctx, out, t, false); break;
        case 'go': beep(ctx, out, t, true); break;
        case 'fanfare': fanfare(ctx, out, t); break;
      }
    },
    dispose() { try { bus?.disconnect(); } catch { /* gone */ } bus = null; ctx = null; },
  };
}
