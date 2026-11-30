/** Tiny DOM helpers for the UI. */

type Child = Node | string | null | undefined | false;

export interface Props {
  class?: string;
  text?: string;
  html?: string;
  attrs?: Record<string, string>;
  on?: { [K in keyof HTMLElementEventMap]?: (e: HTMLElementEventMap[K]) => void };
}

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (props.class) e.className = props.class;
  if (props.text !== undefined) e.textContent = props.text;
  if (props.html !== undefined) e.innerHTML = props.html;
  if (props.attrs) for (const [k, v] of Object.entries(props.attrs)) e.setAttribute(k, v);
  if (props.on) {
    for (const [k, fn] of Object.entries(props.on)) e.addEventListener(k, fn as EventListener);
  }
  for (const c of children) if (c !== null && c !== undefined && c !== false) e.append(c);
  return e;
}

export function button(label: string, cls: string, onClick: () => void, extra?: Child): HTMLButtonElement {
  const b = h('button', { class: cls, attrs: { type: 'button' }, on: { click: () => onClick() } }, label);
  if (extra) b.append(extra);
  return b;
}

const SVG: Record<string, string> = {
  back: '<path d="M10 3 5 8l5 5" fill="none" stroke="currentColor" stroke-width="1.6"/>',
  close: '<path d="M3.5 3.5l9 9M12.5 3.5l-9 9" fill="none" stroke="currentColor" stroke-width="1.6"/>',
  plus: '<path d="M8 2.5v11M2.5 8h11" fill="none" stroke="currentColor" stroke-width="1.6"/>',
  minus: '<path d="M2.5 8h11" fill="none" stroke="currentColor" stroke-width="1.6"/>',
  pause: '<path d="M5.5 3.5v9M10.5 3.5v9" fill="none" stroke="currentColor" stroke-width="2"/>',
};

export function icon(name: keyof typeof SVG | string): SVGSVGElement {
  const t = document.createElement('template');
  t.innerHTML = `<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">${SVG[name] ?? ''}</svg>`;
  return t.content.firstElementChild as SVGSVGElement;
}

export function kbd(text: string): HTMLElement {
  return h('kbd', { class: text.length > 2 ? 'bk-kbd is-word' : 'bk-kbd', text });
}

/** "4:40 pm" from Berkeley hours. */
export function clock(hours: number): string {
  const h24 = ((Math.floor(hours) % 24) + 24) % 24;
  const m = Math.floor((hours - Math.floor(hours)) * 60);
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${h24 < 12 ? 'am' : 'pm'}`;
}

export function wait(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

export function reducedMotion(): boolean {
  try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; }
}
