import { describe, expect, it, vi } from 'vitest';
import {
  AUDIO_SPEC, HourStriker, STRIKE_GAP, ambienceLevels, audioStore, bellCutoff, bellLevel, bellShelf, createGameAudio,
  strikeCount, type Hearing,
} from './audio';
import { createStore } from './save';

// A fake Web Audio graph: records nodes, scheduled starts and parameter automation. Nothing makes sound.
class FakeParam {
  events: [string, number, number][] = [];
  constructor(public value: number) {}
  setValueAtTime(v: number, t: number) { this.events.push(['set', v, t]); this.value = v; return this; }
  linearRampToValueAtTime(v: number, t: number) { this.events.push(['linear', v, t]); this.value = v; return this; }
  exponentialRampToValueAtTime(v: number, t: number) { this.events.push(['exp', v, t]); this.value = v; return this; }
  setTargetAtTime(v: number, t: number) { this.events.push(['target', v, t]); this.value = v; return this; }
  cancelScheduledValues(t: number) { this.events.push(['cancel', 0, t]); return this; }
}
class FakeNode {
  out: FakeNode[] = [];
  connect<T>(n: T): T { this.out.push(n as unknown as FakeNode); return n; }
  disconnect() { this.out = []; }
}
class FakeSourceNode extends FakeNode {
  starts: number[] = [];
  stops: number[] = [];
  onended: (() => void) | null = null;
  start(t = 0) { this.starts.push(t); }
  stop(t = 0) { this.stops.push(t); }
}
class FakeOsc extends FakeSourceNode {
  type = 'sine';
  frequency = new FakeParam(440);
  detune = new FakeParam(0);
}
class FakeBufferSource extends FakeSourceNode {
  buffer: unknown = null;
  loop = false;
  playbackRate = new FakeParam(1);
}
class FakeGain extends FakeNode { gain = new FakeParam(1); }
class FakeFilter extends FakeNode { type = 'lowpass'; frequency = new FakeParam(350); Q = new FakeParam(1); gain = new FakeParam(0); }
class FakePanner extends FakeNode { pan = new FakeParam(0); }
class FakeCompressor extends FakeNode {
  threshold = new FakeParam(-24); knee = new FakeParam(30); ratio = new FakeParam(12); attack = new FakeParam(0.003); release = new FakeParam(0.25);
}

class FakeContext {
  currentTime = 0;
  sampleRate = 8000;
  state: 'running' | 'suspended' | 'closed' = 'running';
  destination = new FakeNode();
  oscillators: FakeOsc[] = [];
  sources: FakeBufferSource[] = [];
  gains: FakeGain[] = [];
  createOscillator() { const o = new FakeOsc(); this.oscillators.push(o); return o; }
  createGain() { const g = new FakeGain(); this.gains.push(g); return g; }
  createBiquadFilter() { return new FakeFilter(); }
  createStereoPanner() { return new FakePanner(); }
  createDynamicsCompressor() { return new FakeCompressor(); }
  createBufferSource() { const s = new FakeBufferSource(); this.sources.push(s); return s; }
  createBuffer(channels: number, length: number, sampleRate: number) {
    const data = Array.from({ length: channels }, () => new Float32Array(length));
    return { length, sampleRate, numberOfChannels: channels, duration: length / sampleRate, getChannelData: (c: number) => data[c] };
  }
  resume() { if (this.state !== 'closed') this.state = 'running'; return Promise.resolve(); }
  suspend() { if (this.state !== 'closed') this.state = 'suspended'; return Promise.resolve(); }
  close() { this.state = 'closed'; return Promise.resolve(); }
}

function memoryStorage(): Storage & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return {
    map,
    get length() { return map.size; },
    clear() { map.clear(); },
    key(i: number) { return [...map.keys()][i] ?? null; },
    getItem(k: string) { return map.has(k) ? map.get(k)! : null; },
    setItem(k: string, v: string) { map.set(k, String(v)); },
    removeItem(k: string) { map.delete(k); },
  };
}

