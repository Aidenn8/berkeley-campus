/**
 * Photo mode UI: everything else is hidden; a slim time-of-day bar appears only when the pointer nears the
 * bottom edge (desktop) or after a tap (touch), and a short note on entry says how to fly and leave.
 *
 * Above the bar, a row of shots for clips: two golden-hour flyovers (Glade to Campanile, Big C to the Bay;
 * src/ui/landmarkShots.ts) that set the clock to golden hour and fly the camera, leaving it free where the
 * move ends, and a depth-of-field toggle on the high tier (focus on the centre of the frame).
 */
import './photo.css';
import type { Engine } from '../engine/types';
import type { World } from '../data/types';
import type { Settings, Store } from '../game/save';
import { dofAvailable, dofOn, setDof } from '../engine/dof';
import { goldenFlyovers, type Flyover } from './landmarkShots';
import { button, clock, h } from './dom';

export interface PhotoUI {
  readonly el: HTMLElement;
  enter(): void;
  exit(): void;
  update(): void;
  /** Plays a golden-hour flyover by id (no-op outside photo mode). */
  flyover?(id: Flyover['id']): void;
}

export function createPhotoUI(root: HTMLElement, engine: Engine, settings: Store<Settings>, opts: { touch: boolean; world?: World; onDone(): void }): PhotoUI {
  const time = h('input', { class: 'bk-range', attrs: { type: 'range', min: '0', max: '24', step: String(1 / 30), 'aria-label': 'Berkeley time of day' } });
  const readout = h('span', { class: 'bk-readout' });
  const live = button('Live', 'bk-button bk-button-line', () => {
    engine.time.setLive();
    settings.update((s) => ({ ...s, timeMode: 'live' }));
    sync(true);
  });
  const done = button('Done', 'bk-button bk-button-primary', () => opts.onDone());
  const bar = h('div', { class: 'bk-photo-bar bk-placard' }, h('span', { class: 'bk-set-label', text: 'Berkeley time' }), time, readout, live, done);
  const toast = h('div', { class: 'bk-toast is-gone' });
  // Shots row: flyovers and depth of field.
  const flyovers = opts.world ? goldenFlyovers(opts.world) : [];
  const flyButtons = flyovers.map((f) => {
    const b = button(f.label, 'bk-button bk-button-line', () => { if (flying === f.id) stopFlyover(true); else playFlyover(f); });
    b.dataset.fly = f.id;
    return b;
  });
  const dofBtn = button('Depth of field', 'bk-button bk-button-line', () => {
    setDof(!dofOn());
    dofBtn.setAttribute('aria-pressed', String(dofOn()));
  });
  dofBtn.setAttribute('aria-pressed', 'false');
  const shots = h('div', { class: 'bk-photo-shots bk-placard' },
    h('span', { class: 'bk-set-label', text: 'Golden hour' }), ...flyButtons, dofBtn);
  const el = h('div', { class: 'bk-photo' }, shots, bar, toast);
  el.hidden = true;
  root.appendChild(el);

  let active = false;
  let shown = false;
  let toastTimer = 0;
  let dragging = false;
  let flying: Flyover['id'] | null = null;

  function stopFlyover(keepPose: boolean) {
    if (!flying) return;
    flying = null;
    for (const b of flyButtons) b.setAttribute('aria-pressed', 'false');
    // The free camera picks up wherever the move left it.
    if (keepPose && active) engine.cameraRig.free();
  }

  function playFlyover(f: Flyover) {
    if (!active) return;
    stopFlyover(false);
    flying = f.id;
    for (const b of flyButtons) b.setAttribute('aria-pressed', String(b.dataset.fly === f.id));
    engine.time.setHours(f.hours);
    sync(true);
    const pose = { pos: [0, 0, 0] as [number, number, number], look: [0, 0, 0] as [number, number, number] };
    const id = f.id;
    engine.cameraRig.scripted((t, cam) => {
      if (flying !== id) return;
      f.shot.pose(Math.min(t, f.shot.duration), pose);
      cam.position.set(pose.pos[0], pose.pos[1], pose.pos[2]);
      cam.lookAt(pose.look[0], pose.look[1], pose.look[2]);
      if (t >= f.shot.duration) queueMicrotask(() => { if (flying === id) stopFlyover(true); });
    });
    // A clean frame for the clip: the bar tucks away (it comes back at the bottom edge).
    setShown(false);
    toast.classList.add('is-gone');
  }

  const sync = (force = false) => {
    const hrs = engine.time.getHours();
    if (force || !dragging) time.value = String(hrs);
    time.style.setProperty('--fill', `${(Number(time.value) / 24) * 100}%`);
    readout.textContent = clock(hrs);
    live.setAttribute('aria-pressed', String(engine.time.mode === 'live'));
    time.classList.toggle('is-live', engine.time.mode === 'live');
  };
  time.addEventListener('pointerdown', () => { dragging = true; });
  time.addEventListener('input', () => {
    const v = Number(time.value);
    engine.time.setHours(v);
    settings.update((s) => ({ ...s, timeMode: 'fixed', hours: v }));
    sync();
  });
  time.addEventListener('change', () => { dragging = false; time.blur(); });

  const setShown = (on: boolean) => {
    if (on === shown) return;
    shown = on;
    bar.classList.toggle('is-on', on);
    shots.classList.toggle('is-on', on);
    dofBtn.hidden = !dofAvailable();
    if (flyButtons.length === 0 && !dofAvailable()) shots.hidden = true;
    if (opts.touch) engine.input.showTouchControls(on);
    if (on) { sync(true); toast.classList.add('is-gone'); }
  };

  const onMove = (e: MouseEvent) => {
    if (!active || opts.touch) return;
    const near = e.clientY > window.innerHeight - 200;
    if (near) setShown(true);
    else if (!dragging && !bar.matches(':hover') && !shots.matches(':hover')) setShown(false);
  };
  // A tap (not a drag) on the view toggles the bar on touch screens.
  let tapStart: { x: number; y: number; t: number } | null = null;
  const onDown = (e: PointerEvent) => {
    if (!active || e.target !== engine.renderer.domElement) return;
    tapStart = { x: e.clientX, y: e.clientY, t: performance.now() };
  };
  const onUp = (e: PointerEvent) => {
    if (!active || !tapStart || e.target !== engine.renderer.domElement) return;
    const quick = performance.now() - tapStart.t < 300 && Math.hypot(e.clientX - tapStart.x, e.clientY - tapStart.y) < 10;
    tapStart = null;
    if (quick && opts.touch) setShown(!shown);
  };
  window.addEventListener('mousemove', onMove);
  window.addEventListener('pointerdown', onDown);
  window.addEventListener('pointerup', onUp);

  return {
    el,
    enter() {
      active = true;
      el.hidden = false;
      shown = true;
      setShown(false);
      toast.textContent = opts.touch
        ? 'Photo mode. Drag to look; tap for the time of day and controls.'
        : 'Photo mode. Drag to look, WASD to fly, P to leave. Time of day is at the bottom edge.';
      toast.classList.remove('is-gone');
      clearTimeout(toastTimer);
      toastTimer = window.setTimeout(() => toast.classList.add('is-gone'), 4200);
    },
    exit() {
      stopFlyover(false);
      setDof(false);
      dofBtn.setAttribute('aria-pressed', 'false');
      active = false;
      setShown(false);
      clearTimeout(toastTimer);
      toast.classList.add('is-gone');
      el.hidden = true;
    },
    update() {
      if (active && shown) sync();
    },
    flyover(id) {
      const f = flyovers.find((x) => x.id === id);
      if (f) playFlyover(f);
    },
  };
}
