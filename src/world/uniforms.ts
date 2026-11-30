/**
 * Uniform objects shared by every world material. The engine's env uniforms are referenced (never copied)
 * so time of day, fog and night stay in sync; the rest are world-specific and updated by buildWorld.
 */
import * as THREE from 'three';
import type { Engine, EnvUniforms } from '../engine/types';

export interface SharedUniforms {
  env: EnvUniforms & { uLightDir: { value: THREE.Vector3 } };
  /** Street-lamp light pools over uLampRect: R pool brightness, G lamp ground height (0..1 over uLampRange). */
  uLampMap: { value: THREE.Texture };
  uLampRect: { value: THREE.Vector4 };
  uLampRange: { value: THREE.Vector2 };
  /** Share of windows lit at night (0..1), follows the Berkeley hour. */
  uLitFrac: { value: number };
  /** Distant haze: max fog amount and how much thinner than the engine fog it is. */
  uHazeCap: { value: number };
  uHazeStretch: { value: number };
  /** Haze cap for the horizon set pieces (skyline, bridges): lower, so they read as silhouettes. */
  uHazeCapSet: { value: number };
  /** Lidar core rectangle (minX, minZ, maxX, maxZ). */
  uCoreRect: { value: THREE.Vector4 };
  /** Evening Bay fog amount (0..1). */
  uBayFog: { value: number };
  /** Leaf-litter mask (R8, 0..1) over uLitterRect: woodland floor instead of lawn (the Eucalyptus Grove). */
  uLitterMap: { value: THREE.Texture };
  uLitterRect: { value: THREE.Vector4 };
  /** Placeholder ground colour when there is no ground map (stub world). */
  whiteTex: THREE.Texture;
}

const perEngine = new WeakMap<object, SharedUniforms>();

/**
 * The shared uniforms for an engine (one object per engine, so the world view and the landmark materials see
 * the same lamp map, litter map and time-of-day values).
 */
export function createSharedUniforms(engine: Engine): SharedUniforms {
  const known = perEngine.get(engine);
  if (known) return known;
  const made = makeSharedUniforms(engine);
  perEngine.set(engine, made);
  return made;
}

function makeSharedUniforms(engine: Engine): SharedUniforms {
  const internals = engine as Engine & { envUniforms?: SharedUniforms['env'] };
  const env = (internals.envUniforms ?? engine.env.uniforms) as SharedUniforms['env'];
  if (!env.uLightDir) env.uLightDir = { value: env.uSunDir.value };
  const black = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
  black.needsUpdate = true;
  const pale = new THREE.DataTexture(new Uint8Array([150, 178, 110, 255]), 1, 1);
  pale.colorSpace = THREE.SRGBColorSpace;
  pale.needsUpdate = true;
  return {
    env,
    uLampMap: { value: black },
    uLampRect: { value: new THREE.Vector4(0, 0, 1, 1) },
    uLampRange: { value: new THREE.Vector2(0, 512) },
    uLitFrac: { value: 0.4 },
    uHazeCap: { value: 0.74 },
    uHazeStretch: { value: 2.8 },
    uHazeCapSet: { value: 0.5 },
    uBayFog: { value: 0 },
    uCoreRect: { value: new THREE.Vector4(-1e9, -1e9, 1e9, 1e9) },
    uLitterMap: { value: black },
    uLitterRect: { value: new THREE.Vector4(1e9, 1e9, 1, 1) },
    whiteTex: pale,
  };
}

/**
 * Share of windows lit for a Berkeley hour: high through the evening, fading after midnight, a few early
 * risers before dawn. Smooth in the hour so scrubbing time never flips many windows at once.
 */
export function litFraction(hours: number): number {
  const h = ((hours % 24) + 24) % 24;
  // Keyframes (hour, share), wrapping at 24.
  const keys: [number, number][] = [[0, 0.17], [2, 0.09], [4.5, 0.05], [6.5, 0.12], [9, 0.22], [16, 0.28], [18.5, 0.34], [21, 0.27], [24, 0.17]];
  for (let i = 0; i < keys.length - 1; i++) {
    const [h0, v0] = keys[i], [h1, v1] = keys[i + 1];
    if (h >= h0 && h <= h1) {
      const t = (h - h0) / (h1 - h0);
      const s = t * t * (3 - 2 * t);
      return v0 + (v1 - v0) * s;
    }
  }
  return 0.3;
}
