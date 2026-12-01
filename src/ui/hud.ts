/**
 * In-game HUD: the place caption (museum-label style), the minimap with its compass bezel, the key hint
 * that fades after a while, the "click to look" prompt and, on phones, a pause button.
 */
import * as THREE from 'three';
import type { Engine } from '../engine/types';
import type { Place } from '../data/types';
import type { FoundPlaces } from '../game/places';
import { MAP, cameraHeading, drawFoundDot, drawPlayer, type CampusMap } from './mapdraw';
import { h, icon, kbd } from './dom';
import { drawClassArrow, drawClassMark, type ClassTarget } from './berkeleyTime';

export interface HudOptions {
  touch: boolean;
  northUp: boolean;
  onMap(): void;
  onPause(): void;
  /** Berkeley Time destination to mark on the minimap (an edge arrow when it is off the disc). */
  classTarget?(): ClassTarget | null;
}

export interface Hud {
  readonly el: HTMLElement;
  show(on: boolean): void;
  caption(place: Place, found?: { count: number; total: number }): void;
  /** Shows the controls hint again (it fades by itself). */
  hints(): void;
  /** Per frame; `playing` controls the click-to-look prompt. */
  update(dt: number, playing: boolean): void;
  /** Hides every HUD element (for recording clips); the world-anchored chaos pop-ups stay. */
  setClean(on: boolean): void;
  readonly clean: boolean;
  refreshFound(): void;
  setNorthUp(on: boolean): void;
  dispose(): void;
}

const CAPTION_HOLD_MS = 5200;
const HINT_MS = 16_000;
/** The click-to-look pill shows for at most this long per stretch without the mouse captured, s. */
const LOOK_HOLD = 5;

/**
 * Whether the click-to-look pill shows: only in the follow camera while playing without the mouse captured,
 * after a short delay, for at most LOOK_HOLD seconds, and never again once the mouse has been captured.
 */
export function lookPillOn(unlockedFor: number, everLocked: boolean, followCam: boolean): boolean {
  return followCam && !everLocked && unlockedFor > 0.8 && unlockedFor < 0.8 + LOOK_HOLD;
}