/** A test rig: fake window events, fake document visibility, a settings object and a context factory spy. */
function rig(opts: { sound?: boolean } = {}) {
  const events = new EventTarget();
  const doc = Object.assign(new EventTarget(), { visibilityState: 'visible' as DocumentVisibilityState });
  const settings = { value: { sound: opts.sound ?? true } };
  let ctx: FakeContext | null = null;
  const createContext = vi.fn(() => { ctx = new FakeContext(); return ctx as unknown as AudioContext; });
  let ms = 0;
  const prefs = audioStore(memoryStorage());
  const audio = createGameAudio({ settings, prefs, events, doc, createContext, now: () => ms, rand: () => 0.5 });
  const hearing = (h: Partial<Hearing> = {}): Hearing => ({
    hours: 16.5, live: true, night: 0, x: 0, y: 150, z: 300, heading: 0, aboveGround: 2, ducked: false, ...h,
  });
  /** Runs frames of `dt` seconds at the given hours, moving the fake clocks along. */
  const frames = (hoursFrom: number, hoursTo: number, n: number, h: Partial<Hearing> = {}) => {
    for (let i = 0; i <= n; i++) {
      ms += 16;
      if (ctx) ctx.currentTime += 0.016;
      audio.update(0.016, hearing({ hours: hoursFrom + ((hoursTo - hoursFrom) * i) / n, ...h }));
    }
  };
  const gesture = (type = 'pointerdown') => events.dispatchEvent(new Event(type));
  return { audio, events, doc, settings, createContext, prefs, frames, gesture, hearing, ctx: () => ctx };
}

describe('the Campanile clock', () => {
  it('strikes the hour on a 12-hour clock', () => {
    expect(strikeCount(0)).toBe(12);
    expect(strikeCount(0.5)).toBe(12);
    expect(strikeCount(1.01)).toBe(1);
    expect(strikeCount(9)).toBe(9);
    expect(strikeCount(12)).toBe(12);
    expect(strikeCount(13)).toBe(1);
    expect(strikeCount(17.2)).toBe(5);
    expect(strikeCount(23.99)).toBe(11);
  });

  it('strikes once when live time passes the hour', () => {
    const s = new HourStriker();
    let ms = 0;
    const step = (h: number, live = true) => s.update(h, live, (ms += 16));
    expect(step(16.998)).toBe(0);
    expect(step(16.9995)).toBe(0);
    expect(step(17.0001)).toBe(5);
    expect(step(17.0002)).toBe(0);
    expect(step(17.01)).toBe(0);
    // Midnight wraps to twelve strikes.
    expect(step(23.9999)).toBe(0);
    expect(step(0.0001)).toBe(12);
  });

  it('never double-strikes, never strikes on jumps, and stays quiet in fixed time', () => {
    const s = new HourStriker();
    let ms = 0;
    const step = (h: number, live = true) => s.update(h, live, (ms += 16));
    step(8.9999);
    expect(step(9.0001)).toBe(9);
    // Live → fixed → live around the same hour: no second strike.
    step(8.9999, false);
    step(8.9999);
    expect(step(9.0002)).toBe(0);
    // A sleeping tab or a mode switch jumps the clock: no strike.
    step(9.5);
    expect(step(10.3)).toBe(0);
    // Fixed time never strikes, even when the slider is dragged across the hour.
    step(10.999, false);
    expect(step(11.001, false)).toBe(0);
    // The first live sample right after fixed time doesn't strike either.
    step(11.9999, false);
    expect(step(12.0001, true)).toBe(0);
    // ...but the next natural hour does.
    step(12.9999);
    expect(step(13.0001)).toBe(1);
  });

  it('is loud and full near the tower and very faint far away', () => {
    expect(bellLevel(0)).toBeCloseTo(1, 5);
    expect(bellLevel(100)).toBeGreaterThan(bellLevel(400));
    expect(bellLevel(400)).toBeGreaterThan(bellLevel(1500));
    expect(bellLevel(1500)).toBeLessThan(0.1);
    expect(bellLevel(1e6)).toBeGreaterThan(0);
    expect(bellCutoff(0)).toBeGreaterThan(bellCutoff(300));
    expect(bellCutoff(300)).toBeGreaterThan(bellCutoff(2000));
    // Fuller close: the upper partials are taken away with distance, never boosted.
    expect(bellShelf(20)).toBeCloseTo(0, 5);
    expect(bellShelf(300)).toBeLessThan(0);
    expect(bellShelf(1200)).toBeLessThan(bellShelf(300));
    expect(bellShelf(5000)).toBeGreaterThanOrEqual(-16);
  });
});

