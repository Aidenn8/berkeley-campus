/**
 * What each person wears: skin, hair and clothes from the same palettes as the player's customiser (so the
 * crowd belongs to the same world), weighted toward what a campus crowd actually wears: lots of black, grey,
 * navy, denim and white, a fair share of Cal blue and gold, backpacks on most students.
 */
import { BOTTOM_COLORS, CLOTH_COLORS, HAIR_COLORS, SHOE_COLORS, SKIN_TONES } from '../../character/look';
import { pick, type Rng } from './rng';

/** Style bits. */
export const STYLE = {
  longSleeve: 1,
  longPants: 2,
  longHair: 4,
  bun: 8,
  pack: 16,
  cap: 32,
  buzz: 64,
  phone: 128,
} as const;

export interface Appearance {
  /** Colours packed as 0xRRGGBB (sRGB). */
  skin: number;
  hair: number;
  top: number;
  bottom: number;
  shoes: number;
  pack: number;
  /** STYLE bits. */
  style: number;
  /** Height scale (1 = the player's 1.75 m). */
  height: number;
  /** Width scale. */
  build: number;
  /** Bicycle frame colour. */
  bike: number;
}

const hex = (s: string): number => parseInt(s.slice(1), 16);

const SKINS = SKIN_TONES.map(hex);
/** Natural hair colours mostly; the customiser's dyed blue and pink only now and then. */
const HAIRS = HAIR_COLORS.map(hex);
const NATURAL_HAIR = [0x1d1917, 0x1d1917, 0x2a1d16, 0x3f2a1f, 0x3f2a1f, 0x6e4428, 0xb98249, 0xe2c07c, 0xa3462a, 0xb9b6b3];
const NEUTRAL_TOPS = [0x1f2024, 0x2c2e34, 0x3a3d44, 0x6c7178, 0x9aa0a6, 0xf2eee6, 0xe4ded3, 0x1f3a5f, 0x24324a, 0x4a3b33, 0x5b6352];
const CAL_TOPS = [0x003262, 0x0b2a4e, 0xfdb515, 0xf0b43c];
const CLOTHES = CLOTH_COLORS.map(hex);
const BOTTOMS = BOTTOM_COLORS.map(hex);
const DARK_BOTTOMS = [0x25272c, 0x283650, 0x41618a, 0x2f3d57, 0x3b3f46, 0x1d1e22];
const SHOES = SHOE_COLORS.map(hex);
const PACKS = [0x1f2024, 0x2c2e34, 0x1f3a5f, 0x3a3d44, 0x5b6352, 0x6c4a34, 0x8b2f2f, 0x3d63a3, 0xc5a27a];
const BIKES = [0x1d1e22, 0x2f3d57, 0xb0b5ba, 0x8b2f2f, 0x2e5a3a, 0xd9d4c8, 0x3d63a3, 0xc68a2e];

export function packRGB(r: number, g: number, b: number): number {
  return (Math.round(r * 255) << 16) | (Math.round(g * 255) << 8) | Math.round(b * 255);
}

export function unpackRGB(c: number): [number, number, number] {
  return [((c >> 16) & 255) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255];
}

function gauss(rnd: Rng): number {
  return (rnd() + rnd() + rnd() + rnd() - 2) / 0.577;
}

export function randomAppearance(rnd: Rng): Appearance {
  const u = rnd();
  const top = u < 0.42 ? pick(rnd, NEUTRAL_TOPS) : u < 0.58 ? pick(rnd, CAL_TOPS) : pick(rnd, CLOTHES);
  const longHair = rnd() < 0.42;
  const buzz = !longHair && rnd() < 0.18;
  let style = 0;
  if (rnd() < 0.55) style |= STYLE.longSleeve;
  if (rnd() < 0.78) style |= STYLE.longPants;
  if (longHair) style |= STYLE.longHair;
  if (longHair && rnd() < 0.3) style |= STYLE.bun;
  if (buzz) style |= STYLE.buzz;
  if (rnd() < 0.68) style |= STYLE.pack;
  if (rnd() < 0.12) style |= STYLE.cap;
  if (rnd() < 0.14) style |= STYLE.phone;
  const hair = rnd() < 0.05 ? pick(rnd, HAIRS) : pick(rnd, NATURAL_HAIR);
  return {
    skin: pick(rnd, SKINS),
    hair,
    top,
    bottom: style & STYLE.longPants ? (rnd() < 0.7 ? pick(rnd, DARK_BOTTOMS) : pick(rnd, BOTTOMS)) : pick(rnd, BOTTOMS),
    shoes: rnd() < 0.5 ? pick(rnd, [0xf4f1ea, 0xe9e5dc, 0x2a2b30]) : pick(rnd, SHOES),
    pack: pick(rnd, PACKS),
    style,
    height: Math.min(1.1, Math.max(0.88, 0.98 + 0.045 * gauss(rnd))),
    build: Math.min(1.12, Math.max(0.9, 1 + 0.05 * gauss(rnd))),
    bike: pick(rnd, BIKES),
  };
}
