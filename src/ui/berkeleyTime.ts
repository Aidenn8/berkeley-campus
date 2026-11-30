/**
 * Berkeley Time on screen: a class clock in the HUD (a little wall clock, "10:03 · class at 10:10", the
 * building, and which way and how far it is), a museum-label announcement when class is called and when the
 * bell rings, a result placard on arrival, the gold beacon over the building, and the marker the minimap
 * and campus map draw. Sounds go through the game audio (tick in the last 30 s, bells).
 *
 * The run itself (clock, arrival, saves) is src/game/berkeleyTime.ts.
 */
import './berkeleyTime.css';
import type { Engine } from '../engine/types';
import type { World } from '../data/types';
import type { GameAudio } from '../game/audio';
import type { Store } from '../game/save';
import {
  RUN_SECONDS, TICK_FROM, classStore, createBerkeleyTime, formatGameTime, gameMinutes, spareText,
  type BerkeleyTime, type ClassRecord, type RunResult,
} from '../game/berkeleyTime';
import { createBeacon } from './berkeleyTimeBeacon';
import { MAP } from './mapdraw';
import { button, h } from './dom';

/** The class destination as the maps see it. */
export interface ClassTarget {
  x: number;
  z: number;
  name: string;
  /** One line for the campus map: where class is and that travel is closed. */
  note: string;
}

export interface BerkeleyTimeUI {
  readonly run: BerkeleyTime;
  /** A run is in progress (before or after the bell). */
  readonly active: boolean;
  /** The destination for the maps, or null. */
  target(): ClassTarget | null;
  /** Calls a class (also "next class"). False when no class building fits. */
  start(): boolean;
  /** Ends a run in progress. */
  cancel(): void;
  /** The T key while playing: call a class, or say again where it is. */
  key(): void;
  /** Per frame. `running`: the game is being played (not paused, no menu, map or photo mode). */
  update(dt: number, running: boolean): void;
  dispose(): void;
}

export interface BerkeleyTimeDeps {
  touch: boolean;
  audio: GameAudio | null;
  store?: Store<ClassRecord>;
}

const NOTE_MS = 5200;
const RESULT_S = 16;
const WINDS = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'];

/** Clockwise-from-north bearing from (x, z) to (tx, tz). */
const bearing = (x: number, z: number, tx: number, tz: number) => Math.atan2(tx - x, -(tz - z));
const wind = (b: number) => WINDS[((Math.round(b / (Math.PI / 4)) % 8) + 8) % 8];

export function formatDistance(m: number): string {
  if (m >= 995) return `${(m / 1000).toFixed(1)} km`;
  return `${Math.max(5, Math.round(m / (m < 100 ? 5 : 10)) * (m < 100 ? 5 : 10))} m`;
}

// Map markers ---------------------------------------------------------------------------------------

/** The class destination on a map: a soft gold halo, an ink ring and a gold centre. */
export function drawClassMark(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, r * 2.1, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(210, 178, 107, 0.32)';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = MAP.paper;
  ctx.fill();
  ctx.lineWidth = Math.max(1.6, r * 0.32);
  ctx.strokeStyle = MAP.ink;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x, y, r * 0.46, 0, Math.PI * 2);
  ctx.fillStyle = MAP.gold;
  ctx.fill();
  ctx.restore();
}

/** A gold arrowhead at distance `dist` from (cx, cy), pointing outward at `angle` (clockwise from up). */
export function drawClassArrow(ctx: CanvasRenderingContext2D, cx: number, cy: number, dist: number, angle: number, size: number): void {
  ctx.save();
  ctx.translate(cx + Math.sin(angle) * dist, cy - Math.cos(angle) * dist);
  ctx.rotate(angle);
  ctx.beginPath();
  ctx.moveTo(0, -size);
  ctx.lineTo(size * 0.82, size * 0.62);
  ctx.lineTo(0, size * 0.22);
  ctx.lineTo(-size * 0.82, size * 0.62);
  ctx.closePath();
  ctx.lineJoin = 'round';
  ctx.lineWidth = Math.max(1.5, size * 0.26);
  ctx.strokeStyle = MAP.ink;
  ctx.stroke();
  ctx.fillStyle = MAP.gold2;
  ctx.fill();
  ctx.restore();
}

