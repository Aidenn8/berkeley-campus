/**
 * Traffic simulation contracts. `startTraffic` (index.ts) wires the vehicle and people simulations together
 * through a TrafficShared object; the street renderer reads light states from it.
 */
import type * as THREE from 'three';
import type { Engine } from '../engine/types';
import type { World } from '../data/types';

export type LightState = 'green' | 'yellow' | 'red';

/** Live traffic-light state. Owned by the vehicle simulation; read by walkers and the street renderer. */
export interface SignalState {
  /** Signalised junctions (indices into Traffic.nodes). */
  readonly nodes: readonly number[];
  /** Light shown to vehicles arriving at `node` along edge `fromEdge`. Unsignalised: always 'green'. */
  vehicleLight(node: number, fromEdge: number): LightState;
  /** Walk signal for a signalised crossing (index into Traffic.crossings). Unsignalised: true. */
  walk(crossing: number): boolean;
}

/**
 * Cyclists riding on the road this frame, as flat arrays (written by people, read by vehicles, which keep
 * behind one in their path as behind a leader). Entries 0..count-1 are valid.
 */
export interface RoadCyclists {
  count: number;
  /** Position (m, y = ground) and velocity (m/s). */
  x: Float32Array;
  y: Float32Array;
  z: Float32Array;
  vx: Float32Array;
  vz: Float32Array;
}

/** Moves a circle at (x, z) out of any vehicle (moving or parked) via `out`; false when it overlaps none. */
export type VehiclePushOut = (x: number, y: number, z: number, r: number, out: { x: number; z: number }) => boolean;

/** State the two simulations share every frame. */
export interface TrafficShared {
  signals: SignalState;
  /** Walkers on or stepping onto each crossing this frame (written by people, read by vehicles, which yield). */
  crossingUse: Uint16Array;
  /** Vehicles about to pass each crossing (within ~25 m and moving) (written by vehicles, read by walkers). */
  crossingTraffic: Uint16Array;
  /** Road cyclists this frame (written by people, read by vehicles). Absent: vehicles see none. */
  roadCyclists?: RoadCyclists;
  /** Installed by vehicles: road cyclists keep out of cars and buses with it. Absent: no vehicles running. */
  vehiclePushOut?: VehiclePushOut;
}

/** Room for `cap` road cyclists. */
export function makeRoadCyclists(cap = 64): RoadCyclists {
  return {
    count: 0,
    x: new Float32Array(cap), y: new Float32Array(cap), z: new Float32Array(cap),
    vx: new Float32Array(cap), vz: new Float32Array(cap),
  };
}

export interface SimView {
  /** Everything the simulation draws (instanced meshes), already added to the scene. */
  readonly group: THREE.Object3D;
  /** Active agents. */
  count(): number;
  /** 0–1 multiplier on the time-of-day target population. */
  setDensity(d: number): void;
  dispose(): void;
}

/** Vehicles must install their SignalState into shared.signals before returning. */
export type StartVehicles = (engine: Engine, world: World, shared: TrafficShared, density: number) => SimView;
export type StartPeople = (engine: Engine, world: World, shared: TrafficShared, density: number) => SimView;

export interface TrafficView {
  vehicles: SimView;
  people: SimView;
  shared: TrafficShared;
  setDensity(d: number): void;
  dispose(): void;
}
