/**
 * Street detail: asphalt out to the real kerbs, lane lines, double yellow centre lines, stop bars, yield teeth,
 * crosswalks, kerbs with red no-stopping paint, sidewalks and planter strips, curb ramps with yellow warning
 * pads, kerb inlets and manhole covers; road signs on posts (stop, yield, do not enter, one way, speed limit,
 * green street-name blades with the real names, info boards); traffic signals on mast arms and poles, lit from
 * the live SignalState every frame, with walk / don't-walk heads at signalised crosswalks; fire hydrants and
 * wooden utility poles with sagging wires along residential streets.
 *
 * Everything is placed by streetsPlan.ts from the shared lane geometry (src/traffic/lanes.ts), so stop bars,
 * lane lines and signal heads sit exactly where the vehicles drive and stop.
 *
 * Two BatchedMeshes (one draw each, plus one shadow draw for the props):
 * - ground: one geometry per 128 m cell (asphalt, kerbs, sidewalks, paint), drawn within the tier's radius;
 *   the shader pulls these surfaces toward the camera along the view ray (no z-fighting with the terrain,
 *   no visible shift), widens thin paint to a pixel with matching contrast (no shimmer), wears the paint,
 *   adds asphalt grain, slab joints and the street-lamp light pools at night.
 * - props: per-cell static geometry (signal poles and arms, utility poles, sign posts and plates, hydrants,
 *   wires) and one instance per signal head, whose light state lives in the instance colour.
 */
import * as THREE from 'three';
import type { World } from '../data/types';
import type { Engine, Quality } from '../engine/types';
import type { EngineInternals } from '../engine/engine';
import type { LightState, SignalState } from '../traffic/types';
import { buildLaneGraph } from '../traffic/lanes';
import { planSignals } from '../traffic/signals';
import { makeRenderHeights } from './heights';
import { NOISE_GLSL } from './glsl';
import { noiseLatticeTexture, TEX_NOISE_SWAP_GLSL } from './noiseTex';
import { LAMP_EMIT } from './plants';
import { surfaceAt, surfacePalette } from './surface';
import { createSharedUniforms, type SharedUniforms } from './uniforms';
import { prepareBatched, uploadBatched } from './batched';
import { frustumHalfAngle, makeCone, setCone, sphereInCone } from './cull';
import { STREET_TIERS, type StreetTier } from './settings';
import {
  JOINT, BIAS_MAX, BLADE_H, type BladeTone, buildGround, fastHeights, PLATE, planStreets, THIN_MAX,
  type MeshData, type SignalHead, type StreetPlan, strips,
} from './streetsPlan';
import { CHAIN_POST_H } from './streetsSides';

// ---------------------------------------------------------------------------------------------------------
// Sign atlas

/** Atlas name of a street-name blade: the name in its colour. */
export const bladeKey = (name: string | undefined, tone: BladeTone | undefined) => `${tone ?? 'brown'}:${name ?? ''}`;

export interface AtlasRect { x: number; y: number; w: number; h: number }

export interface SignAtlas {
  readonly size: number;
  readonly texture: THREE.Texture | null;
  rect(key: string): AtlasRect;
  /** Blade length (m) for a street name. */
  bladeLength(name: string): number;
  /** UV of a point in a rect, fx / fy from its top-left (0..1). */
  uv(r: AtlasRect, fx: number, fy: number): [number, number];
}

const FONT = '"Source Sans 3 Variable", "Source Sans 3", "Arial Narrow", Arial, sans-serif';
const NAME_H = 64;

/**
 * One canvas of every sign face: regulatory signs, the pedestrian symbols, a white patch for untextured parts,
 * a green blade per street name and a board per info text. Drawn again once the web font has loaded.
 */
export function createSignAtlas(names: readonly string[], infos: readonly string[]): SignAtlas {
  const size = 2048;
  const rects = new Map<string, AtlasRect>();
  const put = (key: string, x: number, y: number, w: number, h: number) => rects.set(key, { x, y, w, h });
  put('stop', 8, 8, 240, 240);
  put('yield', 264, 8, 240, 240);
  put('no-entry', 520, 8, 240, 240);
  put('speed:15', 776, 8, 192, 240);
  put('speed:25', 984, 8, 192, 240);
  put('speed:', 1192, 8, 192, 240);
  put('one-way:left', 1400, 8, 384, 128);
  put('one-way:right', 1400, 152, 384, 128);
  put('hand', 8, 264, 112, 112);
  put('walk', 136, 264, 112, 112);
  put('white', 272, 272, 32, 32);
  put('info:', 776, 264, 256, 184);
  // Info boards with text, then street-name strips, packed in rows.
  let x = 1048, y = 296;
  const infoList = [...new Set(infos)].slice(0, 24);
  for (const t of infoList) {
    if (x + 256 > size - 8) { x = 8; y += 200; }
    if (y < 464 && x < 1048) x = 1048;
    put(`info:${t}`, x, y, 256, 184);
    x += 272;
  }
  // Names go into rows, the longest first: beside the hand and the walking figure, beside the last boards, then below them.
  const step = NAME_H + 12;
  const rows: { x: number; end: number; y: number }[] = [];
  for (const k of [0, 1]) {
    rows.push({ x: 320, end: 768, y: 264 + k * step });
    if (infoList.length && y >= 464) rows.push({ x, end: size - 8, y: y + k * step });
  }
  for (y = infoList.length ? Math.max(y + 196, 496) : 480; y + NAME_H <= size - 8; y += step) rows.push({ x: 8, end: size - 8, y });
  const canvas = typeof document !== 'undefined' ? document.createElement('canvas') : null;
  const g = canvas?.getContext('2d') ?? null;
  const nameFont = `600 ${Math.round(NAME_H * 0.62)}px ${FONT}`;
  const widths = new Map<string, number>();
  for (const n of new Set(names)) {
    const label = n.slice(n.indexOf(':') + 1);
    let w = label.length * NAME_H * 0.3;
    if (g) { g.font = nameFont; w = g.measureText(label).width; }
    widths.set(n, Math.min(600, Math.ceil(w + NAME_H * 0.7)));
  }
  for (const [n, W] of [...widths].sort((a, b) => b[1] - a[1])) {
    const row = rows.find((r) => r.x + W <= r.end);
    if (!row) continue;
    put(`name:${n}`, row.x, row.y, W, NAME_H);
    row.x += W + 12;
  }
  let texture: THREE.CanvasTexture | null = null;
  if (canvas && g) {
    canvas.width = size;
    canvas.height = size;
    const draw = () => drawAtlas(g, rects, size);
    draw();
    texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    texture.generateMipmaps = true;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    const tex = texture;
    // Redraw with the game font once it is in (the first draw may have used a fallback).
    void document.fonts?.load(`700 40px ${FONT}`).then(() => { draw(); tex.needsUpdate = true; }).catch(() => {});
  }
  const fallback: AtlasRect = rects.get('white')!;
  return {
    size,
    texture,
    rect: (key) => rects.get(key) ?? (key.startsWith('speed:') ? rects.get('speed:')! : key.startsWith('info:') ? rects.get('info:')! : fallback),
    bladeLength: (name) => ((rects.get(`name:${name}`)?.w ?? widths.get(name) ?? 300) / NAME_H) * BLADE_H,
    uv: (r, fx, fy) => [(r.x + fx * r.w) / size, 1 - (r.y + fy * r.h) / size],
  };
}

