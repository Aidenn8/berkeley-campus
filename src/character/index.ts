import type { CharacterLook, CharacterRig } from './types';
import { createStudent, type StudentRig } from './rig';

export type { CharacterLook, CharacterRig, CharacterState, MoveMode } from './types';
export type { StudentRig } from './rig';
export type { AnimConfig } from './anim';
export { DEFAULT_ANIM_CONFIG } from './anim';
export { DEFAULT_LOOK, loadLook, saveLook, sanitizeLook, randomLook } from './look';
export { mountCustomizer } from './customizer';
export { bindCharacterNightLight } from './nightLight';

/**
 * The player character: root at the feet, facing -z at rotation.y = 0. Call update(dt, state) every frame.
 * Returns a StudentRig (a CharacterRig with a few extras: configure(), triangles()).
 */
export function createCharacter(look: CharacterLook): StudentRig {
  return createStudent(look);
}

// Keeps the contract checked at compile time.
const _check: (look: CharacterLook) => CharacterRig = createCharacter;
void _check;
