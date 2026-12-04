/**
 * Shop fronts on the commercial streets (World.shops): each named business gets a ground-floor front on the
 * wall it faces — display windows with a lit room behind them (shelves, counters, tables, ceiling lights:
 * interior mapping, no extra geometry), a glazed door, bulkhead, pilasters and a fascia board with its name as
 * plain text, plus awnings (striped on some), projecting blade signs, steady neon window signs that light up
 * while it is open, sandwich boards and café tables on wide sidewalks. Units known to be empty say so; gaps
 * nobody has mapped are quiet closed fronts and lobby doors, never invented shops. Shops open and close by their
 * OSM opening hours (or category hours) in Berkeley time: open shops are lit with the door ajar by day, closed
 * ones go dark and some pull down a shutter.
 *
 * Walls described from photos (facades.ts) ride along: their boxes, faces, panes and signs go into the same meshes.
 *
 * The facade shader leaves out its painted ground-floor windows over a front (and paints a simple storefront
 * there for the distance, see `shopMask`), and the close-up building detail leaves out frames, doors and
 * ledges there (`shopHoles`), so nothing floats over a shop front.
 *
 * Drawing: four meshes, built for the fronts near the camera and rebuilt when that set or a shop's state
 * changes: boxes (one instanced box), awnings (one merged mesh, the only shadow caster with the boxes),
 * windows (instanced quads with the interior shader) and signs (instanced quads over one R8 text atlas).
 */
import * as THREE from 'three';
import { PART, type Building, type MeshChunk, type Shop, type ShopCategory, type ShopFront, type Shops, type StoreStyle, type World } from '../data/types';
import { hash1, linearRGB, NOISE_GLSL } from './glsl';
import { floorHeight } from './shellFilter';
import { zoneBehind, zoneView } from './zones';
import { FACADE_FAR, facadePieces, facadeReach, shopReach, type FacadePieces } from './facades';
import type { SharedUniforms } from './uniforms';
import type { Collider } from '../engine/types';

// ---------------------------------------------------------------------------------------------------------
// Categories and time

export const CAT_CODE: Record<ShopCategory, number> = {
  cafe: 0, tea: 1, restaurant: 2, fastfood: 3, bar: 4, sweets: 5, bank: 6, pharmacy: 7, books: 8, music: 9,
  clothes: 10, grocery: 11, beauty: 12, phone: 13, gift: 14, service: 15, cinema: 16,
};
/** Interior code of an empty unit (no shop). */
export const VACANT = 17;

const FOOD = new Set<ShopCategory>(['cafe', 'tea', 'restaurant', 'fastfood', 'bar', 'sweets']);

/** Usual hours per category when OSM has none: [open, close] (close may pass 24); weekends may differ. */
export const CATEGORY_HOURS: Record<ShopCategory, { week: [number, number]; sat: [number, number] | null; sun: [number, number] | null }> = {
  cafe: { week: [7, 19], sat: [8, 19], sun: [8, 18] },
  tea: { week: [11, 22], sat: [11, 23], sun: [11, 22] },
  restaurant: { week: [11, 22], sat: [11, 22.5], sun: [11, 21.5] },
  fastfood: { week: [10, 23], sat: [10, 24], sun: [10, 22] },
  bar: { week: [16, 26], sat: [12, 26], sun: [12, 24] },
  sweets: { week: [10, 22], sat: [10, 23], sun: [10, 22] },
  bank: { week: [9, 17], sat: [9, 13], sun: null },
  pharmacy: { week: [8, 22], sat: [9, 21], sun: [9, 20] },
  books: { week: [10, 21], sat: [10, 21], sun: [11, 20] },
  music: { week: [11, 20], sat: [11, 21], sun: [11, 19] },
  clothes: { week: [11, 19], sat: [11, 19], sun: [12, 18] },
  grocery: { week: [7, 23], sat: [7, 23], sun: [8, 22] },
  beauty: { week: [10, 19], sat: [10, 18], sun: [11, 17] },
  phone: { week: [10, 20], sat: [10, 20], sun: [11, 18] },
  gift: { week: [11, 20], sat: [11, 20], sun: [12, 19] },
  service: { week: [9, 18], sat: [10, 16], sun: null },
  cinema: { week: [12, 24], sat: [11, 25], sun: [11, 23] },
};

/** Opening span of a shop on a weekday (0 = Sunday, as berkeleyToday), or null when closed that day. */
export function shopSpan(s: Pick<Shop, 'cat' | 'hours'>, weekday: number): [number, number] | null {
  const wd = ((weekday % 7) + 7) % 7;
  if (s.hours && s.hours.length === 7) return s.hours[(wd + 6) % 7];
  const d = CATEGORY_HOURS[s.cat] ?? CATEGORY_HOURS.service;
  return wd === 0 ? d.sun : wd === 6 ? d.sat : d.week;
}

/** Is the shop open at `hours` (0..24) on `weekday` (0 = Sunday)? Late closings from the day before count. */
export function shopOpen(s: Pick<Shop, 'cat' | 'hours'>, weekday: number, hours: number): boolean {
  const h = ((hours % 24) + 24) % 24;
  const today = shopSpan(s, weekday);
  if (today && h >= today[0] && h < today[1]) return true;
  const yday = shopSpan(s, weekday - 1);
  return !!yday && yday[1] > 24 && h + 24 < yday[1];
}

// ---------------------------------------------------------------------------------------------------------
// Front geometry (pure)

/** A front as a line on its building's wall, with the height its shop fronts reach (m above the wall base). */
export interface FrontLine {
  front: number;
  building: number;
  ax: number;
  az: number;
  /** Unit direction a -> c and outward normal. */
  dx: number;
  dz: number;
  nx: number;
  nz: number;
  length: number;
  /** Top of the shop fronts above the wall base (the painted windows below it are left out). */
  top: number;
  /** Height of the shop fronts over the highest sidewalk point along them. */
  rise: number;
  /** The whole wall brings its own windows (a described wall; `front` is then -1 and `top` 0). */
  clear?: boolean;
}

/** Storefront: glazing up to ~2.6 m, fascia above, ending 3.75 m over the highest sidewalk point of the front. */
export const FRONT_RISE = 3.75;

/** Lines of the fronts, in their order, and after them the walls whose own window pattern is left out. */
export function frontLines(shops: Shops, buildings: readonly Building[], heightAt: (x: number, z: number) => number): FrontLine[] {
  const walls = (shops.facades ?? []).filter((f) => f.clear).map((f): FrontLine => {
    const dx = f.c[0] - f.a[0], dz = f.c[1] - f.a[1], length = Math.hypot(dx, dz) || 1e-6;
    return { front: -1, building: f.building, ax: f.a[0], az: f.a[1], dx: dx / length, dz: dz / length, nx: f.n[0], nz: f.n[1], length, top: 0, rise: 0, clear: true };
  });
  const fronts = shops.fronts.map((f, i): FrontLine => {
    const b = buildings[f.building];
    const dx0 = f.c[0] - f.a[0], dz0 = f.c[1] - f.a[1];
    const length = Math.hypot(dx0, dz0) || 1e-6;
    const dx = dx0 / length, dz = dz0 / length;
    // the wall the shops stand in: on a building of several masses, the one behind the front
    const zv = b.zones ? zoneView(b, zoneBehind(b, (f.a[0] + f.c[0]) / 2, (f.a[1] + f.c[1]) / 2, f.n[0], f.n[1])) : b;
    const wh = Math.max(0.5, zv.eave - zv.base);
    let rise = 0;
    const n = Math.max(2, Math.ceil(length / 3));
    for (let k = 0; k <= n; k++) {
      const s = (length * k) / n;
      rise = Math.max(rise, heightAt(f.a[0] + dx * s + f.n[0] * 1.2, f.a[1] + dz * s + f.n[1] * 1.2) - b.base);
    }
    const tall = f.style?.h ?? FRONT_RISE;
    const top = wh < tall + 0.6 ? Math.max(2.6, wh - 0.25) : Math.min(wh - 0.4, Math.max(tall, rise + tall));
    return { front: i, building: f.building, ax: f.a[0], az: f.a[1], dx, dz, nx: f.n[0], nz: f.n[1], length, top, rise: top - Math.max(0, rise) };
  });
  return [...fronts, ...walls];
}

/** Fronts per building. */
export function linesByBuilding(lines: readonly FrontLine[]): Map<number, FrontLine[]> {
  const m = new Map<number, FrontLine[]>();
  for (const l of lines) {
    const a = m.get(l.building);
    if (a) a.push(l); else m.set(l.building, [l]);
  }
  return m;
}

/**
 * Where a front lies on a straight wall (point x0, z0 at u = u0, direction d, outward normal n): its u range
 * there, or null when it is not on that wall (other side, other line, no overlap).
 */
export function frontOnWall(l: FrontLine, w: { x0: number; z0: number; u0: number; u1: number; dx: number; dz: number; nx: number; nz: number }, tol = 0.6): [number, number] | null {
  if (l.nx * w.nx + l.nz * w.nz < 0.95) return null;
  const off = (l.ax - w.x0) * w.nx + (l.az - w.z0) * w.nz;
  if (Math.abs(off) > tol) return null;
  const ua = w.u0 + (l.ax - w.x0) * w.dx + (l.az - w.z0) * w.dz;
  const uc = ua + l.length * (l.dx * w.dx + l.dz * w.dz);
  const lo = Math.max(Math.min(ua, uc), w.u0), hi = Math.min(Math.max(ua, uc), w.u1);
  return hi - lo > 0.3 ? [lo, hi] : null;
}

/** Added to the top of the fronts in the mask where the whole wall brings its own windows. */
export const CLEAR_WALL = 600;

/**
 * Facade shader mask for a shell chunk: per vertex (u0, u1, top) in 1/50 m (Uint16), the u range of the shop
 * front on its wall and the front's top; zeros where there is none. Wall quads take the range of the fronts
 * whose line they lie on, so the shader leaves out (and repaints) exactly the shop-front part of the wall.
 */
export function shopMask(chunk: MeshChunk, byBuilding: Map<number, FrontLine[]>): Uint16Array {
  const { index: idx, uv, part, bid, position: pos, normal: nor } = chunk;
  const nv = pos.length / 3;
  const out = new Uint16Array(nv * 3);
  if (!byBuilding.size) return out;
  const q = (v: number) => Math.max(0, Math.min(65535, Math.round(v * 50)));
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t];
    if (part[a] !== PART.wall) continue;
    const lines = byBuilding.get(bid[a]);
    if (!lines) continue;
    // u direction of this quad: horizontal displacement per metre of u between two of its vertices
    let ux = 0, uz = 0, found = false;
    for (let i = 0; i < 3 && !found; i++) {
      for (let j = i + 1; j < 3; j++) {
        const p = idx[t + i], r = idx[t + j];
        const du = uv[r * 2] - uv[p * 2];
        if (Math.abs(du) < 0.05) continue;
        ux = (pos[r * 3] - pos[p * 3]) / du; uz = (pos[r * 3 + 2] - pos[p * 3 + 2]) / du;
        const l = Math.hypot(ux, uz) || 1;
        ux /= l; uz /= l;
        found = true;
        break;
      }
    }
    if (!found) continue;
    // the quad's wall line through vertex a, unbounded along u; its normal square to it (the baked ones are rounded)
    const x0 = pos[a * 3], z0 = pos[a * 3 + 2], ua0 = uv[a * 2], side = nor[a * 3] * uz - nor[a * 3 + 2] * ux < 0 ? -1 : 1;
    const wall = { x0: x0 - ux * 1e5, z0: z0 - uz * 1e5, u0: ua0 - 1e5, u1: ua0 + 1e5, dx: ux, dz: uz, nx: uz * side, nz: -ux * side };
    let lo = Infinity, hi = -Infinity, top = 0, clear = 0;
    for (const l of lines) {
      const r = frontOnWall(l, wall);
      if (!r) continue;
      lo = Math.min(lo, r[0]); hi = Math.max(hi, r[1]); top = Math.max(top, l.top);
      if (l.clear) clear = CLEAR_WALL;
    }
    if (hi <= lo) continue;
    for (let k = 0; k < 3; k++) {
      const v = idx[t + k];
      out[v * 3] = q(lo); out[v * 3 + 1] = q(hi); out[v * 3 + 2] = q(top + clear);
    }
  }
  return out;
}

/** A shop front's span on a building-detail wall run: no frames, doors or ledges below `top` in [u0, u1]. */
export interface ShopHole { u0: number; u1: number; top: number }

/**
 * One unit of a front: a shop, or what stands between shops: an empty shop, a lobby, a quiet closed front, plain wall (known
 * from a source, or 'gap' where nothing is mapped). s0, s1: metres from the front's start.
 */
export interface Unit { shop: Shop | null; s0: number; s1: number; kind?: NonNullable<ShopFront['units']>[number]['kind'] }

/**
 * Units along a front: its shops, with the gaps between them (and to the front's ends) filled by plain units
 * of at most 8 m; gaps under 1.2 m go to the shop before them. `known`: stretches whose state a source gives.
 */
