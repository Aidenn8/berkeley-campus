/**
 * Sound, all synthesized with Web Audio (no audio files): the Campanile striking the hour, quiet ambience
 * (soft wind and the odd bird by day, crickets at night) and the Berkeley Time clock tick and bells.
 *
 * Rules:
 * - No AudioContext exists, and nothing plays, until the player has interacted with the page (pointer, key
 *   or touch), as browsers require, and only while the sound setting is on. Turning sound off fades out and
 *   suspends the context; a hidden tab suspends it too.
 * - The hour strikes follow live Berkeley time (engine.env.hours): one strike per hour on a 12-hour clock,
 *   only when the clock passes the hour naturally (never on a jump, never twice for the same hour, never in
 *   fixed-time mode). The bells are louder, fuller and drier the closer the listener is to the tower.
 * - Ambience is very low and crossfades with engine.env.night. This is ambience, not a soundtrack.
 *
 * Synthesis helpers take any BaseAudioContext, so they also render into an OfflineAudioContext for checks.
 */
import type { Engine } from '../engine/types';
import type { World } from '../data/types';
import { createStore, safeStorage, type Store, type StoreSpec } from './save';

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smoothstep = (a: number, b: number, x: number) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };

// Saved master volume -----------------------------------------------------------------------------

export interface AudioPrefs {
  /** Master volume, 0–1. */
  volume: number;
}

export const DEFAULT_VOLUME = 0.8;

export const AUDIO_SPEC: StoreSpec<AudioPrefs> = {
  key: 'berkeley.audio',
  version: 1,
  defaults: () => ({ volume: DEFAULT_VOLUME }),
  sanitize: (raw) => {
    const v = raw && typeof raw === 'object' ? (raw as { volume?: unknown }).volume : undefined;
    return { volume: typeof v === 'number' && Number.isFinite(v) ? clamp01(v) : DEFAULT_VOLUME };
  },
};

export function audioStore(storage: Storage | null = safeStorage()): Store<AudioPrefs> {
  return createStore(AUDIO_SPEC, storage);
}

// The hour --------------------------------------------------------------------------------------------

/** Strikes for the hour on a 12-hour clock (midnight and noon: 12). */
export function strikeCount(hours: number): number {
  const h = ((Math.floor(hours) % 12) + 12) % 12;
  return h === 0 ? 12 : h;
}

/** Seconds between strikes, about a big tower bell's pace. */
export const STRIKE_GAP = 2.6;
/** A forward step of live time longer than this (hours) is a jump, not the clock passing the hour. */
export const MAX_STEP_HOURS = 2 / 60;
/** The same hour is never struck again within this long (ms). */
export const RESTRIKE_MS = 30 * 60_000;

/** Decides when the Campanile strikes: once per natural change of hour in live Berkeley time. */
export class HourStriker {
  private prev: number | null = null;
  private prevLive = false;
  private lastHour = -1;
  private lastAt = -Infinity;

  /** Feed every frame. Returns how many strikes to ring now (0 = none). */
  update(hours: number, live: boolean, nowMs: number): number {
    const prev = this.prev, prevLive = this.prevLive;
    this.prev = Number.isFinite(hours) ? hours : null;
    this.prevLive = live;
    if (!live || !prevLive || prev === null || this.prev === null) return 0;
    const fwd = ((((hours - prev) % 24) + 24) % 24);
    if (fwd <= 0 || fwd > MAX_STEP_HOURS) return 0;
    const hour = ((Math.floor(hours) % 24) + 24) % 24;
    if (hour === ((Math.floor(prev) % 24) + 24) % 24) return 0;
    if (hour === this.lastHour && nowMs - this.lastAt < RESTRIKE_MS) return 0;
    this.lastHour = hour;
    this.lastAt = nowMs;
    return strikeCount(hours);
  }
}

/** Level of the hour bell by distance from the bells (m): 1 at the tower, about a quarter at 350 m, very faint past a kilometre. */
export function bellLevel(distance: number): number {
  const d = Math.max(0, distance - 25);
  return Math.max(0.025, 1 / (1 + Math.pow(d / 170, 1.45)));
}