function drawAtlas(g: CanvasRenderingContext2D, rects: Map<string, AtlasRect>, size: number): void {
  g.clearRect(0, 0, size, size);
  g.fillStyle = '#7d8084';
  g.fillRect(0, 0, size, size);
  const RED = '#b5121b', WHITE = '#f4f4f0', BLACK = '#111214', GREEN = '#0d6b3c', BROWN = '#5a3a22';
  const text = (s: string, x: number, y: number, px: number, color: string, weight = 700, maxW = 10000) => {
    g.font = `${weight} ${px}px ${FONT}`;
    g.fillStyle = color;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(s, x, y, maxW);
  };
  const poly = (pts: [number, number][], color: string) => {
    g.fillStyle = color;
    g.beginPath();
    pts.forEach(([px, py], i) => (i ? g.lineTo(px, py) : g.moveTo(px, py)));
    g.closePath();
    g.fill();
  };
  const pad = (r: AtlasRect, color: string) => { g.fillStyle = color; g.fillRect(r.x - 6, r.y - 6, r.w + 12, r.h + 12); };
  for (const [key, r] of rects) {
    const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
    if (key === 'stop') {
      pad(r, RED);
      const oct = (rad: number) => Array.from({ length: 8 }, (_, k) => {
        const a = Math.PI / 8 + (k * Math.PI) / 4;
        return [cx + Math.cos(a) * rad, cy + Math.sin(a) * rad] as [number, number];
      });
      const R = r.w / 2 / Math.cos(Math.PI / 8);
      poly(oct(R), WHITE);
      poly(oct(R * 0.9), RED);
      text('STOP', cx, cy + 4, r.w * 0.33, WHITE, 800);
    } else if (key === 'yield') {
      pad(r, RED);
      const tri = (k: number): [number, number][] => {
        const top = r.y + r.h * (0.5 - 0.5 * k), bot = r.y + r.h * (0.5 + 0.5 * k);
        return [[cx - (r.w / 2) * k, top], [cx + (r.w / 2) * k, top], [cx, bot]];
      };
      poly(tri(1), RED);
      poly(tri(0.62), WHITE);
      text('YIELD', cx, r.y + r.h * 0.33, r.w * 0.13, RED, 800);
    } else if (key === 'no-entry') {
      pad(r, WHITE);
      g.fillStyle = WHITE;
      g.fillRect(r.x, r.y, r.w, r.h);
      g.fillStyle = RED;
      g.beginPath();
      g.arc(cx, cy, r.w * 0.45, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = WHITE;
      g.fillRect(r.x + r.w * 0.12, cy - r.h * 0.07, r.w * 0.76, r.h * 0.14);
      text('DO NOT', cx, cy - r.h * 0.22, r.w * 0.15, WHITE, 800);
      text('ENTER', cx, cy + r.h * 0.23, r.w * 0.15, WHITE, 800);
    } else if (key.startsWith('speed:')) {
      pad(r, WHITE);
      g.fillStyle = BLACK;
      g.fillRect(r.x, r.y, r.w, r.h);
      g.fillStyle = WHITE;
      g.fillRect(r.x + 6, r.y + 6, r.w - 12, r.h - 12);
      text('SPEED', cx, r.y + r.h * 0.18, r.w * 0.21, BLACK, 800);
      text('LIMIT', cx, r.y + r.h * 0.37, r.w * 0.21, BLACK, 800);
      text(key.slice(6) || '25', cx, r.y + r.h * 0.7, r.w * 0.5, BLACK, 700);
    } else if (key.startsWith('one-way:')) {
      pad(r, BLACK);
      g.fillStyle = BLACK;
      g.fillRect(r.x, r.y, r.w, r.h);
      const dir = key.endsWith('left') ? -1 : 1;
      const x0 = cx - dir * r.w * 0.42, x1 = cx + dir * r.w * 0.42, xh = cx + dir * r.w * 0.2;
      const t = r.h * 0.2, hh = r.h * 0.4;
      poly([[x0, cy - t], [xh, cy - t], [xh, cy - hh], [x1, cy], [xh, cy + hh], [xh, cy + t], [x0, cy + t]], WHITE);
      text('ONE WAY', cx - dir * r.w * 0.08, cy + 2, r.h * 0.3, BLACK, 800);
    } else if (key === 'hand' || key === 'walk') {
      pad(r, BLACK);
      g.fillStyle = BLACK;
      g.fillRect(r.x, r.y, r.w, r.h);
      g.fillStyle = WHITE;
      const s = r.w / 112;
      g.save();
      g.translate(r.x, r.y);
      g.scale(s, s);
      if (key === 'hand') {
        // Raised hand: palm and four fingers, thumb to the side.
        g.fillRect(34, 50, 44, 44);
        for (let k = 0; k < 4; k++) g.fillRect(34 + k * 11.5, 18 + (k === 0 || k === 3 ? 8 : 0), 9, 40);
        g.beginPath(); g.ellipse(80, 66, 7, 15, -0.6, 0, Math.PI * 2); g.fill();
      } else {
        // Walking figure: head, body, striding legs and arms.
        g.beginPath(); g.arc(58, 18, 9, 0, Math.PI * 2); g.fill();
        g.lineCap = 'round';
        g.strokeStyle = WHITE;
        g.lineWidth = 12;
        g.beginPath(); g.moveTo(56, 34); g.lineTo(52, 66); g.stroke();
        g.lineWidth = 9;
        g.beginPath(); g.moveTo(52, 64); g.lineTo(38, 98); g.stroke();
        g.beginPath(); g.moveTo(53, 64); g.lineTo(70, 98); g.stroke();
        g.beginPath(); g.moveTo(56, 38); g.lineTo(40, 58); g.stroke();
        g.beginPath(); g.moveTo(57, 38); g.lineTo(74, 54); g.stroke();
      }
      g.restore();
    } else if (key === 'white') {
      pad(r, '#ffffff');
    } else if (key.startsWith('info:')) {
      pad(r, BROWN);
      g.fillStyle = BROWN;
      g.fillRect(r.x, r.y, r.w, r.h);
      g.fillStyle = '#efe6cf';
      g.fillRect(r.x + 10, r.y + 10, r.w - 20, r.h - 20);
      const label = key.slice(5);
      if (!label) {
        text('i', cx, cy, r.h * 0.6, BROWN, 800);
      } else {
        const words = label.split(' ');
        const lines: string[] = [];
        let cur = '';
        g.font = `700 28px ${FONT}`;
        for (const w of words) {
          const next = cur ? `${cur} ${w}` : w;
          if (g.measureText(next).width > r.w - 40 && cur) { lines.push(cur); cur = w; } else cur = next;
        }
        if (cur) lines.push(cur);
        const shown = lines.slice(0, 4);
        shown.forEach((l, i) => text(l, cx, cy + (i - (shown.length - 1) / 2) * 34, 28, BROWN, 700, r.w - 30));
      }
    } else if (key.startsWith('name:')) {
      const [, tone, name] = key.split(':');
      g.fillStyle = tone === 'blue' ? '#1d4f9c' : tone === 'green' ? GREEN : '#4e3527';
      pad(r, g.fillStyle);
      g.fillRect(r.x, r.y, r.w, r.h);
      g.strokeStyle = WHITE;
      g.lineWidth = 3;
      g.strokeRect(r.x + 4, r.y + 4, r.w - 8, r.h - 8);
      text(name, cx, cy + 2, Math.round(NAME_H * 0.62), WHITE, 600, r.w - 16);
    }
  }
}

// ---------------------------------------------------------------------------------------------------------
// Prop geometry (static per cell, plus the signal head models)

/** aLamp values: lenses (1 red, 2 yellow, 3 green), ped symbols (4 hand, 5 walk), 9 = retroreflective face. */
export const LAMP = { red: 1, yellow: 2, green: 3, hand: 4, walk: 5, face: 9 } as const;

/** Light state → the lamp that is lit (vehicle heads). */
export function lampFor(light: LightState): number {
  return light === 'red' ? LAMP.red : light === 'yellow' ? LAMP.yellow : LAMP.green;
}

/** Walk signal → the lit symbol (ped heads). */
export function pedLamp(walk: boolean): number {
  return walk ? LAMP.walk : LAMP.hand;
}

/** The vehicles' Signals also answer by approach id (the same lane graph ids as the plan's). */
type ApproachSignals = SignalState & { approachLight?: (approach: number, node: number) => LightState };

/** The lamp a head shows for the live signals (0 = dark, before the vehicles install their signals). */
export function headLamp(h: Pick<SignalHead, 'kind' | 'node' | 'approach' | 'edge' | 'crossing'>, sig: ApproachSignals | null): number {
  if (!sig) return 0;
  if (h.kind === 'ped') return pedLamp(sig.walk(h.crossing));
  return lampFor(sig.approachLight ? sig.approachLight(h.approach, h.node) : sig.vehicleLight(h.node, h.edge));
}

type C3 = readonly [number, number, number];
const lin = (hex: number): C3 => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
const PC = {
  galv: lin(0x9a9ea2),
  pole: lin(0x4b3a2e),
  dark: lin(0x1b1c1e),
  black: lin(0x0b0b0c),
  yellowEdge: lin(0xd8b21c),
  wood: lin(0x5b4330),
  woodDark: lin(0x3e2e21),
  chainPost: lin(0x3a2c22),
  hydrant: lin(0xd9ae1c),
  chrome: lin(0xb9bcbf),
  green: lin(0x0d6b3c),
  brown: lin(0x4e3527),
  blue: lin(0x1d4f9c),
  wire: lin(0x1d1d1f),
  concrete: lin(0xa8a59d),
  transformer: lin(0x6c736d),
  lensRed: lin(0x3a0806),
  lensYellow: lin(0x3a2604),
  lensGreen: lin(0x05301f),
  back: lin(0x8f9397),
  white: lin(0xffffff),
};

/** Writable prop geometry: position, normal, colour, atlas uv, lamp id, base (the point it shrinks toward), wire. */
export class PropBuf {
  pos: number[] = []; nrm: number[] = []; col: number[] = []; uv: number[] = []; lamp: number[] = []; base: number[] = []; wire: number[] = []; idx: number[] = [];
  n = 0;
  /** Origin and yaw for the local helpers. */
  ox = 0; oy = 0; oz = 0; cy = 1; sy = 0;
  bx = 0; by = 0; bz = 0;
  white: [number, number] = [0, 0];
  frame(x: number, y: number, z: number, yaw: number, base = true): this {
    this.ox = x; this.oy = y; this.oz = z; this.cy = Math.cos(yaw); this.sy = Math.sin(yaw);
    if (base) { this.bx = x; this.by = y; this.bz = z; }
    return this;
  }
  /** Local (x, y, z) → world, rotated by the frame's yaw about +y. */
  private wx(lx: number, lz: number) { return this.ox + lx * this.cy + lz * this.sy; }
  private wz(lx: number, lz: number) { return this.oz - lx * this.sy + lz * this.cy; }
  vtx(lx: number, ly: number, lz: number, nx: number, ny: number, nz: number, c: C3, u: number, v: number, lamp = 0): number {
    this.pos.push(this.wx(lx, lz), this.oy + ly, this.wz(lx, lz));
    this.nrm.push(nx * this.cy + nz * this.sy, ny, -nx * this.sy + nz * this.cy);
    this.col.push(c[0], c[1], c[2]);
    this.uv.push(u, v);
    this.lamp.push(lamp);
    this.base.push(this.bx, this.by, this.bz);
    this.wire.push(0, 0, 0, 0);
    return this.n++;
  }
  quad(a: number, b: number, c: number, d: number) { this.idx.push(a, b, c, a, c, d); }
  /** Axis-aligned (in the frame) box centred at (x, y, z). */
  box(x: number, y: number, z: number, w: number, h: number, d: number, c: C3, faces = 63): void {
    const [u, v] = this.white;
    const hx = w / 2, hy = h / 2, hz = d / 2;
    const F: [number, number, number, [number, number, number][]][] = [
      [1, 0, 0, [[hx, -hy, hz], [hx, -hy, -hz], [hx, hy, -hz], [hx, hy, hz]]],
      [-1, 0, 0, [[-hx, -hy, -hz], [-hx, -hy, hz], [-hx, hy, hz], [-hx, hy, -hz]]],
      [0, 1, 0, [[-hx, hy, hz], [hx, hy, hz], [hx, hy, -hz], [-hx, hy, -hz]]],
      [0, -1, 0, [[-hx, -hy, -hz], [hx, -hy, -hz], [hx, -hy, hz], [-hx, -hy, hz]]],
      [0, 0, 1, [[-hx, -hy, hz], [hx, -hy, hz], [hx, hy, hz], [-hx, hy, hz]]],
      [0, 0, -1, [[hx, -hy, -hz], [-hx, -hy, -hz], [-hx, hy, -hz], [hx, hy, -hz]]],
    ];
    F.forEach(([nx, ny, nz, q], k) => {
      if (!(faces & (1 << k))) return;
      const ids = q.map(([px, py, pz]) => this.vtx(x + px, y + py, z + pz, nx, ny, nz, c, u, v));
      this.quad(ids[0], ids[1], ids[2], ids[3]);
    });
  }
  /** A square beam of width w between two local points (any direction). */
  beam(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, w: number, c: C3): void {
    const [u0, v0] = this.white;
    const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0, L = Math.hypot(dx, dy, dz) || 1;
    const ax = dx / L, ay = dy / L, az = dz / L;
    // Side vectors: s horizontal across the beam, t = a × s.
    let sx = -az, sz = ax;
    const sl = Math.hypot(sx, sz);
    if (sl < 1e-4) { sx = 1; sz = 0; } else { sx /= sl; sz /= sl; }
    const tx = ay * sz, ty = az * sx - ax * sz, tz = -ay * sx;
    const h = w / 2;
    const corner = (k: number): [number, number, number] => {
      const a = k & 1 ? h : -h, b = k & 2 ? h : -h;
      return [sx * a + tx * b, ty * b, sz * a + tz * b];
    };
    for (let side = 0; side < 4; side++) {
      // Faces round the beam: corners (0,1,3,2) in order.
      const ring = [0, 1, 3, 2];
      const k0 = ring[side], k1 = ring[(side + 1) % 4];
      const c0 = corner(k0), c1 = corner(k1);
      const nx = (c0[0] + c1[0]) / 2, ny = (c0[1] + c1[1]) / 2, nz = (c0[2] + c1[2]) / 2, nl = Math.hypot(nx, ny, nz) || 1;
      const ids = [
        this.vtx(x0 + c0[0], y0 + c0[1], z0 + c0[2], nx / nl, ny / nl, nz / nl, c, u0, v0),
        this.vtx(x1 + c0[0], y1 + c0[1], z1 + c0[2], nx / nl, ny / nl, nz / nl, c, u0, v0),
        this.vtx(x1 + c1[0], y1 + c1[1], z1 + c1[2], nx / nl, ny / nl, nz / nl, c, u0, v0),
        this.vtx(x0 + c1[0], y0 + c1[1], z0 + c1[2], nx / nl, ny / nl, nz / nl, c, u0, v0),
      ];
      this.idx.push(ids[0], ids[1], ids[2], ids[0], ids[2], ids[3], ids[0], ids[2], ids[1], ids[0], ids[3], ids[2]);
    }
  }
  /** Vertical (tapered) cylinder from y0, `sides` faces, top cap. */
  cyl(x: number, y0: number, z: number, r0: number, r1: number, h: number, sides: number, c: C3, cap = true): void {
    const [u, v] = this.white;
    const ring: number[] = [];
    for (let k = 0; k <= sides; k++) {
      const a = (k / sides) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
      ring.push(this.vtx(x + ca * r0, y0, z + sa * r0, ca, 0, sa, c, u, v), this.vtx(x + ca * r1, y0 + h, z + sa * r1, ca, 0, sa, c, u, v));
    }
    for (let k = 0; k < sides; k++) {
      const a0 = ring[k * 2], a1 = ring[k * 2 + 1], b0 = ring[k * 2 + 2], b1 = ring[k * 2 + 3];
      this.idx.push(a0, a1, b0, b0, a1, b1);
    }
    if (cap) {
      const ctr = this.vtx(x, y0 + h, z, 0, 1, 0, c, u, v);
      const top: number[] = [];
      for (let k = 0; k <= sides; k++) { const a = (k / sides) * Math.PI * 2; top.push(this.vtx(x + Math.cos(a) * r1, y0 + h, z + Math.sin(a) * r1, 0, 1, 0, c, u, v)); }
      for (let k = 0; k < sides; k++) this.idx.push(ctr, top[k + 1], top[k]);
    }
  }
  /**
   * A flat face in the frame's x–y plane at depth z, facing -z (front) or +z (back), from a polygon in local
   * (x, y) with atlas uv per point (or the white patch).
   */
  face(pts: readonly [number, number][], z: number, front: boolean, c: C3, uvs: readonly [number, number][] | null, lamp = 0): void {
    const nz = front ? -1 : 1;
    const ids = pts.map(([px, py], i) => this.vtx(px, py, z, 0, 0, nz, c, uvs ? uvs[i][0] : this.white[0], uvs ? uvs[i][1] : this.white[1], lamp));
    for (let i = 1; i + 1 < ids.length; i++) {
      // Front (-z) faces: counter-clockwise seen from -z.
      if (front) this.idx.push(ids[0], ids[i + 1], ids[i]); else this.idx.push(ids[0], ids[i], ids[i + 1]);
    }
  }
  /** A sagging wire between two world points: `sides`-sided tube, parabolic sag. Widened to a pixel far away. */
  wireSpan(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, sag: number, r: number, c: C3): void {
    const segs = 8, sides = 3;
    const [u, v] = this.white;
    const dx = x1 - x0, dz = z1 - z0, L = Math.hypot(dx, dz) || 1;
    const ax = dx / L, az = dz / L;
    const rings: number[][] = [];
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const px = x0 + dx * t, pz = z0 + dz * t, py = y0 + (y1 - y0) * t - 4 * sag * t * (1 - t);
      const ring: number[] = [];
      for (let k = 0; k < sides; k++) {
        const a = (k / sides) * Math.PI * 2;
        // Ring around the span: across (-az, ax) and up.
        const nx = -az * Math.cos(a), ny = Math.sin(a), nz = ax * Math.cos(a);
        this.pos.push(px + nx * r, py + ny * r, pz + nz * r);
        this.nrm.push(nx, ny, nz);
        this.col.push(c[0], c[1], c[2]);
        this.uv.push(u, v);
        this.lamp.push(0);
        this.base.push(px, py, pz);
        this.wire.push(nx, ny, nz, r);
        ring.push(this.n++);
      }
      rings.push(ring);
    }
    for (let i = 0; i < segs; i++) for (let k = 0; k < sides; k++) {
      const a = rings[i][k], b = rings[i][(k + 1) % sides], c2 = rings[i + 1][k], d = rings[i + 1][(k + 1) % sides];
      this.idx.push(a, c2, b, b, c2, d);
    }
  }
  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nrm, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('aLamp', new THREE.Float32BufferAttribute(this.lamp, 1));
    g.setAttribute('aBase', new THREE.Float32BufferAttribute(this.base, 3));
    g.setAttribute('aWire', new THREE.Float32BufferAttribute(this.wire, 4));
    g.setIndex(this.n > 65535 ? new THREE.Uint32BufferAttribute(this.idx, 1) : new THREE.Uint16BufferAttribute(this.idx, 1));
    g.computeBoundingSphere();
    return g;
  }
}

