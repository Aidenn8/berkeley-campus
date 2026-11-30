import type { CharacterLook } from './types';
import {
  BOTTOM_COLORS, BOTTOM_STYLES, CLOTH_COLORS, DEFAULT_LOOK, HAIR_COLORS, HAIR_STYLES, HAT_STYLES, SHOE_COLORS,
  SKIN_TONES, TOP_STYLES, randomLook, sanitizeLook,
} from './look';

const COLOR_NAMES: Record<string, string> = {
  '#f5d6c0': 'Light', '#e8bb98': 'Fair', '#d29c74': 'Medium', '#b07850': 'Tan', '#86573a': 'Brown', '#5a3826': 'Deep',
  '#1d1917': 'Black', '#3f2a1f': 'Dark brown', '#6e4428': 'Brown', '#b98249': 'Caramel', '#e2c07c': 'Blonde',
  '#a3462a': 'Auburn', '#b9b6b3': 'Silver', '#4d6fb8': 'Blue', '#d97d9e': 'Pink',
  '#f2eee6': 'Cream', '#2c2e34': 'Charcoal', '#6c7178': 'Grey', '#1f3a5f': 'Navy', '#3d63a3': 'Blue',
  '#7db4c8': 'Sky', '#f0b43c': 'Gold', '#d6573f': 'Tomato', '#e98fa5': 'Pink', '#8b6cb3': 'Purple',
  '#5e8f5b': 'Green', '#c5a27a': 'Tan',
  '#41618a': 'Denim', '#283650': 'Dark denim', '#25272c': 'Black', '#7c8089': 'Grey', '#c9b48c': 'Khaki',
  '#6b7a55': 'Olive', '#efe9dc': 'Cream', '#8c4f3c': 'Rust',
  '#f4f1ea': 'White', '#2a2b30': 'Black', '#c8473b': 'Red', '#3c6fb2': 'Blue', '#e5b54a': 'Yellow',
  '#6c4a34': 'Brown', '#6fa06a': 'Green',
};

const LABELS: Record<string, string> = {
  short: 'Short', buzz: 'Buzz', long: 'Long', bun: 'Bun', curly: 'Curly',
  tee: 'Tee', hoodie: 'Hoodie', jacket: 'Jacket',
  jeans: 'Jeans', shorts: 'Shorts', joggers: 'Joggers',
  none: 'None', cap: 'Cap', beanie: 'Beanie',
  on: 'On', off: 'Off',
};

const CSS = `
.bcc{--_bg:var(--ui-bg,rgba(22,24,29,.88));--_ink:var(--ui-ink,#f3ede2);--_muted:var(--ui-muted,rgba(243,237,226,.6));
--_accent:var(--ui-accent,#f0b43c);--_surface:var(--ui-surface,rgba(255,255,255,.08));--_radius:var(--ui-radius,14px);
font:var(--ui-font,500 13px/1.3 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif);color:var(--_ink);background:var(--_bg);
border-radius:var(--_radius);padding:12px 14px 14px;width:min(300px,100%);box-sizing:border-box;
backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);box-shadow:0 10px 30px rgba(0,0,0,.25);
max-height:100%;overflow:auto;overscroll-behavior:contain;-webkit-tap-highlight-color:transparent}
.bcc *{box-sizing:border-box}
.bcc-head{display:flex;align-items:center;justify-content:space-between;gap:8px;margin:0 0 6px}
.bcc-title{font-weight:650;font-size:14px;letter-spacing:.01em;margin:0}
.bcc-actions{display:flex;gap:6px}
.bcc-sec{border-top:1px solid var(--_surface);padding:9px 0 2px}
.bcc-sec:first-of-type{border-top:0}
.bcc-label{display:block;font-size:11px;text-transform:uppercase;letter-spacing:.08em;color:var(--_muted);margin:0 0 6px}
.bcc-row{display:flex;flex-wrap:wrap;gap:4px;margin:0 0 6px}
.bcc-pill{appearance:none;border:0;border-radius:999px;background:var(--_surface);color:var(--_ink);font:inherit;
min-height:32px;padding:0 12px;cursor:pointer;transition:background .15s,box-shadow .15s}
.bcc-pill:hover{background:color-mix(in srgb,var(--_surface),var(--_ink) 10%)}
.bcc-pill[aria-checked=true]{background:var(--_accent);color:#1b1a17}
.bcc-sw{appearance:none;border:0;padding:0;width:34px;height:34px;border-radius:50%;background:transparent;cursor:pointer;
display:grid;place-items:center}
.bcc-sw span{display:block;width:24px;height:24px;border-radius:50%;box-shadow:inset 0 0 0 1px rgba(0,0,0,.25);
transition:transform .12s}
.bcc-sw:hover span{transform:scale(1.1)}
.bcc-sw[aria-checked=true] span{box-shadow:0 0 0 2px var(--_bg),0 0 0 4px var(--_accent)}
.bcc-sw[disabled],.bcc-pill[disabled]{opacity:.35;cursor:default}
.bcc button:focus-visible{outline:2px solid var(--_accent);outline-offset:2px}
.bcc-sw:focus-visible{outline-offset:-1px}
@media (pointer:coarse){.bcc-sw{width:40px;height:40px}.bcc-sw span{width:28px;height:28px}.bcc-pill{min-height:38px}}
`;