/** Low-pass cutoff (Hz) for the hour bell by distance: the clapper's clang nearby, gone far away. */
export function bellCutoff(distance: number): number {
  return 900 + 6000 / (1 + Math.max(0, distance) / 80);
}

/** Frequency (Hz) above which distance takes the bell's upper partials away. */
export const BELL_SHELF_HZ = 280;

/**
 * High-shelf gain (dB) above BELL_SHELF_HZ by distance: the full bell within about 40 m, only the warm hum,
 * prime and tierce from a kilometre (-16 dB on everything above).
 */
export function bellShelf(distance: number): number {
  return -16 * smoothstep(40, 1000, distance);
}

export interface AmbienceLevels { wind: number; birds: number; crickets: number }

/** Ambience levels for night (0 day … 1 night); menus (`ducked`) dip everything. */
export function ambienceLevels(night: number, ducked: boolean): AmbienceLevels {
  const n = clamp01(night), day = 1 - n;
  const k = ducked ? 0.45 : 1;
  return {
    // Measured offline: about -48 dBFS RMS of wind by day, -57 at night; birds peak near -35, crickets -36.
    wind: (0.008 + 0.014 * day) * k,
    birds: 0.04 * smoothstep(0.3, 0.75, day) * k,
    crickets: 0.012 * smoothstep(0.35, 0.9, n) * k,
  };
}

// Synthesis -------------------------------------------------------------------------------------------

export interface BellVoice {
  /** Prime (strike note) frequency, Hz. */
  f0: number;
  /** Multiplies every partial's decay time. */
  decay: number;
  /** 0–1: weight of the upper partials and the clapper's knock. */
  bright: number;
}

export const BELLS = {
  /** The hour bell: large, low, long. */
  hour: { f0: 116.5, decay: 1, bright: 0.75 },
  /** Class starts (Berkeley Time). */
  class: { f0: 233, decay: 0.5, bright: 0.6 },
  /** Small bells: arriving on time. */
  small: { f0: 659.25, decay: 0.28, bright: 0.45 },
  /** Arriving late: one low, soft note. */
  low: { f0: 174.6, decay: 0.42, bright: 0.25 },
} as const satisfies Record<string, BellVoice>;

/**
 * Partials of a tuned bell, as [ratio to the prime, level, seconds to fade by about 60 dB]: hum, prime,
 * minor-third tierce, quint, nominal and the inharmonic upper partials, which fade fastest.
 */
const PARTIALS: readonly (readonly [number, number, number])[] = [
  [0.5, 0.34, 11],
  [1.0, 0.36, 7.5],
  [1.19, 0.28, 5.5],
  [1.5, 0.09, 3.2],
  [2.0, 0.3, 4.4],
  [2.51, 0.1, 2.4],
  [2.66, 0.12, 2.1],
  [3.01, 0.07, 1.6],
  [4.01, 0.05, 1.1],
  [5.33, 0.03, 0.7],
  // The short metallic clang of the strike, heard only close by.
  [6.68, 0.022, 0.5],
  [8.2, 0.016, 0.36],
  [10.6, 0.011, 0.26],
];
/** Partials that get a slightly detuned twin: the slow beating of a big bell. */
const TWINNED = new Set([0, 1, 2, 4]);

/** A buffer of soft (pink-ish) noise, for wind and the clapper. */
export function makeNoise(ctx: BaseAudioContext, seconds: number, rand: () => number = Math.random): AudioBuffer {
  const n = Math.max(1, Math.floor(ctx.sampleRate * seconds));
  const buf = ctx.createBuffer(1, n, ctx.sampleRate);
  const d = buf.getChannelData(0);
  let b0 = 0, b1 = 0, b2 = 0;
  for (let i = 0; i < n; i++) {
    const w = rand() * 2 - 1;
    b0 = 0.99765 * b0 + w * 0.099046;
    b1 = 0.963 * b1 + w * 0.2965164;
    b2 = 0.57 * b2 + w * 1.0526913;
    d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.2;
  }
  // Fade the loop seam.
  const f = Math.min(n >> 1, Math.floor(ctx.sampleRate * 0.05));
  for (let i = 0; i < f; i++) { const k = i / f; d[i] *= k; d[n - 1 - i] *= k; }
  return buf;
}