/** A vehicle signal head (three 12-inch lenses, visors, black backplate with a yellow edge), facing -z, centred. */
export function vehicleHeadModel(atlas: SignAtlas, hanger: boolean): THREE.BufferGeometry {
  const b = new PropBuf();
  const wr = atlas.rect('white');
  b.white = atlas.uv(wr, 0.5, 0.5);
  b.frame(0, 0, 0, 0);
  // Backplate: black all round, a retroreflective yellow edge on its face only.
  b.box(0, 0, 0.155, 0.78, 1.5, 0.02, PC.black, 0b011111);
  b.face([[-0.39, -0.75], [0.39, -0.75], [0.39, 0.75], [-0.39, 0.75]], 0.144, true, PC.yellowEdge, null);
  b.box(0, 0, 0.13, 0.71, 1.43, 0.02, PC.black);
  b.box(0, 0, 0, 0.42, 1.16, 0.26, PC.dark);
  const lenses: [number, C3, number][] = [[0.37, PC.lensRed, LAMP.red], [0, PC.lensYellow, LAMP.yellow], [-0.37, PC.lensGreen, LAMP.green]];
  for (const [y, c, lamp] of lenses) {
    const ring: [number, number][] = [];
    for (let k = 0; k < 10; k++) { const a = (k / 10) * Math.PI * 2; ring.push([Math.cos(a) * 0.145, y + Math.sin(a) * 0.145]); }
    b.face(ring, -0.132, true, c, null, lamp);
    b.box(0, y + 0.165, -0.24, 0.34, 0.016, 0.22, PC.dark);
    b.box(-0.163, y + 0.07, -0.24, 0.016, 0.2, 0.22, PC.dark);
    b.box(0.163, y + 0.07, -0.24, 0.016, 0.2, 0.22, PC.dark);
  }
  if (hanger) b.box(0, 0.77, 0.02, 0.06, 0.4, 0.06, PC.dark);
  return b.geometry();
}

