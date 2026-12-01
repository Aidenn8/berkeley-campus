/**
 * The centred menu placard (used by the pause menu and by Settings / Help / Credits from the title) and
 * the pages shown in it.
 */
import type { Engine, Quality } from '../engine/types';
import type { World } from '../data/types';
import type { Settings, Store } from '../game/save';
import { SENSITIVITY_MAX, SENSITIVITY_MIN } from '../game/save';
import { button, clock, h, icon, kbd } from './dom';

export interface Page {
  /** Heading shown at the top (sub-pages get a Back button too). */
  title?: string;
  wide?: boolean;
  el: HTMLElement;
  dispose?(): void;
}

export interface Panel {
  readonly el: HTMLElement;
  readonly depth: number;
  readonly isOpen: boolean;
  /** Replaces the whole stack with one page and shows the panel. */
  open(page: Page): void;
  push(page: Page): void;
  /** Goes back one page; closes the panel (calling onEmpty) when at the root. */
  back(): void;
  close(): void;
}

export function createPanel(root: HTMLElement, onEmpty: () => void): Panel {
  const body = h('div', { class: 'bk-panel-body bk-scroll' });
  const el = h('div', { class: 'bk-center bk-placard', attrs: { role: 'dialog', 'aria-modal': 'true' } }, body);
  el.hidden = true;
  root.appendChild(el);
  const stack: Page[] = [];

  const render = () => {
    const page = stack[stack.length - 1];
    body.replaceChildren();
    if (!page) return;
    el.classList.toggle('is-wide', !!page.wide);
    el.setAttribute('aria-label', page.title ?? 'Menu');
    if (page.title) {
      // Back always works: one page up, or out of the panel from its first page.
      const head = h('div', { class: 'bk-head' },
        h('button', { class: 'bk-back', attrs: { type: 'button' }, on: { click: () => panel.back() } }, icon('back'), 'Back'));
      body.append(head, h('h2', { class: 'bk-h1', text: page.title }), h('hr', { class: 'bk-rule' }));
    }
    body.append(page.el);
    body.scrollTop = 0;
  };

  const panel: Panel = {
    el,
    get depth() { return stack.length; },
    get isOpen() { return !el.hidden; },
    open(page) {
      while (stack.length) stack.pop()!.dispose?.();
      stack.push(page);
      el.hidden = false;
      render();
    },
    push(page) {
      stack.push(page);
      el.hidden = false;
      render();
    },
    back() {
      stack.pop()?.dispose?.();
      if (!stack.length) { panel.close(); onEmpty(); return; }
      render();
    },
    close() {
      while (stack.length) stack.pop()!.dispose?.();
      el.hidden = true;
      body.replaceChildren();
    },
  };
  return panel;
}

// Pages ---------------------------------------------------------------------------------------------

export interface PauseHandlers {
  touch: boolean;
  foundLine: () => string;
  resume(): void;
  map(): void;
  photo(): void;
  settings(): void;
  character(): void;
  help(): void;
  credits(): void;
  /** Berkeley Time row: its label ("Berkeley Time", or "Skip this class" during one) and key. */
  berkeleyTime?: { label: string; key?: string; run(): void };
  /** Scooter Chaos rows: start it, or (during a run) ride again and leave. */
  chaos?: { label: string; key?: string; run(): void }[];
}

export function pausePage(hd: PauseHandlers): Page {
  const k = (s: string) => (hd.touch ? null : h('kbd', { text: s }));
  const row = (label: string, fn: () => void, key?: string) =>
    h('li', {}, h('button', { class: 'bk-row', attrs: { type: 'button' }, on: { click: fn } }, label, key ? k(key) : null));
  const resume = h('button', { class: 'bk-button bk-button-primary bk-button-wide', attrs: { type: 'button' }, on: { click: hd.resume } }, 'Resume', hd.touch ? null : h('kbd', { text: 'Esc' }));
  const el = h('div', {},
    h('h2', { class: 'bk-pause-title', text: 'Paused' }),
    h('p', { class: 'bk-pause-sub bk-fact', text: hd.foundLine() }),
    h('div', { attrs: { style: 'margin-top:22px' } }, resume),
    h('ul', { class: 'bk-menu' },
      row('Campus map', hd.map, 'M'),
      ...(hd.chaos ?? []).map((c) => row(c.label, c.run, c.key)),
      hd.berkeleyTime ? row(hd.berkeleyTime.label, hd.berkeleyTime.run, hd.berkeleyTime.key) : null,
      row('Photo mode', hd.photo, 'P'),
      row('Character', hd.character),
      row('Settings', hd.settings),
      row('Help', hd.help),
      row('Credits', hd.credits)),
  );
  return { el };
}

