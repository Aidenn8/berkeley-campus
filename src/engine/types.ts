import type * as THREE from 'three';
import type { World, XZ, Vec3 } from '../data/types';
import type { CharacterRig, CharacterState } from '../character/types';

export type Quality = 'low' | 'medium' | 'high';

/**
 * Shared uniform objects, updated by the engine every frame. World/landmark materials put these objects
 * (not copies) into their own `uniforms` so lighting, fog and night stay in sync everywhere.
 */
export interface EnvUniforms {
  /** Seconds since the engine started. */
  uTime: { value: number };
  /** Unit vector toward the sun (world space). Below the horizon at night. */
  uSunDir: { value: THREE.Vector3 };
  /** Unit vector toward the current key light (the sun by day, the moon / night sky at night). Use for lighting. */
  uLightDir: { value: THREE.Vector3 };
  /** Direct sun colour * intensity (black-ish at night; moonlight when the moon is up). */
  uSunColor: { value: THREE.Color };
  /** Sky ambient colour * intensity. */
  uAmbient: { value: THREE.Color };
  uFogColor: { value: THREE.Color };
  uFogNear: { value: number };
  uFogFar: { value: number };
  /** 0 = day … 1 = full night. Drives lit windows, lamps, stars. */
  uNight: { value: number };
  /** Wind direction * strength, for foliage sway. */
  uWind: { value: THREE.Vector2 };
}

export interface Env {
  uniforms: EnvUniforms;
  /** Berkeley local time, hours in [0, 24). */
  hours: number;
  /** Sun elevation, degrees. */
  sunElevation: number;
  /** Same as uniforms.uNight.value. */
  night: number;
  sun: THREE.DirectionalLight;
  hemi: THREE.HemisphereLight;
}

export interface TimeControl {
  mode: 'live' | 'fixed';
  /** Follow the real time in Berkeley (America/Los_Angeles), whatever the viewer's time zone. */
  setLive(): void;
  /** Freeze at a Berkeley local hour in [0, 24) on today's Berkeley date. */
  setHours(hours: number): void;
  getHours(): number;
}

export type Collider =
  /** Vertical prism: polygon extruded from yMin to yMax. Its flat top is walkable when walkableTop. */
  | { kind: 'prism'; polygon: XZ[]; yMin: number; yMax: number; climbable?: boolean; walkableTop?: boolean }
  /** Oriented box; yaw is three.js rotation.y. */
  | { kind: 'box'; center: Vec3; half: Vec3; yaw: number; climbable?: boolean; walkableTop?: boolean }
  | { kind: 'cylinder'; center: XZ; radius: number; yMin: number; yMax: number; climbable?: boolean; walkableTop?: boolean };

export interface Physics {
  /** Returns a handle for removeCollider. */
  addCollider(c: Collider): number;
  removeCollider(handle: number): void;
  /** Triangle surfaces you can stand on (pitched roofs, stairs, stadium bowl). Kept in a BVH. */
  addWalkable(mesh: THREE.Mesh): void;
  /** Highest standable y at (x, z) at or below yFrom: terrain, walkable tops and walkable meshes. */
  groundAt(x: number, z: number, yFrom: number): number;
  /** Water surface y at (x, z), or null if there is no water there. */
  waterAt(x: number, z: number): number | null;
  /** Distance along `dir` (unit) to the first collider / walkable surface / terrain hit within maxDist, or null. */
  raycast(origin: THREE.Vector3, dir: THREE.Vector3, maxDist: number): number | null;
}

export interface Player {
  /** Feet position. */
  readonly position: THREE.Vector3;
  /** three.js rotation.y; 0 faces north (-z). Forward = (-sin yaw, 0, -cos yaw). */
  yaw: number;
  readonly state: CharacterState;
  /** Moves to (x, z) and resolves to free, standable ground nearby (never inside a building). */
  teleport(x: number, z: number, yaw?: number): void;
  setBike(on: boolean): void;
  readonly onBike: boolean;
  /** When false the controller ignores input (title screen, photo mode). */
  enabled: boolean;
}

export interface CameraRig {
  /** follow: third-person behind the player. free: photo-mode fly camera. scripted: driven by a function. */
  readonly mode: 'follow' | 'free' | 'scripted';
  follow(): void;
  free(): void;
  /** Each frame: script(t seconds since start of script, camera). Used for the title flyover. */
  scripted(script: (t: number, camera: THREE.PerspectiveCamera) => void): void;
  /** Follow-camera orbit: yaw (three.js rotation.y), pitch (radians, negative looks down), distance (m, 2.5–12). */
  setOrbit(yaw: number, pitch: number, distance?: number): void;
  readonly yaw: number;
  readonly pitch: number;
  readonly distance: number;
}

export interface Input {
  /** When false, nothing reaches the player or camera. */
  enabled: boolean;
  /** Fires when the game should pause: window blur, tab hidden, pointer lock lost, Escape. */
  onPause(fn: () => void): () => void;
  /** Fires on key presses the UI cares about (e.g. "KeyM", "KeyP", "Escape"). */
  onKey(fn: (code: string) => void): () => void;
  requestPointerLock(): void;
  /** Touch joystick, look-drag area and buttons (jump, sprint, bike). */
  showTouchControls(on: boolean): void;
  readonly isTouch: boolean;
  /** Releases every held key/button. */
  releaseAll(): void;
}

export interface FrameStats {
  fps: number;
  drawCalls: number;
  triangles: number;
}

export interface Engine {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly world: World;
  readonly env: Env;
  readonly time: TimeControl;
  readonly physics: Physics;
  readonly player: Player;
  readonly cameraRig: CameraRig;
  readonly input: Input;
  readonly quality: Quality;
  setQuality(q: Quality): void;
  /**
   * While on, auto quality never steps down a tier (the title flyover and photo mode: looks matter more than a
   * few frames there); it is judged during play only. Adaptive resolution still works.
   */
  keepQuality?(on: boolean): void;
  /** Mouse/touch look sensitivity multiplier, 1 = default. */
  setSensitivity(s: number): void;
  setInvertY(on: boolean): void;
  /** Called every frame before render with the clamped dt (s) and engine time (s). Returns an unsubscribe. */
  onUpdate(fn: (dt: number, t: number) => void): () => void;
  /** Attach the character rig that follows the player. Before this the engine shows a capsule. */
  setCharacter(rig: CharacterRig): void;
  /** Starts the render loop. */
  start(): void;
  readonly paused: boolean;
  setPaused(p: boolean): void;
  /** Hit-stop: nearly freezes the simulation for a moment (at most 0.15 s), for an impact beat. */
  hitStop?(seconds: number): void;
  stats(): FrameStats;
  dispose(): void;
}

export interface EngineOptions {
  /** Default: picked from the device (phones → low). */
  quality?: Quality;
  /** Called once after the first frame has been rendered. */
  onFirstFrame?: () => void;
}

export type CreateEngine = (canvas: HTMLCanvasElement, world: World, opts?: EngineOptions) => Promise<Engine>;