export function frontUnits(length: number, shops: readonly Shop[], known: NonNullable<ShopFront['units']> = []): Unit[] {
  const list: Unit[] = [...shops.map((s) => ({ shop: s, s0: s.s0, s1: s.s1 })), ...known.map((k) => ({ shop: null, ...k }))].sort((a, b) => a.s0 - b.s0);
  const out: Unit[] = [];
  let at = 0;
  const fill = (to: number) => {
    const gap = to - at;
    if (gap <= 1e-6) return;
    if (gap < 1.2 && out.length) { out[out.length - 1].s1 = to; at = to; return; }
    const n = Math.max(1, Math.ceil(gap / 8));
    for (let k = 0; k < n; k++) out.push({ shop: null, s0: at + (gap * k) / n, s1: at + (gap * (k + 1)) / n });
    at = to;
  };
  for (const s of list) {
    const s0 = Math.max(at, Math.min(s.s0, length)), s1 = Math.min(length, s.s1);
    if (s1 - s0 < 0.5) continue;
    fill(s0);
    out.push({ ...s, s0, s1 });
    at = s1;
  }
  fill(length);
  // a leading sliver smaller than 1.2 m joins the first shop
  if (out.length > 1 && !out[0].shop && !out[0].kind && out[0].s1 - out[0].s0 < 1.2 && out[1].shop) { out[1].s0 = out[0].s0; out.shift(); }
  return out;
}

/** Fascia board size for a unit: about 0.62 m tall, as wide as the name needs (never past the pilasters). */
export function signLayout(innerW: number, textAspect: number, bandH = 0.62): { w: number; h: number } {
  const h = Math.min(bandH, 0.72);
  const want = textAspect * h * 0.92 + 0.5;
  const w = Math.max(Math.min(1.8, innerW - 0.2), Math.min(innerW - 0.2, want));
  return { w: Math.max(0.6, w), h };
}

/** Where the door goes in a unit (centre, m from the unit start). */
export function doorAt(width: number, key: number): number {
  if (width < 4.2) return key % 2 ? width - 0.85 : 0.85;
  const k = key % 3;
  return k === 0 ? 0.95 : k === 1 ? width - 0.95 : width / 2;
}

/** Distance from a point to the nearest kerb (road centre-line distance less half its width). */
export function kerbDistance(x: number, z: number, roads: readonly { width: number; points: readonly (readonly [number, number])[] }[]): number {
  let best = Infinity;
  for (const r of roads) {
    const p = r.points;
    for (let i = 1; i < p.length; i++) {
      const ax = p[i - 1][0], az = p[i - 1][1], bx = p[i][0], bz = p[i][1];
      const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
      const d = Math.hypot(x - ax - dx * t, z - az - dz * t) - r.width / 2;
      if (d < best) best = d;
    }
  }
  return best;
}

// ---------------------------------------------------------------------------------------------------------
// Lettering

export interface Lettering { font: string; upper: boolean }

const SANS = '"Source Sans 3 Variable", "Source Sans 3", "Helvetica Neue", Arial, sans-serif';
const SERIF = '"EB Garamond", Garamond, Georgia, serif';
const DISPLAY = '"Cormorant Garamond", "EB Garamond", Georgia, serif';

/** A typeface for a shop's name by category (seeded): plain text, never a brand's own lettering. */
export function lettering(s: Pick<Shop, 'cat' | 'key' | 'brand'>): Lettering {
  const k = s.key % 7;
  switch (s.cat) {
    case 'books': return { font: `600 52px ${SERIF}`, upper: k < 3 };
    case 'bar': return k < 4 ? { font: `600 52px ${SERIF}`, upper: true } : { font: `italic 400 56px ${SERIF}`, upper: false };
    case 'restaurant': return k < 3 ? { font: `600 54px ${DISPLAY}`, upper: false } : k < 5 ? { font: `600 50px ${SERIF}`, upper: true } : { font: `700 48px ${SANS}`, upper: false };
    case 'cafe': case 'sweets': case 'beauty':
      return k < 3 ? { font: `italic 400 58px ${SERIF}`, upper: false } : k < 5 ? { font: `600 56px ${DISPLAY}`, upper: false } : { font: `600 46px ${SANS}`, upper: true };
    case 'tea': return k < 4 ? { font: `700 48px ${SANS}`, upper: false } : { font: `italic 400 58px ${SERIF}`, upper: false };
    default: return { font: `700 48px ${SANS}`, upper: s.cat === 'fastfood' || s.cat === 'pharmacy' || s.cat === 'grocery' || s.cat === 'music' || s.cat === 'cinema' || k < 2 };
  }
}

/** Neon window words per category (steady glow while open). */
/** Atlas key of the sign in empty shops' windows. */
export const LEASE_KEY = 'lease|FOR LEASE';

export const NEON_WORDS: Partial<Record<ShopCategory, string[]>> = {
  cafe: ['COFFEE', 'ESPRESSO', 'OPEN'], tea: ['BOBA', 'TEA', 'OPEN'], restaurant: ['OPEN', 'OPEN'], fastfood: ['OPEN', 'EAT'],
  bar: ['BEER', 'COCKTAILS', 'OPEN'], sweets: ['OPEN', 'DESSERTS'], books: ['BOOKS'], music: ['RECORDS', 'VINYL'],
  gift: ['OPEN'], beauty: ['OPEN'], phone: ['OPEN'], clothes: ['OPEN'],
};
const NEON_FONT = `400 52px ${SANS}`;
const NEON_COLOURS = [0xff3b5c, 0xff6ad5, 0x47e5ff, 0xffb347, 0x7dff8a, 0xff4a2a];

export interface AtlasEntry { x: number; y: number; w: number; h: number }

/** Packs text entries (measured widths in px) into rows of a fixed-width atlas. */
export function packRows(widths: readonly number[], width: number, rowH: number, gap = 6): { rects: AtlasEntry[]; height: number } {
  const rects: AtlasEntry[] = [];
  let x = gap, y = gap;
  for (const w0 of widths) {
    const w = Math.min(width - 2 * gap, Math.ceil(w0));
    if (x + w + gap > width) { x = gap; y += rowH + gap; }
    rects.push({ x, y, w, h: rowH });
    x += w + gap;
  }
  return { rects, height: y + rowH + gap };
}

const ROW_H = 68;
const ATLAS_W = 4096;

interface TextAtlas {
  texture: THREE.DataTexture | null;
  /** UV rect (u0, v0, du, dv) and aspect of an entry. */
  get(key: string): { uv: [number, number, number, number]; aspect: number } | null;
  dispose(): void;
}

function buildAtlas(entries: { key: string; text: string; font: string; neon: boolean }[]): TextAtlas {
  const map = new Map<string, number>();
  const uniq = entries.filter((e) => (map.has(e.key) ? false : (map.set(e.key, map.size), true)));
  if (typeof document === 'undefined' || !uniq.length) return { texture: null, get: () => null, dispose() {} };
  const canvas = document.createElement('canvas');
  const g = canvas.getContext('2d', { willReadFrequently: true });
  if (!g) return { texture: null, get: () => null, dispose() {} };
  const measure = () => uniq.map((e) => { g.font = e.font; return Math.min(1500, g.measureText(e.text).width + (e.neon ? 30 : 26)); });
  let { rects, height } = packRows(measure(), ATLAS_W, ROW_H);
  height = Math.min(4096, height);
  canvas.width = ATLAS_W;
  canvas.height = height;
  const data = new Uint8Array(ATLAS_W * height);
  const tex = new THREE.DataTexture(data, ATLAS_W, height, THREE.RedFormat, THREE.UnsignedByteType);
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 8;
  tex.flipY = false;
  const draw = () => {
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = '#000';
    g.fillRect(0, 0, ATLAS_W, height);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    uniq.forEach((e, i) => {
      const r = rects[i];
      if (r.y + r.h > height) return;
      g.font = e.font;
      const cx = r.x + r.w / 2, cy = r.y + r.h / 2 + 2;
      if (e.neon) {
        // a tube: thick soft stroke with a bright core
        g.lineJoin = 'round';
        g.strokeStyle = 'rgb(150,150,150)';
        g.lineWidth = 7;
        g.strokeText(e.text, cx, cy, r.w - 20);
        g.strokeStyle = '#fff';
        g.lineWidth = 3.2;
        g.strokeText(e.text, cx, cy, r.w - 20);
      } else {
        g.fillStyle = '#fff';
        g.fillText(e.text, cx, cy, r.w - 18);
      }
    });
    const img = g.getImageData(0, 0, ATLAS_W, height).data;
    for (let i = 0, j = 0; i < data.length; i++, j += 4) data[i] = img[j];
    tex.needsUpdate = true;
  };
  draw();
  // Redraw once the web fonts are in (the first pass may have used fallbacks); widths stay as measured.
  const fonts = (document as Document & { fonts?: FontFaceSet }).fonts;
  if (fonts) {
    void Promise.all([`600 52px ${SERIF}`, `italic 400 58px ${SERIF}`, `600 56px ${DISPLAY}`, `700 48px ${SANS}`].map((f) => fonts.load(f).catch(() => null)))
      .then(() => draw()).catch(() => {});
  }
  return {
    texture: tex,
    get(key) {
      const i = map.get(key);
      if (i === undefined) return null;
      const r = rects[i];
      if (r.y + r.h > height) return null;
      return { uv: [r.x / ATLAS_W, r.y / height, r.w / ATLAS_W, r.h / height], aspect: r.w / r.h };
    },
    dispose() { tex.dispose(); },
  };
}

// ---------------------------------------------------------------------------------------------------------
// Pieces of a front (CPU)

/** Box instance: centre, size (along the wall, up, out), yaw of the wall, tilt about the along-wall axis. */
interface BoxP { x: number; y: number; z: number; sx: number; sy: number; sz: number; yaw: number; tilt: number; c: readonly number[]; emit: number; roll?: number }
/** Window pane with a room behind it. */
interface PaneP { x: number; y: number; z: number; yaw: number; w: number; h: number; depth: number; cat: number; wall: readonly number[]; floor: readonly number[]; light: number; shutter: number; rx0: number; rx1: number; ry0: number; ry1: number; seed: number }
/** Text quad. mode 0 board, 1 neon, 2 painted letters. */
interface SignP { x: number; y: number; z: number; yaw: number; w: number; h: number; mode: number; glow: number; uv: readonly number[]; aspect: number; bg: readonly number[]; fg: readonly number[] }
interface AwningP { s0: number; s1: number; y: number; depth: number; drop: number; c: readonly number[]; stripes: boolean; barrel: boolean; front: FrontLine; base: number }

/**
 * Light thrown on the sidewalk at night: a flat decal from the wall outward (x, z: its middle at the wall; d along
 * the front, n outward; w wide, depth deep; y0..y3 the ground at its corners: wall-left, wall-right, out-left,
 * out-right). streak 0: a soft window pool; 1: a neon sign's coloured glow with a broken reflection streak.
 */
export interface SpillP { x: number; z: number; dx: number; dz: number; nx: number; nz: number; w: number; depth: number; k: number; streak: number; y: [number, number, number, number]; c: readonly number[] }
interface FrontPieces { boxes: BoxP[]; panes: PaneP[]; signs: SignP[]; awnings: AwningP[]; colliders: Collider[]; spills: SpillP[] }

const lin = (hex: number) => linearRGB(hex);
const shade = (c: readonly number[], k: number) => [c[0] * k, c[1] * k, c[2] * k];
const mixc = (a: readonly number[], b: readonly number[], t: number) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

const FRAME_COLOURS = [0x1c1d1f, 0x2b2420, 0x3b3f44, 0xe8e4da, 0x183024, 0x5a1d1d].map(lin);
const BULKHEAD = [0x2a2a2a, 0x6b5a48, 0x8c8278, 0x3a2b22, 0x1f3a33].map(lin);
const INTERIOR_WALL: Record<number, number[]> = {
  0: lin(0xe9dcc6), 1: lin(0xf3ece4), 2: lin(0xd8b48f), 3: lin(0xf0e4cf), 4: lin(0x5a2d22), 5: lin(0xf8e6ec), 6: lin(0xe8e6e0),
  7: lin(0xf4f6f6), 8: lin(0xc9a77c), 9: lin(0x3a3438), 10: lin(0xf2f0ec), 11: lin(0xf4f2ea), 12: lin(0xf6e4e6), 13: lin(0xf2f4f6),
  14: lin(0xe9d6b0), 15: lin(0xeceae4), 16: lin(0x3a1d22), 17: lin(0x8a8884),
};
const INTERIOR_FLOOR: Record<number, number[]> = {
  0: lin(0x6b4a30), 1: lin(0xbfb2a2), 2: lin(0x5a3a26), 3: lin(0xb9b0a4), 4: lin(0x3a2418), 5: lin(0xd8cfc8), 6: lin(0x8c8a86),
  7: lin(0xd0d2d2), 8: lin(0x6e4b2c), 9: lin(0x2c2a2a), 10: lin(0xa89a8a), 11: lin(0xbab6ae), 12: lin(0xe0d6d2), 13: lin(0xc8cacc),
  14: lin(0x7a5a3a), 15: lin(0xa8a6a0), 16: lin(0x5a1a20), 17: lin(0x6a6864),
};
const CHAIR_COLOURS = [0x1d2a22, 0x1a1a1a, 0x9aa0a4, 0x6b3a22, 0x2a3a5a].map(lin);
const LOBBY = lin(0x2a2622);
export interface ShopState { open: boolean; night: boolean }

export interface FrontInput {
  line: FrontLine;
  units: Unit[];
  /** Linear wall colour of the building. */
  wall: readonly number[];
  base: number;
  heightAt(x: number, z: number): number;
  /** Sidewalk depth in front of the wall at s along the front (m). */
  sidewalk(s: number): number;
  state(shop: Shop): ShopState;
  /** Is it dark (for the units without a shop)? */
  night: boolean;
  /** Shop-front parts known from photos. */
  style?: StoreStyle;
  text(key: string): { uv: [number, number, number, number]; aspect: number } | null;
  nameKey(shop: Shop): string;
  neonKey(word: string): string;
  /** Full fronts (boxes, windows, furniture) or signs and awnings only. */
  full: boolean;
  /** The building above: floor height, floors, wall height (m) and material class, for fire escapes; `seen`: its walls come from a photo. */
  upper?: { fh: number; levels: number; wh: number; mat: number; seen?: boolean };
  seating: boolean;
  /** Blade signs already placed on neighbouring fronts (world x, z), shared across fronts; new ones are added. */
  blades?: [number, number][];
}

