/**
 * Input: keyboard, mouse look (pointer lock, with drag-to-look as a fallback), wheel zoom, and touch
 * (left virtual joystick, right-side drag to look, pinch zoom, jump / run / bike buttons).
 *
 * Losing focus (window blur, hidden tab, pointer lock lost) releases everything that is held and fires
 * onPause, so a key held during alt-tab never keeps the player walking.
 */
import type { Input } from './types';

export type HeldAction = 'forward' | 'back' | 'left' | 'right' | 'sprint' | 'jump' | 'up' | 'down';
export type PressAction = 'jump' | 'bike';

const KEYMAP: Record<string, HeldAction> = {
  KeyW: 'forward', ArrowUp: 'forward',
  KeyS: 'back', ArrowDown: 'back',
  KeyA: 'left', ArrowLeft: 'left',
  KeyD: 'right', ArrowRight: 'right',
  ShiftLeft: 'sprint', ShiftRight: 'sprint',
  Space: 'jump',
  KeyQ: 'down', KeyC: 'down', ControlLeft: 'down',
};
/** Keys whose default browser action (scrolling) we suppress while playing. */
const PREVENT = new Set(['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);

export interface InputImpl extends Input {
  /** Releases everything and fires the pause handlers (e.g. when the GPU context is lost). */
  forcePause(): void;
  /** Combined keyboard + joystick move: x = right, y = forward, length ≤ 1. */
  move(out: { x: number; y: number }): { x: number; y: number };
  held(a: HeldAction): boolean;
  /** True once per press. */
  consumePressed(a: PressAction): boolean;
  /** Look movement since the last call, in CSS pixels (sensitivity not applied). */
  consumeLook(out: { x: number; y: number }): { x: number; y: number };
  /** Zoom since the last call: > 0 zooms out. Wheel pixels, pinch converted to the same scale. */
  consumeZoom(): number;
  /** performance.now() of the last look input (for camera auto-follow). */
  readonly lastLookAt: number;
  readonly pointerLocked: boolean;
  dispose(): void;
}

export interface InputOptions {
  win?: Window;
  /** Force touch mode on or off (default: detect a coarse primary pointer). */
  touch?: boolean;
  /** Where the touch overlay goes (default: the canvas parent, or body). */
  overlayParent?: HTMLElement;
}

const TEXT_INPUTS = new Set(['', 'text', 'search', 'email', 'number', 'password', 'url', 'tel']);

/** Only text entry swallows game keys: a focused slider, checkbox or button must not block Escape/M/P. */
export function isTyping(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null;
  if (!el || typeof el.tagName !== 'string') return false;
  const tag = el.tagName;
  if (tag === 'INPUT') return TEXT_INPUTS.has(((el as HTMLInputElement).type || '').toLowerCase());
  return tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable === true;
}

export function createInput(canvas: HTMLCanvasElement, opts: InputOptions = {}): InputImpl {
  const win = opts.win ?? window;
  const doc = win.document;
  const now = () => (win.performance ?? performance).now();
  let detectedTouch = false;
  try {
    detectedTouch = !!win.matchMedia?.('(pointer: coarse)').matches || (win.navigator.maxTouchPoints > 0 && !win.matchMedia?.('(pointer: fine)').matches);
  } catch { /* ignore */ }
  const isTouch = opts.touch ?? detectedTouch;

  const keys = new Set<string>();
  const pressed: Record<PressAction, boolean> = { jump: false, bike: false };
  const touchHeld: Partial<Record<HeldAction, boolean>> = {};
  const joy = { x: 0, y: 0, id: -1, ox: 0, oy: 0 };
  let lookX = 0, lookY = 0, zoom = 0, lastLookAt = -1e9;
  let enabled = true;
  let wasLocked = false;
  let dragId = -1, dragX = 0, dragY = 0;
  let mouseDrag = false;
  const pauseFns = new Set<() => void>();
  const keyFns = new Set<(code: string) => void>();
  let lastPauseAt = -1e9;
  const disposers: (() => void)[] = [];

  const on = <K extends string>(target: EventTarget, type: K, fn: (e: Event) => void, o?: AddEventListenerOptions) => {
    target.addEventListener(type, fn, o);
    disposers.push(() => target.removeEventListener(type, fn, o));
  };

  function releaseAll() {
    keys.clear();
    pressed.jump = false; pressed.bike = false;
    for (const k of Object.keys(touchHeld) as HeldAction[]) touchHeld[k] = false;
    joy.x = 0; joy.y = 0; joy.id = -1;
    lookX = 0; lookY = 0; zoom = 0;
    dragId = -1; mouseDrag = false;
    pinch.clear();
    overlay?.reset();
  }

  function firePause() {
    const t = now();
    if (t - lastPauseAt < 150) return; // Escape + pointer-lock loss arrive together
    lastPauseAt = t;
    for (const fn of [...pauseFns]) fn();
  }

  function lose() { releaseAll(); firePause(); }

  // Keyboard ---------------------------------------------------------------------------------------
  on(win, 'keydown', (ev) => {
    const e = ev as KeyboardEvent;
    if (isTyping(e.target)) return;
    const code = e.code;
    // macOS sends no keyup for keys released while Cmd is held (screenshots, app switching): drop
    // everything held instead of leaving the player walking, and ignore Cmd shortcuts as game keys.
    if (e.metaKey || code === 'MetaLeft' || code === 'MetaRight') { releaseAll(); return; }
    if (!e.repeat) for (const fn of [...keyFns]) fn(code);
    if (code === 'Escape') { releaseAll(); firePause(); return; }
    if (PREVENT.has(code)) e.preventDefault();
    if (e.repeat) return;
    keys.add(code);
    if (!enabled) return;
    if (code === 'Space') pressed.jump = true;
    if (code === 'KeyE') pressed.bike = true;
  });
  on(win, 'keyup', (ev) => {
    const code = (ev as KeyboardEvent).code;
    if (code === 'MetaLeft' || code === 'MetaRight') { releaseAll(); return; }
    keys.delete(code);
  });
  on(win, 'blur', lose);
  on(doc, 'visibilitychange', () => { if (doc.visibilityState === 'hidden') lose(); });

  // Mouse / pointer lock ----------------------------------------------------------------------------
  on(doc, 'pointerlockchange', () => {
    const locked = doc.pointerLockElement === canvas;
    if (wasLocked && !locked) lose();
    wasLocked = locked;
  });
  on(doc, 'mousemove', (ev) => {
    const e = ev as MouseEvent;
    if (!enabled) return;
    if (doc.pointerLockElement === canvas || mouseDrag) {
      lookX += e.movementX || 0;
      lookY += e.movementY || 0;
      lastLookAt = now();
    }
  });
  on(canvas, 'mousedown', (ev) => {
    const e = ev as MouseEvent;
    if (e.button === 0 && doc.pointerLockElement !== canvas) mouseDrag = true;
  });
  on(win, 'mouseup', () => { mouseDrag = false; });
  on(canvas, 'wheel', (ev) => {
    const e = ev as WheelEvent;
    e.preventDefault();
    if (!enabled) return;
    const scale = e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 400 : 1;
    zoom += e.deltaY * scale;
  }, { passive: false });
  on(canvas, 'contextmenu', (e) => e.preventDefault());

  // Touch (look drag + pinch on the canvas; joystick and buttons live in the overlay) ---------------
  const pinch = new Map<number, { x: number; y: number }>();
  let pinchDist = 0;
  const pinchDistance = () => {
    const pts = [...pinch.values()];
    return pts.length < 2 ? 0 : Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
  };
  on(canvas, 'pointerdown', (ev) => {
    const e = ev as PointerEvent;
    if (e.pointerType !== 'touch') return;
    pinch.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch.size === 2) { pinchDist = pinchDistance(); dragId = -1; return; }
    if (dragId === -1 && pinch.size === 1) { dragId = e.pointerId; dragX = e.clientX; dragY = e.clientY; }
    try { canvas.setPointerCapture(e.pointerId); } catch { /* jsdom */ }
  });
  on(canvas, 'pointermove', (ev) => {
    const e = ev as PointerEvent;
    if (e.pointerType !== 'touch') return;
    if (pinch.has(e.pointerId)) pinch.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (!enabled) return;
    if (pinch.size >= 2) {
      const d = pinchDistance();
      if (pinchDist > 0 && d > 0) zoom += (pinchDist - d) * 2.5;
      pinchDist = d;
      return;
    }
    if (e.pointerId === dragId) {
      lookX += (e.clientX - dragX) * 1.6;
      lookY += (e.clientY - dragY) * 1.6;
      dragX = e.clientX; dragY = e.clientY;
      lastLookAt = now();
    }
  });
  const endTouch = (ev: Event) => {
    const e = ev as PointerEvent;
    pinch.delete(e.pointerId);
    if (e.pointerId === dragId) dragId = -1;
    if (pinch.size < 2) pinchDist = 0;
  };
  on(canvas, 'pointerup', endTouch);
  on(canvas, 'pointercancel', endTouch);

  // Touch overlay ------------------------------------------------------------------------------------
  let overlay: TouchOverlay | null = null;
  function ensureOverlay(): TouchOverlay {
    if (!overlay) {
      overlay = createTouchOverlay(doc, opts.overlayParent ?? canvas.parentElement ?? doc.body, {
        joystick(x, y) { joy.x = x; joy.y = y; },
        hold(a, on) { touchHeld[a] = on; if (on && a === 'jump' && enabled) pressed.jump = true; },
        press(a) { if (enabled) pressed[a] = true; },
      });
    }
    return overlay;
  }

  const input: InputImpl = {
    get enabled() { return enabled; },
    set enabled(v: boolean) {
      enabled = v;
      if (!v) { pressed.jump = false; pressed.bike = false; lookX = 0; lookY = 0; zoom = 0; }
    },
    isTouch,
    get lastLookAt() { return lastLookAt; },
    get pointerLocked() { return doc.pointerLockElement === canvas; },
    onPause(fn) { pauseFns.add(fn); return () => pauseFns.delete(fn); },
    onKey(fn) { keyFns.add(fn); return () => keyFns.delete(fn); },
    requestPointerLock() {
      if (isTouch) return;
      try {
        const r = canvas.requestPointerLock?.() as unknown;
        if (r && typeof (r as Promise<void>).catch === 'function') (r as Promise<void>).catch(() => { /* denied: drag-look still works */ });
      } catch { /* not supported */ }
    },
    showTouchControls(show) { if (show || overlay) ensureOverlay().show(show); },
    releaseAll,
    forcePause: lose,
    move(out) {
      if (!enabled) { out.x = 0; out.y = 0; return out; }
      let x = (input.held('right') ? 1 : 0) - (input.held('left') ? 1 : 0) + joy.x;
      let y = (input.held('forward') ? 1 : 0) - (input.held('back') ? 1 : 0) + joy.y;
      const len = Math.hypot(x, y);
      if (len > 1) { x /= len; y /= len; }
      out.x = x; out.y = y;
      return out;
    },
    held(a) {
      if (!enabled) return false;
      if (touchHeld[a]) return true;
      for (const code of keys) if (KEYMAP[code] === a) return true;
      return false;
    },
    consumePressed(a) {
      const v = pressed[a];
      pressed[a] = false;
      return enabled && v;
    },
    consumeLook(out) {
      out.x = enabled ? lookX : 0; out.y = enabled ? lookY : 0;
      lookX = 0; lookY = 0;
      return out;
    },
    consumeZoom() {
      const z = enabled ? zoom : 0;
      zoom = 0;
      return z;
    },
    dispose() {
      for (const d of disposers.splice(0)) d();
      overlay?.dispose();
      overlay = null;
      pauseFns.clear(); keyFns.clear();
    },
  };
  return input;
}

// --------------------------------------------------------------------------------------------------
// Touch overlay: floating joystick in the left 45% of the screen, three round buttons bottom-right.

interface TouchOverlay {
  show(on: boolean): void;
  reset(): void;
  dispose(): void;
}

interface OverlayHandlers {
  joystick(x: number, y: number): void;
  hold(a: HeldAction, on: boolean): void;
  press(a: PressAction): void;
}

const OVERLAY_CSS = `
.bk-touch{position:fixed;inset:0;pointer-events:none;z-index:5;user-select:none;-webkit-user-select:none;font:600 12px/1 system-ui,sans-serif;letter-spacing:.06em}
.bk-touch[hidden]{display:none}
.bk-joyzone{position:absolute;left:0;bottom:0;width:45%;height:60%;pointer-events:auto;touch-action:none}
.bk-joy{position:absolute;width:116px;height:116px;margin:-58px 0 0 -58px;border-radius:50%;border:1.5px solid rgba(255,255,255,.45);background:rgba(20,24,32,.22);opacity:.55;transition:opacity .2s}
.bk-joy.on{opacity:1}
.bk-knob{position:absolute;left:50%;top:50%;width:48px;height:48px;margin:-24px 0 0 -24px;border-radius:50%;background:rgba(255,255,255,.78);box-shadow:0 2px 8px rgba(0,0,0,.25)}
.bk-btns{position:absolute;right:max(16px,env(safe-area-inset-right));bottom:max(18px,env(safe-area-inset-bottom));display:grid;grid-template-columns:64px 76px;gap:12px;pointer-events:none}
.bk-btn{pointer-events:auto;touch-action:none;width:64px;height:64px;border-radius:50%;border:1.5px solid rgba(255,255,255,.5);background:rgba(20,24,32,.32);color:#fff;display:flex;align-items:center;justify-content:center;text-transform:uppercase;-webkit-tap-highlight-color:transparent}
.bk-btn.on{background:rgba(255,255,255,.82);color:#1b2130}
.bk-btn.jump{grid-column:2;grid-row:1/3;align-self:center;width:76px;height:76px}
`;

function createTouchOverlay(doc: Document, parent: HTMLElement, h: OverlayHandlers): TouchOverlay {
  const style = doc.createElement('style');
  style.textContent = OVERLAY_CSS;
  doc.head.appendChild(style);
  const root = doc.createElement('div');
  root.className = 'bk-touch';
  root.hidden = true;
  root.innerHTML = `<div class="bk-joyzone"><div class="bk-joy" style="left:96px;bottom:auto;top:calc(100% - 110px)"><div class="bk-knob"></div></div></div>
<div class="bk-btns"><button class="bk-btn run" aria-label="Run">Run</button><button class="bk-btn jump" aria-label="Jump">Jump</button><button class="bk-btn bike" aria-label="Bike">Bike</button></div>`;
  parent.appendChild(root);
  const zone = root.querySelector('.bk-joyzone') as HTMLElement;
  const joyEl = root.querySelector('.bk-joy') as HTMLElement;
  const knob = root.querySelector('.bk-knob') as HTMLElement;
  const R = 52;
  let jid = -1, ox = 0, oy = 0;
  const home = { left: joyEl.style.left, top: joyEl.style.top };

  const setKnob = (dx: number, dy: number) => { knob.style.transform = `translate(${dx}px,${dy}px)`; };
  const endJoy = () => {
    jid = -1; h.joystick(0, 0); setKnob(0, 0);
    joyEl.classList.remove('on');
    joyEl.style.left = home.left; joyEl.style.top = home.top;
  };
  zone.addEventListener('pointerdown', (e) => {
    if (jid !== -1) return;
    jid = e.pointerId;
    const r = zone.getBoundingClientRect();
    ox = e.clientX; oy = e.clientY;
    joyEl.style.left = `${e.clientX - r.left}px`;
    joyEl.style.top = `${e.clientY - r.top}px`;
    joyEl.classList.add('on');
    try { zone.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    e.preventDefault();
  });
  zone.addEventListener('pointermove', (e) => {
    if (e.pointerId !== jid) return;
    let dx = e.clientX - ox, dy = e.clientY - oy;
    const len = Math.hypot(dx, dy);
    if (len > R) { dx *= R / len; dy *= R / len; }
    setKnob(dx, dy);
    // Small dead zone, then full range.
    const m = Math.max(0, Math.min(1, (Math.min(len, R) - 6) / (R - 6)));
    const a = Math.atan2(dy, dx);
    h.joystick(len > 0 ? Math.cos(a) * m : 0, len > 0 ? -Math.sin(a) * m : 0);
  });
  const joyUp = (e: PointerEvent) => { if (e.pointerId === jid) endJoy(); };
  zone.addEventListener('pointerup', joyUp);
  zone.addEventListener('pointercancel', joyUp);

  const btn = (sel: string) => root.querySelector(sel) as HTMLElement;
  const holdBtn = (el: HTMLElement, a: HeldAction) => {
    el.addEventListener('pointerdown', (e) => { e.preventDefault(); el.classList.add('on'); h.hold(a, true); });
    const up = () => { el.classList.remove('on'); h.hold(a, false); };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('pointerleave', up);
  };
  holdBtn(btn('.jump'), 'jump');
  holdBtn(btn('.run'), 'sprint');
  const bike = btn('.bike');
  bike.addEventListener('pointerdown', (e) => { e.preventDefault(); h.press('bike'); });

  return {
    show(on) { root.hidden = !on; if (!on) this.reset(); },
    reset() {
      endJoy();
      for (const el of root.querySelectorAll('.bk-btn.on')) el.classList.remove('on');
      h.hold('jump', false); h.hold('sprint', false);
    },
    dispose() { root.remove(); style.remove(); },
  };
}