let styleRefs = 0;
let styleEl: HTMLStyleElement | null = null;

interface Group {
  el: HTMLElement;
  sync(look: CharacterLook): void;
}

/**
 * Mounts a compact panel of option pills and colour swatches for every look field. Each group is an ARIA
 * radiogroup: Tab moves between groups, arrow keys/Home/End move the choice, Enter/Space or a tap picks it.
 * Restyle through --ui-bg, --ui-ink, --ui-muted, --ui-accent, --ui-surface, --ui-radius and --ui-font.
 * Returns an unmount function.
 */
export function mountCustomizer(el: HTMLElement, lookIn: CharacterLook, onChange: (look: CharacterLook) => void): () => void {
  const doc = el.ownerDocument;
  if (styleRefs++ === 0) {
    styleEl = doc.createElement('style');
    styleEl.dataset.bcc = '';
    styleEl.textContent = CSS;
    doc.head.appendChild(styleEl);
  }
  let look = sanitizeLook(lookIn);
  const root = doc.createElement('div');
  root.className = 'bcc';
  root.setAttribute('role', 'group');
  root.setAttribute('aria-label', 'Character');

  const groups: Group[] = [];
  const set = (patch: Partial<CharacterLook>) => {
    look = sanitizeLook({ ...look, ...patch });
    for (const g of groups) g.sync(look);
    onChange({ ...look });
  };

  const head = doc.createElement('div');
  head.className = 'bcc-head';
  const title = doc.createElement('p');
  title.className = 'bcc-title';
  title.textContent = 'Your student';
  const actions = doc.createElement('div');
  actions.className = 'bcc-actions';
  const mkAction = (text: string, label: string, fn: () => void) => {
    const b = doc.createElement('button');
    b.type = 'button';
    b.className = 'bcc-pill';
    b.textContent = text;
    b.setAttribute('aria-label', label);
    b.addEventListener('click', fn);
    actions.appendChild(b);
  };
  mkAction('Shuffle', 'Random look', () => set(randomLook()));
  mkAction('Reset', 'Default look', () => set({ ...DEFAULT_LOOK }));
  head.append(title, actions);
  root.appendChild(head);

  function radioGroup<T>(
    label: string,
    options: readonly T[],
    get: (l: CharacterLook) => T,
    put: (v: T) => Partial<CharacterLook>,
    kind: 'pill' | 'swatch',
    disabled?: (l: CharacterLook) => boolean,
  ): HTMLElement {
    const row = doc.createElement('div');
    row.className = 'bcc-row';
    row.setAttribute('role', 'radiogroup');
    row.setAttribute('aria-label', label);
    const buttons = options.map((opt) => {
      const b = doc.createElement('button');
      b.type = 'button';
      b.setAttribute('role', 'radio');
      if (kind === 'pill') {
        b.className = 'bcc-pill';
        b.textContent = LABELS[String(opt)] ?? String(opt);
      } else {
        b.className = 'bcc-sw';
        const dot = doc.createElement('span');
        dot.style.background = String(opt);
        b.appendChild(dot);
        b.setAttribute('aria-label', `${label}: ${COLOR_NAMES[String(opt)] ?? String(opt)}`);
        b.title = COLOR_NAMES[String(opt)] ?? String(opt);
      }
      b.addEventListener('click', () => set(put(opt)));
      return b;
    });
    row.addEventListener('keydown', (e) => {
      const i = buttons.indexOf(e.target as HTMLButtonElement);
      if (i < 0) return;
      let j = -1;
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') j = (i + 1) % buttons.length;
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') j = (i - 1 + buttons.length) % buttons.length;
      else if (e.key === 'Home') j = 0;
      else if (e.key === 'End') j = buttons.length - 1;
      if (j < 0 || buttons[j].disabled) return;
      e.preventDefault();
      set(put(options[j]));
      buttons[j].focus();
    });
    row.append(...buttons);
    groups.push({
      el: row,
      sync(l) {
        const cur = get(l);
        const off = disabled ? disabled(l) : false;
        let any = false;
        buttons.forEach((b, k) => {
          const on = options[k] === cur;
          any ||= on;
          b.setAttribute('aria-checked', String(on));
          b.tabIndex = on ? 0 : -1;
          b.disabled = off;
        });
        if (!any && buttons[0]) buttons[0].tabIndex = 0;
      },
    });
    return row;
  }

  function section(label: string, ...rows: HTMLElement[]): void {
    const sec = doc.createElement('div');
    sec.className = 'bcc-sec';
    const h = doc.createElement('span');
    h.className = 'bcc-label';
    h.textContent = label;
    sec.append(h, ...rows);
    root.appendChild(sec);
  }

  section('Skin', radioGroup('Skin tone', SKIN_TONES, (l) => l.skin, (v) => ({ skin: v }), 'swatch'));
  section(
    'Hair',
    radioGroup('Hair style', HAIR_STYLES, (l) => l.hairStyle, (v) => ({ hairStyle: v }), 'pill'),
    radioGroup('Hair colour', HAIR_COLORS, (l) => l.hairColor, (v) => ({ hairColor: v }), 'swatch'),
  );
  section(
    'Top',
    radioGroup('Top style', TOP_STYLES, (l) => l.top, (v) => ({ top: v }), 'pill'),
    radioGroup('Top colour', CLOTH_COLORS, (l) => l.topColor, (v) => ({ topColor: v }), 'swatch'),
  );
  section(
    'Bottoms',
    radioGroup('Bottoms style', BOTTOM_STYLES, (l) => l.bottoms, (v) => ({ bottoms: v }), 'pill'),
    radioGroup('Bottoms colour', BOTTOM_COLORS, (l) => l.bottomsColor, (v) => ({ bottomsColor: v }), 'swatch'),
  );
  section('Shoes', radioGroup('Shoe colour', SHOE_COLORS, (l) => l.shoesColor, (v) => ({ shoesColor: v }), 'swatch'));
  section(
    'Hat',
    radioGroup('Hat', HAT_STYLES, (l) => l.hat, (v) => ({ hat: v }), 'pill'),
    radioGroup('Hat colour', CLOTH_COLORS, (l) => l.hatColor, (v) => ({ hatColor: v }), 'swatch', (l) => l.hat === 'none'),
  );
  section(
    'Backpack',
    radioGroup('Backpack', ['on', 'off'] as const, (l) => (l.backpack ? 'on' : 'off'), (v) => ({ backpack: v === 'on' }), 'pill'),
    radioGroup('Backpack colour', CLOTH_COLORS, (l) => l.backpackColor, (v) => ({ backpackColor: v }), 'swatch', (l) => !l.backpack),
  );

  for (const g of groups) g.sync(look);
  el.appendChild(root);

  let mounted = true;
  return () => {
    if (!mounted) return;
    mounted = false;
    root.remove();
    if (--styleRefs === 0 && styleEl) {
      styleEl.remove();
      styleEl = null;
    }
  };
}
