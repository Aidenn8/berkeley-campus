/**
 * Small geometry builder: accumulates flat- or smooth-shaded triangles with a vertex colour and a "glow"
 * value (night floodlight weight) per vertex, then emits one indexed BufferGeometry. All tower geometry is
 * written in tower-local coordinates: origin on the tower axis at the base, y up, faces normal to ±x / ±z.
 */
import * as THREE from 'three';

export type V3 = [number, number, number];

/** Face k of the square tower: u runs left→right seen from outside, y up, d = distance out from the axis. */
export function F(k: number, u: number, y: number, d: number): V3 {
  switch (k & 3) {
    case 0: return [u, y, d];
    case 1: return [d, y, -u];
    case 2: return [-u, y, -d];
    default: return [-d, y, u];
  }
}

const _v = new THREE.Vector3();
const _n = new THREE.Vector3();
const _m3 = new THREE.Matrix3();

export class MeshBuilder {
  private pos: number[] = [];
  private nor: number[] = [];
  private col: number[] = [];
  private glo: number[] = [];
  private idx: number[] = [];
  private rgb: [number, number, number] = [1, 1, 1];
  /** Glow for new vertices; a function of (local y, normal y) when set. */
  glow: number | ((y: number, ny: number) => number) = 0;
  private xf: THREE.Matrix4 | null = null;

  /** Sets the vertex colour (0xRRGGBB, optionally scaled). */
  color(hex: number, mul = 1): this {
    const c = new THREE.Color(hex);
    this.rgb = [c.r * mul, c.g * mul, c.b * mul];
    return this;
  }

  get triangles(): number {
    return this.idx.length / 3;
  }

  /** Runs fn with every new vertex transformed by m (positions and normals). */
  transformed(m: THREE.Matrix4, fn: () => void): void {
    const prev = this.xf;
    this.xf = prev ? prev.clone().multiply(m) : m;
    fn();
    this.xf = prev;
  }

  vert(p: V3, n: V3): number {
    _v.set(p[0], p[1], p[2]);
    _n.set(n[0], n[1], n[2]);
    if (this.xf) {
      _v.applyMatrix4(this.xf);
      _n.applyMatrix3(_m3.getNormalMatrix(this.xf)).normalize();
    }
    this.pos.push(_v.x, _v.y, _v.z);
    this.nor.push(_n.x, _n.y, _n.z);
    this.col.push(this.rgb[0], this.rgb[1], this.rgb[2]);
    const g = typeof this.glow === 'function' ? this.glow(_v.y, _n.y) : this.glow;
    this.glo.push(g);
    return this.pos.length / 3 - 1;
  }

  /** Flat triangle, counter-clockwise seen from the front. */
  tri(a: V3, b: V3, c: V3): void {
    const n = normal(a, b, c);
    if (!n) return;
    const i = this.vert(a, n), j = this.vert(b, n), k = this.vert(c, n);
    this.idx.push(i, j, k);
  }

  /** Flat quad a b c d, counter-clockwise seen from the front. */
  quad(a: V3, b: V3, c: V3, d: V3): void {
    const n = normal(a, b, c) ?? normal(a, c, d);
    if (!n) return;
    const i = this.vert(a, n), j = this.vert(b, n), k = this.vert(c, n), l = this.vert(d, n);
    if (normal(a, b, c)) this.idx.push(i, j, k);
    if (normal(a, c, d)) this.idx.push(i, k, l);
  }

  /** Raw indexed triangle (for smooth surfaces built with vert()). */
  index(i: number, j: number, k: number): void {
    this.idx.push(i, j, k);
  }