/** A pedestrian head: hand (left) and walking person (right) behind a visor, facing -z. */
export function pedHeadModel(atlas: SignAtlas): THREE.BufferGeometry {
  const b = new PropBuf();
  b.white = atlas.uv(atlas.rect('white'), 0.5, 0.5);
  b.frame(0, 0, 0, 0);
  b.box(0, 0, 0, 0.44, 0.44, 0.22, PC.dark);
  for (const [key, x, lamp] of [['hand', 0.105, LAMP.hand], ['walk', -0.105, LAMP.walk]] as const) {
    const r = atlas.rect(key);
    const w = 0.19, h = 0.27;
    const pts: [number, number][] = [[x - w / 2, -h / 2], [x + w / 2, -h / 2], [x + w / 2, h / 2], [x - w / 2, h / 2]];
    // Seen from the front (-z), local +x is on the viewer's left: hand on the viewer's left, person on the right.
    const uvs = pts.map(([px, py]) => atlas.uv(r, 1 - ((px - (x - w / 2)) / w), 0.5 - py / h));
    b.face(pts, -0.112, true, PC.white, uvs, lamp);
  }
  b.box(0, 0.225, -0.17, 0.46, 0.016, 0.12, PC.dark);
  return b.geometry();
}

/** Plate outline (local x, y; centred) for a sign kind. */
export function plateShape(kind: keyof typeof PLATE): [number, number][] {
  const [w, h] = PLATE[kind];
  if (kind === 'stop') {
    const R = w / 2 / Math.cos(Math.PI / 8);
    return Array.from({ length: 8 }, (_, k) => {
      const a = Math.PI / 8 + (k * Math.PI) / 4;
      return [Math.cos(a) * R, Math.sin(a) * R] as [number, number];
    });
  }
  if (kind === 'yield') return [[-w / 2, h / 2], [0, -h / 2], [w / 2, h / 2]];
  return [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]];
}

/** Static props of the plan, sorted into cells: big (signals, utility poles), small (signs, hydrants), wires. */
export interface PropCell { ix: number; iz: number; big: PropBuf; small: PropBuf; wires: PropBuf }

export function buildProps(plan: StreetPlan, atlas: SignAtlas, cell = 128): Map<number, PropCell> {
  const cells = new Map<number, PropCell>();
  const white = atlas.uv(atlas.rect('white'), 0.5, 0.5);
  const at = (x: number, z: number): PropCell => {
    const ix = Math.floor(x / cell), iz = Math.floor(z / cell);
    const k = (ix + 1000) * 2000 + (iz + 1000);
    let c = cells.get(k);
    if (!c) {
      c = { ix, iz, big: new PropBuf(), small: new PropBuf(), wires: new PropBuf() };
      c.big.white = c.small.white = c.wires.white = white;
      cells.set(k, c);
    }
    return c;
  };
  // Signal poles and mast arms.
  for (const p of plan.poles) {
    const b = at(p.x, p.z).big;
    b.frame(p.x, p.y, p.z, 0);
    b.box(0, 0.15, 0, 0.46, 0.4, 0.46, PC.concrete);
    b.cyl(0, 0, 0, 0.12, 0.09, p.height, 8, PC.pole);
    b.cyl(0, p.height, 0, 0.11, 0.03, 0.09, 8, PC.pole);
    for (const a of p.arms) {
      b.frame(p.x, p.y, p.z, Math.atan2(-a.dz, a.dx), false);
      if (a.mast) {
        // A straight tapering arm that rises a little (photographs of Oxford at Addison).
        b.beam(0, a.y - 0.25, 0, a.length * 0.5, a.y - 0.05, 0, 0.16, PC.pole);
        b.beam(a.length * 0.5, a.y - 0.05, 0, a.length, a.y, 0, 0.11, PC.pole);
      } else for (const y of [a.y, a.y - 1.24]) b.box(a.length / 2, y, 0, a.length, 0.05, 0.05, PC.pole);
    }
  }
  // Utility poles and their wires.
  for (const u of plan.utility) {
    const b = at(u.x, u.z).big;
    b.frame(u.x, u.y, u.z, Math.atan2(-u.az, u.ax));
    b.cyl(0, -0.2, 0, 0.17, 0.12, 11.6, 7, PC.wood);
    b.box(0, 10.2, 0, 2.3, 0.11, 0.1, PC.woodDark);
    for (const o of [-0.75, 0, 0.75]) b.box(o, 10.3, 0, 0.06, 0.16, 0.06, PC.concrete);
    b.box(0.12, 7.3, 0, 0.12, 0.08, 0.12, PC.woodDark);
    b.box(0.12, 6.8, 0, 0.12, 0.08, 0.12, PC.woodDark);
    if (u.heavy) {
      b.box(0, 9.0, 0, 2.7, 0.12, 0.1, PC.woodDark);
      for (const o of [-0.95, -0.35, 0.35, 0.95]) b.box(o, 9.1, 0, 0.06, 0.16, 0.06, PC.concrete);
    }
    if (u.transformer) b.cyl(-0.38, 8.0, 0, 0.26, 0.26, 0.85, 8, PC.transformer);
  }
  for (const w of plan.wires) {
    const b = at((w.x0 + w.x1) / 2, (w.z0 + w.z1) / 2).wires;
    b.wireSpan(w.x0, w.y0, w.z0, w.x1, w.y1, w.z1, w.sag, w.radius, PC.wire);
  }
  // Posts and chains round planted medians.
  for (const c of plan.chains.posts) {
    const b = at(c.x, c.z).small;
    b.frame(c.x, c.y, c.z, 0);
    b.cyl(0, -0.1, 0, 0.1, 0.095, CHAIN_POST_H + 0.1, 8, PC.chainPost);
    b.cyl(0, CHAIN_POST_H, 0, 0.095, 0.05, 0.05, 8, PC.chainPost);
  }
  for (const l of plan.chains.links) {
    const b = at((l.x0 + l.x1) / 2, (l.z0 + l.z1) / 2).small;
    b.frame(l.x0, l.y0, l.z0, 0);
    const dx = l.x1 - l.x0, dy = l.y1 - l.y0, dz = l.z1 - l.z0, y = (u: number) => dy * u - 4 * 0.2 * u * (1 - u);
    for (let k = 0; k < 4; k++) b.beam(dx * k / 4, y(k / 4), dz * k / 4, dx * (k + 1) / 4, y((k + 1) / 4), dz * (k + 1) / 4, 0.035, PC.dark);
  }
  // Hydrants (wet-barrel, with two hose outlets and a pumper outlet facing the street).
  for (const h of plan.hydrants) {
    const b = at(h.x, h.z).small;
    b.frame(h.x, h.y - 0.04, h.z, h.yaw);
    b.cyl(0, 0, 0, 0.17, 0.17, 0.07, 10, PC.hydrant);
    b.cyl(0, 0.07, 0, 0.125, 0.115, 0.52, 10, PC.hydrant);
    b.cyl(0, 0.59, 0, 0.13, 0.07, 0.1, 10, PC.chrome);
    b.cyl(0, 0.69, 0, 0.025, 0.02, 0.05, 6, PC.chrome);
    b.box(0.17, 0.42, 0, 0.1, 0.09, 0.09, PC.chrome);
    b.box(-0.17, 0.42, 0, 0.1, 0.09, 0.09, PC.chrome);
    b.box(0, 0.4, -0.17, 0.13, 0.13, 0.12, PC.chrome);
  }
  // Sign posts and plates.
  for (const post of plan.posts) {
    const b = at(post.x, post.z).small;
    b.frame(post.x, post.y, post.z, 0);
    if (post.height > 0) b.box(0, post.height / 2 - 0.1, 0, 0.05, post.height + 0.2, 0.05, PC.galv);
    for (const p of post.plates) {
      if (p.kind === 'street-name') {
        const key = bladeKey(p.text, p.tone), edge = PC[p.tone ?? 'brown'];
        const L = atlas.bladeLength(key);
        const out = (p.flag ?? 0) * (L / 2 + 0.16);
        b.frame(post.x + Math.cos(p.yaw) * out, post.y, post.z - Math.sin(p.yaw) * out, p.yaw, false);
        // Blade along local x, text on both faces.
        const r = atlas.rect(`name:${key}`);
        const pts: [number, number][] = [[-L / 2, p.y - BLADE_H / 2], [L / 2, p.y - BLADE_H / 2], [L / 2, p.y + BLADE_H / 2], [-L / 2, p.y + BLADE_H / 2]];
        const uvF = pts.map(([px, py]) => atlas.uv(r, 1 - (px + L / 2) / L, 0.5 - (py - p.y) / BLADE_H));
        const uvB = pts.map(([px, py]) => atlas.uv(r, (px + L / 2) / L, 0.5 - (py - p.y) / BLADE_H));
        b.face(pts, -0.008, true, PC.white, uvF, LAMP.face);
        b.face(pts, 0.008, false, PC.white, uvB, LAMP.face);
        b.box(0, p.y + BLADE_H / 2, 0, L, 0.006, 0.016, edge, 4);
        b.box(0, p.y - BLADE_H / 2, 0, L, 0.006, 0.016, edge, 8);
        // Bracket in the gap under the blade (the post stops below the blades).
        if (p.flag) b.box(-p.flag * (L / 2 + 0.05), p.y, 0, 0.16, 0.12, 0.04, PC.pole);
        else if (post.height > 0) b.box(0, p.y - BLADE_H / 2 - 0.016, 0, 0.06, 0.032, 0.06, PC.galv);
        continue;
      }
      const kind = p.kind as keyof typeof PLATE;
      const [w, h] = PLATE[kind];
      const key = kind === 'speed' ? `speed:${p.text ?? ''}` : kind === 'one-way' ? `one-way:${p.text === 'left' ? 'left' : 'right'}` : kind === 'info' ? `info:${p.text ?? ''}` : kind;
      const r = atlas.rect(key);
      b.frame(post.x, post.y, post.z, p.yaw, false);
      const shape = plateShape(kind).map(([x, y]) => [x, y + p.y] as [number, number]);
      // Seen from the front (-z), local +x is the viewer's left: mirror u.
      const uvs = shape.map(([x, y]) => atlas.uv(r, 0.5 - x / w, 0.5 - (y - p.y) / h));
      const z = -0.035;
      b.face(shape, z, true, PC.white, uvs, LAMP.face);
      b.face(shape, z + 0.004, false, PC.back, null);
    }
  }
  return cells;
}