/** A short outdoor-ish reverb tail (decaying, darkening stereo noise). */
export function makeReverb(ctx: BaseAudioContext, seconds = 2.6, rand: () => number = Math.random): AudioBuffer {
  const n = Math.max(1, Math.floor(ctx.sampleRate * seconds));
  const buf = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c);
    let lp = 0;
    for (let i = 0; i < n; i++) {
      const t = i / ctx.sampleRate;
      const a = 0.55 + 0.4 * Math.min(1, t / seconds); // darker as it fades
      lp = lp * a + (rand() * 2 - 1) * (1 - a);
      d[i] = lp * Math.exp(-t * 2.6) * (t < 0.012 ? t / 0.012 : 1) * 2.2;
    }
  }
  return buf;
}

/** Ends a voice's nodes once it has played. */
function cleanup(src: AudioScheduledSourceNode, ...nodes: AudioNode[]) {
  src.onended = () => { try { src.disconnect(); for (const n of nodes) n.disconnect(); } catch { /* already gone */ } };
}

/**
 * One bell strike at `when` into `out`. `level` scales the whole strike; `noise` (optional) adds the
 * clapper's knock. Returns when the last partial has faded.
 */
export function ringBell(ctx: BaseAudioContext, out: AudioNode, when: number, voice: BellVoice, level = 1, noise?: AudioBuffer | null): number {
  const bus = ctx.createGain();
  bus.gain.value = level;
  bus.connect(out);
  let end = when;
  const scale = voice.f0 / BELLS.hour.f0;
  PARTIALS.forEach(([ratio, amp, fade], i) => {
    const f = voice.f0 * ratio;
    if (f > 11000) return;
    const a = amp * (i >= 5 ? voice.bright : 1);
    if (a < 0.002) return;
    const T = fade * voice.decay;
    const twins = TWINNED.has(i) ? 2 : 1;
    for (let k = 0; k < twins; k++) {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = f + (k ? (0.35 + 0.22 * i) * scale : 0);
      const g = ctx.createGain();
      const peak = a * (k ? 0.42 : 1);
      g.gain.setValueAtTime(0, when);
      g.gain.linearRampToValueAtTime(peak, when + 0.003 + 0.002 * (i === 0 ? 4 : 0));
      g.gain.setTargetAtTime(0, when + 0.012, T / 6.9);
      o.connect(g);
      g.connect(bus);
      o.start(when);
      o.stop(when + T + 0.3);
      cleanup(o, g);
      end = Math.max(end, when + T + 0.3);
    }
  });
  if (noise && voice.bright > 0) {
    // The clapper: a brief, soft knock of band-passed noise.
    const s = ctx.createBufferSource();
    s.buffer = noise;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = Math.min(6000, voice.f0 * 14);
    bp.Q.value = 1.4;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, when);
    g.gain.linearRampToValueAtTime(0.5 * voice.bright, when + 0.002);
    g.gain.setTargetAtTime(0, when + 0.004, 0.012);
    s.connect(bp);
    bp.connect(g);
    g.connect(bus);
    s.start(when, 0.37);
    s.stop(when + 0.12);
    cleanup(s, bp, g);
  }
  return end;
}

/** A soft wooden clock tick (`accent`: the slightly higher "tick" of tick-tock). */
export function clockTick(ctx: BaseAudioContext, out: AudioNode, when: number, accent: boolean, level = 1): void {
  const o = ctx.createOscillator();
  o.type = 'sine';
  const f = accent ? 1320 : 1080;
  o.frequency.setValueAtTime(f, when);
  o.frequency.exponentialRampToValueAtTime(f * 0.72, when + 0.04);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, when);
  g.gain.linearRampToValueAtTime(level, when + 0.0015);
  g.gain.setTargetAtTime(0, when + 0.002, 0.011);
  o.connect(g);
  g.connect(out);
  o.start(when);
  o.stop(when + 0.1);
  cleanup(o, g);
}

