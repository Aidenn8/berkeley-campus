/**
 * Vehicle types: sizes (m), driving behaviour and the paint mix. Shared by the simulation and the models.
 * Sizes follow common US models (a mid-size sedan, a compact hatchback, a mid-size SUV, a full-size pickup,
 * a high-roof delivery van, a 16 ft box truck, 40 ft and 60 ft transit buses).
 */

export const KINDS = ['sedan', 'hatch', 'suv', 'pickup', 'van', 'truck', 'bus', 'bus18'] as const;
export type VehicleKind = (typeof KINDS)[number];

export interface VehicleSpec {
  kind: VehicleKind;
  length: number;
  width: number;
  height: number;
  /** Front axle to rear axle (front unit for the articulated bus). */
  wheelbase: number;
  /** Front bumper to the front axle. */
  frontOverhang: number;
  wheelRadius: number;
  /** IDM maximum acceleration and comfortable deceleration (m/s²). */
  accel: number;
  decel: number;
  /** Desired speed relative to the limit. */
  speedFactor: number;
  /** Articulated bus: joint and rear axle, distance back from the front bumper. */
  joint?: number;
  rearAxle2?: number;
}

export const SPECS: Record<VehicleKind, VehicleSpec> = {
  sedan: { kind: 'sedan', length: 4.85, width: 1.84, height: 1.44, wheelbase: 2.83, frontOverhang: 0.95, wheelRadius: 0.33, accel: 1.7, decel: 2.4, speedFactor: 1.0 },
  hatch: { kind: 'hatch', length: 4.3, width: 1.78, height: 1.48, wheelbase: 2.62, frontOverhang: 0.88, wheelRadius: 0.32, accel: 1.6, decel: 2.4, speedFactor: 1.0 },
  suv: { kind: 'suv', length: 4.75, width: 1.9, height: 1.72, wheelbase: 2.8, frontOverhang: 0.92, wheelRadius: 0.37, accel: 1.6, decel: 2.3, speedFactor: 1.0 },
  pickup: { kind: 'pickup', length: 5.8, width: 2.02, height: 1.92, wheelbase: 3.68, frontOverhang: 0.98, wheelRadius: 0.41, accel: 1.4, decel: 2.2, speedFactor: 0.98 },
  van: { kind: 'van', length: 5.93, width: 2.02, height: 2.6, wheelbase: 3.66, frontOverhang: 0.9, wheelRadius: 0.37, accel: 1.2, decel: 2.0, speedFactor: 0.95 },
  truck: { kind: 'truck', length: 7.4, width: 2.42, height: 3.35, wheelbase: 4.4, frontOverhang: 1.1, wheelRadius: 0.48, accel: 0.95, decel: 1.8, speedFactor: 0.9 },
  bus: { kind: 'bus', length: 12.2, width: 2.59, height: 3.2, wheelbase: 6.9, frontOverhang: 2.45, wheelRadius: 0.5, accel: 0.95, decel: 1.6, speedFactor: 0.88 },
  bus18: { kind: 'bus18', length: 18.3, width: 2.59, height: 3.2, wheelbase: 5.7, frontOverhang: 2.55, wheelRadius: 0.5, accel: 0.85, decel: 1.5, speedFactor: 0.85, joint: 10.9, rearAxle2: 15.9 },
};

/** Share of each kind among general traffic (buses come only from bus routes). */
export const MIX: [VehicleKind, number][] = [
  ['sedan', 0.31], ['suv', 0.3], ['hatch', 0.13], ['pickup', 0.09], ['van', 0.1], ['truck', 0.07],
];
/** Parked cars: mostly cars, some vans and pickups, no trucks. */
export const PARKED_MIX: [VehicleKind, number][] = [
  ['sedan', 0.34], ['suv', 0.3], ['hatch', 0.2], ['pickup', 0.08], ['van', 0.08],
];

/**
 * Paint colours (sRGB hex) with weights: a Bay Area street is mostly white, black, grey and silver, with some
 * blue and red and a few bright ones.
 */
export const PAINTS: [number, number][] = [
  [0xf1f1ee, 0.13], [0xe6e2d8, 0.07], [0xd9dcdf, 0.03],
  [0x16171a, 0.1], [0x24272c, 0.07],
  [0x5f646b, 0.1], [0x464a51, 0.07], [0x7c8187, 0.04],
  [0xaeb3b8, 0.08], [0x9ca1a7, 0.05],
  [0x1d355f, 0.04], [0x35609f, 0.035], [0x284a7e, 0.025], [0x5a7f9f, 0.015],
  [0x8f1a1e, 0.035], [0xa92b2a, 0.03], [0x6b1f26, 0.012],
  [0x2e4a38, 0.013], [0x56603f, 0.008],
  [0x7d6c55, 0.015], [0x4d3c2e, 0.01],
  [0xd9a92a, 0.006], [0xcc5a26, 0.006], [0x2a8584, 0.006], [0x93ad4a, 0.004], [0x78aad2, 0.006], [0xc9c1a5, 0.006],
];

/** Weighted pick from a list using u in [0, 1). */
export function pickWeighted<T>(list: [T, number][], u: number): T {
  let total = 0;
  for (const [, w] of list) total += w;
  let x = u * total;
  for (const [v, w] of list) { x -= w; if (x < 0) return v; }
  return list[list.length - 1][0];
}

/** Bus livery: white body with a green skirt and band, dark green roof edge. */
export const BUS_WHITE = 0xeef0ea;
export const BUS_GREEN = 0x2f7a4c;
export const BUS_GREEN_DARK = 0x1f5536;

/** Small seeded PRNG (mulberry32). */
export function rng(seed: number): () => number {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Share of the peak traffic on the road at a Berkeley hour: commute peaks around 8–9 and 17–18, a midday
 * plateau, quiet from about 1 to 5. Smooth in the hour.
 */
export function trafficLevel(hours: number): number {
  const h = ((hours % 24) + 24) % 24;
  const keys: [number, number][] = [
    [0, 0.17], [1, 0.09], [3, 0.05], [5, 0.08], [6, 0.26], [7, 0.62], [8.5, 1], [9.75, 0.74], [11.5, 0.64],
    [13, 0.68], [15, 0.76], [17.5, 1], [19, 0.68], [21, 0.42], [23, 0.25], [24, 0.17],
  ];
  for (let i = 0; i < keys.length - 1; i++) {
    const [h0, v0] = keys[i], [h1, v1] = keys[i + 1];
    if (h >= h0 && h <= h1) {
      const t = (h - h0) / (h1 - h0);
      return v0 + (v1 - v0) * t * t * (3 - 2 * t);
    }
  }
  return 0.5;
}

/** Buses in service per route near the player, by hour (none in the small hours). */
export function busLevel(hours: number): number {
  const h = ((hours % 24) + 24) % 24;
  if (h < 5.5 || h >= 23.5) return 0;
  if (h < 6.5 || h > 21) return 0.5;
  return 1;
}