/** Whether a blade sign at (x, z) keeps clear of the ones already placed (3.2 m apart). */
export function bladeClear(placed: readonly (readonly [number, number])[], x: number, z: number, gap = 3.2): boolean {
  return placed.every(([qx, qz]) => Math.hypot(qx - x, qz - z) >= gap);
}

/** Every piece of one front. */
export function frontPieces(fi: FrontInput): FrontPieces {
  const L = fi.line;
  const out: FrontPieces = { boxes: [], panes: [], signs: [], awnings: [], colliders: [], spills: [] };
  // A pool of light on the sidewalk in front of [s0, s1] (night only, full fronts).
  const spill = (s0: number, s1: number, depth: number, k: number, c: readonly number[], streak: number) => {
    if (!(depth > 0.6 && s1 - s0 > 0.3 && k > 0.01)) return;
    const sm = (s0 + s1) / 2, w = s1 - s0;
    const [x, z] = at(sm, 0.1);
    const y = (s: number, o: number) => fi.heightAt(...at(s, o)) + 0.035;
    out.spills.push({ x, z, dx: L.dx, dz: L.dz, nx: L.nx, nz: L.nz, w, depth, k, streak, c,
      y: [y(s0, 0.15), y(s1, 0.15), y(s0, depth), y(s1, depth)] });
  };
  const yaw = Math.atan2(L.nx, L.nz);
  const Y = fi.base + L.top;
  const at = (s: number, o: number): [number, number] => [L.ax + L.dx * s + L.nx * o, L.az + L.dz * s + L.nz * o];
  const box = (s: number, y0: number, y1: number, w: number, o0: number, o1: number, c: readonly number[], emit = 0, tilt = 0, yw = yaw) => {
    if (!(w > 0.005 && y1 - y0 > 0.005 && o1 - o0 > 0.002)) return;
    const [x, z] = at(s, (o0 + o1) / 2);
    out.boxes.push({ x, y: (y0 + y1) / 2, z, sx: w, sy: y1 - y0, sz: o1 - o0, yaw: yw, tilt, c, emit });
  };
  const fseed = hash1(L.front * 7919 + 13);
  const sty = fi.style;
  const pick = (c: number | undefined) => (c === undefined ? undefined : lin(c));
  const frameC = pick(sty?.frame) ?? FRAME_COLOURS[Math.floor(fseed * FRAME_COLOURS.length)];
  const pilC = pick(sty?.pier) ?? (fseed < 0.5 ? shade(fi.wall, 0.82) : mixc(fi.wall, frameC, 0.6));
  const PIL = sty?.pw ?? 0.34, PIL_O = 0.14;
  // Blade signs already placed (world x, z): neighbours keep 3.2 m apart so they never overlap.
  const blades = fi.blades ?? [];

  fi.units.forEach((u, ui) => {
    const W = u.s1 - u.s0;
    const shop = u.shop;
    const key = shop ? shop.key : Math.floor(hash1(L.front * 131 + ui * 17) * 1e5);
    const h = (k: number) => hash1(key * 31 + k * 7 + L.front);
    const mid = (u.s0 + u.s1) / 2;
    const [gx, gz] = at(mid, 1.2);
    const gy = fi.heightAt(gx, gz);
    const H = Math.max(2.9, Y - gy);
    const glazeTop = gy + (sty?.glaze ? Math.min(sty.glaze + (Y - gy - L.rise), H - 0.45) : Math.min(2.6, H - 1.05));
    const fasciaY0 = glazeTop + (sty ? 0.06 : 0.3), fasciaY1 = Y - 0.22;
    // units without a mapped business: what a source says, else a closed front or (under flats) the odd lobby
    const kind = shop ? 'shop' : u.kind ?? (h(1) < ((fi.upper?.levels ?? 1) > 2 ? 0.34 : 0.1) ? 'lobby' : 'quiet');
    const catCode = shop ? CAT_CODE[shop.cat] : VACANT;
    const st = shop ? fi.state(shop) : { open: false, night: fi.night };
    const bg = shop ? lin(shop.bg) : fi.wall;
    const fg = shop ? lin(shop.fg) : [1, 1, 1];
    const lobby = kind === 'lobby';
    const inner0 = u.s0 + PIL / 2, inner1 = u.s1 - PIL / 2;
    const innerW = inner1 - inner0;

    // ---- signs (all tiers)
    if (shop) {
      const name = fi.text(fi.nameKey(shop));
      const wantAwning = shop.awningSeen || (!sty && shop.awning !== undefined && (FOOD.has(shop.cat) ? h(2) < 0.62 : h(2) < 0.4) && innerW > 2.2);
      if (wantAwning) {
        const depth = Math.min(1.5, Math.max(0.9, fi.sidewalk(mid) - 1.4));
        const top = Math.min(glazeTop + 0.28, fasciaY0 - 0.02);
        out.awnings.push({
          s0: inner0 + 0.05, s1: inner1 - 0.05, y: top, depth, drop: 0.5, c: lin(shop.awning!), stripes: h(3) < 0.45 && !shop.brand && !shop.awningSeen,
          barrel: h(4) < 0.18 && !shop.awningSeen, front: L, base: gy,
        });
      }
      if (name && sty?.sign !== false) {
        const band = Math.min(0.7, fasciaY1 - fasciaY0 - 0.08);
        if (band > 0.2) {
          const lay = signLayout(innerW, name.aspect, band);
          const sy = Math.min(fasciaY1 - lay.h / 2, fasciaY0 + 0.12 + lay.h / 2);
          const sc = inner0 + innerW / 2;
          const [x, z] = at(sc, PIL_O + (sty?.letters ? 0.02 : 0.09));
          const lit = st.open ? 1 : st.night ? 0.25 : 0;
          out.signs.push({ x, y: sy, z, yaw, w: lay.w, h: lay.h, mode: sty?.letters ? 2 : 0, glow: lit, uv: name.uv, aspect: name.aspect, bg, fg });
          if (fi.full && !sty?.letters) box(sc, sy - lay.h / 2 - 0.03, sy + lay.h / 2 + 0.03, lay.w + 0.06, PIL_O - 0.02, PIL_O + 0.085, shade(bg, 0.7));
        }
        // projecting blade sign on bars, some cafés, bookshops and restaurants
        const wantBlade = fi.full && !sty && (shop.cat === 'bar' || shop.cat === 'books' || (FOOD.has(shop.cat) && h(5) < 0.35) || h(5) < 0.12) && W > 3;
        const ends = h(6) < 0.5 ? [u.s0 + 0.45, u.s1 - 0.45] : [u.s1 - 0.45, u.s0 + 0.45];
        const bs = wantBlade ? ends.find((e) => bladeClear(blades, ...at(e, 1.1))) : undefined;
        if (bs !== undefined) {
          blades.push(at(bs, 1.1));
          const bw = 1.05, bh = 0.5, by = Math.max(gy + 2.75, fasciaY0 + 0.05) + bh / 2;
          const bo = 0.55 + bw / 2;
          const [x, z] = at(bs, bo);
          const bladeBg = shade(bg, 1), bladeFg = fg;
          const side = (dir: number) => {
            const ox = L.dx * dir * 0.026, oz = L.dz * dir * 0.026;
            out.signs.push({ x: x + ox, y: by, z: z + oz, yaw: Math.atan2(L.dx * dir, L.dz * dir), w: bw, h: bh, mode: 0, glow: st.open ? 1 : 0, uv: name.uv, aspect: name.aspect, bg: bladeBg, fg: bladeFg });
          };
          side(1); side(-1);
          if (fi.full) {
            const [bx, bz] = at(bs, bo);
            out.boxes.push({ x: bx, y: by, z: bz, sx: 0.05, sy: bh + 0.04, sz: bw + 0.04, yaw, tilt: 0, c: frameC, emit: 0 });
            box(bs, by + bh / 2 + 0.02, by + bh / 2 + 0.06, 0.05, 0, bo + bw / 2, frameC);
          }
        }
      }
      // neon window sign
      const words = NEON_WORDS[shop.cat];
      if (words && h(7) < 0.5 && innerW > 2.4) {
        const word = words[Math.floor(h(8) * words.length)];
        const ne = fi.text(fi.neonKey(word));
        if (ne) {
          const nh = 0.24, nw = Math.min(innerW * 0.32, ne.aspect * nh);
          const door = doorAt(innerW, key);
          // on the glass away from the door
          const ns = inner0 + (door < innerW / 2 ? innerW * 0.7 : innerW * 0.3);
          const [x, z] = at(ns, fi.full ? 0.035 : PIL_O + 0.02);
          const nc = lin(NEON_COLOURS[Math.floor(h(9) * NEON_COLOURS.length)]);
          out.signs.push({ x, y: Math.min(glazeTop - 0.35, gy + 2.0), z, yaw, w: nw, h: nh, mode: 1, glow: st.open ? 1 : 0, uv: ne.uv, aspect: ne.aspect, bg: [0, 0, 0], fg: nc });
          // its coloured glow and a broken reflection on the pavement below
          if (fi.full && st.open && st.night) spill(ns - nw / 2 - 0.9, ns + nw / 2 + 0.9, Math.min(3.2, fi.sidewalk(mid) - 0.3), 1, nc, 1);
        }
      }
    }
    if (!fi.full) return;

    // ---- structure
    if (kind === 'wall') return;
    if (PIL > 0) {
      box(u.s0 + (ui ? 0 : PIL / 2), gy - 0.3, Y, PIL, 0, PIL_O, pilC);
      if (ui === fi.units.length - 1) box(u.s1 - PIL / 2, gy - 0.3, Y, PIL, 0, PIL_O, pilC);
    }
    // cornice over the front, and the sign band wall
    box(mid, Y - 0.2, Y, W + 0.02, 0, 0.24, pick(sty?.cornice) ?? shade(pilC, 1.05));
    box(mid, glazeTop, Y - 0.2, innerW, 0, PIL ? 0.06 : 0.1, pick(sty?.band) ?? (lobby || !shop ? fi.wall : shade(mixc(fi.wall, bg, 0.25), 0.95)));

    if (lobby) {
      // residential lobby: solid wall, a door with a lit glazed top and an address lamp
      box(mid, gy - 0.3, glazeTop, innerW, 0, 0.05, sty?.pier === undefined ? fi.wall : pilC);
      const ds = inner0 + Math.min(innerW - 0.7, Math.max(0.7, innerW / 2));
      box(ds, gy, gy + 2.3, 1.1, 0, 0.09, frameC);
      box(ds, gy + 0.05, gy + 2.2, 0.92, 0, 0.1, LOBBY);
      box(ds, gy + 2.32, gy + 2.36, 1.4, 0, 0.5, shade(frameC, 1.2));
      box(ds + 0.8, gy + 1.9, gy + 2.1, 0.12, 0, 0.12, [0.9, 0.82, 0.6], 1.2);
      return;
    }

    const room = { rx0: -0.0, rx1: innerW, ry0: -0.5, ry1: 3.2 };
    const depth = 3.2 + 2.5 * h(10);
    const wallC = INTERIOR_WALL[catCode], floorC = INTERIOR_FLOOR[catCode];
    // Closed at night: about half keep their display lights on (the street never goes fully dark).
    const light = shop ? (st.open ? 1 : st.night ? (h(11) < 0.55 ? 0.3 : 0.03) : 0.12) : kind === 'quiet' && st.night && h(11) < 0.25 ? 0.2 : 0.05;
    if (kind === 'empty' && h(20) < 0.5 && innerW > 2.4) {
      const t = fi.text(LEASE_KEY);
      if (t) {
        const [x, z] = at(inner0 + innerW * 0.5, 0.035);
        const lh = 0.24;
        out.signs.push({ x, y: gy + 1.55, z, yaw, w: Math.min(innerW * 0.6, t.aspect * lh), h: lh, mode: 2, glow: 0, uv: t.uv, aspect: t.aspect, bg: [0, 0, 0], fg: [0.85, 0.12, 0.08] });
      }
    }
    const shutter = (shop && !st.open && st.night && h(12) < 0.3 && !FOOD.has(shop.cat)) || (kind === 'quiet' && h(12) < 0.34) ? 1 : 0;
    // window light thrown out over the sidewalk, warm with a little of the room's colour
    if (st.night && !shutter && light > 0.1) {
      const wc = mixc([1.0, 0.78, 0.52], wallC, 0.25);
      spill(inner0 - 0.4, inner1 + 0.4, Math.min(4.2, fi.sidewalk(mid) - 0.25), light, wc, 0);
    }
    const nBays = sty?.bays ? Math.max(1, Math.round(innerW / sty.bays)) : 1;
    const door = nBays > 1 ? (Math.floor(doorAt(innerW, key) / innerW * nBays) + 0.5) * innerW / nBays : doorAt(innerW, key);
    const DW = 1.0;
    const dsC = inner0 + door;
    const bulkC = pick(sty?.base) ?? BULKHEAD[Math.floor(h(13) * BULKHEAD.length)];
    for (let k = 1; k < nBays; k++) box(inner0 + (innerW * k) / nBays, gy - 0.3, glazeTop + 0.02, Math.max(0.16, PIL * 0.8), 0, PIL_O - 0.02, pilC);
    if (sty?.transom) {
      // a row of small lights over the windows
      const ty = glazeTop - Math.min(0.62, (glazeTop - gy) * 0.2), n = Math.max(2, Math.round(innerW / 0.5));
      box(mid, ty - 0.04, ty + 0.04, innerW, 0, 0.08, frameC);
      for (let k = 1; k < n; k++) box(inner0 + (innerW * k) / n, ty, glazeTop, 0.035, 0, 0.05, frameC);
    }
    const sill = gy + 0.48;
    // pane(s) either side of the door, and the door's own glass down to the ground
    const pane = (p0: number, p1: number, y0: number, y1: number) => {
      if (p1 - p0 < 0.12) return;
      const [x, z] = at((p0 + p1) / 2, 0.02);
      out.panes.push({
        x, y: y0, z, yaw, w: p1 - p0, h: y1 - y0, depth, cat: catCode, wall: wallC, floor: floorC, light, shutter,
        rx0: room.rx0 - (p0 - inner0), rx1: room.rx1 - (p0 - inner0), ry0: gy - 0.0 - y0, ry1: gy + room.ry1 - y0, seed: (key % 997) / 997,
      });
    };
    const dl = dsC - DW / 2, dr = dsC + DW / 2;
    pane(inner0, dl, sill, glazeTop);
    pane(dr, inner1, sill, glazeTop);
    pane(dl, dr, gy + 0.02, gy + 2.3);
    box(dsC, gy + 2.3, glazeTop, DW, 0, 0.03, frameC);
    // bulkheads under the windows
    if (dl - inner0 > 0.1) box((inner0 + dl) / 2, gy - 0.3, sill, dl - inner0, 0, 0.1, bulkC);
    if (inner1 - dr > 0.1) box((dr + inner1) / 2, gy - 0.3, sill, inner1 - dr, 0, 0.1, bulkC);
    // mullions, sill and head
    const mull = (p0: number, p1: number) => {
      const n = Math.max(1, Math.round((p1 - p0) / 1.9));
      for (let k = 1; k < n; k++) box(p0 + ((p1 - p0) * k) / n, sill, glazeTop, 0.06, 0, 0.07, frameC);
      box((p0 + p1) / 2, sill - 0.05, sill + 0.03, p1 - p0, 0, 0.12, frameC);
    };
    if (dl - inner0 > 0.3) mull(inner0, dl);
    if (inner1 - dr > 0.3) mull(dr, inner1);
    box(mid, glazeTop - 0.03, glazeTop + 0.05, innerW, 0, 0.08, frameC);
    // door frame and leaf (ajar by day while open)
    box(dl, gy, glazeTop, 0.07, 0, 0.08, frameC);
    box(dr, gy, glazeTop, 0.07, 0, 0.08, frameC);
    const ajar = shop && st.open && !st.night && h(14) < 0.5;
    const leafW = DW - 0.06;
    if (ajar) {
      // leaf swung 70° outward about the hinge at the door's right edge
      const ang = (70 * Math.PI) / 180;
      const hs = dr - 0.04;
      const cx = hs - Math.cos(ang) * leafW / 2, co = 0.05 + Math.sin(ang) * leafW / 2;
      const [x, z] = at(cx, co);
      const ly = yaw - ang;
      for (const [yy0, yy1] of [[gy + 0.02, gy + 0.26], [gy + 2.18, gy + 2.28]]) out.boxes.push({ x, y: (yy0 + yy1) / 2, z, sx: leafW, sy: yy1 - yy0, sz: 0.045, yaw: ly, tilt: 0, c: frameC, emit: 0 });
      for (const side of [-1, 1]) {
        const ex = x + Math.cos(ly) * side * (leafW / 2 - 0.04), ez = z - Math.sin(ly) * side * (leafW / 2 - 0.04);
        out.boxes.push({ x: ex, y: gy + 1.15, z: ez, sx: 0.08, sy: 2.26, sz: 0.045, yaw: ly, tilt: 0, c: frameC, emit: 0 });
      }
    } else {
      box(dsC, gy + 0.02, gy + 0.26, leafW, 0.02, 0.06, frameC);
      box(dsC, gy + 2.18, gy + 2.28, leafW, 0.02, 0.06, frameC);
      box(dsC - leafW / 2 + 0.04, gy, gy + 2.28, 0.08, 0.02, 0.06, frameC);
      box(dsC + leafW / 2 - 0.04, gy, gy + 2.28, 0.08, 0.02, 0.06, frameC);
      box(dsC + (door < innerW / 2 ? 0.32 : -0.32), gy + 0.95, gy + 1.15, 0.03, 0.06, 0.1, [0.6, 0.58, 0.55]);
    }
    // a step at the door where the sidewalk dips below the wall base
    // ---- sidewalk furniture while open
    if (!shop || !st.open) return;
    const walk = fi.sidewalk(mid);
    if (FOOD.has(shop.cat) || shop.cat === 'books' || shop.cat === 'gift') {
      if (h(15) < 0.55 && walk > 2.4 && !st.night) {
        // A-frame sandwich board beside the door, out on the sidewalk
        const bs = Math.min(inner1 - 0.4, Math.max(inner0 + 0.4, dsC + (door < innerW / 2 ? 1.1 : -1.1)));
        const bo = Math.min(walk - 0.6, 1.6);
        const [x, z] = at(bs, bo);
        const bc = h(16) < 0.6 ? [0.025, 0.03, 0.03] : shade(bg, 0.9);
        const by = fi.heightAt(x, z);
        for (const t of [-1, 1]) {
          const tilt = t * 0.17;
          const off = t * 0.09;
          out.boxes.push({ x: x + L.nx * off, y: by + 0.45, z: z + L.nz * off, sx: 0.58, sy: 0.92, sz: 0.03, yaw, tilt, c: bc, emit: 0 });
        }
        out.colliders.push({ kind: 'cylinder', center: [x, z], radius: 0.4, yMin: by, yMax: by + 0.95 });
      }
    }
    if (fi.seating && (shop.cat === 'cafe' || shop.cat === 'restaurant' || shop.cat === 'tea' || shop.cat === 'sweets' || shop.cat === 'bar')
      && (shop.seats || h(17) < 0.5) && walk >= 3.4 && (!st.night || shop.cat === 'bar' || shop.cat === 'restaurant')) {
      const chairC = CHAIR_COLOURS[Math.floor(h(18) * CHAIR_COLOURS.length)];
      const topC = h(19) < 0.5 ? [0.75, 0.74, 0.7] : chairC;
      const n = Math.max(1, Math.min(3, Math.floor((innerW - 0.6) / 2.2)));
      for (let k = 0; k < n; k++) {
        const ts = inner0 + (innerW * (k + 0.5)) / n;
        if (Math.abs(ts - dsC) < 1.0) continue;
        const to = 0.75;
        const [x, z] = at(ts, to);
        const ty = fi.heightAt(x, z);
        const tb = (s: number, y0: number, y1: number, w: number, o0: number, o1: number, c: readonly number[]) => {
          const [bx, bz] = at(s, (o0 + o1) / 2);
          out.boxes.push({ x: bx, y: (y0 + y1) / 2, z: bz, sx: w, sy: y1 - y0, sz: o1 - o0, yaw, tilt: 0, c, emit: 0 });
        };
        tb(ts, ty + 0.72, ty + 0.75, 0.66, to - 0.33, to + 0.33, topC);
        tb(ts, ty, ty + 0.72, 0.06, to - 0.03, to + 0.03, chairC);
        tb(ts, ty, ty + 0.03, 0.42, to - 0.21, to + 0.21, chairC);
        for (const side of [-1, 1]) {
          const cs = ts + side * 0.62;
          tb(cs, ty + 0.44, ty + 0.48, 0.42, to - 0.21, to + 0.21, chairC);
          tb(cs + side * 0.2, ty + 0.48, ty + 0.9, 0.03, to - 0.2, to + 0.2, chairC);
          tb(cs, ty, ty + 0.44, 0.38, to - 0.02, to + 0.02, chairC);
          tb(cs - side * 0.18, ty, ty + 0.44, 0.03, to - 0.19, to + 0.19, chairC);
        }
        out.colliders.push({ kind: 'cylinder', center: [x, z], radius: 0.95, yMin: ty, yMax: ty + 0.9 });
      }
    }
  });
  // a black steel fire escape on older brick (and some stucco) blocks of three floors or more
  const up = fi.upper;
  if (fi.full && up && !up.seen && up.levels >= 3 && L.length > 9 && up.mat === 1 && fseed > 0.4) {
    const s = L.length * (0.3 + 0.4 * hash1(L.front * 31 + 5));
    const w = 3.4, dep = 1.15, steel = [0.05, 0.05, 0.055];
    for (let k = 1; k < up.levels; k++) {
      const y = fi.base + k * up.fh + 0.05;
      if (y + 1.2 > fi.base + up.wh) break;
      box(s, y - 0.06, y, w, 0.02, dep, steel);
      box(s, y + 0.95, y + 1.0, w, dep - 0.04, dep, steel);
      box(s - w / 2, y + 0.5, y + 1.0, 0.04, 0.02, dep, steel);
      box(s + w / 2, y + 0.5, y + 1.0, 0.04, 0.02, dep, steel);
      box(s, y + 0.45, y + 0.5, w, dep - 0.04, dep, steel);
      for (let b = 0; b <= 8; b++) box(s - w / 2 + (w * b) / 8, y, y + 0.95, 0.02, dep - 0.03, dep - 0.01, steel);
      // stair down to the floor below, as a tilted plate
      if (k > 1) {
        const run = 2.4, rise = up.fh - 0.1;
        const ang = Math.atan2(rise, run);
        const [x, z] = at(s, dep / 2 + 0.05);
        const len = Math.hypot(run, rise);
        // tilt about the wall normal: a box along the wall, rotated in the wall plane
        out.boxes.push({ x, y: y - rise / 2, z, sx: len, sy: 0.05, sz: 0.7, yaw, tilt: 0, c: steel, emit: 0, roll: ang });
      }
    }
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------
// Shaders

const SHOP_COMMON = /* glsl */ `
uniform float uNight;
`;

const PANE_VERT_PARS = /* glsl */ `
attribute vec4 iA; // x y z yaw (y: bottom of the pane)
attribute vec4 iB; // w h depth cat
attribute vec4 iC; // wall rgb, light
attribute vec4 iD; // floor rgb, shutter
attribute vec4 iE; // room x0 x1 y0 y1 (relative to the pane's bottom-left)
attribute float iF; // seed
varying vec3 vPW;
varying vec2 vPL;
varying vec4 vB;
varying vec4 vC;
varying vec4 vD;
varying vec4 vE;
varying vec3 vRight;
varying vec3 vOut;
varying float vSeed;
`;
const PANE_BEGIN = /* glsl */ `
float cy = cos(iA.w), sy = sin(iA.w);
vec3 right = vec3(cy, 0.0, -sy);
vec3 outN = vec3(sy, 0.0, cy);
vec2 lp = vec2(position.x * iB.x, (position.y + 0.5) * iB.y);
vec3 transformed = iA.xyz + right * lp.x + vec3(0.0, lp.y, 0.0);
vPW = transformed;
vPL = vec2(lp.x + iB.x * 0.5, lp.y);
vB = iB; vC = iC; vD = iD; vE = iE; vRight = right; vOut = outN; vSeed = iF;
`;
const PANE_NORMAL = /* glsl */ `
vec3 objectNormal = vec3(sin(iA.w), 0.0, cos(iA.w));
#ifdef USE_TANGENT
vec3 objectTangent = vec3(1.0, 0.0, 0.0);
#endif
`;

const PANE_FRAG_PARS = /* glsl */ `
${SHOP_COMMON}
${NOISE_GLSL}
varying vec3 vPW;
varying vec2 vPL;
varying vec4 vB;
varying vec4 vC;
varying vec4 vD;
varying vec4 vE;
varying vec3 vRight;
varying vec3 vOut;
varying float vSeed;
vec3 gInterior = vec3(0.0);
float gShut = 0.0;
float gFres = 0.0;
float rb(float x, float a, float b) { return step(a, x) * step(x, b); }
vec3 itemCol(vec2 c) {
  float h = wHash12(c + vSeed * 91.0);
  vec3 a = vec3(0.62, 0.16, 0.12), b = vec3(0.12, 0.28, 0.5), d = vec3(0.85, 0.72, 0.3), e = vec3(0.16, 0.38, 0.22), f = vec3(0.85, 0.82, 0.76);
  return h < 0.2 ? a : h < 0.4 ? b : h < 0.6 ? d : h < 0.8 ? e : f;
}
// Wall pattern by category: coord.x along the wall, coord.y height above the floor.
vec3 wallPat(vec2 c, float cat, vec3 base, bool back, inout float glow) {
  vec3 col = base;
  bool shelves = (cat > 6.5 && cat < 11.5) || (cat > 13.5 && cat < 15.5);
  bool food = cat < 5.5;
  if (shelves) {
    float rowH = cat > 7.5 && cat < 8.5 ? 0.36 : 0.46;
    if (c.y > 0.12 && c.y < 2.25) {
      float fr = fract(c.y / rowH);
      float cw = cat > 7.5 && cat < 8.5 ? 0.06 : cat > 9.5 && cat < 10.5 ? 0.22 : 0.18;
      vec2 cell = vec2(floor(c.x / cw), floor(c.y / rowH));
      float filled = step(0.18, wHash12(cell * 1.7 + 3.0));
      float ih = 0.55 + 0.35 * wHash12(cell + 11.0);
      vec3 item = itemCol(cell);
      if (cat > 9.5 && cat < 10.5) {
        // clothes: garments on a rail
        col = mix(base, item * 0.9, rb(c.y, 0.75, 1.55) * filled);
        col = mix(col, vec3(0.3), rb(c.y, 1.55, 1.6));
      } else {
        col = mix(base * 0.85, item, step(0.1, fr) * step(fr, 0.1 + ih * 0.8) * filled);
        col = mix(col, base * 0.55, step(fr, 0.1));
      }
    }
  } else if (food) {
    if (back) {
      // counter, and a menu board over it
      col = mix(col, cat > 3.5 && cat < 4.5 ? vec3(0.12, 0.06, 0.03) : base * vec3(0.55, 0.45, 0.38), rb(c.y, 0.0, 1.05));
      col = mix(col, vec3(0.8, 0.78, 0.74), rb(c.y, 1.02, 1.08));
      float mb = rb(c.y, 1.65, 2.35) * rb(fract(c.x / 3.0), 0.1, 0.9);
      // menu lines: rows of short light dashes, ragged at the right like text
      float row = floor(c.y * 12.0);
      float inRow = step(0.35, fract(c.y * 12.0)) * step(fract(c.y * 12.0), 0.75);
      float col3 = fract(c.x / 3.0);
      float lineLen = 0.35 + 0.45 * wHash12(vec2(row, floor(c.x / 3.0)) + 4.0);
      float lines = inRow * step(0.16, col3) * step(col3, 0.16 + 0.68 * lineLen) * step(0.25, wHash12(vec2(floor(c.x * 6.0), row)));
      bool fast = cat > 1.5 && cat < 3.5;
      if (fast) {
        // backlit menu panels: a light ground with food photo tiles over the price lines
        float tile = rb(fract(c.x / 1.0), 0.12, 0.88) * rb(c.y, 2.0, 2.3);
        vec3 photo = mix(vec3(0.75, 0.42, 0.12), itemCol(vec2(floor(c.x), 9.0)), 0.35);
        col = mix(col, mix(mix(vec3(0.92, 0.9, 0.84), vec3(0.15), lines * 0.8), photo, tile), mb);
        glow += mb * 0.9;
      } else {
        col = mix(col, mix(vec3(0.03), vec3(0.9, 0.88, 0.8), lines * 0.75), mb);
        glow += mb * 0.35;
      }
      if (cat < 1.5 || (cat > 4.5 && cat < 5.5)) {
        // pastry case in the counter front (lit, cakes on two shelves) and an espresso machine on top
        float pc = rb(fract(c.x / 3.0), 0.05, 0.45) * rb(c.y, 0.5, 0.98);
        float cake = step(0.3, fract(c.x / 0.22)) * (rb(c.y, 0.56, 0.66) + rb(c.y, 0.76, 0.86));
        col = mix(col, mix(vec3(0.95, 0.92, 0.85), itemCol(vec2(floor(c.x / 0.22), 21.0)) * vec3(1.0, 0.8, 0.6), cake), pc);
        glow += pc * 0.5;
        float em = rb(fract(c.x / 3.0), 0.6, 0.78) * rb(c.y, 1.08, 1.48);
        col = mix(col, vec3(0.62, 0.63, 0.65) * (0.8 + 0.2 * step(1.38, c.y)), em);
      }
      if (cat > 3.5 && cat < 4.5) {
        // backlit bottles
        float bt = rb(c.y, 1.25, 1.55) * step(0.4, fract(c.x / 0.16));
        col = mix(col, itemCol(vec2(floor(c.x / 0.16), 3.0)) * 1.4, bt);
        glow += bt * 0.6;
      }
    } else {
      col = mix(col, col * 0.7, rb(c.y, 0.0, 0.9));
      // framed pictures
      float pic = rb(c.y, 1.45, 1.8) * rb(fract(c.x / 1.7), 0.38, 0.62);
      col = mix(col, mix(itemCol(vec2(floor(c.x / 1.7), 7.0)), base, 0.45) * 0.8, pic);
    }
  } else if (cat > 12.5 && cat < 13.5) {
    // phone repair: a pegboard of phone cases and cables over a white cabinet, a lit logo panel
    if (c.y < 0.95) col = mix(vec3(0.85), base * 0.8, step(0.92, c.y));
    else if (c.y < 2.15) {
      vec2 cell = vec2(floor(c.x / 0.17), floor((c.y - 0.95) / 0.24));
      vec2 f = vec2(fract(c.x / 0.17), fract((c.y - 0.95) / 0.24));
      float item = rb(f.x, 0.2, 0.8) * rb(f.y, 0.12, 0.85) * step(0.25, wHash12(cell * 1.3 + 7.0));
      col = mix(base * vec3(0.92, 0.95, 0.97), itemCol(cell + 3.0) * 0.85, item);
      col = mix(col, vec3(0.05), item * rb(f.x, 0.3, 0.7) * rb(f.y, 0.25, 0.75) * step(0.6, wHash12(cell + 2.0)));
      if (back) {
        float logo = rb(c.y, 1.55, 2.0) * rb(fract(c.x / 4.0), 0.4, 0.62);
        col = mix(col, vec3(0.15, 0.45, 0.85), logo);
        glow += logo * 0.6;
      }
    }
  } else if (cat > 11.5 && cat < 12.5) {
    // salon: mirrors
    float m = rb(c.y, 0.85, 1.95) * rb(fract(c.x / 1.25), 0.15, 0.85);
    col = mix(col, vec3(0.6, 0.68, 0.72), m);
    glow += m * 0.25;
  } else if (cat > 5.5 && cat < 6.5) {
    col = mix(col, vec3(0.45, 0.32, 0.22), rb(c.y, 0.0, 1.1) * (back ? 1.0 : 0.0));
  } else if (cat > 15.5 && cat < 16.5) {
    float pst = rb(c.y, 0.9, 2.1) * rb(fract(c.x / 1.4), 0.2, 0.8);
    col = mix(col, itemCol(vec2(floor(c.x / 1.4), 5.0)), pst);
    glow += pst * 0.5;
  }
  return col;
}
`;

const PANE_FRAG = /* glsl */ `
#include <color_fragment>
{
  // Interior mapping: the eye ray continued through the glass into a box room behind it.
  vec3 V = normalize(cameraPosition - vPW);
  vec3 d = -vec3(dot(V, vRight), V.y, dot(V, vOut));
  d.z = min(d.z, -1e-3);
  vec3 o = vec3(vPL.x, vPL.y, 0.0);
  float x0 = vE.x, x1 = vE.y, y0 = vE.z, y1 = vE.w, D = vB.z;
  float tx = d.x > 0.0 ? (x1 - o.x) / max(d.x, 1e-4) : (x0 - o.x) / min(d.x, -1e-4);
  float ty = d.y > 0.0 ? (y1 - o.y) / max(d.y, 1e-4) : (y0 - o.y) / min(d.y, -1e-4);
  float tz = D / -d.z;
  float t = min(tz, min(tx, ty));
  vec3 p = o + d * t;
  float cat = vB.w;
  vec3 wallC = vC.rgb, floorC = vD.rgb;
  float glow = 0.0;
  vec3 col;
  float hy = p.y - y0;
  float lamps = 0.0;
  if (t == tz) {
    col = wallPat(vec2(p.x, hy), cat, wallC, true, glow);
  } else if (t == tx) {
    col = wallPat(vec2(-p.z + (d.x > 0.0 ? 7.0 : 0.0), hy), cat, wallC * 0.9, false, glow);
  } else if (d.y < 0.0) {
    col = floorC * (0.85 + 0.15 * wHash12(floor(p.xz * vec2(1.0, 2.5)) + 5.0));
    if (cat < 5.5 && cat != 3.0) {
      // café / restaurant tables
      vec2 g = vec2(p.x, -p.z) / 1.7;
      float r = length(fract(g) - 0.5);
      col = mix(col, vec3(0.08, 0.06, 0.05), smoothstep(0.24, 0.2, r) * step(0.5, -p.z));
    }
  } else {
    col = vec3(0.82, 0.8, 0.76);
    vec2 g = vec2(p.x, -p.z) / 1.4;
    float lp = smoothstep(0.17, 0.1, length(fract(g) - 0.5));
    lamps = lp;
    col = mix(col, vec3(1.0, 0.95, 0.85), lp);
  }
  float light = vC.a;
  // Cards 1.4 m behind the glass (parallax in front of the room): shoppers and display tables, open shops only.
  if (cat < 16.5 && light > 0.05) {
    float tc = 1.4 / -d.z;
    if (tc < t) {
      vec3 pc = o + d * tc;
      float cy = pc.y - y0;
      float slot = floor(pc.x / 1.7);
      // (spread inputs: this hash is smooth over small neighbouring integers)
      float hs = wHash12(vec2(slot * 37.13 + 5.7, vSeed * 911.0 + 17.0));
      float lx = (fract(pc.x / 1.7) - 0.5) * 1.7 + (hs - 0.5) * 0.7;
      float ph = 1.5 + 0.3 * hs;
      // shoulders and body down to the hips, two legs below, a head
      float hip = ph * 0.47;
      float torso = step(abs(lx), mix(0.15, 0.21, smoothstep(hip, ph * 0.78, cy)) - 0.06 * smoothstep(ph * 0.79, ph * 0.83, cy)) * rb(cy, hip, ph * 0.83);
      float legs = rb(abs(lx), 0.025, 0.14) * rb(cy, 0.0, hip);
      float head = step(length(vec2(lx * 1.1, cy - ph * 0.92)), 0.105);
      torso = max(torso, legs);
      float person = max(torso, head) * step(0.5, hs);
      float sx = floor(pc.x / 1.9), fx = fract(pc.x / 1.9);
      float hs2 = wHash12(vec2(sx * 53.71 + 2.3, vSeed * 577.0 + 29.0));
      bool here = hs2 > 0.35;
      // Furniture on the card by category: clothes racks, phone display counters, grocery and pharmacy
      // shelving, café tables and chairs, salon chairs, and display tables of goods everywhere else.
      vec3 oc = vec3(0.0);
      float ob = 0.0;
      if (cat > 9.5 && cat < 10.5) {
        float gi = floor(pc.x / 0.09);
        float gl = 0.5 + 0.3 * wHash12(vec2(gi * 3.1, vSeed * 37.0));
        float frame = rb(fx, 0.12, 0.88) * rb(cy, 1.38, 1.42) + (rb(fx, 0.12, 0.14) + rb(fx, 0.86, 0.88)) * rb(cy, 0.0, 1.42);
        float gar = rb(fx, 0.16, 0.84) * rb(cy, 1.38 - gl, 1.37) * step(0.18, fract(pc.x / 0.09)) * step(0.15, wHash12(vec2(gi, 3.0)));
        if (here && frame > 0.5) { ob = 1.0; oc = vec3(0.5, 0.5, 0.52); }
        else if (here && gar > 0.5) { ob = 1.0; oc = itemCol(vec2(gi, 13.0)) * 0.85; }
      } else if (cat > 12.5 && cat < 13.5) {
        float ctr = rb(fx, 0.06, 0.94) * rb(cy, 0.0, 0.96);
        if (here && ctr > 0.5) {
          ob = 1.0;
          oc = cy < 0.36 ? vec3(0.82) : mix(wallC * vec3(0.8, 0.9, 0.95), vec3(0.08), rb(cy, 0.92, 0.96));
          float phn = rb(cy, 0.52, 0.6) * step(0.55, fract(pc.x / 0.2)) + rb(cy, 0.76, 0.84) * step(0.6, fract(pc.x / 0.16 + 0.3));
          oc = mix(oc, itemCol(vec2(floor(pc.x / 0.18), 31.0)) * 0.5, phn);
        }
      } else if ((cat > 10.5 && cat < 11.5) || (cat > 6.5 && cat < 7.5)) {
        float gon = rb(fx, 0.1, 0.9) * rb(cy, 0.0, 1.55);
        if (here && gon > 0.5) {
          ob = 1.0;
          float fr = fract(cy / 0.38);
          vec2 cell = vec2(floor(pc.x / 0.14), floor(cy / 0.38));
          oc = mix(wallC * 0.6, itemCol(cell + 5.0), step(0.12, fr) * step(fr, 0.75) * step(0.2, wHash12(cell + 1.0)));
          oc = mix(oc, vec3(0.75), rb(cy, 1.5, 1.55));
        }
      } else if (cat < 5.5 && cat != 3.0) {
        // a small round table between two chairs
        float tab = rb(fx, 0.33, 0.67) * rb(cy, 0.71, 0.78) + rb(fx, 0.485, 0.515) * rb(cy, 0.0, 0.72) + rb(fx, 0.42, 0.58) * rb(cy, 0.0, 0.04);
        float cf = fx < 0.5 ? fx : 1.0 - fx;
        float chair = rb(cf, 0.1, 0.3) * rb(cy, 0.42, 0.5) + rb(cf, 0.1, 0.14) * rb(cy, 0.42, 0.95) + (rb(cf, 0.11, 0.135) + rb(cf, 0.27, 0.295)) * rb(cy, 0.0, 0.44);
        if (here && tab > 0.5) { ob = 1.0; oc = cat > 3.5 && cat < 4.5 ? vec3(0.12, 0.07, 0.04) : vec3(0.28, 0.18, 0.11); }
        else if (here && chair > 0.5) { ob = 1.0; oc = vec3(0.06, 0.06, 0.065); }
      } else if (cat > 11.5 && cat < 12.5) {
        float ch = rb(fx, 0.3, 0.7) * rb(cy, 0.45, 0.62) + rb(fx, 0.62, 0.7) * rb(cy, 0.45, 1.25) + rb(fx, 0.46, 0.54) * rb(cy, 0.0, 0.45);
        if (here && ch > 0.5) { ob = 1.0; oc = vec3(0.05); }
      } else {
        float table = rb(cy, 0.0, 1.0) * rb(fx, 0.12, 0.7);
        if (here && table > 0.5) {
          vec3 tw = cat < 5.5 ? vec3(0.3, 0.2, 0.13) : wallC * 0.7;
          // a counter or display table: goods standing on top, a lighter top edge
          oc = mix(tw, itemCol(vec2(floor(pc.x / 0.25), 5.0)), rb(cy, 0.62, 0.9) * step(0.3, fract(pc.x / 0.25)));
          oc = mix(oc, tw * 1.5, rb(cy, 0.9, 1.0));
          ob = 1.0;
        }
      }
      if (person > 0.5) {
        vec3 cl = itemCol(vec2(slot * 7.0, 41.0)) * 0.6;
        col = cy < hip ? vec3(0.09, 0.1, 0.13) : cl;
        col = mix(col, mix(vec3(0.5, 0.34, 0.24), vec3(0.08, 0.06, 0.05), step(ph * 0.95, cy)), step(ph * 0.84, cy));
        t = tc;
        lamps = 0.0;
      } else if (ob > 0.5) {
        col = oc;
        t = tc;
        lamps = 0.0;
      }
    }
  }
  // deeper is darker; a pool of light near the window
  col *= 1.0 - 0.09 * min(t, 6.0);
  float lit = light * mix(0.17, 0.95, uNight); // by day a shop is far darker than the street
  vec3 warm = vec3(1.0, 0.86, 0.66);
  gInterior = col * warm * (lit + 0.02) + (glow * 0.7 + lamps * 1.6) * warm * light * mix(0.24, 1.0, uNight);
  // a faint reflection of the sky on the glass, stronger at grazing angles
  float vz = clamp(dot(V, vOut), 0.0, 1.0);
  gFres = 0.11 + 0.36 * pow(1.0 - vz, 4.0);
  gShut = vD.a;
  vec3 shutC = vec3(0.42, 0.43, 0.44) * (0.78 + 0.22 * step(0.5, fract(vPL.y / 0.09)));
  shutC *= 0.92 + 0.08 * wHash12(floor(vPL * vec2(0.6, 1.0)) + vSeed);
  diffuseColor.rgb = mix(vec3(0.012, 0.014, 0.016), shutC, gShut);
}
`;
const PANE_ROUGH = /* glsl */ `
#include <metalnessmap_fragment>
roughnessFactor = mix(0.06, 0.55, gShut);
`;
const PANE_EMIT = /* glsl */ `
#include <emissivemap_fragment>
{
  vec3 sky = mix(vec3(0.42, 0.5, 0.6), vec3(0.02, 0.025, 0.04), uNight);
  totalEmissiveRadiance += (gInterior * (1.0 - gFres) + sky * gFres) * (1.0 - gShut);
}
`;

const SIGN_VERT_PARS = /* glsl */ `
attribute vec4 iA; // x y z yaw (centre)
attribute vec4 iB; // w h mode glow
attribute vec4 iC; // uv rect u0 v0 du dv
attribute vec4 iD; // bg rgb, text aspect
attribute vec3 iE; // fg rgb
varying vec2 vSL;
varying vec4 vSB;
varying vec4 vSC;
varying vec4 vSD;
varying vec3 vSE;
`;
const SIGN_BEGIN = /* glsl */ `
float cy = cos(iA.w), sy = sin(iA.w);
vec3 right = vec3(cy, 0.0, -sy);
vec3 transformed = iA.xyz + right * (position.x * iB.x) + vec3(0.0, position.y * iB.y, 0.0);
vSL = position.xy + 0.5;
vSB = iB; vSC = iC; vSD = iD; vSE = iE;
`;
const SIGN_NORMAL = /* glsl */ `
vec3 objectNormal = vec3(sin(iA.w), 0.0, cos(iA.w));
`;
const SIGN_FRAG_PARS = /* glsl */ `
${SHOP_COMMON}
uniform sampler2D uText;
varying vec2 vSL;
varying vec4 vSB;
varying vec4 vSC;
varying vec4 vSD;
varying vec3 vSE;
vec3 gSignEmit = vec3(0.0);
`;
const SIGN_FRAG = /* glsl */ `
#include <color_fragment>
{
  // fit the text rect into the quad without stretching, centred
  float qa = vSB.x / max(vSB.y, 1e-3), ta = vSD.a;
  vec2 tuv = vSL;
  if (ta < qa) tuv.x = (vSL.x - 0.5) * qa / ta + 0.5; else tuv.y = (vSL.y - 0.5) * ta / qa + 0.5;
  float inside = step(0.0, tuv.x) * step(tuv.x, 1.0) * step(0.0, tuv.y) * step(tuv.y, 1.0);
  vec2 auv = vSC.xy + vec2(clamp(tuv.x, 0.0, 1.0), 1.0 - clamp(tuv.y, 0.0, 1.0)) * vSC.zw;
  float m = texture2D(uText, auv).r * inside;
  float mode = vSB.z, glow = vSB.w;
  if (mode > 1.5) {
    if (m < 0.45) discard;
    diffuseColor.rgb = vSE;
  } else if (mode > 0.5) {
    if (m < 0.22) discard;
    diffuseColor.rgb = mix(vec3(0.05), vSE, 0.35);
    float core = smoothstep(0.55, 0.95, m);
    gSignEmit = mix(vSE * 0.5, mix(vSE, vec3(1.0), 0.3), core) * glow * mix(0.8, 2.2, uNight) + vSE * 0.04;
  } else {
    // board: lettering over the background, a thin darker edge
    vec2 e = min(vSL, 1.0 - vSL) * vec2(vSB.x, vSB.y);
    float edge = 1.0 - smoothstep(0.015, 0.035, min(e.x, e.y));
    vec3 c = mix(vSD.rgb, vSE, smoothstep(0.35, 0.65, m));
    diffuseColor.rgb = mix(c, vSD.rgb * 0.6, edge);
    // lit at night: light letters glow (channel letters); dark letters on a light board make a light box
    float tm = smoothstep(0.35, 0.65, m);
    vec3 lum = vec3(0.2126, 0.7152, 0.0722);
    vec3 ve = dot(vSE, lum) >= dot(vSD.rgb, lum) ? vSE * tm * 0.95 + vSD.rgb * 0.1 : vSD.rgb * (1.0 - tm) * 0.55;
    gSignEmit = ve * glow * uNight * (1.0 - edge);
  }
}
`;
const SIGN_EMIT = /* glsl */ `
#include <emissivemap_fragment>
totalEmissiveRadiance += gSignEmit;
`;

const BOX_VERT_PARS = /* glsl */ `
attribute float iEmit;
varying float vEmit;
`;
const BOX_FRAG_PARS = /* glsl */ `
${SHOP_COMMON}
varying float vEmit;
`;
const BOX_EMIT = /* glsl */ `
#include <emissivemap_fragment>
totalEmissiveRadiance += diffuseColor.rgb * vEmit * uNight;
`;

const AWN_VERT_PARS = /* glsl */ `
attribute vec2 aAw;
varying vec2 vAw;
varying float vAwY;
`;
const AWN_FRAG_PARS = /* glsl */ `
${SHOP_COMMON}
varying vec2 vAw;
varying float vAwY;
`;
const AWN_FRAG = /* glsl */ `
#include <color_fragment>
{
  // surface codes of facades.ts (SURF): canvas, striped canvas, paint, clay tile, glass, shingle
  float surf = floor(vAw.y + 0.5);
  if (surf > 0.5 && surf < 1.5) {
    float aa = fwidth(vAw.x / 0.56) * 1.5;
    float e = smoothstep(0.5 - aa, 0.5 + aa, fract(vAw.x / 0.56)) - smoothstep(1.0 - aa, 1.0, fract(vAw.x / 0.56));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.84, 0.78), clamp(e, 0.0, 1.0));
  }
  if (surf < 1.5) diffuseColor.rgb *= 0.94 + 0.06 * fract(sin(dot(floor(vAw * vec2(40.0, 1.0)), vec2(12.9898, 78.233))) * 43758.5453);
  else if (surf > 2.5 && surf < 3.5) {
    float rib = 1.0 - smoothstep(0.03, 0.12, fwidth(vAw.x));
    diffuseColor.rgb *= 1.0 - 0.3 * rib * (0.5 + 0.5 * cos(vAw.x / 0.25 * 6.2831));
    diffuseColor.rgb *= 1.0 - 0.22 * (1.0 - smoothstep(0.0, 0.3, fract(vAwY / 0.17))) * (1.0 - smoothstep(0.02, 0.07, fwidth(vAwY)));
  } else if (surf > 4.5) {
    diffuseColor.rgb *= 1.0 - 0.28 * (1.0 - smoothstep(0.0, 0.25, fract(vAwY / 0.18))) * (1.0 - smoothstep(0.02, 0.07, fwidth(vAwY)));
  }
}
`;
const AWN_ROUGH = /* glsl */ `
#include <metalnessmap_fragment>
if (floor(vAw.y + 0.5) == 4.0) roughnessFactor = 0.12;
`;

// ---------------------------------------------------------------------------------------------------------
// View

export interface ShopTier {
  /** Fronts drawn within this distance of the camera (0 = off). */
  radius: number;
  /** Boxes, windows and furniture (else signs and awnings only). */
  full: boolean;
  seating: boolean;
  shadows: boolean;
}

export interface ShopfrontsStats { fronts: number; shops: number; boxes: number; panes: number; signs: number; awnings: number; triangles: number; drawCalls: number; colliders: number; rebuilds: number; buildMs: number }

export interface ShopfrontsView {
  group: THREE.Group;
  /** Front lines (for the facade mask and building detail). */
  lines: FrontLine[];
  update(camera: THREE.Camera, tier: ShopTier, hours: number, weekday: number, night: number): void;
  /** Sidewalk spots lit by the shop windows at night (for the lamp light map). */
  lightPools(): { x: number; z: number; strength: number; radius: number }[];
  /** Is a shop open now (as last updated)? */
  isOpen(shop: Shop): boolean;
  stats(): ShopfrontsStats;
  dispose(): void;
}

export interface ShopfrontsInput {
  world: World;
  shared: SharedUniforms;
  heightAt(x: number, z: number): number;
  /** Linear wall colour of a building as its shell is painted. */
  wallColor(bid: number): readonly number[];
  addCollider?(c: Collider): number;
  removeCollider?(h: number): void;
  lines?: FrontLine[];
}

/** Vertices kept for the walls of facades.ts, behind the awnings in their mesh. */
const CAP_FACADE = 120000;
const CAP_BOX = 24000, CAP_PANE = 6000, CAP_SIGN = 3000, CAP_AWN = 800, CAP_SPILL = 1200;

/** Sidewalk light spill (see SpillP): flat decal laid on the corner heights, drawn additively. */
const SPILL_VERT = /* glsl */ `
attribute vec4 iA; // x z (middle, at the wall) dx dz
attribute vec4 iB; // nx nz w depth
attribute vec4 iC; // k streak seed -
attribute vec4 iD; // corner heights
attribute vec3 iE; // colour
varying vec2 vUv;
varying vec3 vC;
varying vec3 vS; // k streak seed
varying vec3 vW;
void main() {
  vUv = uv;
  float a = (uv.x - 0.5) * iB.z, o = 0.15 + uv.y * (iB.w - 0.15);
  float y = mix(mix(iD.x, iD.y, uv.x), mix(iD.z, iD.w, uv.x), uv.y);
  vec3 wp = vec3(iA.x + iA.z * a + iB.x * o, y, iA.y + iA.w * a + iB.y * o);
  vW = wp;
  vC = iE;
  vS = iC.xyz;
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
}
`;
const SPILL_FRAG = /* glsl */ `
uniform float uNight;
varying vec2 vUv;
varying vec3 vC;
varying vec3 vS;
varying vec3 vW;
float sHash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float sNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(sHash(i), sHash(i + vec2(1.0, 0.0)), u.x), mix(sHash(i + vec2(0.0, 1.0)), sHash(i + vec2(1.0, 1.0)), u.x), u.y);
}
void main() {
  vec3 toEye = cameraPosition - vW;
  float dist = length(toEye);
  // Polished-pavement sheen: reflections grow toward grazing angles; all of it fades out past ~150 m.
  float graze = 1.0 - clamp(toEye.y / max(dist, 1e-3), 0.0, 1.0);
  float fade = (1.0 - smoothstep(90.0, 170.0, dist)) * uNight;
  float x = clamp(abs(vUv.x - 0.5) * 2.0, 0.0, 1.0), v = clamp(vUv.y, 0.0, 1.0);
  float edge = 1.0 - smoothstep(0.55, 1.0, x);
  float col;
  if (vS.y < 0.5) {
    // window pool: bright at the glass, a long soft fall-off, light shapes of the panes broken by the door
    col = 0.5 * exp(-2.2 * v) * smoothstep(0.0, 0.08, v) * edge * (0.85 + 0.15 * graze);
  } else {
    // neon: a soft coloured glow plus a vertical reflection streak, broken by the pavement grain
    float glow = 0.3 * exp(-2.6 * v) * edge;
    float grain = 0.45 + 0.55 * sNoise(vec2(vW.x + vW.z, v * 9.0) * vec2(6.0, 1.0) + vS.z * 40.0);
    float xs = x / 0.28;
    float streak = exp(-xs * xs) * pow(max(1.0 - v, 1e-4), 1.6) * grain * (0.12 + 0.5 * graze * graze);
    col = glow + 0.7 * streak;
  }
  gl_FragColor = vec4(max(vC * vS.x * col * fade, vec3(0.0)), 1.0);
}
`;

export function createShopfronts(input: ShopfrontsInput): ShopfrontsView {
  const { world, shared } = input;
  const shops = world.shops ?? { fronts: [], list: [] };
  const group = new THREE.Group();
  group.name = 'shopfronts';
  const lines = (input.lines ?? frontLines(shops, world.buildings, input.heightAt)).filter((l) => l.front >= 0);
  const byFront: Shop[][] = shops.fronts.map(() => []);
  for (const s of shops.list) byFront[s.front]?.push(s);
  const units = lines.map((l) => frontUnits(l.length, byFront[l.front], shops.fronts[l.front]?.units));
  const facades: FacadePieces[] = (shops.facades ?? []).map((f) => facadePieces(f, world.buildings[f.building], input.heightAt));
  const described = new Set((shops.facades ?? []).map((f) => f.building));

  // ---- text atlas: every name once in its lettering, and the neon words
  const nameKey = (s: Shop) => { const l = lettering(s); return `${l.font}|${l.upper ? s.name.toUpperCase() : s.name}`; };
  const neonKey = (w: string) => `neon|${w}`;
  const atlasEntries = shops.list.map((s) => { const l = lettering(s); return { key: nameKey(s), text: l.upper ? s.name.toUpperCase() : s.name, font: l.font, neon: false }; });
  for (const ws of Object.values(NEON_WORDS)) for (const w of ws ?? []) atlasEntries.push({ key: neonKey(w), text: w, font: NEON_FONT, neon: true });
  const plainKey = (t: string) => `plain|${t}`;
  for (const f of facades) for (const g of f.signs) atlasEntries.push({ key: plainKey(g.text), text: g.text, font: `700 48px ${SANS}`, neon: false });
  atlasEntries.push({ key: LEASE_KEY, text: 'FOR LEASE', font: `700 48px ${SANS}`, neon: false });
  const atlas = buildAtlas(atlasEntries);

  // ---- sidewalk depth per front (sampled along it)
  const roads = world.paths.filter((p) => p.kind === 'road' || p.kind === 'major');
  const walkCache = new Map<number, Float32Array>();
  const sidewalkOf = (fi: number) => {
    let a = walkCache.get(fi);
    if (!a) {
      const l = lines[fi];
      const n = Math.max(2, Math.ceil(l.length / 2) + 1);
      a = new Float32Array(n);
      for (let k = 0; k < n; k++) {
        const s = (l.length * k) / (n - 1);
        a[k] = kerbDistance(l.ax + l.dx * s, l.az + l.dz * s, roads);
      }
      walkCache.set(fi, a);
    }
    const arr = a, l = lines[fi];
    return (s: number) => arr[Math.max(0, Math.min(arr.length - 1, Math.round((s / l.length) * (arr.length - 1))))];
  };

  // ---- materials
  const uNight = shared.env.uNight;
  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  const boxMat = new THREE.MeshStandardMaterial({ roughness: 0.7, metalness: 0.05 });
  boxMat.name = 'shopfront boxes';
  boxMat.onBeforeCompile = (s) => {
    s.uniforms.uNight = uNight;
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${BOX_VERT_PARS}`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvEmit = iEmit;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${BOX_FRAG_PARS}`)
      .replace('#include <emissivemap_fragment>', BOX_EMIT);
  };
  boxMat.customProgramCacheKey = () => 'shopfront-box-v1';
  const boxes = new THREE.InstancedMesh(boxGeo, boxMat, CAP_BOX);
  boxes.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  boxes.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(CAP_BOX * 3), 3);
  boxes.instanceColor.setUsage(THREE.DynamicDrawUsage);
  const emitAttr = new THREE.InstancedBufferAttribute(new Float32Array(CAP_BOX), 1);
  emitAttr.setUsage(THREE.DynamicDrawUsage);
  boxGeo.setAttribute('iEmit', emitAttr);
  boxes.count = 0;
  boxes.frustumCulled = false;
  boxes.castShadow = true;
  boxes.receiveShadow = true;
  boxes.name = 'shopfront boxes';
  group.add(boxes);

  const quad = new THREE.PlaneGeometry(1, 1);
  const instGeo = (stride: number, cap: number, attrs: [string, number, number][]) => {
    const data = new Float32Array(cap * stride);
    const ib = new THREE.InstancedInterleavedBuffer(data, stride, 1);
    ib.setUsage(THREE.DynamicDrawUsage);
    const geo = new THREE.InstancedBufferGeometry();
    geo.setIndex(quad.getIndex());
    geo.setAttribute('position', quad.getAttribute('position'));
    geo.setAttribute('normal', quad.getAttribute('normal'));
    geo.setAttribute('uv', quad.getAttribute('uv'));
    for (const [name, size, off] of attrs) geo.setAttribute(name, new THREE.InterleavedBufferAttribute(ib, size, off));
    geo.instanceCount = 0;
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e7);
    return { data, ib, geo };
  };
  const PANE_STRIDE = 21, SIGN_STRIDE = 19;
  const paneBuf = instGeo(PANE_STRIDE, CAP_PANE, [['iA', 4, 0], ['iB', 4, 4], ['iC', 4, 8], ['iD', 4, 12], ['iE', 4, 16], ['iF', 1, 20]]);
  const signBuf = instGeo(SIGN_STRIDE, CAP_SIGN, [['iA', 4, 0], ['iB', 4, 4], ['iC', 4, 8], ['iD', 4, 12], ['iE', 3, 16]]);

  const paneMat = new THREE.MeshStandardMaterial({ roughness: 0.06, metalness: 0 });
  paneMat.name = 'shop windows';
  paneMat.onBeforeCompile = (s) => {
    s.uniforms.uNight = uNight;
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${PANE_VERT_PARS}`)
      .replace('#include <beginnormal_vertex>', PANE_NORMAL)
      .replace('#include <begin_vertex>', PANE_BEGIN);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${PANE_FRAG_PARS}`)
      .replace('#include <color_fragment>', PANE_FRAG)
      .replace('#include <metalnessmap_fragment>', PANE_ROUGH)
      .replace('#include <emissivemap_fragment>', PANE_EMIT);
  };
  paneMat.customProgramCacheKey = () => 'shop-pane-v1';
  const panes = new THREE.Mesh(paneBuf.geo, paneMat);
  panes.name = 'shop windows';
  panes.frustumCulled = false;
  panes.receiveShadow = true;
  group.add(panes);

  const uText = { value: (atlas.texture ?? shared.whiteTex) as THREE.Texture };
  const signMat = new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0 });
  signMat.name = 'shop signs';
  signMat.onBeforeCompile = (s) => {
    s.uniforms.uNight = uNight;
    s.uniforms.uText = uText;
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${SIGN_VERT_PARS}`)
      .replace('#include <beginnormal_vertex>', SIGN_NORMAL)
      .replace('#include <begin_vertex>', SIGN_BEGIN);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${SIGN_FRAG_PARS}`)
      .replace('#include <color_fragment>', SIGN_FRAG)
      .replace('#include <emissivemap_fragment>', SIGN_EMIT);
  };
  signMat.customProgramCacheKey = () => 'shop-sign-v1';
  const signs = new THREE.Mesh(signBuf.geo, signMat);
  signs.name = 'shop signs';
  signs.frustumCulled = false;
  signs.receiveShadow = true;
  group.add(signs);

  // awnings: one merged mesh, rebuilt with the active set
  const AWN_V = 48;
  const awnCap = CAP_AWN * AWN_V + Math.min(CAP_FACADE, facades.reduce((n, f) => n + f.pos.length / 3, 0));
  const awnPos = new Float32Array(awnCap * 3), awnNor = new Float32Array(awnCap * 3), awnCol = new Float32Array(awnCap * 3), awnAw = new Float32Array(awnCap * 2);
  const awnGeo = new THREE.BufferGeometry();
  const mkAttr = (a: Float32Array, n: number) => { const b = new THREE.BufferAttribute(a, n); b.setUsage(THREE.DynamicDrawUsage); return b; };
  awnGeo.setAttribute('position', mkAttr(awnPos, 3));
  awnGeo.setAttribute('normal', mkAttr(awnNor, 3));
  awnGeo.setAttribute('color', mkAttr(awnCol, 3));
  awnGeo.setAttribute('aAw', mkAttr(awnAw, 2));
  awnGeo.setDrawRange(0, 0);
  awnGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e7);
  const awnMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide });
  awnMat.name = 'shop awnings';
  awnMat.onBeforeCompile = (s) => {
    s.uniforms.uNight = uNight;
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${AWN_VERT_PARS}`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvAw = aAw; vAwY = position.y;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${AWN_FRAG_PARS}`)
      .replace('#include <color_fragment>', AWN_FRAG).replace('#include <metalnessmap_fragment>', AWN_ROUGH);
  };
  awnMat.customProgramCacheKey = () => 'shop-awning-v2';
  const awnings = new THREE.Mesh(awnGeo, awnMat);
  awnings.name = 'shop awnings';
  awnings.frustumCulled = false;
  awnings.castShadow = true;
  awnings.receiveShadow = true;
  group.add(awnings);

  // night light spill on the sidewalk: one additive instanced draw of flat decals (no lights)
  const SPILL_STRIDE = 19;
  const spillBuf = instGeo(SPILL_STRIDE, CAP_SPILL, [['iA', 4, 0], ['iB', 4, 4], ['iC', 4, 8], ['iD', 4, 12], ['iE', 3, 16]]);
  const spillMat = new THREE.ShaderMaterial({
    name: 'shop light spill',
    uniforms: { uNight },
    vertexShader: SPILL_VERT,
    fragmentShader: SPILL_FRAG,
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const spills = new THREE.Mesh(spillBuf.geo, spillMat);
  spills.name = 'shop light spill';
  spills.frustumCulled = false;
  spills.renderOrder = 1;
  spills.visible = false;
  group.add(spills);

  // ---- state
  const openNow = new Map<Shop, boolean>();
  let night = false;
  let lastMinute = -1, lastWeekday = -1;
  let active: number[] = [];
  // Described walls in reach: their large parts, and the near ones with their small parts too.
  let far: number[] = [], near = new Set<number>();
  let lastX = Infinity, lastZ = Infinity, frames = 0;
  let lastTier: ShopTier | null = null;
  let dirty = true;
  let colliderHandles: number[] = [];
  const st = { fronts: 0, shops: 0, boxes: 0, panes: 0, signs: 0, awnings: 0, triangles: 0, drawCalls: 0, colliders: 0, rebuilds: 0, buildMs: 0 };

  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), qt = new THREE.Quaternion(), pv = new THREE.Vector3(), sv = new THREE.Vector3();
  const UP = new THREE.Vector3(0, 1, 0), XA = new THREE.Vector3(1, 0, 0), ZA = new THREE.Vector3(0, 0, 1);

  const writeAwning = (a: AwningP, k: number) => {
    // a sloped canvas from the wall out and down, a valance at the front, closed ends; barrel ones curve
    const L = a.front;
    const v0 = k * AWN_V;
    let v = v0;
    const put = (s: number, y: number, o: number, nx: number, ny: number, nz: number, u: number) => {
      const i3 = v * 3;
      awnPos[i3] = L.ax + L.dx * s + L.nx * o; awnPos[i3 + 1] = y; awnPos[i3 + 2] = L.az + L.dz * s + L.nz * o;
      awnNor[i3] = nx; awnNor[i3 + 1] = ny; awnNor[i3 + 2] = nz;
      awnCol[i3] = a.c[0]; awnCol[i3 + 1] = a.c[1]; awnCol[i3 + 2] = a.c[2];
      awnAw[v * 2] = u; awnAw[v * 2 + 1] = a.stripes ? 1 : 0;
      v++;
    };
    const quadV = (p: number[][], n: number[], us: number[]) => {
      // two triangles p0 p1 p2, p0 p2 p3
      for (const i of [0, 1, 2, 0, 2, 3]) put(p[i][0], p[i][1], p[i][2], n[0], n[1], n[2], us[i]);
    };
    const W = a.s1 - a.s0;
    const steps = a.barrel ? 4 : 1;
    const prof: [number, number][] = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      if (a.barrel) {
        const ang = t * Math.PI * 0.5;
        prof.push([Math.sin(ang) * a.depth, a.y - (1 - Math.cos(ang)) * a.drop * 1.4]);
      } else prof.push([t * a.depth, a.y - t * a.drop]);
    }
    for (let i = 0; i < steps; i++) {
      const [o0, y0] = prof[i], [o1, y1] = prof[i + 1];
      const tox = o1 - o0, toy = y1 - y0, tl = Math.hypot(tox, toy) || 1;
      // normal: up-and-out perpendicular of the slope
      const nOut = -toy / tl, nUp = tox / tl;
      const n = [L.nx * nOut, nUp, L.nz * nOut];
      quadV([[a.s0, y0, o0], [a.s1, y0, o0], [a.s1, y1, o1], [a.s0, y1, o1]], n, [0, W, W, 0]);
    }
    const [oe, ye] = prof[steps];
    const val = 0.24;
    quadV([[a.s0, ye, oe], [a.s1, ye, oe], [a.s1, ye - val, oe], [a.s0, ye - val, oe]], [L.nx, 0, L.nz], [0, W, W, 0]);
    // end panels (triangles as degenerate quads)
    for (const [s, sign] of [[a.s0, -1], [a.s1, 1]] as const) {
      const n = [L.dx * sign, 0, L.dz * sign];
      quadV([[s, a.y, 0.02], [s, ye, oe], [s, ye - val, oe], [s, ye - val, 0.02]], n, [0, 0, 0, 0]);
    }
    while (v < v0 + AWN_V) put(0, -1e4, 0, 0, 1, 0, 0); // degenerate filler
    return v - v0;
  };

  const zoneOf = (l: FrontLine) => {
    const b = world.buildings[l.building];
    return b.zones ? zoneView(b, zoneBehind(b, l.ax + (l.dx * l.length) / 2, l.az + (l.dz * l.length) / 2, l.nx, l.nz)) : b;
  };

  const rebuild = (tier: ShopTier) => {
    const t0 = performance.now();
    const pieces: FrontPieces[] = [];
    const blades: [number, number][] = [];
    let nShops = 0;
    for (const fi of active) {
      const l = lines[fi];
      const b = world.buildings[l.building];
      nShops += byFront[l.front].length;
      pieces.push(frontPieces({
        line: l, units: units[fi], wall: input.wallColor(l.building), base: b.base, heightAt: input.heightAt,
        sidewalk: sidewalkOf(fi), state: (s) => ({ open: openNow.get(s) ?? false, night }), night, style: shops.fronts[l.front]?.style,
        text: (k) => atlas.get(k), nameKey, neonKey, full: tier.full, seating: tier.seating, blades,
        upper: { fh: floorHeight(b), levels: zoneOf(l).levels, wh: Math.max(0.5, zoneOf(l).eave - b.base), mat: b.mat, seen: described.has(b.index) || (b.look !== undefined && !b.flats) },
      }));
    }
    // the nearest first, so that what is too much for the meshes is missing at the far end
    const dist = (i: number) => Math.hypot(lastX - facades[i].x, lastZ - facades[i].z) - facades[i].half;
    const byDistance = [...far].sort((a, b) => dist(a) - dist(b));
    for (const i of byDistance) {
      const f = facades[i], p: FrontPieces = { boxes: [], panes: [], signs: [], awnings: [], colliders: [], spills: [] };
      for (const b of near.has(i) ? [...f.boxes, ...f.fine] : f.boxes) p.boxes.push({ ...b, tilt: 0, emit: 0 });
      for (const w of f.panes) {
        const lit = night && hash1(w.key) < 0.45 ? 0.5 : 0.06;
        p.panes.push({ ...w, depth: 3.5, cat: VACANT, wall: lit > 0.1 ? [0.75, 0.62, 0.45] : mixc(w.c, [0.4, 0.39, 0.37], 0.5), floor: [0.3, 0.25, 0.2], light: lit, shutter: 0, rx0: -0.4, rx1: w.w + 0.4, ry0: -0.8, ry1: w.h + 0.3, seed: hash1(w.key + 3) });
      }
      for (const g of f.signs) {
        const t = atlas.get(plainKey(g.text));
        if (t) p.signs.push({ ...g, mode: g.letters ? 2 : 0, glow: night ? 0.7 : 0, uv: t.uv, aspect: t.aspect });
      }
      pieces.push(p);
    }
    // boxes
    let nb = 0;
    const col = boxes.instanceColor!.array as Float32Array;
    const em = emitAttr.array as Float32Array;
    for (const p of pieces) {
      for (const b of p.boxes) {
        if (nb >= CAP_BOX) break;
        q.setFromAxisAngle(UP, b.yaw);
        if (b.tilt) q.multiply(qt.setFromAxisAngle(XA, b.tilt));
        if (b.roll) q.multiply(qt.setFromAxisAngle(ZA, b.roll));
        boxes.setMatrixAt(nb, m4.compose(pv.set(b.x, b.y, b.z), q, sv.set(b.sx, b.sy, b.sz)));
        col[nb * 3] = b.c[0]; col[nb * 3 + 1] = b.c[1]; col[nb * 3 + 2] = b.c[2];
        em[nb] = b.emit;
        nb++;
      }
    }
    boxes.count = nb;
    boxes.instanceMatrix.clearUpdateRanges();
    boxes.instanceMatrix.addUpdateRange(0, Math.max(1, nb) * 16);
    boxes.instanceMatrix.needsUpdate = true;
    boxes.instanceColor!.clearUpdateRanges();
    boxes.instanceColor!.addUpdateRange(0, Math.max(1, nb) * 3);
    boxes.instanceColor!.needsUpdate = true;
    emitAttr.clearUpdateRanges();
    emitAttr.addUpdateRange(0, Math.max(1, nb));
    emitAttr.needsUpdate = true;
    boxes.visible = nb > 0;
    // panes
    let np = 0;
    const pd = paneBuf.data;
    for (const p of pieces) {
      for (const w of p.panes) {
        if (np >= CAP_PANE) break;
        const o = np * PANE_STRIDE;
        pd[o] = w.x; pd[o + 1] = w.y; pd[o + 2] = w.z; pd[o + 3] = w.yaw;
        pd[o + 4] = w.w; pd[o + 5] = w.h; pd[o + 6] = w.depth; pd[o + 7] = w.cat;
        pd[o + 8] = w.wall[0]; pd[o + 9] = w.wall[1]; pd[o + 10] = w.wall[2]; pd[o + 11] = w.light;
        pd[o + 12] = w.floor[0]; pd[o + 13] = w.floor[1]; pd[o + 14] = w.floor[2]; pd[o + 15] = w.shutter;
        pd[o + 16] = w.rx0; pd[o + 17] = w.rx1; pd[o + 18] = w.ry0; pd[o + 19] = w.ry1; pd[o + 20] = w.seed;
        np++;
      }
    }
    paneBuf.geo.instanceCount = np;
    paneBuf.ib.clearUpdateRanges();
    paneBuf.ib.addUpdateRange(0, Math.max(1, np) * PANE_STRIDE);
    paneBuf.ib.needsUpdate = true;
    panes.visible = np > 0;
    // signs
    let ns = 0;
    const sd = signBuf.data;
    for (const p of pieces) {
      for (const s of p.signs) {
        if (ns >= CAP_SIGN) break;
        const o = ns * SIGN_STRIDE;
        sd[o] = s.x; sd[o + 1] = s.y; sd[o + 2] = s.z; sd[o + 3] = s.yaw;
        sd[o + 4] = s.w; sd[o + 5] = s.h; sd[o + 6] = s.mode; sd[o + 7] = s.glow;
        sd[o + 8] = s.uv[0]; sd[o + 9] = s.uv[1]; sd[o + 10] = s.uv[2]; sd[o + 11] = s.uv[3];
        sd[o + 12] = s.bg[0]; sd[o + 13] = s.bg[1]; sd[o + 14] = s.bg[2]; sd[o + 15] = s.aspect;
        sd[o + 16] = s.fg[0]; sd[o + 17] = s.fg[1]; sd[o + 18] = s.fg[2];
        ns++;
      }
    }
    signBuf.geo.instanceCount = ns;
    signBuf.ib.clearUpdateRanges();
    signBuf.ib.addUpdateRange(0, Math.max(1, ns) * SIGN_STRIDE);
    signBuf.ib.needsUpdate = true;
    signs.visible = ns > 0 && !!atlas.texture;
    // light spill
    let nl = 0;
    const ld = spillBuf.data;
    for (const p of pieces) {
      for (const l of p.spills) {
        if (nl >= CAP_SPILL) break;
        const o = nl * SPILL_STRIDE;
        ld[o] = l.x; ld[o + 1] = l.z; ld[o + 2] = l.dx; ld[o + 3] = l.dz;
        ld[o + 4] = l.nx; ld[o + 5] = l.nz; ld[o + 6] = l.w; ld[o + 7] = l.depth;
        ld[o + 8] = l.k; ld[o + 9] = l.streak; ld[o + 10] = hash1(nl * 17 + l.x * 3.1); ld[o + 11] = 0;
        ld[o + 12] = l.y[0]; ld[o + 13] = l.y[1]; ld[o + 14] = l.y[2]; ld[o + 15] = l.y[3];
        ld[o + 16] = l.c[0]; ld[o + 17] = l.c[1]; ld[o + 18] = l.c[2];
        nl++;
      }
    }
    spillBuf.geo.instanceCount = nl;
    spillBuf.ib.clearUpdateRanges();
    spillBuf.ib.addUpdateRange(0, Math.max(1, nl) * SPILL_STRIDE);
    spillBuf.ib.needsUpdate = true;
    spills.visible = nl > 0;
    // awnings
    let na = 0;
    for (const p of pieces) for (const a of p.awnings) { if (na < CAP_AWN) writeAwning(a, na++); }
    let nv = na * AWN_V;
    for (const i of byDistance) {
      const f = facades[i], n = f.pos.length / 3;
      if (nv + n > awnCap) break;
      awnPos.set(f.pos, nv * 3); awnNor.set(f.nor, nv * 3); awnCol.set(f.col, nv * 3); awnAw.set(f.aw, nv * 2);
      nv += n;
    }
    awnGeo.setDrawRange(0, nv);
    for (const name of ['position', 'normal', 'color']) {
      const at = awnGeo.getAttribute(name) as THREE.BufferAttribute;
      at.clearUpdateRanges(); at.addUpdateRange(0, Math.max(1, nv) * 3); at.needsUpdate = true;
    }
    const aw = awnGeo.getAttribute('aAw') as THREE.BufferAttribute;
    aw.clearUpdateRanges(); aw.addUpdateRange(0, Math.max(1, nv) * 2); aw.needsUpdate = true;
    awnings.visible = nv > 0;
    boxes.castShadow = tier.shadows;
    awnings.castShadow = tier.shadows;
    // colliders
    if (input.addCollider && input.removeCollider) {
      for (const h of colliderHandles) input.removeCollider(h);
      colliderHandles = [];
      for (const p of pieces) for (const c of p.colliders) colliderHandles.push(input.addCollider(c));
    }
    st.fronts = active.length; st.shops = nShops; st.boxes = nb; st.panes = np; st.signs = ns; st.awnings = na;
    st.triangles = nb * 12 + np * 2 + ns * 2 + nv / 3;
    st.drawCalls = [boxes, panes, signs, awnings, spills].filter((m) => m.visible).length;
    st.colliders = colliderHandles.length;
    st.rebuilds++;
    st.buildMs = +(performance.now() - t0).toFixed(2);
  };

  // front boxes for distance tests
  const fBox = lines.map((l) => {
    const cx = l.ax + l.dx * l.length / 2, cz = l.az + l.dz * l.length / 2;
    return [cx, cz, l.length / 2];
  });

  return {
    group,
    lines,
    update(camera, tier, hours, weekday, nightAmt) {
      if (!shops.list.length) return;
      frames++;
      const e = camera.position;
      const minute = Math.floor(hours * 60);
      const isNight = nightAmt > 0.5;
      let stateChanged = false;
      if (minute !== lastMinute || weekday !== lastWeekday || isNight !== night) {
        lastMinute = minute; lastWeekday = weekday;
        if (isNight !== night) { night = isNight; stateChanged = true; }
        for (const s of shops.list) {
          const o = shopOpen(s, weekday, hours);
          if (openNow.get(s) !== o) { openNow.set(s, o); stateChanged = true; }
        }
      }
      const tierChanged = tier !== lastTier && (!lastTier || tier.radius !== lastTier.radius || tier.full !== lastTier.full || tier.seating !== lastTier.seating || tier.shadows !== lastTier.shadows);
      lastTier = tier;
      if (tierChanged || Math.hypot(e.x - lastX, e.z - lastZ) > 6 || frames % 90 === 0) {
        lastX = e.x; lastZ = e.z;
        const next: number[] = [];
        if (tier.radius > 0) {
          for (let i = 0; i < lines.length; i++) {
            const [cx, cz, hl] = fBox[i];
            if (Math.hypot(e.x - cx, e.z - cz) - hl < tier.radius) next.push(i);
          }
        }
        if (next.length !== active.length || next.some((v, i) => v !== active[i])) { active = next; dirty = true; }
        facadeReach.value = tier.radius * FACADE_FAR;
        shopReach.value = tier.full ? tier.radius * 0.85 : 0;
        const walls: number[] = [], close = new Set<number>();
        facades.forEach((f, i) => {
          const d = Math.hypot(e.x - f.x, e.z - f.z) - f.half;
          if (d < tier.radius * FACADE_FAR) walls.push(i);
          if (tier.full && d < tier.radius * 0.6) close.add(i);
        });
        if (walls.length !== far.length || close.size !== near.size || walls.some((v, i) => v !== far[i]) || [...close].some((v) => !near.has(v))) { far = walls; near = close; dirty = true; }
      }
      if (dirty || stateChanged || tierChanged) {
        dirty = false;
        rebuild(tier);
      }
      group.visible = tier.radius > 0;
    },
    lightPools() {
      const out: { x: number; z: number; strength: number; radius: number }[] = [];
      for (const s of shops.list) {
        const l = lines[s.front];
        if (!l) continue;
        const m = (s.s0 + s.s1) / 2;
        out.push({ x: l.ax + l.dx * m + l.nx * 1.6, z: l.az + l.dz * m + l.nz * 1.6, strength: 0.45, radius: Math.min(5, 2 + (s.s1 - s.s0) / 3) });
      }
      return out;
    },
    isOpen: (s) => openNow.get(s) ?? false,
    stats: () => ({ ...st }),
    dispose() {
      if (input.removeCollider) for (const h of colliderHandles) input.removeCollider(h);
      boxGeo.dispose(); boxMat.dispose(); quad.dispose(); paneBuf.geo.dispose(); signBuf.geo.dispose();
      paneMat.dispose(); signMat.dispose(); spillBuf.geo.dispose(); spillMat.dispose(); awnGeo.dispose(); awnMat.dispose(); atlas.dispose(); boxes.dispose();
    },
  };
}

/**
 * Building-detail holes: per wall run (a straight stretch of a building's wall), the shop fronts on it.
 * `runs` are the building's runs as the detail extracts them.
 */
export function shopHolesFor<R extends { x0: number; z0: number; u0: number; u1: number; dx: number; dz: number; nx: number; nz: number }>(
  runs: readonly R[], lines: readonly FrontLine[] | undefined): Map<R, ShopHole[]> {
  const out = new Map<R, ShopHole[]>();
  if (!lines?.length) return out;
  for (const r of runs) {
    for (const l of lines) {
      const u = frontOnWall(l, r);
      if (!u) continue;
      const list = out.get(r);
      const h = { u0: u[0], u1: u[1], top: l.clear ? CLEAR_WALL : l.top };
      if (list) list.push(h); else out.set(r, [h]);
    }
  }
  return out;
}
