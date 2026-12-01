/**
 * What each person wears: skin, hair and clothes from the same palettes as the player's customiser (so the
 * crowd belongs to the same world), weighted toward what a campus crowd actually wears: lots of black, grey,
 * navy, denim and white, a fair share of Cal blue and gold, backpacks or tote bags on most students. The style
 * word picks the same garment and hair shapes as the player has (tee, long-sleeve tee, hoodie, jacket; jeans,
 * shorts, joggers; short, buzz, long, bun, curly, ponytail; cap, beanie) plus a phone or a coffee in hand.
 * Shoes come from an outfit palette: white, cream, grey, black, brown, or a muted take on the top or trousers.
 */
import { BOTTOM_COLORS, CLOTH_COLORS, HAIR_COLORS, SKIN_TONES } from '../../character/look';
import { pick, type Rng } from './rng';

export const HAIR = { short: 0, buzz: 1, long: 2, bun: 3, curly: 4, pony: 5 } as const;
export const HAT = { none: 0, cap: 1, beanie: 2 } as const;
export const TOP = { tee: 0, longTee: 1, hoodie: 2, jacket: 3 } as const;
export const BOTTOM = { jeans: 0, shorts: 1, joggers: 2 } as const;
export const BAG = { none: 0, backpack: 1, tote: 2 } as const;

/**
 * Style word layout: bits 0-2 hair, 3-4 hat, 5-6 top, 7-8 bottoms, 9-10 bag, 11 phone, 12 coffee cup.
 * (The shader in material.ts decodes the same layout.)
 */
export const STYLE = {
  hairShift: 0, hatShift: 3, topShift: 5, bottomShift: 7, bagShift: 9,
  phone: 1 << 11,
  cup: 1 << 12,
  /** Hand props: cleared for riders and people being knocked about. */
  props: (1 << 11) | (1 << 12),
} as const;

export interface StyleParts {
  hair: number;
  hat: number;
  top: number;
  bottom: number;
  bag: number;
  phone: boolean;
  cup: boolean;
}

export function packStyle(s: StyleParts): number {
  return (s.hair & 7) | ((s.hat & 3) << 3) | ((s.top & 3) << 5) | ((s.bottom & 3) << 7) | ((s.bag & 3) << 9)
    | (s.phone ? STYLE.phone : 0) | (s.cup ? STYLE.cup : 0);
}

export function unpackStyle(style: number): StyleParts {
  return {
    hair: style & 7, hat: (style >> 3) & 3, top: (style >> 5) & 3, bottom: (style >> 7) & 3, bag: (style >> 9) & 3,
    phone: (style & STYLE.phone) !== 0, cup: (style & STYLE.cup) !== 0,
  };
}

export interface Appearance {
  /** Colours packed as 0xRRGGBB (sRGB). */
  skin: number;
  hair: number;
  top: number;
  bottom: number;
  shoes: number;
  /** Backpack or tote colour. */
  pack: number;
  /** Style word (see STYLE). */
  style: number;
  /** Height scale (1 = the player's 1.75 m). */
  height: number;
  /** Width scale. */
  build: number;
  /** Bicycle frame colour; also the hat colour. */
  bike: number;
}

const hex = (s: string): number => parseInt(s.slice(1), 16);

const SKINS = SKIN_TONES.map(hex);
/** Natural hair colours mostly; the customiser's dyed blue and pink only now and then. */
const HAIRS = HAIR_COLORS.map(hex);
const NATURAL_HAIR = [
  0x1d1917, 0x1d1917, 0x15110f, 0x2a1d16, 0x3f2a1f, 0x3f2a1f, 0x4b3324, 0x6e4428, 0x8a5a36, 0xb98249, 0xcfa468, 0xe2c07c,
  0xa3462a, 0x7d3a22, 0xb9b6b3, 0x8e8b88,
];
/** Dyed now and then: the customiser's blue and pink plus a few campus favourites. */
const DYED_HAIR = [0x4d6fb8, 0xd97d9e, 0x7a5aa8, 0x3f8f7d, 0xc4413a, 0xece6d6];
const NEUTRAL_TOPS = [0x1f2024, 0x2c2e34, 0x3a3d44, 0x6c7178, 0x9aa0a6, 0xf2eee6, 0xe4ded3, 0x1f3a5f, 0x24324a, 0x4a3b33, 0x5b6352];
const CAL_TOPS = [0x003262, 0x0b2a4e, 0xfdb515, 0xf0b43c];
const CLOTHES = CLOTH_COLORS.map(hex);
const BOTTOMS = BOTTOM_COLORS.map(hex);
const DARK_BOTTOMS = [0x25272c, 0x283650, 0x41618a, 0x2f3d57, 0x3b3f46, 0x1d1e22];
const JOGGERS = [0x25272c, 0x3b3f46, 0x6c7178, 0x2f3d57, 0x1d1e22, 0x4a4f45];
/** Everyday trainers: white, cream, light grey, grey, black, brown, navy. */
const SHOE_NEUTRALS = [0xf2efe8, 0xf2efe8, 0xe8e2d4, 0xc9c8c4, 0x8a8d92, 0x2a2b30, 0x2a2b30, 0x5a4232, 0x2c3a52];
const PACKS = [0x1f2024, 0x2c2e34, 0x1f3a5f, 0x3a3d44, 0x5b6352, 0x6c4a34, 0x8b2f2f, 0x3d63a3, 0xc5a27a];
/** Canvas totes: natural, cream, black, navy, sage. */
const TOTES = [0xd9cdb4, 0xe6dcc6, 0xd9cdb4, 0x25272c, 0x2c3a52, 0x8a977a];
const BIKES = [0x1d1e22, 0x2f3d57, 0xb0b5ba, 0x8b2f2f, 0x2e5a3a, 0xd9d4c8, 0x3d63a3, 0xc68a2e];
const HATS = [0x1d1e22, 0x2c2e34, 0x1f3a5f, 0x003262, 0xe9e5dc, 0x6c7178, 0x8b2f2f, 0x5b6352, 0xc5a27a];

