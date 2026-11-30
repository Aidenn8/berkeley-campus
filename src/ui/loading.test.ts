// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NO_WEBGL2_MESSAGE } from '../engine/quality';
import { createLoadingScreen, failMessage, hasWebGL2 } from './loading';

afterEach(() => { document.body.innerHTML = ''; vi.useRealTimers(); });

describe('failMessage', () => {
  it('explains a missing WebGL2 in plain words', () => {
    const m = failMessage(new Error(NO_WEBGL2_MESSAGE));
    expect(m.kind).toBe('webgl');
    expect(m.body).toContain('WebGL2');
    expect(m.retry).toBe(true);
  });

  it('separates download failures from other errors and never returns empty text', () => {
    const net = failMessage(new TypeError('Failed to fetch'));
    expect(net.kind).toBe('network');
    expect(net.title.length).toBeGreaterThan(0);
    const other = failMessage('weird');
    expect(other.kind).toBe('other');
    expect(other.body.length).toBeGreaterThan(0);
    expect(failMessage(undefined).body.length).toBeGreaterThan(0);
  });
});

describe('loading screen', () => {
  it('shows the WebGL2 message with a retry button when WebGL2 is missing', () => {
    const root = document.createElement('div');
    document.body.appendChild(root);
    const retry = vi.fn();
    const screen = createLoadingScreen(root, { onRetry: retry });
    screen.fail(new Error(NO_WEBGL2_MESSAGE));
    expect(root.textContent).toContain('WebGL2');
    const btn = [...root.querySelectorAll('button')].find((b) => /try again/i.test(b.textContent ?? ''));
    expect(btn).toBeTruthy();
    btn!.click();
    expect(retry).toHaveBeenCalled();
  });

  it('hasWebGL2 is false when the browser cannot make a context (jsdom)', () => {
    expect(hasWebGL2(document)).toBe(false);
  });

  it('shows progress, then a building phase, and says so when progress stalls', () => {
    vi.useFakeTimers();
    const root = document.createElement('div');
    document.body.appendChild(root);
    const screen = createLoadingScreen(root, { stallMs: 10_000 });
    screen.download(0.42);
    const bar = root.querySelector('[role=progressbar]')!;
    const shown = Number(bar.getAttribute('aria-valuenow'));
    expect(shown).toBeGreaterThan(20);
    expect(shown).toBeLessThan(42);
    expect(root.textContent).toContain(`${shown}%`); // the number matches the bar
    screen.download(1);
    const afterDownload = Number(bar.getAttribute('aria-valuenow'));
    expect(afterDownload).toBeLessThan(100); // building still to come
    vi.advanceTimersByTime(11_000);
    expect(root.textContent?.toLowerCase()).toContain('still');
    screen.building('Raising the buildings', 1);
    expect(root.textContent).toContain('Raising the buildings');
    expect(root.textContent).toContain('100%');
    screen.dispose();
  });

  it('says the browser is too old when a modern API is missing, not that the network failed', () => {
    const m = failMessage(new ReferenceError('DecompressionStream is not defined'));
    expect(m.kind).toBe('browser');
    expect(m.title).toMatch(/too old/);
  });
});