function seg<T extends string>(options: readonly [T, string][], get: () => T, set: (v: T) => void, label: string): HTMLElement & { sync(): void } {
  const wrap = h('div', { class: 'bk-seg', attrs: { role: 'group', 'aria-label': label } }) as unknown as HTMLElement & { sync(): void };
  const btns = options.map(([v, text]) => {
    const b = button(text, '', () => { set(v); wrap.sync(); });
    b.dataset.v = v;
    return b;
  });
  wrap.append(...btns);
  wrap.sync = () => { const cur = get(); for (const b of btns) b.setAttribute('aria-pressed', String(b.dataset.v === cur)); };
  wrap.sync();
  return wrap;
}

function range(min: number, max: number, step: number, value: number, label: string): HTMLInputElement {
  const r = h('input', { class: 'bk-range', attrs: { type: 'range', min: String(min), max: String(max), step: String(step), 'aria-label': label } });
  r.value = String(value);
  const fill = () => r.style.setProperty('--fill', `${((Number(r.value) - min) / (max - min)) * 100}%`);
  r.addEventListener('input', fill);
  fill();
  (r as HTMLInputElement & { refill(): void }).refill = fill;
  // Let go of focus after dragging so game keys (M, P, Esc) keep working.
  r.addEventListener('change', () => r.blur());
  return r;
}

function setRange(r: HTMLInputElement, v: number) {
  r.value = String(v);
  (r as HTMLInputElement & { refill?: () => void }).refill?.();
}

export interface SettingsDeps {
  engine: Engine;
  settings: Store<Settings>;
  onNorthUp(on: boolean): void;
  /** Master volume (0–1) and a one-bell preview; without it there is no volume row. */
  audio?: { readonly volume: number; setVolume(v: number): void; preview(): void } | null;
}

export function settingsPage(d: SettingsDeps): Page {
  const { engine, settings } = d;
  const save = (patch: Partial<Settings>) => settings.update((s) => ({ ...s, ...patch }));
  const set = (label: string, control: HTMLElement | null, note?: string, wide?: HTMLElement) => h('div', { class: 'bk-set' },
    h('span', { class: 'bk-set-label', text: label }), control ?? h('span'), wide ?? null, note ? h('p', { class: 'bk-set-note', text: note }) : null);

  const quality = seg<Quality>([['low', 'Low'], ['medium', 'Medium'], ['high', 'High']], () => engine.quality, (q) => {
    engine.setQuality(q);
    save({ quality: q });
  }, 'Graphics quality');

  const time = range(0, 24, 1 / 12, engine.time.getHours(), 'Berkeley time of day');
  const timeOut = h('span', { class: 'bk-readout' });
  const timeSeg = seg<'live' | 'fixed'>([['live', 'Live'], ['fixed', 'Set']], () => engine.time.mode, (m) => {
    if (m === 'live') { engine.time.setLive(); save({ timeMode: 'live' }); } else {
      engine.time.setHours(Number(time.value)); save({ timeMode: 'fixed', hours: Number(time.value) });
    }
    syncTime();
  }, 'Time mode');
  const syncTime = () => {
    const live = engine.time.mode === 'live';
    if (live) setRange(time, engine.time.getHours());
    time.classList.toggle('is-live', live);
    timeOut.textContent = clock(engine.time.getHours());
    timeSeg.sync();
  };
  time.addEventListener('input', () => {
    const v = Number(time.value);
    engine.time.setHours(v);
    save({ timeMode: 'fixed', hours: v });
    syncTime();
  });
  syncTime();
  const tick = window.setInterval(() => { if (engine.time.mode === 'live') syncTime(); }, 1000);

  const sens = range(SENSITIVITY_MIN, SENSITIVITY_MAX, 0.05, settings.value.sensitivity, 'Look sensitivity');
  const sensOut = h('span', { class: 'bk-readout', text: `${settings.value.sensitivity.toFixed(2)}×` });
  sens.addEventListener('input', () => {
    const v = Number(sens.value);
    engine.setSensitivity(v);
    sensOut.textContent = `${v.toFixed(2)}×`;
    save({ sensitivity: v });
  });

  const invert = seg<'off' | 'on'>([['off', 'Off'], ['on', 'On']], () => (settings.value.invertY ? 'on' : 'off'), (v) => {
    engine.setInvertY(v === 'on'); save({ invertY: v === 'on' });
  }, 'Invert vertical look');
  const north = seg<'turn' | 'north'>([['turn', 'Turns with you'], ['north', 'North up']], () => (settings.value.northUp ? 'north' : 'turn'), (v) => {
    save({ northUp: v === 'north' }); d.onNorthUp(v === 'north');
  }, 'Minimap orientation');
  const sound = seg<'off' | 'on'>([['off', 'Off'], ['on', 'On']], () => (settings.value.sound ? 'on' : 'off'), (v) => save({ sound: v === 'on' }), 'Sound');
  const audio = d.audio;
  let volumeRow: HTMLElement | null = null;
  if (audio) {
    const vol = range(0, 1, 0.05, audio.volume, 'Volume');
    const volOut = h('span', { class: 'bk-readout', text: `${Math.round(audio.volume * 100)}%` });
    vol.addEventListener('input', () => {
      audio.setVolume(Number(vol.value));
      volOut.textContent = `${Math.round(audio.volume * 100)}%`;
    });
    // Hear the level: one strike of the hour bell (only once sound is on).
    vol.addEventListener('change', () => { if (settings.value.sound) audio.preview(); });
    volumeRow = set('Volume', null, undefined, h('div', { class: 'bk-set-wide' }, vol, volOut));
  }

  const el = h('div', {},
    set('Graphics quality', quality, 'Lower runs smoother on phones and older laptops.'),
    set('Berkeley time', timeSeg, 'Live follows the real clock in Berkeley, wherever you are.', h('div', { class: 'bk-set-wide' }, time, timeOut)),
    set('Look sensitivity', null, undefined, h('div', { class: 'bk-set-wide' }, sens, sensOut)),
    set('Invert vertical look', invert),
    set('Minimap', north),
    set('Sound', sound, 'The Campanile strikes the hour, louder the closer you are. Quiet wind, birds and crickets.'),
    volumeRow,
  );
  return { title: 'Settings', el, dispose: () => clearInterval(tick) };
}

