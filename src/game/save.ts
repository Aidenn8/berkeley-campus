/**
 * Local saves: small versioned records in localStorage. Every access is wrapped so the game runs with
 * defaults when storage is missing, blocked (private mode, disabled cookies) or full. Values always change
 * in memory, so the current session keeps working even when nothing can be written.
 *
 * Stored form: `{ "v": <version>, "data": <value> }` under the store's key.
 */
import type { Quality } from '../engine/types';

export interface StoreSpec<T> {
  key: string;
  version: number;
  defaults: () => T;
  /** Turns anything (old, partial, hand-edited) into a valid value. Must not throw. */
  sanitize: (raw: unknown) => T;
  /** Upgrades data saved by an older version before it is sanitised. */
  migrate?: (raw: unknown, fromVersion: number) => unknown;
}

export interface Store<T> {
  readonly value: T;
  /** Replaces the value; returns false when it could not be written (it is still kept in memory). */
  set(v: T): boolean;
  update(fn: (v: T) => T): boolean;
}

/** window.localStorage, or null when it is missing or touching it throws. */
export function safeStorage(): Storage | null {
  try {
    const s = (globalThis as { localStorage?: Storage }).localStorage;
    return s ?? null;
  } catch {
    return null;
  }
}

function read<T>(spec: StoreSpec<T>, storage: Storage | null): T {
  try {
    const text = storage?.getItem(spec.key);
    if (!text) return spec.defaults();
    const rec = JSON.parse(text) as { v?: unknown; data?: unknown } | null;
    if (!rec || typeof rec !== 'object' || typeof rec.v !== 'number') return spec.defaults();
    if (rec.v > spec.version) return spec.defaults(); // saved by a newer build: don't guess
    const data = rec.v < spec.version && spec.migrate ? spec.migrate(rec.data, rec.v) : rec.data;
    return spec.sanitize(data);
  } catch {
    return spec.defaults();
  }
}

export function createStore<T>(spec: StoreSpec<T>, storage: Storage | null = safeStorage()): Store<T> {
  let value = read(spec, storage);
  const store: Store<T> = {
    get value() { return value; },
    set(v) {
      value = v;
      try {
        if (!storage) return false;
        storage.setItem(spec.key, JSON.stringify({ v: spec.version, data: v }));
        return true;
      } catch {
        return false;
      }
    },
    update(fn) { return store.set(fn(value)); },
  };
  return store;
}

// Settings ------------------------------------------------------------------------------------------

export interface Settings {
  /** null = let the engine pick from the device. */
  quality: Quality | null;
  timeMode: 'live' | 'fixed';
  /** Berkeley local hour used when timeMode is fixed, [0, 24). */
  hours: number;
  /** Look sensitivity multiplier. */
  sensitivity: number;
  invertY: boolean;
  sound: boolean;
  /** Minimap fixed with north up (true) or turning with the camera (false). */
  northUp: boolean;
}

export const SENSITIVITY_MIN = 0.3;
export const SENSITIVITY_MAX = 3;

export const DEFAULT_SETTINGS: Readonly<Settings> = Object.freeze({
  quality: null,
  timeMode: 'live',
  hours: 16.5,
  sensitivity: 1,
  invertY: false,
  sound: true,
  northUp: false,
});

export function sanitizeSettings(raw: unknown): Settings {
  const d = DEFAULT_SETTINGS;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ...d };
  const r = raw as Record<string, unknown>;
  const num = (v: unknown, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
  const bool = (v: unknown, fallback: boolean) => (typeof v === 'boolean' ? v : fallback);
  const hours = num(r.hours, d.hours);
  return {
    quality: r.quality === 'low' || r.quality === 'medium' || r.quality === 'high' ? r.quality : null,
    timeMode: r.timeMode === 'fixed' ? 'fixed' : 'live',
    hours: ((hours % 24) + 24) % 24,
    sensitivity: Math.min(SENSITIVITY_MAX, Math.max(SENSITIVITY_MIN, num(r.sensitivity, d.sensitivity))),
    invertY: bool(r.invertY, d.invertY),
    sound: bool(r.sound, d.sound),
    northUp: bool(r.northUp, d.northUp),
  };
}

export const SETTINGS_SPEC: StoreSpec<Settings> = {
  key: 'berkeley.settings',
  version: 1,
  defaults: () => ({ ...DEFAULT_SETTINGS }),
  sanitize: sanitizeSettings,
};

export function settingsStore(storage: Storage | null = safeStorage()): Store<Settings> {
  return createStore(SETTINGS_SPEC, storage);
}

// Found places --------------------------------------------------------------------------------------

export const FOUND_SPEC: StoreSpec<string[]> = {
  key: 'berkeley.found',
  version: 1,
  defaults: () => [],
  sanitize: (raw) => (Array.isArray(raw) ? [...new Set(raw.filter((x): x is string => typeof x === 'string'))] : []),
};

/** Ids of the places the player has found. */
export function foundStore(storage: Storage | null = safeStorage()): Store<string[]> {
  return createStore(FOUND_SPEC, storage);
}
