/**
 * The campus map (M): the whole plan on a granite sheet, found places marked in gold with their names,
 * places still to find as faint rings, the player, a scale bar and a north mark. Click a found place (on
 * the map or in the list) to travel there. Drag to pan, scroll or pinch to zoom.
 */
import type { Engine } from '../engine/types';
import type { Place, World } from '../data/types';
import type { FoundPlaces } from '../game/places';
import { MAP, drawFoundDot, drawPlayer, placeRank, toScreen, toWorld, type CampusMap, type View } from './mapdraw';
import { h, icon, kbd } from './dom';
import { drawClassMark, type ClassTarget } from './berkeleyTime';

export interface BigMapOptions {
  touch: boolean;
  onClose(): void;
  onTravel(place: Place): void;
  /** Berkeley Time destination: marked on the map, with a note; fast travel is closed while it is set. */
  classTarget?(): ClassTarget | null;
}

export interface BigMap {
  readonly el: HTMLElement;
  readonly isOpen: boolean;
  open(): void;
  close(): void;
  dispose(): void;
}

const LABEL_FONT = '600 15px "Cormorant Garamond", Georgia, serif';
const SMALL_FONT = '500 11.5px "Source Sans 3 Variable", system-ui, sans-serif';

export function createBigMap(root: HTMLElement, engine: Engine, world: World, map: CampusMap, found: FoundPlaces, opts: BigMapOptions): BigMap {
  const canvas = h('canvas');
  const zoomIn = h('button', { attrs: { type: 'button', 'aria-label': 'Zoom in' } }, icon('plus'));
  const zoomOut = h('button', { attrs: { type: 'button', 'aria-label': 'Zoom out' } }, icon('minus'));
  const stage = h('div', { class: 'bk-map-stage' }, canvas, h('div', { class: 'bk-map-zoom' }, zoomIn, zoomOut));
  const count = h('p', { class: 'bk-map-count' });
  const classNote = h('p', { class: 'bk-map-class' });
  classNote.hidden = true;
  const travel = (p: Place) => { if (!opts.classTarget?.()) opts.onTravel(p); };
  const list = h('ul', { class: 'bk-map-list bk-scroll' });
  const closeBtn = h('button', { class: 'bk-x', attrs: { type: 'button', 'aria-label': 'Close the map' }, on: { click: () => opts.onClose() } }, icon('close'));
  const legend = opts.touch ? null : h('div', { class: 'bk-map-legend bk-small' },
    h('span', {}, 'Drag to pan, scroll to zoom'), h('span', {}, kbd('M'), ' closes'));
  const el = h('div', { class: 'bk-map bk-placard', attrs: { role: 'dialog', 'aria-label': 'Campus map', tabindex: '-1' } },
    h('div', { class: 'bk-map-head' }, h('h2', { class: 'bk-h1', text: 'Campus map' }), h('div', { class: 'bk-map-tools' }, closeBtn)),
    stage,
    h('div', { class: 'bk-map-side' }, count, classNote, list, legend));
  el.hidden = true;
  root.appendChild(el);

  const ctx = canvas.getContext('2d');
  const b = world.meta.bounds;
  const view: View = { cx: (b.minX + b.maxX) / 2, cz: (b.minZ + b.maxZ) / 2, scale: 1, rot: 0, w: 1, h: 1 };
  let fit = 1;
  let open = false;
  let hot: Place | null = null;
  let raf = 0;
  let fitted = false;

  const fitView = () => {
    const pad = 28;
    fit = Math.min((view.w - pad * 2) / (b.maxX - b.minX), (view.h - pad * 2) / (b.maxZ - b.minZ));
    if (!fitted) {
      // Desktop shows the whole campus; a phone's narrow stage starts around the player, readable.
      const p = engine.player.position;
      const close = Math.max(fit, (view.w - pad * 2) / 800);
      view.scale = opts.touch ? close : fit;
      view.cx = opts.touch ? p.x : (b.minX + b.maxX) / 2;
      view.cz = opts.touch ? p.z : (b.minZ + b.maxZ) / 2;
      fitted = true;
    }
  };
  const clampView = () => {
    view.scale = Math.min(fit * 10, Math.max(fit * 0.8, view.scale));
    view.cx = Math.min(b.maxX, Math.max(b.minX, view.cx));
    view.cz = Math.min(b.maxZ, Math.max(b.minZ, view.cz));
  };

  const draw = () => {
    raf = 0;
    if (!ctx || !open) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = stage.clientWidth, hh = stage.clientHeight;
    if (w < 2 || hh < 2) return;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(hh * dpr)) {
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(hh * dpr);
    }
    view.w = w; view.h = hh;
    fitView();
    clampView();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = MAP.ground;
    ctx.fillRect(0, 0, w, hh);
    map.draw(ctx, view);

    // Places still to find: faint rings, no names.
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = 'rgba(24, 39, 64, 0.42)';
    for (const p of world.places) {
      if (found.has(p.id)) continue;
      const [x, y] = toScreen(view, p.center[0], p.center[1]);
      ctx.beginPath();
      ctx.arc(x, y, 3.2, 0, Math.PI * 2);
      ctx.stroke();
    }
    // Found places: gold dots and names, larger places first, skipping labels that would collide.
    const listFound = found.list().sort((a, c) => placeRank(a) - placeRank(c) || c.radius - a.radius);
    ctx.font = LABEL_FONT;
    ctx.textBaseline = 'middle';
    // Labels sit on small granite tags so they read over buildings, trees and paths alike.
    const tag = (text: string, x: number, y: number, tw: number, dotX: number, dotY: number) => {
      ctx.fillStyle = 'rgba(226, 223, 215, 0.93)';
      ctx.fillRect(x - 4, y - 9.5, tw + 8, 19);
      // A gold tick on the edge nearest the dot ties the label to it.
      ctx.fillStyle = MAP.gold;
      if (dotX >= x + tw) ctx.fillRect(x + tw + 2.5, y - 9.5, 1.5, 19);
      else if (dotX <= x) ctx.fillRect(x - 4, y - 9.5, 1.5, 19);
      else ctx.fillRect(x - 4, dotY > y ? y + 8 : y - 9.5, tw + 8, 1.5);
      ctx.fillStyle = MAP.ink;
      ctx.fillText(text, x, y + 0.5);
    };
    const labels: [Place, number, number][] = [];
    for (const p of listFound) {
      const [x, y] = toScreen(view, p.center[0], p.center[1]);
      labels.push([p, x, y]);
    }
    for (const [p, x, y] of labels) drawFoundDot(ctx, x, y, 4.6, p === hot);
    // Every dot is an obstacle for other places' labels; the hovered place's label always shows.
    type Box = { b: [number, number, number, number]; owner?: Place };
    const placed: Box[] = labels.map(([p, x, y]) => ({ b: [x - 6, y - 6, x + 6, y + 6], owner: p }));
    const hits = (a: Box['b'], c: Box['b']) => !(a[2] < c[0] || a[0] > c[2] || a[3] < c[1] || a[1] > c[3]);
    const order = hot ? [...labels.filter((l) => l[0] === hot), ...labels.filter((l) => l[0] !== hot)] : labels;
    for (const [p, x, y] of order) {
      const tw = ctx.measureText(p.name).width;
      const tries: [number, number][] = [[x + 11, y], [x - 11 - tw, y], [x - tw / 2, y - 19], [x - tw / 2, y + 19]];
      for (const [lx, ly] of tries) {
        const b: Box['b'] = [lx - 5, ly - 10, lx + tw + 5, ly + 10];
        const inside = b[0] >= 4 && b[2] <= w - 4 && b[1] >= 4 && b[3] <= hh - 4;
        if (inside && (p === hot || !placed.some((q) => q.owner !== p && hits(b, q.b)))) { placed.push({ b }); tag(p.name, lx, ly, tw, x, y); break; }
      }
    }

    // Berkeley Time: the class building and a faint line to it as the crow flies.
    const ct = opts.classTarget?.();
    if (ct) {
      const [tx, ty] = toScreen(view, ct.x, ct.z);
      const [fx, fy] = toScreen(view, engine.player.position.x, engine.player.position.z);
      ctx.save();
      ctx.setLineDash([5, 6]);
      ctx.lineWidth = 1.8;
      ctx.strokeStyle = 'rgba(24, 39, 64, 0.62)';
      ctx.beginPath(); ctx.moveTo(fx, fy); ctx.lineTo(tx, ty); ctx.stroke();
      ctx.restore();
      drawClassMark(ctx, tx, ty, 7.5);
    }

    // Player.
    const pp = engine.player.position;
    const [px, py] = toScreen(view, pp.x, pp.z);
    drawPlayer(ctx, px, py, -engine.player.yaw, null, 8);

    // North mark and scale bar, each on a small granite backing so they read over dense blocks.
    ctx.save();
    ctx.translate(30, 32);
    ctx.beginPath();
    ctx.arc(0, 0, 19, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(226, 223, 215, 0.94)';
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = MAP.gold;
    ctx.stroke();
    ctx.fillStyle = MAP.ink;
    ctx.beginPath(); ctx.moveTo(0, -14); ctx.lineTo(4, -2); ctx.lineTo(0, -4.5); ctx.lineTo(-4, -2); ctx.closePath(); ctx.fill();
    ctx.font = '600 12px "EB Garamond", Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('N', 0, 8);
    ctx.restore();
    const nice = [5, 10, 20, 50, 100, 200, 250, 500, 1000, 2000];
    const L = nice.find((n) => n * view.scale >= 70) ?? 2000;
    const len = L * view.scale;
    const sx = 18, sy = hh - 22;
    ctx.font = SMALL_FONT;
    const label = L >= 1000 ? `${L / 1000} km` : `${L} m`;
    ctx.fillStyle = 'rgba(226, 223, 215, 0.94)';
    ctx.fillRect(sx - 8, sy - 14, len + ctx.measureText(label).width + 28, 24);
    ctx.strokeStyle = MAP.ink;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(sx, sy - 5); ctx.lineTo(sx, sy); ctx.lineTo(sx + len, sy); ctx.lineTo(sx + len, sy - 5);
    ctx.stroke();
    ctx.textAlign = 'left';
    ctx.fillStyle = MAP.ink;
    ctx.fillText(label, sx + len + 8, sy - 2);
    ctx.textAlign = 'start';
  };
  const redraw = () => { if (!raf) raf = requestAnimationFrame(draw); };

  const renderList = () => {
    const f = found.list();
    count.replaceChildren(h('b', { text: String(found.count) }), ` of ${found.total} places found`);
    list.replaceChildren();
    if (!f.length) {
      list.append(h('li', {}, h('p', { class: 'bk-map-empty', text: 'Walk into a named place to add it here. Then you can travel back to it from this map.' })));
      return;
    }
    for (const p of f) {
      const btn = h('button', {
        class: 'bk-place',
        attrs: { type: 'button', 'aria-label': `Travel to ${p.name}` },
        on: {
          click: () => travel(p),
          mouseenter: () => { hot = p; redraw(); },
          mouseleave: () => { if (hot === p) { hot = null; redraw(); } },
        },
      }, h('span', { class: 'bk-place-name', text: p.name }), h('span', { class: 'bk-place-fact bk-fact', text: p.caption }), h('span', { class: 'bk-place-go', text: 'Travel' }));
      btn.dataset.id = p.id;
      list.append(h('li', {}, btn));
    }
  };

  // Pointer: drag to pan, pinch to zoom, tap a found place to travel.
  const pointers = new Map<number, { x: number; y: number }>();
  let moved = 0;
  let pinch = 0;
  const local = (e: PointerEvent | WheelEvent): [number, number] => {
    const r = stage.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };
  const pick = (sx: number, sy: number): Place | null => {
    let best: Place | null = null, bd = opts.touch ? 22 : 13;
    for (const p of found.list()) {
      const [x, y] = toScreen(view, p.center[0], p.center[1]);
      const d = Math.hypot(x - sx, y - sy);
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  };
  const zoomAt = (sx: number, sy: number, k: number) => {
    const [wx, wz] = toWorld(view, sx, sy);
    view.scale *= k;
    clampView();
    // Keep the world point under the cursor fixed.
    const [nx, nz] = toWorld(view, sx, sy);
    view.cx += wx - nx; view.cz += wz - nz;
    clampView();
    redraw();
  };
  stage.addEventListener('pointerdown', (e) => {
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    moved = 0;
    if (pointers.size === 2) {
      const [a, c] = [...pointers.values()];
      pinch = Math.hypot(a.x - c.x, a.y - c.y);
    }
    try { stage.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    stage.classList.add('is-drag');
  });
  stage.addEventListener('pointermove', (e) => {
    const prev = pointers.get(e.pointerId);
    if (!prev) {
      const [sx, sy] = local(e);
      const p = pick(sx, sy);
      if (p !== hot) { hot = p; redraw(); }
      stage.classList.toggle('is-hot', !!p);
      return;
    }
    const dx = e.clientX - prev.x, dy = e.clientY - prev.y;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    moved += Math.hypot(dx, dy);
    if (pointers.size >= 2) {
      const [a, c] = [...pointers.values()];
      const d = Math.hypot(a.x - c.x, a.y - c.y);
      const r = stage.getBoundingClientRect();
      if (pinch > 0) zoomAt((a.x + c.x) / 2 - r.left, (a.y + c.y) / 2 - r.top, d / pinch);
      pinch = d;
      return;
    }
    view.cx -= dx / view.scale;
    view.cz -= dy / view.scale;
    clampView();
    redraw();
  });
  const up = (e: PointerEvent) => {
    const was = pointers.has(e.pointerId);
    pointers.delete(e.pointerId);
    if (pointers.size < 2) pinch = 0;
    if (!pointers.size) stage.classList.remove('is-drag');
    if (was && moved < 6 && e.type === 'pointerup') {
      const [sx, sy] = local(e);
      const p = pick(sx, sy);
      if (p) travel(p);
    }
  };
  stage.addEventListener('pointerup', up);
  stage.addEventListener('pointercancel', up);
  stage.addEventListener('wheel', (e) => {
    e.preventDefault();
    const [sx, sy] = local(e);
    zoomAt(sx, sy, Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0016)));
  }, { passive: false });
  zoomIn.addEventListener('click', () => zoomAt(view.w / 2, view.h / 2, 1.5));
  zoomOut.addEventListener('click', () => zoomAt(view.w / 2, view.h / 2, 1 / 1.5));

  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => redraw()) : null;
  ro?.observe(stage);
  const unsub = found.onChange(() => { if (open) { renderList(); redraw(); } });
  document.fonts?.ready.then(() => redraw()).catch(() => {});

  return {
    el,
    get isOpen() { return open; },
    open() {
      open = true;
      el.hidden = false;
      hot = null;
      const ct = opts.classTarget?.() ?? null;
      classNote.hidden = !ct;
      classNote.textContent = ct?.note ?? '';
      el.classList.toggle('is-class', !!ct);
      renderList();
      redraw();
      // Focus the dialog itself so keyboard users land inside it (Tab reaches the list and close button).
      el.focus({ preventScroll: true });
    },
    close() {
      open = false;
      el.hidden = true;
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
    },
    dispose() {
      ro?.disconnect();
      unsub();
      if (raf) cancelAnimationFrame(raf);
      el.remove();
    },
  };
}