// ---------------------------------------------------------------------------------------------------------
// Materials

const GROUND_VERT_PARS = /* glsl */ `
attribute float aSurf;
attribute vec4 aThin;
attribute float aBias;
uniform float uPixelK;
varying float vSurf;
varying float vCover;
varying vec3 vWPosS;
varying vec2 vRunDir;
varying float vAlong;
`;

const GROUND_PROJECT = /* glsl */ `
#include <project_vertex>
{
  vec4 wp = vec4(transformed, 1.0);
  #ifdef USE_BATCHING
    wp = batchingMatrix * wp;
  #endif
  wp = modelMatrix * wp;
  vec3 toCam = cameraPosition - wp.xyz;
  float d = max(length(toCam), 1e-3);
  vec3 v = toCam / d;
  vSurf = aSurf;
  vRunDir = aThin.xy;
  // Joints are counted along the run where the walk turns (packRun in streetsPlan.ts), else along its one direction.
  float panel = floor(aThin.z * 127.0 + 0.5);
  vAlong = panel > 0.5 && panel < 63.0 ? panel + aThin.w : dot(wp.xz, aThin.xy) / max(length(aThin.xy), 1e-3) / ${JOINT.toFixed(1)};
  vCover = 1.0;
  // Thin paint: at least about a pixel wide across its thin direction, with the contrast scaled down to match.
  if (abs(aThin.z) > 0.5) {
    vec3 a = vec3(aThin.x, 0.0, aThin.y);
    float al = length(a);
    if (al > 0.1) {
      a /= al;
      float hw = aThin.w * ${THIN_MAX.toFixed(3)};
      float proj = length(a - dot(a, v) * v);
      float need = 0.55 * uPixelK * d / max(proj, 0.04);
      if (need > hw) {
        wp.xyz += a * sign(aThin.z) * min(need - hw, 2.0);
        vCover = hw / need;
      }
    }
  }
  // Depth: pull toward the camera along the view ray (no shift on screen) by a vertical tolerance.
  float pull = min((aBias * ${BIAS_MAX.toFixed(3)} + d * 0.0005) / max(abs(v.y), 0.02), d * 0.25);
  wp.xyz += v * pull;
  vWPosS = wp.xyz;
  mvPosition = viewMatrix * wp;
  gl_Position = projectionMatrix * mvPosition;
}
`;

const GROUND_FRAG_PARS = /* glsl */ `
uniform sampler2D uLampMapS;
uniform vec4 uLampRectS;
uniform float uNightS;
uniform float uPaintFar;
uniform vec3 uOn[32];
const vec3 LAID_DRIVE = vec3(0.238, 0.227, 0.205), LAID_STONE = vec3(0.4, 0.37, 0.32); // what lies round the courses: asphalt by concrete kerbs, stone by brick
varying float vSurf;
varying float vCover;
varying vec3 vWPosS;
varying vec2 vRunDir;
varying float vAlong;
${NOISE_GLSL}
${TEX_NOISE_SWAP_GLSL}
`;