// The clock face ------------------------------------------------------------------------------------

function clockFace(): { el: SVGSVGElement; set(hours12: number, minute: number): void } {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 40 40');
  svg.setAttribute('class', 'bk-class-face');
  svg.setAttribute('aria-hidden', 'true');
  const add = (tag: string, attrs: Record<string, string | number>) => {
    const e = document.createElementNS(ns, tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
    svg.appendChild(e);
    return e;
  };
  add('circle', { cx: 20, cy: 20, r: 18.4, class: 'bk-face-rim' });
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2, long = i % 3 === 0;
    const r0 = long ? 13.2 : 14.6, r1 = 16.4;
    add('line', {
      x1: (20 + Math.sin(a) * r0).toFixed(2), y1: (20 - Math.cos(a) * r0).toFixed(2),
      x2: (20 + Math.sin(a) * r1).toFixed(2), y2: (20 - Math.cos(a) * r1).toFixed(2),
      class: long ? 'bk-face-tick is-long' : 'bk-face-tick',
    });
  }
  const hour = add('line', { x1: 20, y1: 21.5, x2: 20, y2: 11.5, class: 'bk-face-hour' });
  const min = add('line', { x1: 20, y1: 22.5, x2: 20, y2: 6.2, class: 'bk-face-min' });
  add('circle', { cx: 20, cy: 20, r: 1.7, class: 'bk-face-pin' });
  return {
    el: svg,
    set(h12, m) {
      hour.setAttribute('transform', `rotate(${(((h12 % 12) + m / 60) * 30).toFixed(2)} 20 20)`);
      min.setAttribute('transform', `rotate(${(m * 6).toFixed(2)} 20 20)`);
    },
  };
}

const arrowSvg = () => {
  const t = document.createElement('template');
  t.innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M8 1.6 13 13.4 8 10.6 3 13.4Z" fill="currentColor" stroke="#182740" stroke-width="1.1" stroke-linejoin="round"/></svg>';
  return t.content.firstElementChild as SVGSVGElement;
};

// The UI ----------------------------------------------------------------------------------------------