/** One short bird call (three kinds: a two-note whistle, a falling trill, rising chirps), panned somewhere around you. */
export function birdCall(ctx: BaseAudioContext, out: AudioNode, when: number, rand: () => number, level = 1): number {
  const bus = ctx.createGain();
  bus.gain.value = level;
  const pan = typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null;
  if (pan) { pan.pan.value = (rand() * 2 - 1) * 0.75; bus.connect(pan); pan.connect(out); } else bus.connect(out);
  const note = (t: number, f0: number, f1: number, dur: number, amp: number) => {
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(amp, t + Math.min(0.02, dur * 0.25));
    g.gain.linearRampToValueAtTime(amp * 0.7, t + dur * 0.7);
    g.gain.linearRampToValueAtTime(0, t + dur);
    o.connect(g);
    g.connect(bus);
    o.start(t);
    o.stop(t + dur + 0.02);
    cleanup(o, g);
  };
  const kind = Math.floor(rand() * 3);
  const pitch = 0.88 + rand() * 0.24;
  let t = when;
  if (kind === 0) {
    // "fee-bee": a clear high note, then a lower one.
    note(t, 3900 * pitch, 3800 * pitch, 0.26, 0.8);
    t += 0.32;
    note(t, 3250 * pitch, 3150 * pitch, 0.3, 0.7);
    t += 0.3;
  } else if (kind === 1) {
    // A quick falling trill.
    const n = 6 + Math.floor(rand() * 5);
    for (let i = 0; i < n; i++) {
      const f = (5200 - i * 230) * pitch;
      note(t, f, f * 0.86, 0.05, 0.55);
      t += 0.068;
    }
  } else {
    // Two or three rising chirps.
    const n = 2 + Math.floor(rand() * 2);
    for (let i = 0; i < n; i++) {
      note(t, 2700 * pitch, 4300 * pitch, 0.085, 0.6);
      t += 0.17 + rand() * 0.06;
    }
  }
  return t;
}

// The live audio system -------------------------------------------------------------------------------

/** What the listener hears from, each frame. */
export interface Hearing {
  /** Berkeley local time, hours [0, 24). */
  hours: number;
  /** Time mode is live (follows the real clock). */
  live: boolean;
  /** 0 day … 1 night. */
  night: number;
  /** Listener (camera) position, world metres. */
  x: number;
  y: number;
  z: number;
  /** Listener heading, radians clockwise from north. */
  heading: number;
  /** Listener height above the ground, metres (it is windier up high). */
  aboveGround: number;
  /** A menu or the map is open: ambience dips. */
  ducked: boolean;
}

export interface GameAudio {
  /** Call every frame (also while paused). */
  update(dt: number, h: Hearing): void;
  /** Berkeley Time: one clock tick (`left` seconds before the bell). */
  tick(left: number): void;
  /** Berkeley Time: the bell when class starts. */
  classBell(): void;
  /** Berkeley Time: arrived (small bright bells on time, one low note late). */
  arrival(onTime: boolean): void;
  /** One hour-bell strike at the current volume (settings preview). */
  preview(): void;
  readonly volume: number;
  /** 0–1, saved. */
  setVolume(v: number): void;
  /** The player has interacted with the page. */
  readonly unlocked: boolean;
  readonly context: AudioContext | null;
  /** Hour strikes scheduled so far. */
  readonly strikes: number;
  /** Context times of the last hour's strikes. */
  readonly strikeTimes: readonly number[];
  /**
   * Calls `fn(strikes)` when the Campanile strikes the hour (also with the sound off or not yet unlocked, so
   * things in the world can react, e.g. the belfry pigeons). Returns an unsubscribe.
   */
  onHour?(fn: (strikes: number) => void): () => void;
  dispose(): void;
}

export interface GameAudioOptions {
  /** The game settings; `sound` is read every frame and on every interaction. */
  settings: { readonly value: { readonly sound: boolean } };
  prefs?: Store<AudioPrefs>;
  /** Where interaction events come from (default: window). */
  events?: EventTarget | null;
  /** For visibility (default: document). */
  doc?: (EventTarget & { readonly visibilityState: DocumentVisibilityState }) | null;
  /** Makes the AudioContext (default: the browser's). Called at most once, only after an interaction. */
  createContext?: () => AudioContext | null;
  /** Where the bells hang, world metres (default: the Campanile belfry over the origin). */
  bells?: { x: number; y: number; z: number };
  rand?: () => number;
  /** Clock for the striker, ms. */
  now?: () => number;
}

