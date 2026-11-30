// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createInput, type InputImpl } from './input';

function key(type: 'keydown' | 'keyup', code: string, target: EventTarget = window) {
  target.dispatchEvent(new KeyboardEvent(type, { code, bubbles: true }));
}

let input: InputImpl | null = null;
let canvas: HTMLCanvasElement;
function setup(touch = false) {
  canvas = document.createElement('canvas');
  document.body.appendChild(canvas);
  input = createInput(canvas, { touch });
  return input;
}
afterEach(() => { input?.dispose(); input = null; document.body.innerHTML = ''; vi.useRealTimers(); });

function setLock(el: Element | null) {
  Object.defineProperty(document, 'pointerLockElement', { configurable: true, get: () => el });
  document.dispatchEvent(new Event('pointerlockchange'));
}

const mv = { x: 0, y: 0 };

describe('input', () => {
  it('maps WASD and arrows to a normalised move vector', () => {
    const inp = setup();
    key('keydown', 'KeyW');
    key('keydown', 'KeyD');
    inp.move(mv);
    expect(mv.y).toBeCloseTo(Math.SQRT1_2);
    expect(mv.x).toBeCloseTo(Math.SQRT1_2);
    key('keyup', 'KeyW'); key('keyup', 'KeyD');
    key('keydown', 'ArrowDown');
    expect(inp.move(mv).y).toBe(-1);
  });

  it('reports jump and bike presses once', () => {
    const inp = setup();
    key('keydown', 'Space');
    expect(inp.held('jump')).toBe(true);
    expect(inp.consumePressed('jump')).toBe(true);
    expect(inp.consumePressed('jump')).toBe(false);
    key('keydown', 'KeyE');
    expect(inp.consumePressed('bike')).toBe(true);
    expect(inp.consumePressed('bike')).toBe(false);
  });

  it('window blur releases every held key and fires onPause', () => {
    const inp = setup();
    const paused = vi.fn();
    inp.onPause(paused);
    key('keydown', 'KeyW');
    key('keydown', 'ShiftLeft');
    expect(inp.held('forward')).toBe(true);
    window.dispatchEvent(new Event('blur'));
    expect(inp.held('forward')).toBe(false);
    expect(inp.held('sprint')).toBe(false);
    expect(inp.move(mv).y).toBe(0);
    expect(paused).toHaveBeenCalledTimes(1);
  });

  it('pointer-lock loss releases keys and fires onPause', () => {
    const inp = setup();
    const paused = vi.fn();
    inp.onPause(paused);
    setLock(canvas);
    key('keydown', 'KeyA');
    expect(inp.held('left')).toBe(true);
    setLock(null);
    expect(inp.held('left')).toBe(false);
    expect(paused).toHaveBeenCalledTimes(1);
  });

  it('a hidden tab releases keys and fires onPause', () => {
    const inp = setup();
    const paused = vi.fn();
    inp.onPause(paused);
    key('keydown', 'KeyS');
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
    expect(inp.held('back')).toBe(false);
    expect(paused).toHaveBeenCalledTimes(1);
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
  });

  it('Escape fires onPause and onKey; UI keys reach onKey', () => {
    const inp = setup();
    const paused = vi.fn();
    const keys: string[] = [];
    inp.onPause(paused);
    const off = inp.onKey((c) => keys.push(c));
    key('keydown', 'KeyM');
    key('keydown', 'Escape');
    expect(keys).toEqual(['KeyM', 'Escape']);
    expect(paused).toHaveBeenCalledTimes(1);
    off();
    key('keydown', 'KeyP');
    expect(keys).toEqual(['KeyM', 'Escape']);
  });

  it('ignores game keys while typing in a text field', () => {
    const inp = setup();
    const field = document.createElement('input');
    document.body.appendChild(field);
    key('keydown', 'KeyW', field);
    expect(inp.held('forward')).toBe(false);
  });

  it('accumulates mouse look only while pointer-locked, and wheel zoom', () => {
    const inp = setup();
    const out = { x: 0, y: 0 };
    document.dispatchEvent(new MouseEvent('mousemove', { movementX: 10, movementY: 4 } as MouseEventInit));
    expect(inp.consumeLook(out).x).toBe(0);
    setLock(canvas);
    const e = new MouseEvent('mousemove');
    Object.defineProperty(e, 'movementX', { value: 10 });
    Object.defineProperty(e, 'movementY', { value: 4 });
    document.dispatchEvent(e);
    inp.consumeLook(out);
    expect(out.x).toBe(10);
    expect(out.y).toBe(4);
    expect(inp.consumeLook(out).x).toBe(0);
    canvas.dispatchEvent(new WheelEvent('wheel', { deltaY: 120, cancelable: true }));
    expect(inp.consumeZoom()).toBe(120);
    expect(inp.consumeZoom()).toBe(0);
  });

  it('disabled input gives the player nothing but still reports UI keys', () => {
    const inp = setup();
    const keys: string[] = [];
    inp.onKey((c) => keys.push(c));
    inp.enabled = false;
    key('keydown', 'KeyW');
    key('keydown', 'Space');
    expect(inp.move(mv).y).toBe(0);
    expect(inp.consumePressed('jump')).toBe(false);
    expect(keys).toEqual(['KeyW', 'Space']);
  });

  it('touch overlay can be shown and hidden, and releaseAll clears it', () => {
    const inp = setup(true);
    expect(inp.isTouch).toBe(true);
    inp.showTouchControls(true);
    const root = document.querySelector('.bk-touch') as HTMLElement;
    expect(root).not.toBeNull();
    expect(root.hidden).toBe(false);
    inp.showTouchControls(false);
    expect(root.hidden).toBe(true);
    inp.releaseAll();
    expect(inp.move(mv).x).toBe(0);
  });

  it('Cmd releases held keys (macOS drops their keyups) and Cmd shortcuts are not game keys', () => {
    const inp = setup();
    const keys = vi.fn();
    inp.onKey(keys);
    key('keydown', 'KeyW');
    expect(inp.held('forward')).toBe(true);
    key('keydown', 'MetaLeft');
    expect(inp.held('forward')).toBe(false);
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyM', metaKey: true, bubbles: true }));
    expect(keys).not.toHaveBeenCalledWith('KeyM');
  });

  it('a focused slider does not swallow game keys, a text field does', () => {
    setup();
    const keys = vi.fn();
    input!.onKey(keys);
    const slider = document.createElement('input');
    slider.type = 'range';
    document.body.appendChild(slider);
    key('keydown', 'KeyM', slider);
    expect(keys).toHaveBeenCalledWith('KeyM');
    keys.mockClear();
    const text = document.createElement('input');
    document.body.appendChild(text);
    key('keydown', 'KeyM', text);
    expect(keys).not.toHaveBeenCalled();
  });

  it('forcePause releases everything and fires onPause', () => {
    const inp = setup();
    const paused = vi.fn();
    inp.onPause(paused);
    key('keydown', 'KeyW');
    inp.forcePause();
    expect(inp.held('forward')).toBe(false);
    expect(paused).toHaveBeenCalledTimes(1);
  });
});