const GROUND_COLOR = /* glsl */ `
#include <color_fragment>
int surf = int(vSurf + 0.5);
vec2 gp = vWPosS.xz;
float gDist = length(vWPosS - cameraPosition);
float gNear = 1.0 - smoothstep(25.0, 110.0, gDist);
float gRough = 0.92;
if (surf == 0) {
  // Asphalt: aggregate speckle near the camera, soft patches and darker repairs.
  float big = wNoise(gp * 0.21);
  float speck = wNoise(gp * 6.3) * 0.6 + wNoise(gp * 15.0) * 0.4;
  diffuseColor.rgb *= 0.9 + 0.16 * big + (speck - 0.5) * 0.16 * gNear;
  float repair = smoothstep(0.74, 0.77, wNoise(gp * 0.07 + 3.7));
  diffuseColor.rgb *= 1.0 - 0.13 * repair;
  // Oil drips down the middle of the lanes, a few rectangular trench patches, and a crack network that fades
  // out before it can shimmer.
  float oil = smoothstep(0.75, 0.95, wNoise(gp * 0.55 + 21.0));
  diffuseColor.rgb *= 1.0 - 0.2 * oil;
  float trench = step(0.86, wHash12(floor(gp / vec2(3.0, 7.0)) + 4.0));
  diffuseColor.rgb *= 1.0 - 0.1 * trench;
  float cn = wNoise(gp * 1.3 + vec2(wNoise(gp * 3.1), wNoise(gp * 3.1 + 7.0)) * 0.45);
  float cpx = length(fwidth(gp));
  float crack = (1.0 - smoothstep(0.003, 0.003 + cpx * 2.0, abs(cn - 0.5))) * smoothstep(0.55, 0.75, wNoise(gp * 0.13 + 3.0)) * smoothstep(0.3, 0.6, wNoise(gp * 0.8 + 9.0));
  diffuseColor.rgb *= 1.0 - 0.25 * crack * (1.0 - smoothstep(0.02, 0.06, cpx));
} else if (surf == 2 || surf >= 32) {
  // Paint: worn by tyres, faded with distance into the asphalt under it, or the turf, track or court.
  float wear = smoothstep(0.35, 0.8, wNoise(gp * 1.9) * 0.65 + wNoise(gp * 9.0) * 0.35);
  float k = vCover * (1.0 - 0.4 * wear * gNear) * (1.0 - smoothstep(uPaintFar * 0.65, uPaintFar, gDist));
  vec3 under = (surf == 2 ? vec3(0.138, 0.136, 0.132) : uOn[min(surf - 32, 31)]) * (0.9 + 0.16 * wNoise(gp * 0.21));
  diffuseColor.rgb = mix(under, diffuseColor.rgb, k);
  gRough = 0.78;
} else if (surf == 7) {
  // Courses laid through the paving: brick on end, or long stones; far away they sink into what lies round them.
  bool clay = diffuseColor.r > diffuseColor.b * 1.6;
  float along = dot(gp, vec2(-vRunDir.y, vRunDir.x) / max(length(vRunDir), 1e-3)) / (clay ? 0.1 : 0.9);
  float ja = fwidth(along), je = clay ? 0.07 : 0.01;
  float joint = smoothstep(1.0 - 2.0 * (je + ja), 1.0 - je, abs(fract(along) - 0.5) * 2.0) * (1.0 - smoothstep(0.15, 0.5, ja));
  diffuseColor.rgb *= 1.0 + (wHash12(vec2(floor(along), 3.0)) - 0.5) * 0.3 * (1.0 - smoothstep(0.2, 0.6, ja));
  diffuseColor.rgb *= (0.9 + 0.2 * wNoise(gp * 0.6)) * (1.0 - 0.35 * joint);
  diffuseColor.rgb = mix(clay ? LAID_STONE : LAID_DRIVE, diffuseColor.rgb, vCover * (1.0 - smoothstep(uPaintFar * 0.5, uPaintFar, gDist)));
} else if (surf == 8) {
  // Brick crossings: rows of bricks along the street, each a little different, dulled by tyres.
  vec2 rd = vRunDir / max(length(vRunDir), 1e-3);
  vec2 q = vec2(dot(gp, rd), dot(gp, vec2(-rd.y, rd.x))) / vec2(0.1, 0.2);
  q.y += 0.5 * mod(floor(q.x), 2.0);
  vec2 fq = fwidth(q), e = abs(fract(q) - 0.5) * 2.0;
  float fine = 1.0 - smoothstep(0.2, 0.7, max(fq.x, fq.y));
  float joint = max(smoothstep(0.88 - fq.x, 0.96, e.x), smoothstep(0.94 - fq.y, 0.98, e.y));
  diffuseColor.rgb *= 1.0 + (wHash12(floor(q)) - 0.5) * 0.45 * fine;
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.2, 0.17, 0.15), 0.55 * joint * fine);
  diffuseColor.rgb *= 0.8 + 0.3 * wNoise(gp * 0.45) * (0.7 + 0.5 * wNoise(gp * 3.0));
  gRough = 0.9;
} else if (surf == 1 || surf == 3) {
  // Concrete: slab joints across the run every 1.5 m, stains, a little grain.
  if (dot(vRunDir, vRunDir) > 0.04 && surf == 1) {
    float along = vAlong;
    float jw = fwidth(along);
    float joint = 1.0 - smoothstep(0.0, jw * 1.5 + 0.02, abs(fract(along) - 0.5) * 2.0 - (1.0 - 0.06));
    joint = smoothstep(1.0 - 0.06 - jw * 1.5, 1.0 - 0.06 + jw, abs(fract(along) - 0.5) * 2.0);
    diffuseColor.rgb *= 1.0 - 0.28 * joint * (1.0 - smoothstep(0.08, 0.3, jw));
  }
  diffuseColor.rgb *= 0.9 + 0.14 * wNoise(gp * 0.6) + (wNoise(gp * 11.0) - 0.5) * 0.08 * gNear;
  // Broad grime and damp stains, gum spots near the camera.
  float stain = smoothstep(0.6, 0.9, wNoise(gp * 0.37 + 9.0));
  diffuseColor.rgb *= (1.0 - 0.13 * stain) * (0.92 + 0.14 * wNoise(gp * 0.09 + 2.0));
  float gum = step(0.975, wHash12(floor(gp / 0.4) + 2.0)) * (1.0 - smoothstep(0.02, 0.045, length(fract(gp / 0.4) - 0.5) * 0.4));
  diffuseColor.rgb *= 1.0 - 0.3 * gum * (1.0 - smoothstep(8.0, 22.0, gDist));
  gRough = 0.88;
} else if (surf == 4) {
  // Planter strips: patchy grass, mulch and bare soil.
  float n = wFbm3(gp * 0.45);
  vec3 grass = vec3(0.10, 0.17, 0.045), mulch = vec3(0.11, 0.07, 0.04), soil = vec3(0.16, 0.12, 0.08);
  diffuseColor.rgb = mix(mix(grass, mulch, smoothstep(0.45, 0.6, n)), soil, smoothstep(0.7, 0.8, n) * 0.6);
  diffuseColor.rgb *= 0.85 + 0.3 * wNoise(gp * 4.0) * gNear + 0.15 * (1.0 - gNear);
  gRough = 0.97;
} else if (surf == 5) {
  // Truncated domes on the warning pads.
  vec2 rd = vRunDir;
  float rl = max(length(rd), 1e-3);
  rd /= rl;
  vec2 q = vec2(dot(gp, rd), dot(gp, vec2(-rd.y, rd.x))) / 0.06;
  float dome = 1.0 - smoothstep(0.25, 0.4, length(fract(q) - 0.5));
  float qf = 1.0 - smoothstep(0.15, 0.4, max(fwidth(q.x), fwidth(q.y)));
  diffuseColor.rgb *= 0.9 + 0.16 * (dome - 0.3) * qf;
  gRough = 0.6;
} else if (surf == 6) {
  // Cast iron covers: a ring and a grid of studs.
  float g = step(0.5, fract(gp.x * 5.0)) + step(0.5, fract(gp.y * 5.0));
  diffuseColor.rgb *= 0.85 + 0.25 * mod(g, 2.0) * gNear;
  gRough = 0.55;
}
`;

const GROUND_ROUGH = /* glsl */ `
#include <roughnessmap_fragment>
roughnessFactor = gRough;
`;

const GROUND_EMIT = /* glsl */ `
#include <emissivemap_fragment>
if (uNightS > 0.01) {
  vec2 lUv = vec2((vWPosS.x - uLampRectS.x) / uLampRectS.z, 1.0 - (vWPosS.z - uLampRectS.y) / uLampRectS.w);
  float lamp = texture2D(uLampMapS, lUv).r;
  vec3 lit = mix(vec3(dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15))), diffuseColor.rgb, 0.6);
  totalEmissiveRadiance += lit * vec3(1.0, 0.63, 0.32) * lamp * lamp * 2.0 * uNightS;
}
`;

export interface StreetUniforms {
  uPixelK: { value: number };
  uPaintFar: { value: number };
  uGlow: { value: number };
  uRetro: { value: number };
}

function groundMaterial(shared: SharedUniforms, u: StreetUniforms): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0 });
  m.name = 'street ground';
  m.onBeforeCompile = (s) => {
    s.uniforms.uPixelK = u.uPixelK;
    s.uniforms.uPaintFar = u.uPaintFar;
    s.uniforms.uOn = { value: surfacePalette() };
    s.uniforms.uNoiseLat = { value: noiseLatticeTexture() };
    s.uniforms.uLampMapS = shared.uLampMap;
    s.uniforms.uLampRectS = shared.uLampRect;
    s.uniforms.uNightS = shared.env.uNight;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\n${GROUND_VERT_PARS}`)
      .replace('#include <color_vertex>', 'vColor = vec4(1.0);\n#ifdef USE_COLOR\nvColor.rgb *= color;\n#endif')
      .replace('#include <project_vertex>', GROUND_PROJECT);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${GROUND_FRAG_PARS}`)
      .replace('#include <color_fragment>', GROUND_COLOR)
      .replace('#include <roughnessmap_fragment>', GROUND_ROUGH)
      .replace('#include <emissivemap_fragment>', GROUND_EMIT);
  };
  m.customProgramCacheKey = () => 'street-ground-v4';
  return m;
}

const PROP_VERT_PARS = /* glsl */ `
attribute float aLamp;
attribute vec3 aBase;
attribute vec4 aWire;
uniform float uPixelK;
varying float vLamp;
varying float vState;
varying float vWire;
varying vec3 vWPosT;
`;

const PROP_BEGIN = /* glsl */ `
#include <begin_vertex>
{
  vec4 bc = vec4(0.0, 0.0, 0.0, 1e5);
  #ifdef USE_BATCHING_COLOR
    bc = getBatchingColor( getIndirectIndex( gl_DrawID ) );
  #endif
  vState = bc.r;
  vLamp = aLamp;
  mat4 bm = mat4(1.0);
  #ifdef USE_BATCHING
    bm = batchingMatrix;
  #endif
  vec3 wb = (modelMatrix * bm * vec4(aBase, 1.0)).xyz;
  float d = length(wb - cameraPosition);
  float k = 1.0 - smoothstep(bc.a * 0.85, bc.a, d);
  transformed = aBase + (transformed - aBase) * k;
  vWire = 1.0;
  if (aWire.w > 0.0) {
    float dv = length((modelMatrix * bm * vec4(transformed, 1.0)).xyz - cameraPosition);
    float need = 0.5 * uPixelK * dv;
    if (need > aWire.w) { transformed += aWire.xyz * min(need - aWire.w, 0.2); vWire = aWire.w / need; }
  }
}
`;