describe('ambience levels', () => {
  it('crossfades day (wind, birds) and night (crickets), and dips under menus', () => {
    const day = ambienceLevels(0, false);
    const night = ambienceLevels(1, false);
    expect(day.birds).toBeGreaterThan(0);
    expect(day.crickets).toBe(0);
    expect(night.birds).toBe(0);
    expect(night.crickets).toBeGreaterThan(0);
    expect(day.wind).toBeGreaterThan(night.wind);
    const dusk = ambienceLevels(0.5, false);
    expect(dusk.crickets).toBeGreaterThan(0);
    expect(dusk.crickets).toBeLessThan(night.crickets);
    expect(ambienceLevels(0, true).wind).toBeLessThan(day.wind);
    // Quiet: this is ambience, not a soundtrack.
    for (const l of [day, night, dusk]) for (const v of Object.values(l)) expect(v).toBeLessThanOrEqual(0.12);
  });
});

describe('game audio', () => {
  it('makes no sound and no audio context before the player interacts', () => {
    const t = rig();
    t.frames(16.99, 17.01, 200);
    t.audio.tick(10);
    t.audio.classBell();
    t.audio.arrival(true);
    t.audio.preview();
    expect(t.createContext).not.toHaveBeenCalled();
    expect(t.audio.unlocked).toBe(false);
    expect(t.audio.strikes).toBe(0);
  });

  it('after a gesture, strikes the hour once with the right count', () => {
    const t = rig();
    t.gesture('keydown');
    t.gesture('pointerdown');
    expect(t.createContext).toHaveBeenCalledTimes(1);
    expect(t.audio.unlocked).toBe(true);
    const ctx = t.ctx()!;
    t.frames(16.98, 16.99, 20);
    expect(t.audio.strikes).toBe(0);
    const before = ctx.oscillators.length;
    t.frames(16.99, 17.01, 200);
    expect(t.audio.strikes).toBe(5);
    expect(ctx.oscillators.length).toBeGreaterThan(before);
    // The five strikes are spread out like a real tower clock, not all at once, and each one starts bell voices.
    const times = t.audio.strikeTimes;
    expect(times).toHaveLength(5);
    expect(times[4] - times[0]).toBeCloseTo(4 * STRIKE_GAP, 5);
    for (const w of times) expect(ctx.oscillators.some((o) => o.starts.some((s) => Math.abs(s - w) < 1e-6))).toBe(true);
    // Staying in the same hour adds nothing.
    t.frames(17.01, 17.05, 200);
    expect(t.audio.strikes).toBe(5);
  });

  it('stays silent when sound is off, and goes quiet when it is turned off', () => {
    const t = rig({ sound: false });
    t.gesture();
    expect(t.createContext).not.toHaveBeenCalled();
    t.frames(8.99, 9.01, 100);
    expect(t.audio.strikes).toBe(0);
    // Turning sound on in the settings is itself a click.
    t.settings.value.sound = true;
    t.gesture('click');
    expect(t.createContext).toHaveBeenCalledTimes(1);
    const ctx = t.ctx()!;
    t.frames(9.01, 9.02, 10);
    // Off again: the master fades to zero, the context suspends, and nothing new is scheduled.
    t.settings.value.sound = false;
    t.frames(9.02, 9.03, 60);
    expect(ctx.state).toBe('suspended');
    const oscs = ctx.oscillators.length;
    t.frames(9.99, 10.01, 100);
    t.audio.tick(5);
    t.audio.classBell();
    expect(t.audio.strikes).toBe(0);
    expect(ctx.oscillators.length).toBe(oscs);
    // And back on.
    t.settings.value.sound = true;
    t.frames(10.01, 10.02, 10);
    expect(ctx.state).toBe('running');
  });

  it('suspends with a hidden tab and resumes when it comes back', () => {
    const t = rig();
    t.gesture();
    const ctx = t.ctx()!;
    t.doc.visibilityState = 'hidden';
    t.doc.dispatchEvent(new Event('visibilitychange'));
    expect(ctx.state).toBe('suspended');
    t.doc.visibilityState = 'visible';
    t.doc.dispatchEvent(new Event('visibilitychange'));
    expect(ctx.state).toBe('running');
  });

  it('keeps a saved master volume, clamped', () => {
    const storage = memoryStorage();
    const prefs = audioStore(storage);
    const events = new EventTarget();
    let ctx: FakeContext | null = null;
    const audio = createGameAudio({
      settings: { value: { sound: true } }, prefs, events, doc: null,
      createContext: () => { ctx = new FakeContext(); return ctx as unknown as AudioContext; },
    });
    audio.setVolume(0.35);
    expect(audio.volume).toBeCloseTo(0.35);
    expect(createStore(AUDIO_SPEC, storage).value.volume).toBeCloseTo(0.35);
    audio.setVolume(7);
    expect(audio.volume).toBe(1);
    audio.setVolume(-1);
    expect(audio.volume).toBe(0);
    audio.setVolume(Number.NaN);
    expect(audio.volume).toBe(0);
    audio.setVolume(0.5);
    events.dispatchEvent(new Event('pointerdown'));
    expect(ctx).not.toBeNull();
    // The master gain heads for the volume.
    const master = ctx!.gains.find((g) => g.gain.events.some((e) => e[0] === 'target' && Math.abs(e[1] - 0.5) < 1e-9));
    expect(master).toBeDefined();
    expect(createStore(AUDIO_SPEC, memoryStorage()).value.volume).toBe(AUDIO_SPEC.defaults().volume);
  });

  it('plays the Berkeley Time tick, class bell and arrival only once unlocked', () => {
    const t = rig();
    t.gesture();
    const ctx = t.ctx()!;
    const n0 = ctx.oscillators.length;
    t.audio.tick(12);
    const n1 = ctx.oscillators.length;
    expect(n1).toBeGreaterThan(n0);
    t.audio.classBell();
    const n2 = ctx.oscillators.length;
    expect(n2).toBeGreaterThan(n1);
    t.audio.arrival(true);
    expect(ctx.oscillators.length).toBeGreaterThan(n2);
    // Class sounds don't count as hour strikes.
    expect(t.audio.strikes).toBe(0);
  });

  it('brings birds by day and crickets by night', () => {
    const day = rig();
    day.gesture();
    const dctx = day.ctx()!;
    const d0 = dctx.oscillators.length;
    day.frames(10, 10.01, 1500, { night: 0 });
    expect(dctx.oscillators.length).toBeGreaterThan(d0);
    // Day: the wind loop runs.
    expect(dctx.sources.some((s) => s.loop && s.starts.length > 0)).toBe(true);

    const night = rig();
    night.gesture();
    const nctx = night.ctx()!;
    night.frames(23, 23.01, 600, { night: 1 });
    // Night: cricket voices are running and pulsing.
    const pulsing = nctx.gains.filter((g) => g.gain.events.filter((e) => e[0] === 'linear').length > 10);
    expect(pulsing.length).toBeGreaterThan(0);
  });

  it('cleans up its listeners and context', () => {
    const t = rig();
    t.gesture();
    const ctx = t.ctx()!;
    t.audio.dispose();
    expect(ctx.state).toBe('closed');
    t.gesture();
    expect(t.createContext).toHaveBeenCalledTimes(1);
  });
});
