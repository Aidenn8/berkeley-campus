import type * as THREE from 'three';

export type MoveMode = 'idle' | 'walk' | 'run' | 'jump' | 'fall' | 'climb' | 'mantle' | 'swim' | 'bike';

/** What the player controller tells the character rig every frame. */
export interface CharacterState {
  mode: MoveMode;
  /** Horizontal speed, m/s. */
  speed: number;
  /** Vertical velocity, m/s. */
  vy: number;
  grounded: boolean;
  /** Climb speed along the wall, m/s (climb mode). */
  climbSpeed: number;
  /** Bike lean, radians (positive = leaning right). */
  lean: number;
  /** Yaw rate, rad/s (for body twist). */
  turnRate: number;
}

export type HairStyle = 'short' | 'buzz' | 'long' | 'bun' | 'curly';
export type TopStyle = 'tee' | 'hoodie' | 'jacket';
export type BottomStyle = 'jeans' | 'shorts' | 'joggers';
export type HatStyle = 'none' | 'cap' | 'beanie';

/** Colours are CSS hex strings like "#c58c5f". */
export interface CharacterLook {
  skin: string;
  hairStyle: HairStyle;
  hairColor: string;
  top: TopStyle;
  topColor: string;
  bottoms: BottomStyle;
  bottomsColor: string;
  shoesColor: string;
  hat: HatStyle;
  hatColor: string;
  backpack: boolean;
  backpackColor: string;
}

export interface CharacterRig {
  /** Origin at the feet; faces -z when rotation.y = 0. The engine sets position/rotation.y. */
  root: THREE.Object3D;
  /** Standing height, m. */
  height: number;
  setLook(look: CharacterLook): void;
  update(dt: number, state: CharacterState): void;
  dispose(): void;
}

export type CreateCharacter = (look: CharacterLook) => CharacterRig;
