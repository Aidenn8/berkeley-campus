import type { BottomStyle, CharacterLook, HairStyle, HatStyle, TopStyle } from './types';

/** Option lists and curated palettes shown by the customiser. */
export const HAIR_STYLES: readonly HairStyle[] = ['short', 'buzz', 'long', 'bun', 'curly'];
export const TOP_STYLES: readonly TopStyle[] = ['tee', 'hoodie', 'jacket'];
export const BOTTOM_STYLES: readonly BottomStyle[] = ['jeans', 'shorts', 'joggers'];
export const HAT_STYLES: readonly HatStyle[] = ['none', 'cap', 'beanie'];

export const SKIN_TONES: readonly string[] = ['#f5d6c0', '#e8bb98', '#d29c74', '#b07850', '#86573a', '#5a3826'];
export const HAIR_COLORS: readonly string[] = [
  '#1d1917', '#3f2a1f', '#6e4428', '#b98249', '#e2c07c', '#a3462a', '#b9b6b3', '#4d6fb8', '#d97d9e',
];
export const CLOTH_COLORS: readonly string[] = [
  '#f2eee6', '#2c2e34', '#6c7178', '#1f3a5f', '#3d63a3', '#7db4c8', '#f0b43c', '#d6573f', '#e98fa5',
  '#8b6cb3', '#5e8f5b', '#c5a27a',
];
export const BOTTOM_COLORS: readonly string[] = [
  '#41618a', '#283650', '#25272c', '#7c8089', '#c9b48c', '#6b7a55', '#efe9dc', '#8c4f3c',
];
export const SHOE_COLORS: readonly string[] = ['#f4f1ea', '#2a2b30', '#c8473b', '#3c6fb2', '#e5b54a', '#6c4a34', '#6fa06a'];

export const DEFAULT_LOOK: Readonly<CharacterLook> = Object.freeze({
  skin: '#d29c74',
  hairStyle: 'short',
  hairColor: '#3f2a1f',
  top: 'hoodie',
  topColor: '#f0b43c',
  bottoms: 'jeans',
  bottomsColor: '#41618a',
  shoesColor: '#f4f1ea',
  hat: 'none',
  hatColor: '#1f3a5f',
  backpack: true,
  backpackColor: '#1f3a5f',
});

export const LOOK_STORAGE_KEY = 'berkeley.look.v1';

const HEX = /^#[0-9a-f]{6}$/i;

function pickColor(v: unknown, fallback: string): string {
  return typeof v === 'string' && HEX.test(v) ? v.toLowerCase() : fallback;
}
function pickEnum<T extends string>(v: unknown, options: readonly T[], fallback: T): T {
  return typeof v === 'string' && (options as readonly string[]).includes(v) ? (v as T) : fallback;
}

/** Fresh copy of the default look. */
export function defaultLook(): CharacterLook {
  return { ...DEFAULT_LOOK };
}

/** Accepts anything; every missing or invalid field falls back to the default. */
export function sanitizeLook(raw: unknown): CharacterLook {
  const d = DEFAULT_LOOK;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return defaultLook();
  const r = raw as Record<string, unknown>;
  return {
    skin: pickColor(r.skin, d.skin),
    hairStyle: pickEnum(r.hairStyle, HAIR_STYLES, d.hairStyle),
    hairColor: pickColor(r.hairColor, d.hairColor),
    top: pickEnum(r.top, TOP_STYLES, d.top),
    topColor: pickColor(r.topColor, d.topColor),
    bottoms: pickEnum(r.bottoms, BOTTOM_STYLES, d.bottoms),
    bottomsColor: pickColor(r.bottomsColor, d.bottomsColor),
    shoesColor: pickColor(r.shoesColor, d.shoesColor),
    hat: pickEnum(r.hat, HAT_STYLES, d.hat),
    hatColor: pickColor(r.hatColor, d.hatColor),
    backpack: typeof r.backpack === 'boolean' ? r.backpack : d.backpack,
    backpackColor: pickColor(r.backpackColor, d.backpackColor),
  };
}

function storage(): Storage | null {
  try {
    const s = (globalThis as { localStorage?: Storage }).localStorage;
    return s ?? null;
  } catch {
    return null;
  }
}

/** The saved look, or the default when storage is missing, blocked, empty or holds something broken. */
export function loadLook(): CharacterLook {
  try {
    const s = storage();
    const text = s ? s.getItem(LOOK_STORAGE_KEY) : null;
    if (!text) return defaultLook();
    return sanitizeLook(JSON.parse(text));
  } catch {
    return defaultLook();
  }
}

/** Saves the look; silently does nothing when storage is unavailable or full. */
export function saveLook(look: CharacterLook): void {
  try {
    const s = storage();
    if (s) s.setItem(LOOK_STORAGE_KEY, JSON.stringify(sanitizeLook(look)));
  } catch {
    /* storage blocked or full: keep playing with the look in memory */
  }
}

/** A random but tasteful look (used by the customiser's shuffle button). */
export function randomLook(rand: () => number = Math.random): CharacterLook {
  const pick = <T>(a: readonly T[]): T => a[Math.floor(rand() * a.length) % a.length];
  return {
    skin: pick(SKIN_TONES),
    hairStyle: pick(HAIR_STYLES),
    hairColor: pick(HAIR_COLORS),
    top: pick(TOP_STYLES),
    topColor: pick(CLOTH_COLORS),
    bottoms: pick(BOTTOM_STYLES),
    bottomsColor: pick(BOTTOM_COLORS),
    shoesColor: pick(SHOE_COLORS),
    hat: rand() < 0.6 ? 'none' : pick(['cap', 'beanie'] as const),
    hatColor: pick(CLOTH_COLORS),
    backpack: rand() < 0.7,
    backpackColor: pick(CLOTH_COLORS),
  };
}
