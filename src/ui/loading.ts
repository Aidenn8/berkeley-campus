/**
 * Loading screen: a granite page with the title, a gold progress hairline and a status line. It adopts the
 * markup already in index.html (so something designed shows before any script runs) or builds its own.
 *
 * It never sits silently: download progress shows a percentage, the build phase names each step, a stall
 * of `stallMs` adds a "still working" note, and three stalls offer a retry. Failures show a plain-language
 * message with a retry button.
 */
import { NO_WEBGL2_MESSAGE } from '../engine/quality';

export interface FailMessage {
  kind: 'webgl' | 'browser' | 'network' | 'other';
  title: string;
  body: string;
  retry: boolean;
  /** The raw error text, shown small for bug reports. */
  detail?: string;
}

export function failMessage(err: unknown): FailMessage {
  const text = err instanceof Error ? err.message : typeof err === 'string' ? err : '';
  if (text === NO_WEBGL2_MESSAGE || /webgl ?2/i.test(text)) {
    return { kind: 'webgl', title: 'This browser can’t show the 3D campus', body: NO_WEBGL2_MESSAGE, retry: true };
  }
  if (/DecompressionStream|is not defined|is not a constructor|Unexpected token|SyntaxError/.test(text)) {
    return {
      kind: 'browser',
      title: 'This browser is too old for the campus',
      body: 'Try a recent Safari (iOS 16.4 or later), Chrome, Edge or Firefox.',
      retry: false,
      detail: text,
    };
  }
  if (/fetch|network|load failed|http \d{3}|\b40\d\b|\b50\d\b|download|aborted|decompress/i.test(text)) {
    return {
      kind: 'network',
      title: 'The campus didn’t finish downloading',
      body: 'Check your connection, then try again.',
      retry: true,
      detail: text,
    };
  }
  return {
    kind: 'other',
    title: 'Something stopped the campus from loading',
    body: 'Try again. If it keeps happening, an up-to-date Chrome, Safari or Firefox usually works.',
    retry: true,
    detail: text || undefined,
  };
}

/** True when the browser can create a WebGL2 context. Checked before downloading anything. */
export function hasWebGL2(doc: Document = document): boolean {
  if (typeof (doc.defaultView as (Window & { WebGL2RenderingContext?: unknown }) | null)?.WebGL2RenderingContext === 'undefined') return false;
  try {
    const c = doc.createElement('canvas');
    const gl = c.getContext('webgl2') as WebGL2RenderingContext | null;
    if (!gl) return false;
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return true;
  } catch {
    return false;
  }
}

export interface LoadingScreen {
  /** Download progress, 0–1. */
  download(fraction: number): void;
  /** After the download: names the current build step; fraction 0–1 of the build phase. */
  building(label: string, fraction?: number): void;
  fail(err: unknown): void;
  /** Fades the screen out and removes it. */
  hide(): Promise<void>;
  dispose(): void;
}

export interface LoadingOptions {
  onRetry?: () => void;
  /** No progress for this long adds a "still working" note (ms). */
  stallMs?: number;
}

const DOWNLOAD_SHARE = 0.72;

function el<K extends keyof HTMLElementTagNameMap>(doc: Document, tag: K, cls: string, text?: string): HTMLElementTagNameMap[K] {
  const e = doc.createElement(tag);
  e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

export function createLoadingScreen(root: HTMLElement, opts: LoadingOptions = {}): LoadingScreen {
  const doc = root.ownerDocument;
  const stallMs = opts.stallMs ?? 15_000;
  let boot = root.querySelector<HTMLElement>('.bk-boot');
  if (!boot) {
    boot = el(doc, 'div', 'bk-boot');
    boot.innerHTML = `<div class="bk-boot-col">
  <h1 class="bk-boot-title">Berkeley</h1>
  <div class="bk-boot-bar" role="progressbar" aria-label="Loading" aria-valuemin="0" aria-valuemax="100"><i></i></div>
  <p class="bk-boot-status"><span class="bk-boot-label">Starting</span><span class="bk-boot-pct"></span></p>
</div>
<p class="bk-boot-foot">Unofficial fan project, not affiliated with UC Berkeley.</p>`;
    root.appendChild(boot);
  }
  const col = boot.querySelector<HTMLElement>('.bk-boot-col')!;
  const bar = boot.querySelector<HTMLElement>('.bk-boot-bar')!;
  const fill = bar.querySelector<HTMLElement>('i')!;
  const label = boot.querySelector<HTMLElement>('.bk-boot-label')!;
  const pct = boot.querySelector<HTMLElement>('.bk-boot-pct')!;
  const note = el(doc, 'p', 'bk-boot-note');
  col.appendChild(note);

  let overall = 0;
  let lastChange = Date.now();
  let failed = false;
  let retryShown = false;

  const setOverall = (f: number) => {
    const v = Math.max(overall, Math.min(1, f));
    if (v > overall + 1e-4) lastChange = Date.now();
    overall = v;
    fill.style.transform = `scaleX(${v.toFixed(4)})`;
    // The number always matches the bar (download is its first part, building the rest).
    const n = Math.floor(v * 100);
    bar.setAttribute('aria-valuenow', String(n));
    pct.textContent = `${n}%`;
  };

  const retryButton = () => {
    const b = el(doc, 'button', 'bk-button bk-button-primary', 'Try again');
    b.type = 'button';
    b.addEventListener('click', () => (opts.onRetry ? opts.onRetry() : doc.defaultView?.location.reload()));
    return b;
  };

  const timer = setInterval(() => {
    if (failed) return;
    const idle = Date.now() - lastChange;
    if (idle > stallMs) {
      note.textContent = 'Still working. A slow connection can take a minute.';
      if (idle > stallMs * 3 && !retryShown) {
        retryShown = true;
        const b = retryButton();
        b.classList.add('bk-boot-retry');
        col.appendChild(b);
      }
    }
  }, 1000);

  const screen: LoadingScreen = {
    download(f) {
      if (failed || !Number.isFinite(f)) return;
      const c = Math.max(0, Math.min(1, f));
      label.textContent = 'Downloading the campus';
      const before = overall;
      setOverall(c * DOWNLOAD_SHARE);
      if (overall > before) note.textContent = '';
    },
    building(text, f = 0) {
      if (failed) return;
      const changed = label.textContent !== text;
      label.textContent = text;
      setOverall(DOWNLOAD_SHARE + (1 - DOWNLOAD_SHARE) * Math.max(0, Math.min(1, f)));
      if (changed) { lastChange = Date.now(); note.textContent = ''; }
    },
    fail(err) {
      failed = true;
      const m = failMessage(err);
      boot.classList.add('is-error');
      col.replaceChildren();
      const title = el(doc, 'h1', 'bk-boot-title', 'Berkeley');
      const head = el(doc, 'h2', 'bk-boot-err-title', m.title);
      const body = el(doc, 'p', 'bk-boot-err-body', m.body);
      col.append(title, head, body);
      if (m.retry) col.appendChild(retryButton());
      if (m.detail) col.appendChild(el(doc, 'p', 'bk-boot-err-detail', m.detail));
      head.setAttribute('role', 'alert');
    },
    hide() {
      clearInterval(timer);
      return new Promise((resolve) => {
        boot.classList.add('is-leaving');
        const done = () => { boot.remove(); resolve(); };
        const reduce = doc.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
        setTimeout(done, reduce ? 350 : 1100);
      });
    },
    dispose() {
      clearInterval(timer);
      boot.remove();
    },
  };
  return screen;
}