/** Gestures that count as interaction (and let a suspended context resume). */
const GESTURES = ['pointerdown', 'pointerup', 'keydown', 'touchend', 'click'] as const;
/** Level of one hour-bell strike at the tower. */
const HOUR_LEVEL = 0.2;

function browserContext(): AudioContext | null {
  const g = globalThis as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext };
  const C = g.AudioContext ?? g.webkitAudioContext;
  if (!C) return null;
  try { return new C({ latencyHint: 'playback' }); } catch { /* older engines */ }
  try { return new C(); } catch { return null; }
}

interface Graph {
  master: GainNode;
  bellDry: GainNode;
  bellWet: GainNode | null;
  bellTone: BiquadFilterNode;
  bellShelf: BiquadFilterNode;
  bellPan: StereoPannerNode | null;
  ui: GainNode;
  windGain: GainNode;
  windTone: BiquadFilterNode;
  birds: GainNode;
  crickets: GainNode;
  noise: AudioBuffer;
}

interface Cricket { osc: OscillatorNode; gain: GainNode; next: number; period: number; pulses: number }

export function createGameAudio(opts: GameAudioOptions): GameAudio {
  const prefs = opts.prefs ?? audioStore();
  const events = opts.events === undefined ? (typeof window !== 'undefined' ? window : null) : opts.events;
  const doc = opts.doc === undefined ? (typeof document !== 'undefined' ? document : null) : opts.doc;
  const makeContext = opts.createContext ?? browserContext;
  const bells = opts.bells ?? { x: 0, y: 66, z: 0 };
  const rand = opts.rand ?? Math.random;
  const now = opts.now ?? (() => (typeof performance !== 'undefined' ? performance.now() : Date.now()));
  const striker = new HourStriker();

  let ctx: AudioContext | null = null;
  let graph: Graph | null = null;
  let unlocked = false;
  let disposed = false;
  let triedContext = false;
  let suspendAt = 0;
  let resuming = false;
  let strikes = 0;
  let strikeTimes: number[] = [];
  const hourFns = new Set<(n: number) => void>();
  let crickets: Cricket[] = [];
  let nextBird = 0;
  let gust = 0.7, gustTarget = 0.7, gustClock = 0;
  const lastSet = new WeakMap<AudioParam, number>();

  const hidden = () => doc?.visibilityState === 'hidden';
  const want = () => !disposed && unlocked && opts.settings.value.sound;

  /** Moves a parameter smoothly toward v, skipping tiny changes so the automation list stays short. */
  const smooth = (p: AudioParam, v: number, tc: number) => {
    const last = lastSet.get(p);
    if (last !== undefined && Math.abs(v - last) <= Math.max(1e-4, Math.abs(v) * 0.01)) return;
    lastSet.set(p, v);
    p.setTargetAtTime(v, ctx ? ctx.currentTime : 0, tc);
  };

  function build(c: AudioContext): Graph {
    const master = c.createGain();
    master.gain.value = 0;
    const comp = typeof c.createDynamicsCompressor === 'function' ? c.createDynamicsCompressor() : null;
    if (comp) {
      // A gentle safety limiter: overlapping strikes never clip.
      comp.threshold.value = -10; comp.knee.value = 8; comp.ratio.value = 5; comp.attack.value = 0.004; comp.release.value = 0.3;
      master.connect(comp);
      comp.connect(c.destination);
    } else master.connect(c.destination);

    const reverb = typeof c.createConvolver === 'function' ? c.createConvolver() : null;
    if (reverb) { reverb.buffer = makeReverb(c, 2.6, rand); reverb.connect(master); }

    // Hour bell: strikes → tone (distance low-pass) → dry (pan) + wet (reverb).
    const bellTone = c.createBiquadFilter();
    bellTone.type = 'lowpass';
    bellTone.frequency.value = bellCutoff(400);
    bellTone.Q.value = 0.5;
    const bellShelfNode = c.createBiquadFilter();
    bellShelfNode.type = 'highshelf';
    bellShelfNode.frequency.value = BELL_SHELF_HZ;
    bellShelfNode.gain.value = bellShelf(400);
    bellTone.connect(bellShelfNode);
    const bellDry = c.createGain();
    bellDry.gain.value = bellLevel(400);
    const bellPan = typeof c.createStereoPanner === 'function' ? c.createStereoPanner() : null;
    bellShelfNode.connect(bellDry);
    if (bellPan) { bellDry.connect(bellPan); bellPan.connect(master); } else bellDry.connect(master);
    let bellWet: GainNode | null = null;
    if (reverb) { bellWet = c.createGain(); bellWet.gain.value = 0.1; bellShelfNode.connect(bellWet); bellWet.connect(reverb); }

    // Berkeley Time and the settings preview: close by, with a little room.
    const ui = c.createGain();
    ui.gain.value = 1;
    ui.connect(master);
    if (reverb) { const send = c.createGain(); send.gain.value = 0.16; ui.connect(send); send.connect(reverb); }

    // Ambience.
    const noise = makeNoise(c, 7, rand);
    const amb = c.createGain();
    amb.gain.value = 1;
    amb.connect(master);
    const wind = c.createBufferSource();
    wind.buffer = noise;
    wind.loop = true;
    const windTone = c.createBiquadFilter();
    windTone.type = 'lowpass';
    windTone.frequency.value = 520;
    windTone.Q.value = 0.4;
    const windLow = c.createBiquadFilter();
    windLow.type = 'highpass';
    windLow.frequency.value = 110;
    const windGain = c.createGain();
    windGain.gain.value = 0;
    wind.connect(windTone);
    windTone.connect(windLow);
    windLow.connect(windGain);
    windGain.connect(amb);
    wind.start(c.currentTime + 0.05, rand() * 6);
    const birds = c.createGain();
    birds.gain.value = 0;
    const birdTone = c.createBiquadFilter();
    birdTone.type = 'lowpass';
    birdTone.frequency.value = 7000;
    birds.connect(birdTone);
    birdTone.connect(amb);
    const cricketsBus = c.createGain();
    cricketsBus.gain.value = 0;
    cricketsBus.connect(amb);
    nextBird = c.currentTime + 2 + rand() * 5;
    return { master, bellDry, bellWet, bellTone, bellShelf: bellShelfNode, bellPan, ui, windGain, windTone, birds, crickets: cricketsBus, noise };
  }

  /**
   * Creates, resumes or (after a fade) suspends the context to match the setting. Safe to call often.
   * `gesture`: called from an interaction, so resume() is always retried (a context made on touchstart or
   * pointerdown can still be waiting for the browser's permission to start).
   */
  function sync(gesture = false): void {
    const on = want() && !hidden();
    if (on && !ctx && !triedContext) {
      triedContext = true;
      try { ctx = makeContext(); } catch { ctx = null; }
      if (ctx) graph = build(ctx);
    }
    if (!ctx || !graph || ctx.state === 'closed') return;
    smooth(graph.master.gain, on ? prefs.value.volume : 0, on ? 0.08 : 0.06);
    if (on) {
      suspendAt = 0;
      if (ctx.state !== 'running' && (gesture || !resuming)) {
        resuming = true;
        const done = () => { resuming = false; };
        try { void ctx.resume().then(done, done); } catch { done(); }
      }
    } else if (ctx.state === 'running') {
      if (!suspendAt) suspendAt = now() + 400;
      else if (now() >= suspendAt) { suspendAt = 0; void ctx.suspend().catch(() => {}); }
    }
  }

  const ready = () => !!(ctx && graph && ctx.state === 'running' && want() && !hidden());

  const onGesture = () => {
    if (disposed) return;
    unlocked = true;
    sync(true);
  };
  const onVisibility = () => {
    if (!ctx || ctx.state === 'closed') return;
    if (hidden()) { suspendAt = 0; void ctx.suspend().catch(() => {}); } else sync();
  };
  for (const t of GESTURES) events?.addEventListener(t, onGesture, { passive: true });
  doc?.addEventListener('visibilitychange', onVisibility);

  function strikeHour(n: number) {
    if (!ctx || !graph) return;
    const t0 = ctx.currentTime + 0.15;
    strikeTimes = [];
    for (let i = 0; i < n; i++) {
      const when = t0 + i * STRIKE_GAP;
      ringBell(ctx, graph.bellTone, when, BELLS.hour, HOUR_LEVEL, graph.noise);
      strikeTimes.push(when);
    }
    strikes += n;
  }

  function ambience(dt: number, h: Hearing) {
    if (!ctx || !graph) return;
    const t = ctx.currentTime;
    const lv = ambienceLevels(h.night, h.ducked);
    // Gusts: a slow random walk; windier high up (the Campanile deck, the hill).
    gustClock -= dt;
    if (gustClock <= 0) { gustClock = 0.8 + rand() * 1.6; gustTarget = 0.45 + rand() * 0.55; }
    gust += (gustTarget - gust) * Math.min(1, dt * 0.6);
    const up = 1 + 0.9 * smoothstep(12, 90, h.aboveGround);
    smooth(graph.windGain.gain, lv.wind * gust * up, 0.9);
    smooth(graph.windTone.frequency, 300 + 650 * gust * (0.8 + 0.2 * up), 1.2);
    smooth(graph.birds.gain, lv.birds, 1.5);
    smooth(graph.crickets.gain, lv.crickets, 2);

    if (lv.birds > 0.002) {
      if (nextBird < t - 1) nextBird = t + 1 + rand() * 3; // back from a pause
      if (t >= nextBird) {
        const end = birdCall(ctx, graph.birds, t + 0.05, rand);
        const dawn = h.hours > 5.5 && h.hours < 8.5 ? 0.45 : 1;
        nextBird = end + (3.5 + rand() * 9) * dawn;
      }
    }

    if (lv.crickets > 0.0005) {
      if (!crickets.length) {
        crickets = [[4350, 0.71, 3, -0.45], [4780, 0.93, 4, 0.55]].map(([f, period, pulses, p]) => {
          const osc = ctx!.createOscillator();
          osc.type = 'sine';
          osc.frequency.value = f;
          const gain = ctx!.createGain();
          gain.gain.value = 0;
          osc.connect(gain);
          const pan = typeof ctx!.createStereoPanner === 'function' ? ctx!.createStereoPanner() : null;
          if (pan) { pan.pan.value = p; gain.connect(pan); pan.connect(graph!.crickets); } else gain.connect(graph!.crickets);
          osc.start(t);
          return { osc, gain, next: t + 0.2 + rand() * 0.6, period, pulses };
        });
      }
      for (const c of crickets) {
        if (c.next < t) c.next = t + 0.05 + rand() * 0.3;
        while (c.next < t + 0.4) {
          let p = c.next;
          for (let i = 0; i < c.pulses; i++) {
            c.gain.gain.setValueAtTime(0, p);
            c.gain.gain.linearRampToValueAtTime(1, p + 0.005);
            c.gain.gain.linearRampToValueAtTime(0, p + 0.019);
            p += 0.031;
          }
          c.next += c.period * (0.94 + rand() * 0.12);
        }
      }
    }
  }

  const audio: GameAudio = {
    update(dt, h) {
      if (disposed) return;
      const due = striker.update(h.hours, h.live, now());
      if (due) for (const fn of hourFns) fn(due);
      sync();
      if (!ready() || !graph) return;
      if (due) strikeHour(due);
      // The bells relative to the listener: nearer is louder, fuller and drier; they sit to one side as you turn.
      const dx = bells.x - h.x, dy = bells.y - h.y, dz = bells.z - h.z;
      const flat = Math.hypot(dx, dz);
      const d = Math.hypot(flat, dy);
      const lvl = bellLevel(d);
      smooth(graph.bellDry.gain, lvl, 0.2);
      if (graph.bellWet) smooth(graph.bellWet.gain, 0.32 * Math.sqrt(lvl), 0.2);
      smooth(graph.bellTone.frequency, bellCutoff(d), 0.25);
      smooth(graph.bellShelf.gain, bellShelf(d), 0.25);
      if (graph.bellPan) {
        const rel = Math.atan2(dx, -dz) - h.heading;
        smooth(graph.bellPan.pan, Math.sin(rel) * 0.45 * smoothstep(5, 40, flat), 0.15);
      }
      ambience(dt, h);
    },
    tick(left) {
      if (!ready()) return;
      clockTick(ctx!, graph!.ui, ctx!.currentTime + 0.005, left % 2 === 0, left <= 5 ? 0.085 : 0.06);
    },
    classBell() {
      if (!ready()) return;
      ringBell(ctx!, graph!.ui, ctx!.currentTime + 0.02, BELLS.class, 0.2, graph!.noise);
    },
    arrival(onTime) {
      if (!ready()) return;
      const t = ctx!.currentTime + 0.03;
      if (onTime) {
        ringBell(ctx!, graph!.ui, t, BELLS.small, 0.07, graph!.noise);
        ringBell(ctx!, graph!.ui, t + 0.17, { ...BELLS.small, f0: BELLS.small.f0 * 1.26 }, 0.065, graph!.noise);
      } else ringBell(ctx!, graph!.ui, t, BELLS.low, 0.1, graph!.noise);
    },
    preview() {
      sync();
      if (!ready()) return;
      ringBell(ctx!, graph!.ui, ctx!.currentTime + 0.03, BELLS.hour, HOUR_LEVEL * 0.8, graph!.noise);
    },
    get volume() { return prefs.value.volume; },
    setVolume(v) {
      if (!Number.isFinite(v)) return;
      prefs.set({ volume: clamp01(v) });
      sync();
    },
    get unlocked() { return unlocked; },
    get context() { return ctx; },
    get strikes() { return strikes; },
    get strikeTimes() { return strikeTimes; },
    onHour(fn) {
      hourFns.add(fn);
      return () => { hourFns.delete(fn); };
    },
    dispose() {
      hourFns.clear();
      if (disposed) return;
      disposed = true;
      for (const t of GESTURES) events?.removeEventListener(t, onGesture);
      doc?.removeEventListener('visibilitychange', onVisibility);
      for (const c of crickets) { try { c.osc.stop(); } catch { /* not started */ } }
      crickets = [];
      if (ctx && ctx.state !== 'closed') void ctx.close().catch(() => {});
      graph = null;
    },
  };
  return audio;
}

