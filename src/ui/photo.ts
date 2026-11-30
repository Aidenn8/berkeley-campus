/**
 * Photo mode UI: everything else is hidden; a slim time-of-day bar appears only when the pointer nears the
 * bottom edge (desktop) or after a tap (touch), and a short note on entry says how to fly and leave.
 */
import type { Engine } from '../engine/types';
import type { Settings, Store } from '../game/save';
import { button, clock, h } from './dom';

export interface PhotoUI {
  readonly el: HTMLElement;
  enter(): void;
  exit(): void;
  update(): void;
}

export function createPhotoUI(root: HTMLElement, engine: Engine, settings: Store<Settings>, opts: { touch: boolean; onDone(): void }): PhotoUI {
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
  const el = h('div', { class: 'bk-photo' }, bar, toast);
  el.hidden = true;
  root.appendChild(el);

  let active = false;
  let shown = false;
  let toastTimer = 0;
  let dragging = false;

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
    if (opts.touch) engine.input.showTouchControls(on);
    if (on) { sync(true); toast.classList.add('is-gone'); }
  };

  const onMove = (e: MouseEvent) => {
    if (!active || opts.touch) return;
    const near = e.clientY > window.innerHeight - 150;
    if (near) setShown(true);
    else if (!dragging && !bar.matches(':hover')) setShown(false);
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
      active = false;
      setShown(false);
      clearTimeout(toastTimer);
      toast.classList.add('is-gone');
      el.hidden = true;
    },
    update() {
      if (active && shown) sync();
    },
  };
}