export function packRGB(r: number, g: number, b: number): number {
  return (Math.round(r * 255) << 16) | (Math.round(g * 255) << 8) | Math.round(b * 255);
}

export function unpackRGB(c: number): [number, number, number] {
  return [((c >> 16) & 255) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255];
}

/** A colour pulled toward grey and darkened (a muted take on a garment colour, for shoes). */
export function mute(c: number, sat = 0.45, dark = 0.8): number {
  const [r, g, b] = unpackRGB(c);
  const l = 0.3 * r + 0.59 * g + 0.11 * b;
  const m = (x: number) => Math.min(1, Math.max(0, (l + (x - l) * sat) * dark));
  return packRGB(m(r), m(g), m(b));
}

/** Saturation (HSV) of a packed colour, 0..1. */
export function saturation(c: number): number {
  const [r, g, b] = unpackRGB(c);
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  return mx <= 0 ? 0 : (mx - mn) / mx;
}

/** Lighter or darker (`light`, a fraction) and warmer or cooler (`warm`) version of a colour. */
export function shiftTone(c: number, light: number, warm: number): number {
  const [r, g, b] = unpackRGB(c);
  const m = (x: number) => Math.min(1, Math.max(0, x));
  const k = 1 + light;
  return packRGB(m(r * k * (1 + warm)), m(g * k), m(b * k * (1 - warm)));
}

function gauss(rnd: Rng): number {
  return (rnd() + rnd() + rnd() + rnd() - 2) / 0.577;
}

export function randomAppearance(rnd: Rng): Appearance {
  const u = rnd();
  const topColor = u < 0.42 ? pick(rnd, NEUTRAL_TOPS) : u < 0.58 ? pick(rnd, CAL_TOPS) : pick(rnd, CLOTHES);
  // Hair: short and long most common, then buns, buzz cuts, curls, ponytails.
  const h = rnd();
  const hair = h < 0.3 ? HAIR.short : h < 0.52 ? HAIR.long : h < 0.64 ? HAIR.bun : h < 0.76 ? HAIR.buzz : h < 0.88 ? HAIR.curly : HAIR.pony;
  const t = rnd();
  const top = t < 0.36 ? TOP.tee : t < 0.52 ? TOP.longTee : t < 0.8 ? TOP.hoodie : TOP.jacket;
  const b = rnd();
  const bottom = b < 0.62 ? BOTTOM.jeans : b < 0.8 ? BOTTOM.shorts : BOTTOM.joggers;
  const k = rnd();
  const bag = k < 0.6 ? BAG.backpack : k < 0.75 ? BAG.tote : BAG.none;
  const ht = rnd();
  const hat = ht < 0.08 ? HAT.cap : ht < 0.13 ? HAT.beanie : HAT.none;
  const pr = rnd();
  const phone = pr < 0.14, cup = !phone && pr < 0.24;
  const style = packStyle({ hair, hat, top, bottom, bag, phone, cup });
  const hr = rnd();
  const hairColor = hr < 0.03 ? pick(rnd, HAIRS) : hr < 0.08 ? pick(rnd, DYED_HAIR) : pick(rnd, NATURAL_HAIR);
  // Skin: the customiser's tones with a little individual warmth and lightness on top.
  const skin = shiftTone(pick(rnd, SKINS), (rnd() - 0.5) * 0.12, (rnd() - 0.5) * 0.06);
  const bottomColor = bottom === BOTTOM.joggers ? pick(rnd, JOGGERS)
    : bottom === BOTTOM.jeans ? (rnd() < 0.7 ? pick(rnd, DARK_BOTTOMS) : pick(rnd, BOTTOMS)) : pick(rnd, BOTTOMS);
  // Shoes: mostly neutral trainers; now and then a muted echo of the top or the trousers.
  const s = rnd();
  let shoes = s < 0.8 ? pick(rnd, SHOE_NEUTRALS) : s < 0.9 ? mute(topColor, 0.35) : mute(bottomColor, 0.45, 0.9);
  if (saturation(shoes) > 0.42) shoes = mute(shoes, 0.4);
  return {
    skin,
    hair: hairColor,
    top: topColor,
    bottom: bottomColor,
    shoes,
    pack: bag === BAG.tote ? pick(rnd, TOTES) : pick(rnd, PACKS),
    style,
    height: Math.min(1.12, Math.max(0.86, 0.98 + 0.05 * gauss(rnd))),
    build: Math.min(1.2, Math.max(0.88, 1 + 0.06 * gauss(rnd) + (rnd() < 0.12 ? 0.1 : 0))),
    bike: hat !== HAT.none ? pick(rnd, HATS) : pick(rnd, BIKES),
  };
}