const PROP_WPOS = /* glsl */ `
#include <project_vertex>
{
  vec4 wq = vec4(transformed, 1.0);
  #ifdef USE_BATCHING
    wq = batchingMatrix * wq;
  #endif
  vWPosT = (modelMatrix * wq).xyz;
}
`;

const PROP_FRAG_PARS = /* glsl */ `
uniform float uGlow;
uniform float uRetro;
uniform vec3 uSkyT;
uniform sampler2D uLampMapT;
uniform vec4 uLampRectT;
uniform float uNightT;
varying float vLamp;
varying float vState;
varying float vWire;
varying vec3 vWPosT;
`;

const PROP_COLOR = /* glsl */ `
#include <color_fragment>
// Thin far wires read as a faint line instead of a broken dark one.
diffuseColor.rgb = mix(uSkyT * 0.6, diffuseColor.rgb, clamp(vWire * 1.6, 0.0, 1.0));
`;

const PROP_EMIT = /* glsl */ `
${LAMP_EMIT('T', 'vWPosT')}
{
  int lamp = int(vLamp + 0.5);
  if (lamp >= 1 && lamp <= 5 && abs(vLamp - vState) < 0.5) {
    vec3 lc = lamp == 1 ? vec3(1.0, 0.012, 0.006) : lamp == 2 ? vec3(1.0, 0.33, 0.0) : lamp == 3 ? vec3(0.02, 1.0, 0.42) : lamp == 4 ? vec3(1.0, 0.3, 0.03) : vec3(0.85, 0.92, 1.0);
    float sym = 1.0;
    #ifdef USE_MAP
      if (lamp >= 4) sym = texture2D(map, vMapUv).r;
    #endif
    totalEmissiveRadiance += lc * uGlow * sym;
  } else if (lamp == 9) {
    totalEmissiveRadiance += diffuseColor.rgb * uRetro;
  }
}
`;

/**
 * Shadow depth for the props without the overhead wires: their thin tubes only drew dotted, dashed lines across
 * the roads (the shadow map is far too coarse for them). Wire vertices are moved outside the clip volume.
 */
function wirelessDepthMaterial(): THREE.MeshDepthMaterial {
  const m = new THREE.MeshDepthMaterial();
  m.name = 'street props depth (no wires)';
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aWire;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nif (aWire.w > 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);');
  };
  m.customProgramCacheKey = () => 'street-props-depth-nowire';
  return m;
}

function propMaterial(shared: SharedUniforms, u: StreetUniforms, atlas: SignAtlas): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.15, map: atlas.texture });
  m.name = 'street props';
  const uSky = { value: new THREE.Color() };
  m.userData.uSky = uSky;
  m.onBeforeCompile = (s) => {
    s.uniforms.uPixelK = u.uPixelK;
    s.uniforms.uGlow = u.uGlow;
    s.uniforms.uRetro = u.uRetro;
    s.uniforms.uSkyT = shared.env.uFogColor;
    s.uniforms.uLampMapT = shared.uLampMap;
    s.uniforms.uLampRectT = shared.uLampRect;
    s.uniforms.uNightT = shared.env.uNight;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\n${PROP_VERT_PARS}`)
      .replace('#include <color_vertex>', 'vColor = vec4(1.0);\n#ifdef USE_COLOR\nvColor.rgb *= color;\n#endif')
      .replace('#include <begin_vertex>', PROP_BEGIN)
      .replace('#include <project_vertex>', PROP_WPOS);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${PROP_FRAG_PARS}`)
      .replace('#include <color_fragment>', PROP_COLOR)
      .replace('#include <emissivemap_fragment>', PROP_EMIT);
  };
  m.customProgramCacheKey = () => 'street-props-v1';
  return m;
}

// ---------------------------------------------------------------------------------------------------------
// Runtime

export interface StreetsStats {
  groundCells: number;
  groundShown: number;
  groundTris: number;
  propCells: number;
  propTris: number;
  heads: number;
  headsShown: number;
  buildMs: number;
  /** Where the build time went (ms). */
  buildParts: { plan: number; ground: number; groundUpload: number; props: number };
}

export interface StreetsView {
  group: THREE.Group;
  plan: StreetPlan;
  stats(): StreetsStats;
  dispose(): void;
}

function groundGeometry(m: MeshData): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(m.pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(m.nrm, 3, true));
  g.setAttribute('color', new THREE.BufferAttribute(m.col, 3, true));
  g.setAttribute('aSurf', new THREE.BufferAttribute(m.surf, 1));
  g.setAttribute('aThin', new THREE.BufferAttribute(m.thin, 4, true));
  g.setAttribute('aBias', new THREE.BufferAttribute(m.bias, 1, true));
  g.setIndex(new THREE.BufferAttribute(m.index, 1));
  g.computeBoundingSphere();
  return g;
}

interface Slot { id: number; x: number; z: number; r: number; tris: number; far: (t: StreetTier) => number; shown: boolean }

/**
 * Builds the street layer and keeps it current: cells shown by distance, signal heads lit from `signals()`
 * every frame. Call after startTraffic (the vehicles install the live signals).
 */