export function createBerkeleyTimeUI(parent: HTMLElement, uiRoot: HTMLElement, engine: Engine, world: World, deps: BerkeleyTimeDeps): BerkeleyTimeUI {
  const store = deps.store ?? classStore();
  const run = createBerkeleyTime(world.places, store);
  const beacon = createBeacon(engine, world);
  const audio = deps.audio;

  // Class clock (HUD) -------------------------------------------------------------------------------
  const face = clockFace();
  const now = h('span', { class: 'bk-class-now' });
  const at = h('span', { class: 'bk-class-at bk-fact' });
  const name = h('p', { class: 'bk-class-name' });
  const arrow = arrowSvg();
  const dist = h('span', { class: 'bk-class-dist' });
  const bar = h('i', { class: 'bk-class-bar' });
  const card = h('div', { class: 'bk-class', attrs: { role: 'timer', 'aria-label': 'Berkeley Time' } },
    face.el,
    h('div', { class: 'bk-class-body' }, h('p', { class: 'bk-class-time' }, now, at), name, h('p', { class: 'bk-class-dir' }, arrow, dist)),
    bar);
  card.hidden = true;

  // Announcement (museum-label style, where place captions appear) ------------------------------------
  const noteKick = h('p', { class: 'bk-class-kicker' });
  const noteName = h('p', { class: 'bk-class-note-name' });
  const noteLine = h('p', { class: 'bk-class-note-line' });
  const note = h('div', { class: 'bk-class-note', attrs: { role: 'status', 'aria-live': 'polite' } },
    noteKick, noteName, h('div', { class: 'bk-class-note-rule' }), noteLine);

  // Result placard ---------------------------------------------------------------------------------
  const resKick = h('p', { class: 'bk-class-kicker' });
  const resHead = h('h2', { class: 'bk-class-result-head' });
  const resLine = h('p', { class: 'bk-class-result-line' });
  const stat = (label: string) => {
    const dd = h('dd');
    return { el: h('div', {}, h('dt', { text: label }), dd), dd };
  };
  const sTime = stat('Time'), sBest = stat('Best'), sStreak = stat('On time in a row');
  const next = button('Next class', 'bk-button bk-button-primary', () => { start(); });
  if (!deps.touch) next.append(h('kbd', { text: 'T' }));
  const done = button('Done', 'bk-button bk-button-line', () => hideResult());
  const result = h('div', { class: 'bk-placard bk-class-result', attrs: { role: 'dialog', 'aria-label': 'Berkeley Time result' } },
    resKick, resHead, resLine,
    h('dl', { class: 'bk-class-stats' }, sTime.el, sBest.el, sStreak.el),
    h('div', { class: 'bk-class-actions' }, next, done));

  parent.append(card, note, result);

  // State ---------------------------------------------------------------------------------------------
  let noteTimer = 0;
  let resultLeft = 0;
  const showing = { note: false, result: false };
  let lastNow = '', lastAt = '', lastDist = '', lastName = '';
  let urgent = false, late = false;
  let dirAcc = 1;

  const syncShowing = () => uiRoot.classList.toggle('bk-class-showing', showing.note || showing.result);

  const showNote = (kicker: string, title: string, line: string) => {
    noteKick.textContent = kicker;
    noteName.textContent = title;
    noteLine.textContent = line;
    note.classList.add('is-on');
    showing.note = true;
    syncShowing();
    clearTimeout(noteTimer);
    noteTimer = window.setTimeout(() => {
      note.classList.remove('is-on');
      showing.note = false;
      syncShowing();
    }, NOTE_MS);
  };
  const hideNote = () => {
    clearTimeout(noteTimer);
    note.classList.remove('is-on');
    showing.note = false;
    syncShowing();
  };

  const hideResult = () => {
    result.classList.remove('is-on');
    showing.result = false;
    resultLeft = 0;
    syncShowing();
    // Keep keyboard focus off the hidden buttons.
    if (result.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
  };

  const where = () => {
    const p = engine.player.position, d = run.place!;
    const m = Math.hypot(d.center[0] - p.x, d.center[1] - p.z);
    return { m, dir: wind(bearing(p.x, p.z, d.center[0], d.center[1])) };
  };

  const showCard = (on: boolean) => {
    if (on) { card.hidden = false; requestAnimationFrame(() => card.classList.add('is-on')); } else {
      card.classList.remove('is-on');
      card.hidden = true;
    }
  };

  function start(): boolean {
    hideResult();
    const p = engine.player.position;
    const place = run.start({ x: p.x, z: p.z }, engine.env.hours);
    if (!place) {
      showNote('Berkeley Time', 'No class nearby', 'Walk toward the middle of campus and try again.');
      return false;
    }
    urgent = false; late = false;
    lastNow = lastAt = lastDist = lastName = '';
    card.classList.remove('is-urgent', 'is-late');
    refresh(true);
    showCard(true);
    beacon.show(place);
    const { m, dir } = where();
    const streak = store.value.streak;
    showNote(streak > 0 ? `Berkeley Time · ${streak} on time in a row` : 'Berkeley Time', place.name,
      `Your class starts in 10 minutes. ${formatDistance(m)} to the ${dir}.`);
    return true;
  }

  function cancel() {
    if (!run.cancel()) return;
    hideNote();
    showCard(false);
    beacon.show(null);
  }

  function showResult(r: RunResult) {
    hideNote();
    showCard(false);
    beacon.show(null);
    resKick.textContent = r.place.name;
    resHead.textContent = r.onTime ? 'On time.' : 'Late.';
    resLine.textContent = r.onTime
      ? `In your seat at ${r.arrivedAt}, ${spareText(r)}.`
      : `You slipped in at ${r.arrivedAt}, ${spareText(r)}.`;
    sTime.dd.textContent = formatGameTime(r.elapsed);
    sBest.dd.replaceChildren(r.newBest
      ? h('span', { class: 'bk-class-new', text: r.previousBest === null ? 'First try' : 'New best' })
      : formatGameTime(r.previousBest ?? r.elapsed));
    sStreak.dd.textContent = String(r.streak);
    result.classList.toggle('is-late', !r.onTime);
    result.classList.add('is-on');
    showing.result = true;
    resultLeft = RESULT_S;
    syncShowing();
  }

  /** Updates the class clock text, hands, bar and direction (text only when it changes). */
  function refresh(force = false) {
    const place = run.place;
    if (!place) return;
    const t = run.clock();
    if (t !== lastNow || force) { now.textContent = t; lastNow = t; }
    const a = run.remaining > 0 ? `class at ${run.classTime()}` : `class began ${run.classTime()}`;
    if (a !== lastAt) { at.textContent = a; lastAt = a; }
    if (place.name !== lastName) { name.textContent = place.name; name.title = place.name; lastName = place.name; }
    const m = (run.startHour * 60 + gameMinutes(run.elapsed)) % 60;
    const h12 = Math.floor(run.startHour + gameMinutes(run.elapsed) / 60) % 12;
    face.set(h12, m);
    bar.style.transform = `scaleX(${Math.max(0, run.remaining / RUN_SECONDS).toFixed(4)})`;
    const nowUrgent = run.remaining <= TICK_FROM && run.remaining > 0;
    if (nowUrgent !== urgent) { urgent = nowUrgent; card.classList.toggle('is-urgent', urgent); }
    const nowLate = run.remaining <= 0;
    if (nowLate !== late) { late = nowLate; card.classList.toggle('is-late', late); }
    const cam = engine.camera.matrixWorld.elements;
    const heading = Math.atan2(-cam[8], cam[10]);
    const p = engine.player.position;
    const b = bearing(p.x, p.z, place.center[0], place.center[1]);
    arrow.style.transform = `rotate(${(((b - heading) * 180) / Math.PI).toFixed(1)}deg)`;
    if (dirAcc >= 0.25 || force) {
      dirAcc = 0;
      const d = `${formatDistance(Math.hypot(place.center[0] - p.x, place.center[1] - p.z))} ${wind(b)}`;
      if (d !== lastDist) { dist.textContent = d; lastDist = d; }
    }
  }

  return {
    run,
    get active() { return run.active; },
    target() {
      const p = run.active ? run.place : null;
      if (!p) return null;
      return {
        x: p.center[0], z: p.center[1], name: p.name,
        note: run.remaining > 0
          ? `Class at ${run.classTime()} in ${p.name}. No fast travel until you get there.`
          : `Class began at ${run.classTime()} in ${p.name}. No fast travel until you get there.`,
      };
    },
    start,
    cancel,
    key() {
      if (!run.active) { start(); return; }
      const { m, dir } = where();
      showNote(`Class at ${run.classTime()}`, run.place!.name, `${formatDistance(m)} to the ${dir}.`);
    },
    update(dt, running) {
      beacon.update(dt);
      if (resultLeft > 0 && running) {
        resultLeft -= dt;
        if (resultLeft <= 0) hideResult();
      }
      if (!run.active) return;
      const p = engine.player.position;
      for (const e of run.update(dt, { x: p.x, z: p.z }, !running)) {
        if (e.type === 'tick') audio?.tick(e.left);
        else if (e.type === 'bell') {
          audio?.classBell();
          const { m, dir } = where();
          showNote(run.classTime(), 'Class has started', `Slip in late: ${run.place!.name} is ${formatDistance(m)} to the ${dir}.`);
        } else if (e.type === 'arrive') {
          audio?.arrival(e.result.onTime);
          showResult(e.result);
          return;
        }
      }
      dirAcc += dt;
      refresh();
    },
    dispose() {
      clearTimeout(noteTimer);
      beacon.dispose();
      uiRoot.classList.remove('bk-class-showing');
      card.remove(); note.remove(); result.remove();
    },
  };
}
