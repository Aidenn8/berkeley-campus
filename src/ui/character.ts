/**
 * Character panel: the customiser on a granite placard, with the camera framing the player's own rig in
 * the world as a live preview (slow sway around the front). The rig updates as you change the look, and
 * the look is saved on every change.
 */
import * as THREE from 'three';
import type { Engine } from '../engine/types';
import type { CharacterLook, CharacterRig } from '../character/types';
import { button, h, icon } from './dom';

export interface CharacterDeps {
  rig: CharacterRig;
  look: CharacterLook;
  mountCustomizer(el: HTMLElement, look: CharacterLook, onChange: (look: CharacterLook) => void): () => void;
  saveLook(look: CharacterLook): void;
}

export interface CharacterPanel {
  readonly el: HTMLElement;
  readonly isOpen: boolean;
  open(): void;
  close(): void;
}

export function createCharacterPanel(root: HTMLElement, engine: Engine, deps: CharacterDeps, onDone: () => void): CharacterPanel {
  const body = h('div', { class: 'bk-panel-body bk-scroll' });
  const done = button('Done', 'bk-button bk-button-primary bk-button-wide', () => onDone());
  const el = h('div', { class: 'bk-char bk-placard', attrs: { role: 'dialog', 'aria-label': 'Character' } },
    h('div', { class: 'bk-head' },
      h('h2', { class: 'bk-h1', text: 'Character' }),
      h('button', { class: 'bk-x', attrs: { type: 'button', 'aria-label': 'Close' }, on: { click: () => onDone() } }, icon('close'))),
    body,
    h('div', { class: 'bk-char-foot' }, done));
  el.hidden = true;
  root.appendChild(el);

  let unmount: (() => void) | null = null;
  let look = deps.look;
  let open = false;

  const chest = new THREE.Vector3();
  const toCam = new THREE.Vector3();
  const target = new THREE.Vector3();
  const right = new THREE.Vector3();

  const frame = (t: number, cam: THREE.PerspectiveCamera) => {
    const p = engine.player.position;
    const yaw = engine.player.yaw;
    const phone = cam.aspect < 0.9;
    // In front of the student, swaying gently from side to side.
    const a = yaw + 0.42 * Math.sin(t * 0.22) + (phone ? 0 : -0.25);
    const fx = -Math.sin(a), fz = -Math.cos(a);
    let dist = phone ? 4.1 : 3.5;
    chest.set(p.x, p.y + 1.15, p.z);
    toCam.set(fx, 0.18, fz).normalize();
    const hit = engine.physics.raycast(chest, toCam, dist);
    if (hit !== null) dist = Math.max(1.4, hit - 0.35);
    cam.position.copy(chest).addScaledVector(toCam, dist);
    // Aim off-centre so the student sits beside the panel (desktop) or above it (phone).
    const viewH = 2 * dist * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
    right.set(Math.cos(a), 0, -Math.sin(a));
    target.set(p.x, p.y + 0.95, p.z);
    if (phone) target.y -= viewH * 0.24;
    else target.addScaledVector(right, -viewH * cam.aspect * 0.14);
    cam.lookAt(target);
  };

  return {
    el,
    get isOpen() { return open; },
    open() {
      open = true;
      el.hidden = false;
      body.replaceChildren();
      unmount = deps.mountCustomizer(body, look, (l) => {
        look = l;
        deps.rig.setLook(l);
        deps.saveLook(l);
      });
      engine.cameraRig.scripted(frame);
    },
    close() {
      open = false;
      el.hidden = true;
      unmount?.();
      unmount = null;
    },
  };
}