export function createHud(root: HTMLElement, engine: Engine, map: CampusMap, found: FoundPlaces, opts: HudOptions): Hud {
  const el = h('div', { class: 'bk-hud is-off', attrs: { 'aria-hidden': 'true' } });

  // Caption ---------------------------------------------------------------------------------------
  const capName = h('p', { class: 'bk-caption-name' });
  const capFact = h('p', { class: 'bk-caption-fact bk-fact' });
  const capNew = h('p', { class: 'bk-caption-new' });
  const cap = h('div', { class: 'bk-caption', attrs: { role: 'status', 'aria-live': 'polite' } },
    capName, h('div', { class: 'bk-caption-rule' }), capFact, capNew);
  let capTimer = 0, capSwap = 0;
  const showCaption = (p: Place, info?: { count: number; total: number }) => {
    capName.textContent = p.name;
    capFact.textContent = p.caption;
    capNew.textContent = info ? `Added to your map, ${info.count} of ${info.total}` : '';
    capNew.hidden = !info;
    cap.classList.add('is-on');
    clearTimeout(capTimer);
    capTimer = window.setTimeout(() => cap.classList.remove('is-on'), CAPTION_HOLD_MS);
  };

  // Minimap ---------------------------------------------------------------------------------------
  const mmCanvas = h('canvas');
  const mm = h('button', { class: 'bk-minimap', attrs: { type: 'button', 'aria-label': 'Open the campus map' }, on: { click: () => opts.onMap() } }, mmCanvas);
  const mctx = mmCanvas.getContext('2d');
  let northUp = opts.northUp;
  const RANGE = opts.touch ? 115 : 130; // metres from centre to edge of the map disc
  const CR = 420; // cache half-size, metres
  let cache: HTMLCanvasElement | null = null;
  let cacheX = 0, cacheZ = 0, cacheScale = 0, cacheDpr = 0;
  let mmAcc = 1;
  const dir = new THREE.Vector3();
  // Found places for the gold dots, refreshed when one is found (not filtered again on every redraw).
  let foundList = found.list();

  const renderCache = (x: number, z: number, scale: number, dpr: number) => {
    const side = Math.ceil(2 * CR * scale * dpr);
    cache ??= document.createElement('canvas');
    if (cache.width !== side) { cache.width = side; cache.height = side; }
    const c = cache.getContext('2d');
    if (!c) return;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.fillStyle = MAP.ground;
    c.fillRect(0, 0, side, side);
    map.draw(c, { cx: x, cz: z, scale, rot: 0, w: 2 * CR * scale, h: 2 * CR * scale });
    cacheX = x; cacheZ = z; cacheScale = scale; cacheDpr = dpr;
  };

  const drawMinimap = () => {
    if (!mctx) return;
    const S = mm.clientWidth || 168;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const px = Math.round(S * dpr);
    if (mmCanvas.width !== px) { mmCanvas.width = px; mmCanvas.height = px; }
    const B = Math.round(S * (S < 140 ? 0.1 : 0.085));
    const r = S / 2 - B;
    const scale = r / RANGE;
    const p = engine.player.position;
    if (!cache || cacheScale !== scale || cacheDpr !== dpr || Math.hypot(p.x - cacheX, p.z - cacheZ) > CR - RANGE * 1.6) {
      renderCache(p.x, p.z, scale, dpr);
    }
    engine.camera.getWorldDirection(dir);
    const heading = cameraHeading(dir.x, dir.z);
    const rot = northUp ? 0 : -heading;
    const c = mctx;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, S, S);
    // Map disc.
    c.save();
    c.beginPath();
    c.arc(S / 2, S / 2, r, 0, Math.PI * 2);
    c.clip();
    c.fillStyle = MAP.ground;
    c.fillRect(0, 0, S, S);
    c.translate(S / 2, S / 2);
    c.rotate(rot);
    if (cache) c.drawImage(cache, (cacheX - CR - p.x) * scale, (cacheZ - CR - p.z) * scale, 2 * CR * scale, 2 * CR * scale);
    for (const fp of foundList) {
      const dx = (fp.center[0] - p.x) * scale, dz = (fp.center[1] - p.z) * scale;
      if (Math.hypot(dx, dz) > r + 6) continue;
      drawFoundDot(c, dx, dz, 3.2);
    }
    const ct = opts.classTarget?.();
    if (ct) {
      const dx = (ct.x - p.x) * scale, dz = (ct.z - p.z) * scale;
      if (Math.hypot(dx, dz) < r - 9) drawClassMark(c, dx, dz, 4.6);
      else drawClassArrow(c, 0, 0, r - 8, Math.atan2(dx, -dz), 6.5);
    }
    c.restore();
    drawPlayer(c, S / 2, S / 2, -engine.player.yaw + rot, heading + rot, opts.touch ? 6.5 : 7.5);
    // Bezel: granite ring, gold hairlines, cardinal letters turning with the map.
    c.save();
    c.beginPath();
    c.arc(S / 2, S / 2, S / 2 - 0.5, 0, Math.PI * 2);
    c.arc(S / 2, S / 2, r, 0, Math.PI * 2, true);
    c.fillStyle = MAP.granite;
    c.fill();
    c.lineWidth = 1;
    c.strokeStyle = MAP.gold;
    c.beginPath(); c.arc(S / 2, S / 2, S / 2 - 1.5, 0, Math.PI * 2); c.stroke();
    c.beginPath(); c.arc(S / 2, S / 2, r + 0.5, 0, Math.PI * 2); c.stroke();
    const fs = Math.max(9, Math.round(B * 0.82));
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    const rr = r + B / 2;
    ['N', 'E', 'S', 'W'].forEach((L, i) => {
      const a = rot + (i * Math.PI) / 2;
      const x = S / 2 + Math.sin(a) * rr, y = S / 2 - Math.cos(a) * rr;
      c.font = `${L === 'N' ? 600 : 500} ${fs}px "EB Garamond", Georgia, serif`;
      c.fillStyle = L === 'N' ? MAP.gold : MAP.ink;
      c.fillText(L, x, y + 0.5);
    });
    c.fillStyle = MAP.ink;
    for (let i = 0; i < 4; i++) {
      const a = rot + Math.PI / 4 + (i * Math.PI) / 2;
      c.beginPath();
      c.arc(S / 2 + Math.sin(a) * rr, S / 2 - Math.cos(a) * rr, 1.1, 0, Math.PI * 2);
      c.fill();
    }
    c.restore();
  };

  // Hints -----------------------------------------------------------------------------------------
  const item = (keys: string[], label: string) => h('span', {}, ...keys.map(kbd), label);
  const hint = h('div', { class: 'bk-hint is-gone' },
    item(['W', 'A', 'S', 'D'], 'Move'), item(['Shift'], 'Run'), item(['Space'], 'Jump, climb'), item(['E'], 'Bike'),
    item(['M'], 'Map'), item(['T'], 'Class'), item(['P'], 'Photo'), item(['Esc'], 'Pause'));
  const touchHint = h('div', { class: 'bk-touchhint is-gone', text: 'Walk with your left thumb. Drag on the right to look around.' });
  const look = h('div', { class: 'bk-look', text: 'Click to look around' });
  const pauseBtn = h('button', { class: 'bk-round bk-pausebtn', attrs: { type: 'button', 'aria-label': 'Pause' }, on: { click: () => opts.onPause() } }, icon('pause'));
  let hintTimer = 0;
  let unlockedFor = 0;
  let everLocked = false;
  let hintsShown = false;
  let clean = false;

  if (opts.touch) el.append(cap, mm, touchHint, pauseBtn);
  else el.append(cap, mm, hint, look);
  root.appendChild(el);

  // Buildings of found places turn gold: the shared map is refreshed by the UI; drop the cached disc here.
  const unsubFound = found.onChange(() => { cache = null; foundList = found.list(); });

  return {
    el,
    show(on) {
      el.classList.toggle('is-off', !on);
      if (on) mmAcc = 1;
    },
    caption(p, info) {
      if (cap.classList.contains('is-on')) {
        cap.classList.remove('is-on');
        clearTimeout(capSwap);
        capSwap = window.setTimeout(() => showCaption(p, info), 700);
      } else showCaption(p, info);
    },
    hints() {
      // Once per session: the keys are in the pause menu's help page after that.
      if (hintsShown) return;
      hintsShown = true;
      const target = opts.touch ? touchHint : hint;
      target.classList.remove('is-gone');
      clearTimeout(hintTimer);
      hintTimer = window.setTimeout(() => target.classList.add('is-gone'), opts.touch ? 8000 : HINT_MS);
    },
    update(dt, playing) {
      mmAcc += dt;
      if (mmAcc >= 1 / 30) { mmAcc = 0; drawMinimap(); }
      if (!opts.touch) {
        const locked = document.pointerLockElement === engine.renderer.domElement;
        if (locked) everLocked = true;
        unlockedFor = playing && !locked ? unlockedFor + dt : 0;
        look.classList.toggle('is-on', lookPillOn(unlockedFor, everLocked, engine.cameraRig.mode === 'follow'));
      }
    },
    setClean(on) {
      clean = on;
      root.classList.toggle('bk-clean', on);
    },
    get clean() { return clean; },
    refreshFound() { cache = null; },
    setNorthUp(on) { northUp = on; },
    dispose() {
      clearTimeout(capTimer); clearTimeout(capSwap); clearTimeout(hintTimer);
      unsubFound();
      el.remove();
    },
  };
}
