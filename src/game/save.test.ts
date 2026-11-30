import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SETTINGS, createStore, foundStore, safeStorage, sanitizeSettings, settingsStore, type StoreSpec,
} from './save';

/** In-memory Storage with optional failure modes. */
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

const counter: StoreSpec<{ n: number }> = {
  key: 'test.counter',
  version: 2,
  defaults: () => ({ n: 0 }),
  sanitize: (raw) => {
    const n = (raw as { n?: unknown } | null)?.n;
    return { n: typeof n === 'number' && Number.isFinite(n) ? n : 0 };
  },
  migrate: (raw, from) => (from === 1 ? { n: Number((raw as { count?: number }).count ?? 0) } : raw),
};

describe('createStore', () => {
  it('round-trips a value with a version tag', () => {
    const s = memoryStorage();
    const a = createStore(counter, s);
    expect(a.value).toEqual({ n: 0 });
    expect(a.set({ n: 5 })).toBe(true);
    expect(JSON.parse(s.map.get('test.counter')!)).toEqual({ v: 2, data: { n: 5 } });
    expect(createStore(counter, s).value).toEqual({ n: 5 });
  });

  it('migrates older versions and ignores newer or broken ones', () => {
    const s = memoryStorage();
    s.map.set('test.counter', JSON.stringify({ v: 1, data: { count: 7 } }));
    expect(createStore(counter, s).value).toEqual({ n: 7 });
    s.map.set('test.counter', JSON.stringify({ v: 99, data: { n: 3 } }));
    expect(createStore(counter, s).value).toEqual({ n: 0 });
    s.map.set('test.counter', '{not json');
    expect(createStore(counter, s).value).toEqual({ n: 0 });
    s.map.set('test.counter', 'null');
    expect(createStore(counter, s).value).toEqual({ n: 0 });
  });

  it('runs with defaults when storage is missing or throws, and never throws itself', () => {
    for (const st of [null, memoryStorage({ failGet: true }), memoryStorage({ failSet: true }), memoryStorage({ failGet: true, failSet: true })]) {
      const a = createStore(counter, st);
      expect(a.value).toEqual({ n: 0 });
      expect(() => a.set({ n: 2 })).not.toThrow();
      // The value still changes in memory so the session keeps working.
      expect(a.value).toEqual({ n: 2 });
      expect(() => a.update((v) => ({ n: v.n + 1 }))).not.toThrow();
      expect(a.value).toEqual({ n: 3 });
    }
    expect(createStore(counter, memoryStorage({ failSet: true })).set({ n: 1 })).toBe(false);
  });

  it('safeStorage returns null when touching localStorage throws', () => {
    const g = globalThis as { localStorage?: unknown };
    const had = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() { throw new DOMException('denied', 'SecurityError'); } });
    try {
      expect(safeStorage()).toBeNull();
      expect(() => settingsStore()).not.toThrow();
      expect(settingsStore().value).toEqual(DEFAULT_SETTINGS);
    } finally {
      if (had) Object.defineProperty(globalThis, 'localStorage', had);
      else delete g.localStorage;
    }
  });
});

describe('settings', () => {
  it('sanitises every field and clamps ranges', () => {
    expect(sanitizeSettings(undefined)).toEqual(DEFAULT_SETTINGS);
    const s = sanitizeSettings({
      quality: 'ultra', timeMode: 'fixed', hours: 30, sensitivity: 99, invertY: 'yes', sound: false, northUp: true,
    });
    expect(s.quality).toBe(null);
    expect(s.timeMode).toBe('fixed');
    expect(s.hours).toBeGreaterThanOrEqual(0);
    expect(s.hours).toBeLessThan(24);
    expect(s.sensitivity).toBeLessThanOrEqual(3);
    expect(s.invertY).toBe(false);
    expect(s.sound).toBe(false);
    expect(s.northUp).toBe(true);
    expect(sanitizeSettings({ quality: 'low', hours: -2, sensitivity: 0 }).quality).toBe('low');
    expect(sanitizeSettings({ hours: Number.NaN }).hours).toBe(DEFAULT_SETTINGS.hours);
  });

  it('persists through settingsStore', () => {
    const s = memoryStorage();
    const a = settingsStore(s);
    a.update((v) => ({ ...v, quality: 'medium', invertY: true }));
    expect(settingsStore(s).value.quality).toBe('medium');
    expect(settingsStore(s).value.invertY).toBe(true);
  });
});

describe('foundStore', () => {
  it('keeps a de-duplicated list of string ids', () => {
    const s = memoryStorage();
    s.map.set('berkeley.found', JSON.stringify({ v: 1, data: ['a', 'b', 'a', 3, null] }));
    expect(foundStore(s).value).toEqual(['a', 'b']);
  });
});