  /** Axis-aligned box in local coordinates; `skip` lists faces to leave out ('px','nx','py','ny','pz','nz'). */
  box(cx: number, cy: number, cz: number, hx: number, hy: number, hz: number, skip = ''): void {
    const x0 = cx - hx, x1 = cx + hx, y0 = cy - hy, y1 = cy + hy, z0 = cz - hz, z1 = cz + hz;
    if (!skip.includes('pz')) this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]);
    if (!skip.includes('nz')) this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]);
    if (!skip.includes('px')) this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]);
    if (!skip.includes('nx')) this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]);
    if (!skip.includes('py')) this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]);
    if (!skip.includes('ny')) this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]);
  }

  /** A box on face k in face coordinates (u, y, d = distance out from the axis), back face left out. */
  faceBox(k: number, u0: number, u1: number, y0: number, y1: number, d0: number, d1: number): void {
    const p = (u: number, y: number, d: number) => F(k, u, y, d);
    this.quad(p(u0, y0, d1), p(u1, y0, d1), p(u1, y1, d1), p(u0, y1, d1)); // front
    this.quad(p(u0, y1, d1), p(u1, y1, d1), p(u1, y1, d0), p(u0, y1, d0)); // top
    this.quad(p(u0, y0, d0), p(u1, y0, d0), p(u1, y0, d1), p(u0, y0, d1)); // bottom
    this.quad(p(u1, y0, d1), p(u1, y0, d0), p(u1, y1, d0), p(u1, y1, d1)); // right
    this.quad(p(u0, y0, d0), p(u0, y0, d1), p(u0, y1, d1), p(u0, y1, d0)); // left
  }

  /** Vertical rectangle on face k at distance d, facing out (or in). */
  faceRect(k: number, u0: number, u1: number, y0: number, y1: number, d: number, inward = false): void {
    const a = F(k, u0, y0, d), b = F(k, u1, y0, d), c = F(k, u1, y1, d), e = F(k, u0, y1, d);
    if (inward) this.quad(b, a, e, c);
    else this.quad(a, b, c, e);
  }

  /**
   * Square "lathe": sweeps a profile of (half-width, y) points around the four faces, giving mitred rings
   * of mouldings. Horizontal steps become ledges (up) or soffits (down) automatically.
   */
  squareLathe(profile: [number, number][], faces = [0, 1, 2, 3]): void {
    for (let i = 0; i + 1 < profile.length; i++) {
      const [h0, y0] = profile[i], [h1, y1] = profile[i + 1];
      for (const k of faces) this.quad(F(k, -h0, y0, h0), F(k, h0, y0, h0), F(k, h1, y1, h1), F(k, -h1, y1, h1));
    }
  }

  /** Round lathe about the local y axis at (cx, cz): smooth normals from the profile (r, y) bottom→top. */
  lathe(profile: [number, number][], segs: number, cx = 0, cz = 0, phase = 0): void {
    const rows: number[][] = [];
    for (let i = 0; i < profile.length; i++) {
      const [r, y] = profile[i];
      const [rp, yp] = profile[Math.max(0, i - 1)], [rn, yn] = profile[Math.min(profile.length - 1, i + 1)];
      // outward normal of the profile curve: rotate the tangent (dr, dy) by -90°
      let nr = yn - yp, ny = -(rn - rp);
      const l = Math.hypot(nr, ny) || 1;
      nr /= l;
      ny /= l;
      const row: number[] = [];
      for (let s = 0; s <= segs; s++) {
        const a = phase + (s / segs) * Math.PI * 2;
        const ca = Math.cos(a), sa = Math.sin(a);
        row.push(this.vert([cx + r * sa, y, cz + r * ca], [nr * sa, ny, nr * ca]));
      }
      rows.push(row);
    }
    for (let i = 0; i + 1 < rows.length; i++) {
      for (let s = 0; s < segs; s++) {
        const a = rows[i][s], b = rows[i][s + 1], c = rows[i + 1][s + 1], d = rows[i + 1][s];
        if (profile[i][0] > 1e-6) this.idx.push(a, b, c);
        if (profile[i + 1][0] > 1e-6) this.idx.push(a, c, d);
      }
    }
  }

  /** Flat disc (n-gon) on face k centred at (u, y), at distance d, facing out. */
  faceDisc(k: number, u: number, y: number, d: number, r: number, segs: number): void {
    for (let s = 0; s < segs; s++) {
      const a0 = (s / segs) * Math.PI * 2, a1 = ((s + 1) / segs) * Math.PI * 2;
      this.tri(F(k, u, y, d), F(k, u + r * Math.cos(a0), y + r * Math.sin(a0), d), F(k, u + r * Math.cos(a1), y + r * Math.sin(a1), d));
    }
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('aGlow', new THREE.Float32BufferAttribute(this.glo, 1));
    const n = this.pos.length / 3;
    g.setIndex(n > 65535 ? new THREE.Uint32BufferAttribute(this.idx, 1) : new THREE.Uint16BufferAttribute(this.idx, 1));
    g.computeBoundingBox();
    g.computeBoundingSphere();
    return g;
  }
}

function normal(a: V3, b: V3, c: V3): V3 | null {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
  const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  const l = Math.hypot(nx, ny, nz);
  if (l < 1e-10) return null;
  return [nx / l, ny / l, nz / l];
}

/** Deterministic hash in [0, 1). */
export function hash(a: number, b = 0, c = 0): number {
  let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul(c | 0, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