export function createStreets(engine: Engine, world: World, signals: () => SignalState | null): StreetsView | null {
  const t = world.traffic;
  if (!t || t.edges.length === 0) return null;
  const t0 = performance.now();
  const shared = createSharedUniforms(engine);
  const H = fastHeights(world.terrain, makeRenderHeights(world).at);
  const graph = buildLaneGraph(t);
  const sp = planSignals(t, graph);
  const plan = planStreets(t, graph, { heightAt: H, signs: world.details?.signs, details: world.details, signalPlan: sp, drivesInGround: !!world.groundDetail?.bays, bays: world.groundDetail?.bays });
  // Parking stalls, courts, pitches and track lanes are painted with the street lines.
  for (const g of world.groundDetail?.paint ?? []) {
    const kind = (g.color & 255) < 120 ? 'yellow' : 'white';
    const laid = g.laid ? (new THREE.Color(g.color).toArray() as [number, number, number]) : undefined;
    for (const { pts, width } of strips(g.lines)) {
      const [x, z] = pts[pts.length >> 1], [x0, z0] = pts[(pts.length >> 1) - 1];
      plan.lines.push({ pts, width, kind, laid, on: surfaceAt(world.ground, (x + x0) / 2, (z + z0) / 2) ?? undefined }); // (the terrain has loaded the tiles)
    }
  }
  const tPlan = performance.now();

  const names = new Set<string>();
  const infos: string[] = [];
  for (const p of plan.posts) for (const pl of p.plates) {
    if (pl.kind === 'street-name' && pl.text) names.add(bladeKey(pl.text, pl.tone));
    if (pl.kind === 'info' && pl.text) infos.push(pl.text);
  }
  const atlas = createSignAtlas([...names], infos);
  const u: StreetUniforms = { uPixelK: { value: 0.001 }, uPaintFar: { value: 300 }, uGlow: { value: 2.4 }, uRetro: { value: 0 } };

  const group = new THREE.Group();
  group.name = 'streets';

  // ---- ground --------------------------------------------------------------------------------------------
  const meshes = buildGround(plan, H, 128);
  const tGround = performance.now();
  let gv = 0, gi = 0;
  for (const m of meshes) { gv += m.pos.length / 3; gi += m.index.length; }
  const gMat = groundMaterial(shared, u);
  const ground = new THREE.BatchedMesh(Math.max(1, meshes.length), Math.max(3, gv), Math.max(3, gi), gMat);
  ground.name = 'street ground';
  ground.receiveShadow = true;
  ground.castShadow = false;
  // Cells are picked by distance in the update, and the draw list uploaded there (not mid-pass).
  prepareBatched(ground);
  const groundSlots: Slot[] = [];
  const c4 = new THREE.Vector4();
  for (const m of meshes) {
    const geo = groundGeometry(m);
    const gid = ground.addGeometry(geo);
    const id = ground.addInstance(gid);
    ground.setVisibleAt(id, false);
    groundSlots.push({ id, x: m.cx, z: m.cz, r: m.r, tris: m.index.length / 3, far: (tier) => tier.ground, shown: false });
    geo.dispose();
  }
  group.add(ground);

  // ---- props ---------------------------------------------------------------------------------------------
  const tUpload = performance.now();
  const cells = buildProps(plan, atlas, 128);
  const vehHang = vehicleHeadModel(atlas, true);
  const vehPole = vehicleHeadModel(atlas, false);
  const pedGeo = pedHeadModel(atlas);
  const propGeos: { geo: THREE.BufferGeometry; far: (t: StreetTier) => number }[] = [];
  for (const c of cells.values()) {
    if (c.big.n) propGeos.push({ geo: c.big.geometry(), far: (tier) => tier.big });
    if (c.small.n) propGeos.push({ geo: c.small.geometry(), far: (tier) => tier.small });
    if (c.wires.n) propGeos.push({ geo: c.wires.geometry(), far: (tier) => tier.wires });
  }
  let pv = vehHang.getAttribute('position').count + vehPole.getAttribute('position').count + pedGeo.getAttribute('position').count;
  let pi = vehHang.getIndex()!.count + vehPole.getIndex()!.count + pedGeo.getIndex()!.count;
  for (const p of propGeos) { pv += p.geo.getAttribute('position').count; pi += p.geo.getIndex()!.count; }
  const pMat = propMaterial(shared, u, atlas);
  const props = new THREE.BatchedMesh(propGeos.length + plan.heads.length + 1, pv, pi, pMat);
  props.name = 'street props';
  props.castShadow = true;
  props.receiveShadow = true;
  props.customDepthMaterial = wirelessDepthMaterial();
  prepareBatched(props);
  const propSlots: Slot[] = [];
  for (const p of propGeos) {
    const gid = props.addGeometry(p.geo);
    const id = props.addInstance(gid);
    const bs = p.geo.boundingSphere!;
    props.setColorAt(id, c4.set(0, 0, 0, 1));
    props.setVisibleAt(id, false);
    propSlots.push({ id, x: bs.center.x, z: bs.center.z, r: bs.radius, tris: p.geo.getIndex()!.count / 3, far: p.far, shown: false });
    p.geo.dispose();
  }
  const gHang = props.addGeometry(vehHang), gPole = props.addGeometry(vehPole), gPed = props.addGeometry(pedGeo);
  const headTris = [vehHang, vehPole, pedGeo].map((g) => g.getIndex()!.count / 3);
  vehHang.dispose(); vehPole.dispose(); pedGeo.dispose();
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), pv3 = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
  const headIds: number[] = [];
  const headState = new Float32Array(plan.heads.length).fill(-1);
  const headShown = new Uint8Array(plan.heads.length);
  const headTri: number[] = [];
  plan.heads.forEach((h: SignalHead) => {
    const hanging = h.kind === 'vehicle' && h.y - world.heightAt(h.x, h.z) > 4.5;
    const gid = h.kind === 'ped' ? gPed : hanging ? gHang : gPole;
    const id = props.addInstance(gid);
    q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, h.yaw);
    props.setMatrixAt(id, m4.compose(pv3.set(h.x, h.y, h.z), q, one));
    props.setColorAt(id, c4.set(0, 0, 0, 1));
    props.setVisibleAt(id, false);
    headIds.push(id);
    headTri.push(headTris[h.kind === 'ped' ? 2 : hanging ? 0 : 1]);
  });
  group.add(props);
  engine.scene.add(group);
  const buildMs = performance.now() - t0;
  const buildParts = { plan: tPlan - t0, ground: tGround - tPlan, groundUpload: tUpload - tGround, props: performance.now() - tUpload };

  // ---- per frame -----------------------------------------------------------------------------------------
  const camPos = new THREE.Vector3();
  const last = new THREE.Vector3(Infinity, 0, 0);
  // Cells are culled to a padded view cone here, in the update (the draw lists are uploaded before the passes,
  // not culled per pass by three.js). Prop cells near the camera stay drawn for the shadows they throw into view.
  const fwd = new THREE.Vector3(), lastFwd = new THREE.Vector3();
  const cone = makeCone();
  const SHADOW_REACH = 110;
  let lastQuality: Quality | null = null;
  let tier = STREET_TIERS[engine.quality];
  const colors = (mesh: THREE.BatchedMesh) => (mesh as unknown as { _colorsTexture: THREE.DataTexture | null })._colorsTexture;
  const setRadius = (mesh: THREE.BatchedMesh, id: number, r: number) => {
    const tex = colors(mesh);
    if (tex) { (tex.image.data as Float32Array)[id * 4 + 3] = r; tex.needsUpdate = true; }
  };
  let groundShown = 0, groundTris = 0, propTris = 0, headTrisShown = 0, headsShown = 0;
  const pixel = () => {
    const pr = (engine as Engine & Partial<Pick<EngineInternals, 'pixelRatio'>>).pixelRatio ?? engine.renderer.getPixelRatio();
    const hPx = Math.max(1, engine.renderer.domElement.clientHeight * pr);
    return (2 * Math.tan(THREE.MathUtils.degToRad(engine.camera.fov) / 2)) / hPx;
  };

  const off = engine.onUpdate(() => {
    const cam = engine.camera;
    cam.getWorldPosition(camPos);
    u.uPixelK.value = pixel();
    const night = engine.env.night;
    u.uGlow.value = 1.9 + 0.9 * night;
    u.uRetro.value = 0.22 * THREE.MathUtils.smoothstep(night, 0.2, 0.7);
    if (engine.quality !== lastQuality) {
      lastQuality = engine.quality;
      tier = STREET_TIERS[engine.quality];
      props.castShadow = tier.shadows;
      u.uPaintFar.value = tier.ground * 0.95;
      for (const s of propSlots) setRadius(props, s.id, s.far(tier));
      plan.heads.forEach((h, i) => setRadius(props, headIds[i], h.kind === 'ped' ? tier.small * 1.3 : tier.big));
      last.set(Infinity, 0, 0);
    }
    // Cells: re-picked when the camera has moved a few metres or turned a few degrees.
    cam.getWorldDirection(fwd);
    if (camPos.distanceToSquared(last) > 16 || fwd.dot(lastFwd) < 0.995) {
      last.copy(camPos);
      lastFwd.copy(fwd);
      const persp = cam as THREE.PerspectiveCamera;
      const half = persp.isPerspectiveCamera ? frustumHalfAngle(persp.fov, persp.aspect) : Math.PI / 2;
      setCone(cone, camPos.x, camPos.y, camPos.z, fwd.x, fwd.y, fwd.z, half + 0.2);
      const gy = camPos.y - 2;
      groundShown = 0; groundTris = 0; propTris = 0;
      for (const s of groundSlots) {
        const d = Math.hypot(s.x - camPos.x, s.z - camPos.z) - s.r;
        const want = d < s.far(tier) && (d < 0 || sphereInCone(cone, s.x, gy, s.z, s.r));
        if (want !== s.shown) { s.shown = want; ground.setVisibleAt(s.id, want); }
        if (want) { groundShown++; groundTris += s.tris; }
      }
      for (const s of propSlots) {
        const far = s.far(tier);
        const d = Math.hypot(s.x - camPos.x, s.z - camPos.z) - s.r;
        const want = far > 0 && d < far && (d < SHADOW_REACH || sphereInCone(cone, s.x, gy, s.z, s.r + 12));
        if (want !== s.shown) { s.shown = want; props.setVisibleAt(s.id, want); }
        if (want) propTris += s.tris;
      }
    }
    // Signal heads: visibility by distance, lamps from the live signals.
    const sig = signals() as ApproachSignals | null;
    const farBig2 = tier.big * tier.big, farPed2 = (tier.small * 1.3) ** 2;
    headsShown = 0;
    headTrisShown = 0;
    for (let i = 0; i < plan.heads.length; i++) {
      const h = plan.heads[i];
      const d2 = (h.x - camPos.x) ** 2 + (h.z - camPos.z) ** 2;
      const want = d2 < (h.kind === 'ped' ? farPed2 : farBig2);
      if ((want ? 1 : 0) !== headShown[i]) { headShown[i] = want ? 1 : 0; props.setVisibleAt(headIds[i], want); }
      if (!want) continue;
      headsShown++;
      headTrisShown += headTri[i];
      const st = headLamp(h, sig);
      if (st !== headState[i]) {
        headState[i] = st;
        const tex = colors(props);
        if (tex) { (tex.image.data as Float32Array)[headIds[i] * 4] = st; tex.needsUpdate = true; }
      }
    }
    // Draw lists and lamp states go up now, before the passes (a mid-pass upload ends the pass on tile GPUs).
    uploadBatched(engine.renderer, ground, cam);
    uploadBatched(engine.renderer, props, cam);
  });

  const view: StreetsView = {
    group,
    plan,
    stats: () => ({
      groundCells: groundSlots.length, groundShown, groundTris, propCells: propSlots.length, propTris: propTris + headTrisShown,
      heads: plan.heads.length, headsShown, buildMs, buildParts,
    }),
    dispose() {
      off();
      engine.scene.remove(group);
      ground.dispose();
      props.dispose();
      gMat.dispose();
      pMat.dispose();
      atlas.texture?.dispose();
    },
  };
  // For dev tools: scene.getObjectByName('streets').userData.view.
  group.userData.view = view;
  return view;
}