export function helpPage(touch: boolean): Page {
  const rows = (items: [HTMLElement[], string][]) => h('dl', { class: 'bk-keys' },
    ...items.flatMap(([keys, text]) => [h('dt', {}, ...keys), h('dd', { text })]));
  const K = (...k: string[]) => k.map(kbd);
  // Gestures and mouse actions are named in plain type; only real keys are drawn as keycaps.
  const word = (t: string) => [h('span', { class: 'bk-gesture', text: t })];
  const keyboard = [
    h('h3', { class: 'bk-h2', text: 'Keyboard and mouse' }),
    rows([
      [K('W', 'A', 'S', 'D'), 'Walk (arrow keys work too)'],
      [word('Mouse'), 'Look around. Click the view first.'],
      [K('Shift'), 'Run'],
      [K('Space'), 'Jump. At a wall, climb; Space again lets go.'],
      [K('E'), 'Get on or off a bike'],
      [word('Scroll'), 'Move the camera in or out'],
      [K('M'), 'Campus map and travel'],
      [K('P'), 'Photo mode'],
      [K('H'), 'Hide or show the HUD (for recording)'],
      [K('T'), 'Berkeley Time: a class starts in 10 minutes. Get there before the bell.'],
      [K('Esc'), 'Pause'],
    ]),
  ];
  const touchRows = [
    h('h3', { class: 'bk-h2', text: 'Touch' }),
    rows([
      [word('Left thumb'), 'Walk. The stick appears where you touch.'],
      [word('Right side'), 'Drag to look around'],
      [word('Pinch'), 'Move the camera in or out'],
      [word('Buttons'), 'Jump, run, and get on a bike'],
      [word('Minimap'), 'Tap for the campus map'],
      [word('Pause'), 'Menu, photo mode and Berkeley Time'],
    ]),
  ];
  const photo = [
    h('h3', { class: 'bk-h2', text: 'Photo mode' }),
    rows(touch
      ? [[word('Drag'), 'Look around'], [word('Tap'), 'Show the time of day and controls']]
      : [[K('W', 'A', 'S', 'D'), 'Fly'], [K('Space', 'C'), 'Up and down'], [K('Shift'), 'Fly faster'], [word('Drag'), 'Look around'], [K('P'), 'Leave photo mode']]),
  ];
  const el = h('div', {}, ...(touch ? [...touchRows, ...photo, ...keyboard] : [...keyboard, ...photo, ...touchRows]));
  return { title: 'Help', el, wide: true };
}

export function creditsPage(world: World): Page {
  // OpenStreetMap credit is required; add it only if the data's own list lacks it.
  const listed = world.meta.attributions.filter((a) => a.trim());
  const attributions = listed.some((a) => /openstreetmap/i.test(a)) ? listed : ['© OpenStreetMap contributors', ...listed];
  const el = h('div', {},
    h('p', { class: 'bk-p', text: 'Berkeley is an unofficial fan project, not affiliated with UC Berkeley. It is a stylised model of the campus built from open data.' }),
    h('h3', { class: 'bk-h2', text: 'Map and terrain data' }),
    h('ul', { class: 'bk-credits-list' }, ...attributions.map((a) => h('li', { text: a }))),
    h('h3', { class: 'bk-h2', text: 'Type' }),
    h('p', { class: 'bk-p', text: 'Cormorant Garamond, EB Garamond and Source Sans 3, under the SIL Open Font License.' }),
    h('h3', { class: 'bk-h2', text: 'Software' }),
    h('p', { class: 'bk-p', text: 'three.js and three-mesh-bvh, under the MIT License.' }),
  );
  return { title: 'Credits', el };
}