/**
 * Feeds the audio from the engine every frame: Berkeley time and night from engine.env, the camera as the
 * listener, the Campanile's bells over the origin. `ducked()` says when a menu is open. Returns an unsubscribe.
 */
export function bindAudio(audio: GameAudio, engine: Engine, world: World, ducked: () => boolean): () => void {
  const groundAt = (x: number, z: number) => { const y = world.heightAt(x, z); return Number.isFinite(y) ? y : 0; };
  const h: Hearing = { hours: 12, live: true, night: 0, x: 0, y: 0, z: 0, heading: 0, aboveGround: 0, ducked: false };
  return engine.onUpdate((dt) => {
    const cam = engine.camera;
    const m = cam.matrixWorld.elements;
    h.hours = engine.env.hours;
    h.live = engine.time.mode === 'live';
    h.night = engine.env.night;
    h.x = cam.position.x; h.y = cam.position.y; h.z = cam.position.z;
    // Camera looks down its -z axis: forward = -(m[8], m[10]) in world xz; heading clockwise from north (-z).
    h.heading = Math.atan2(-m[8], m[10]);
    h.aboveGround = h.y - groundAt(h.x, h.z);
    h.ducked = ducked();
    audio.update(dt, h);
  });
}

/** Where the Campanile's bells hang in a world: the belfry, about 66 m above the ground at the origin. */
export function campanileBells(world: World): { x: number; y: number; z: number } {
  const g = world.heightAt(0, 0);
  return { x: 0, y: (Number.isFinite(g) ? g : 0) + 66, z: 0 };
}
