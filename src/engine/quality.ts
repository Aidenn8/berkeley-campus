/** Quality tiers and device detection. Kept free of WebGL so it can be unit-tested. */
import type { Quality } from './types';

export interface TierSettings {
  /** Device-pixel-ratio cap. */
  dprCap: number;
  shadows: boolean;
  shadowMapSize: number;
  /** Side of the square shadow box around the player, metres. */
  shadowExtent: number;
  /** Post chain (bloom + grade + vignette). Off on low: the scene renders straight to the canvas. */
  post: boolean;
  /** Bloom resolution scale (0 = no bloom). */
  bloomScale: number;
  /** MSAA samples for the post render target. */
  msaa: number;
  /** fbm octaves in the cloud layer. */
  cloudOctaves: number;
}

export const TIERS: Record<Quality, TierSettings> = {
  low: { dprCap: 1, shadows: false, shadowMapSize: 0, shadowExtent: 0, post: false, bloomScale: 0, msaa: 0, cloudOctaves: 3 },
  medium: { dprCap: 1.5, shadows: true, shadowMapSize: 2048, shadowExtent: 130, post: true, bloomScale: 0.5, msaa: 2, cloudOctaves: 4 },
  high: { dprCap: 2, shadows: true, shadowMapSize: 4096, shadowExtent: 180, post: true, bloomScale: 1, msaa: 4, cloudOctaves: 5 },
};

/** Device pixel ratio to render at for a tier: low 1, medium ≤ 1.5, high min(2, dpr). */
export function dprFor(q: Quality, deviceDpr: number): number {
  const d = Number.isFinite(deviceDpr) && deviceDpr > 0 ? deviceDpr : 1;
  return Math.min(TIERS[q].dprCap, d);
}

/**
 * Range for adaptive resolution: the tier's cap at most, and never softer than 65% of the screen's own pixel
 * ratio (1.3 on a 2x screen: below that close leaf relief turns blocky), with a floor of 1. `start` is where a
 * fresh session begins: high-density screens start at 1.5 on high, not at the cap. Low has no post pass to
 * scale the picture up, so changing it would mean resizing the canvas (a visible stall): it stays at its cap.
 */
export function dprRange(q: Quality, deviceDpr: number): { min: number; max: number; start: number } {
  const d = Number.isFinite(deviceDpr) && deviceDpr > 0 ? deviceDpr : 1;
  const max = dprFor(q, d);
  if (!TIERS[q].post) return { min: max, max, start: max };
  const min = Math.min(max, Math.max(1, d * 0.65));
  const start = q === 'high' ? Math.min(max, Math.max(min, 1.5)) : max;
  return { min, max, start };
}

export interface DeviceInfo {
  coarsePointer: boolean;
  /** CSS pixels. */
  screenW: number;
  screenH: number;
  /** navigator.deviceMemory in GB when the browser exposes it. */
  deviceMemory?: number;
  cores?: number;
  dpr: number;
}

/** Phones, small screens and low-memory devices get low; small machines medium; the rest high. */
export function pickQuality(d: DeviceInfo): Quality {
  const minSide = Math.min(d.screenW, d.screenH);
  if (d.coarsePointer || minSide < 600) return 'low';
  if (d.deviceMemory !== undefined && d.deviceMemory < 4) return 'low';
  if ((d.deviceMemory !== undefined && d.deviceMemory < 8) || (d.cores !== undefined && d.cores <= 4)) return 'medium';
  return 'high';
}

export function detectDevice(win: Window = window): DeviceInfo {
  const nav = win.navigator as Navigator & { deviceMemory?: number };
  let coarse = false;
  try {
    coarse = !!win.matchMedia?.('(pointer: coarse)').matches && !win.matchMedia?.('(any-pointer: fine)').matches;
  } catch { /* old browsers */ }
  return {
    coarsePointer: coarse,
    screenW: win.screen?.width || win.innerWidth || 1024,
    screenH: win.screen?.height || win.innerHeight || 768,
    deviceMemory: typeof nav.deviceMemory === 'number' ? nav.deviceMemory : undefined,
    cores: typeof nav.hardwareConcurrency === 'number' ? nav.hardwareConcurrency : undefined,
    dpr: win.devicePixelRatio || 1,
  };
}

export const NO_WEBGL2_MESSAGE =
  'WebGL2 is not available, so the 3D campus cannot start. Try an up-to-date Chrome, Safari, Firefox or Edge, '
  + 'and make sure hardware acceleration is turned on.';

/** Returns a WebGL2 context for the canvas or throws a clear Error. */
export function requireWebGL2(canvas: HTMLCanvasElement, attrs: WebGLContextAttributes): WebGL2RenderingContext {
  let gl: WebGL2RenderingContext | null = null;
  try {
    gl = canvas.getContext('webgl2', attrs) as WebGL2RenderingContext | null;
  } catch { gl = null; }
  if (!gl) throw new Error(NO_WEBGL2_MESSAGE);
  return gl;
}
