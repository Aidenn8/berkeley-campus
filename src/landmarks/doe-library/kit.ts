/**
 * Small geometry kit for hand-built landmarks (shared by doe-library, south-hall and memorial-glade).
 *
 * Everything is modelled in a building's local frame (u along the long facade, y absolute height in metres,
 * v perpendicular to it), painted with vertex colours, and merged into one mesh per material ("bucket").
 * A Frame maps local (u, v) to world (x, z) with the same convention as three.js rotation.y.
 */
import * as THREE from 'three';
import type { LandmarkCtx } from '../types';
import type { XZ } from '../../data/types';

export type V2 = [number, number];
export type V3 = [number, number, number];

/** world = rotation.y(yaw) * (u, y, v) + (ox, 0, oz) */
export interface Frame {
  ox: number;
  oz: number;
  yaw: number;
}

export function toWorld(f: Frame, u: number, v: number): XZ {
  const c = Math.cos(f.yaw), s = Math.sin(f.yaw);
  return [f.ox + u * c + v * s, f.oz - u * s + v * c];
}

export function toLocal(f: Frame, x: number, z: number): V2 {
  const dx = x - f.ox, dz = z - f.oz, c = Math.cos(f.yaw), s = Math.sin(f.yaw);
  return [dx * c - dz * s, dx * s + dz * c];
}

/**
 * Frame aligned with a footprint: yaw from the longest edge (folded so u points roughly east, or south when
 * `along` is 'z'), origin at the footprint's bounding-rectangle centre. Returns the local bounds too.
 */
export function frameFromFootprint(fp: XZ[], along: 'x' | 'z' = 'x') {
  // Length-weighted mean direction of the edges, folded to a quarter turn (all edges of a rectilinear
  // outline then agree), so one odd edge cannot tip the frame.
  let sx = 0, sz = 0;
  for (let i = 0; i < fp.length; i++) {
    const [ax, az] = fp[i], [bx, bz] = fp[(i + 1) % fp.length];
    const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz);
    if (len < 1e-6) continue;
    const a4 = Math.atan2(dz, dx) * 4;
    sx += Math.cos(a4) * len;
    sz += Math.sin(a4) * len;
  }
  let ang = Math.atan2(sz, sx) / 4; // direction of u in the x-z plane, in (-45°, 45°]
  if (along === 'z') ang += Math.PI / 2;
  const yaw = -ang; // u = (cos ang, sin ang) = (cos yaw, -sin yaw)
  const f0: Frame = { ox: 0, oz: 0, yaw };
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
  for (const [x, z] of fp) {
    const [u, v] = toLocal(f0, x, z);
    u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
  }
  const [ox, oz] = toWorld(f0, (u0 + u1) / 2, (v0 + v1) / 2);
  const frame: Frame = { ox, oz, yaw };
  const hu = (u1 - u0) / 2, hv = (v1 - v0) / 2;
  return { frame, hu, hv, local: fp.map(([x, z]) => toLocal(frame, x, z)) };
}

const _c = new THREE.Color();
function rgb(color: number | THREE.Color): THREE.Color {
  return typeof color === 'number' ? _c.setHex(color) : _c.copy(color);
}

/** Multiplies an sRGB hex colour (keeps it a hex). */
export function shade(hex: number, k: number): number {
  const r = Math.min(255, Math.round(((hex >> 16) & 255) * k));
  const g = Math.min(255, Math.round(((hex >> 8) & 255) * k));
  const b = Math.min(255, Math.round((hex & 255) * k));
  return (r << 16) | (g << 8) | b;
}

export function mix(a: number, b: number, t: number): number {
  const ch = (s: number) => Math.round(((a >> s) & 255) * (1 - t) + ((b >> s) & 255) * t);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}

const tmpV = new THREE.Vector3();
const tmpN = new THREE.Vector3();
const nm = new THREE.Matrix3();

/** Triangle soup with flat or given normals and vertex colours, in a local frame. */
export class Bucket {
  pos: number[] = [];
  nor: number[] = [];
  col: number[] = [];

  get triangles() {
    return this.pos.length / 9;
  }

  private vert(x: number, y: number, z: number, nx: number, ny: number, nz: number, c: THREE.Color) {
    this.pos.push(x, y, z);
    this.nor.push(nx, ny, nz);
    this.col.push(c.r, c.g, c.b);
  }

  /** One triangle, counter-clockwise seen from its front. */
  tri(a: V3, b: V3, c: V3, color: number | THREE.Color) {
    const k = rgb(color);
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz);
    if (l < 1e-12) return;
    nx /= l; ny /= l; nz /= l;
    this.vert(a[0], a[1], a[2], nx, ny, nz, k);
    this.vert(b[0], b[1], b[2], nx, ny, nz, k);
    this.vert(c[0], c[1], c[2], nx, ny, nz, k);
  }

  /** Quad a-b-c-d, counter-clockwise seen from its front. */
  quad(a: V3, b: V3, c: V3, d: V3, color: number | THREE.Color) {
    this.tri(a, b, c, color);
    this.tri(a, c, d, color);
  }

  /**
   * Box centred at (cx, cy, cz) with sizes (sx, sy, sz), optionally turned by `yaw` about its centre.
   * `skip` drops faces: any of 'b' (bottom), 't' (top), 'n' (-z), 's' (+z), 'w' (-x), 'e' (+x).
   */
  box(cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, color: number | THREE.Color, yaw = 0, skip = '') {
    const hx = sx / 2, hy = sy / 2, hz = sz / 2;
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const P = (x: number, y: number, z: number): V3 => [cx + x * c + z * s, cy + y, cz - x * s + z * c];
    const p000 = P(-hx, -hy, -hz), p100 = P(hx, -hy, -hz), p010 = P(-hx, hy, -hz), p110 = P(hx, hy, -hz);
    const p001 = P(-hx, -hy, hz), p101 = P(hx, -hy, hz), p011 = P(-hx, hy, hz), p111 = P(hx, hy, hz);
    const k = typeof color === 'number' ? color : color.clone();
    if (!skip.includes('t')) this.quad(p010, p011, p111, p110, k);
    if (!skip.includes('b')) this.quad(p000, p100, p101, p001, k);
    if (!skip.includes('s')) this.quad(p001, p101, p111, p011, k);
    if (!skip.includes('n')) this.quad(p100, p000, p010, p110, k);
    if (!skip.includes('e')) this.quad(p101, p100, p110, p111, k);
    if (!skip.includes('w')) this.quad(p000, p001, p011, p010, k);
  }

  /** Box from min/max corners (axis-aligned in the local frame). */
  boxMM(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, color: number | THREE.Color, skip = '') {
    this.box((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0), color, 0, skip);
  }

  /** Vertical extrusion of a simple polygon (any winding) from y0 to y1. */
  prism(poly: V2[], y0: number, y1: number, color: number | THREE.Color, opts: { top?: boolean; bottom?: boolean; sides?: boolean; topColor?: number } = {}) {
    const { top = true, bottom = false, sides = true } = opts;
    const ccw = signedArea(poly) > 0; // positive: counter-clockwise with x right, z down... see below
    const n = poly.length;
    if (sides) {
      for (let i = 0; i < n; i++) {
        const [ax, az] = poly[i], [bx, bz] = poly[(i + 1) % n];
        // outward face: choose order so the normal points away from the interior
        if (ccw) this.quad([bx, y0, bz], [ax, y0, az], [ax, y1, az], [bx, y1, bz], color);
        else this.quad([ax, y0, az], [bx, y0, bz], [bx, y1, bz], [ax, y1, az], color);
      }
    }
    if (top || bottom) {
      const tris = THREE.ShapeUtils.triangulateShape(poly.map(([x, z]) => new THREE.Vector2(x, z)), []);
      for (const [i, j, k] of tris) {
        const a = poly[i], b = poly[j], c = poly[k];
        if (top) this.upTri([a[0], y1, a[1]], [b[0], y1, b[1]], [c[0], y1, c[1]], opts.topColor ?? color);
        if (bottom) this.upTri([a[0], y0, a[1]], [c[0], y0, c[1]], [b[0], y0, b[1]], color, true);
      }
    }
  }

  /** Quad forced to face up (roofs, decks). */
  upQuad(a: V3, b: V3, c: V3, d: V3, color: number | THREE.Color) {
    this.upTri(a, b, c, color);
    this.upTri(a, c, d, color);
  }

  /** Triangle forced to face up (or down). */
  upTri(a: V3, b: V3, c: V3, color: number | THREE.Color, down = false) {
    const ny = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
    if ((ny > 0) !== down) this.tri(a, b, c, color);
    else this.tri(a, c, b, color);
  }

  /** Adds any three.js geometry transformed by `m`, keeping its normals (smooth shading where it has them). */
  geom(g: THREE.BufferGeometry, m: THREE.Matrix4, color: number | THREE.Color, flat = false) {
    const k = rgb(color).clone();
    const src = g.index ? g.toNonIndexed() : g;
    if (flat || !src.getAttribute('normal')) src.computeVertexNormals();
    const P = src.getAttribute('position'), N = src.getAttribute('normal');
    nm.getNormalMatrix(m);
    if (flat) {
      for (let i = 0; i < P.count; i += 3) {
        const a = tmpV.fromBufferAttribute(P, i).applyMatrix4(m).toArray() as V3;
        const b = tmpV.fromBufferAttribute(P, i + 1).applyMatrix4(m).toArray() as V3;
        const c = tmpV.fromBufferAttribute(P, i + 2).applyMatrix4(m).toArray() as V3;
        this.tri(a, b, c, k);
      }
    } else {
      for (let i = 0; i < P.count; i++) {
        tmpV.fromBufferAttribute(P, i).applyMatrix4(m);
        tmpN.fromBufferAttribute(N, i).applyMatrix3(nm).normalize();
        this.vert(tmpV.x, tmpV.y, tmpV.z, tmpN.x, tmpN.y, tmpN.z, k);
      }
    }
    if (src !== g) src.dispose();
    g.dispose();
  }

  toGeometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.computeBoundingBox();
    g.computeBoundingSphere();
    return g;
  }
}

/** Shoelace area in the (x, z) plane. */
export function signedArea(poly: V2[]): number {
  let a = 0;
  for (let i = 0; i < poly.length; i++) {
    const [ax, az] = poly[i], [bx, bz] = poly[(i + 1) % poly.length];
    a += ax * bz - bx * az;
  }
  return a / 2;
}

export const M = {
  /** Translation + optional rotation about y + scale. */
  at(x: number, y: number, z: number, yaw = 0, sx = 1, sy = 1, sz = 1) {
    return new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw),
      new THREE.Vector3(sx, sy, sz),
    );
  },
};

/** Lathe from a (radius, height) profile, `seg` sides. */
export function lathe(profile: V2[], seg: number): THREE.BufferGeometry {
  return new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), seg);
}

/** A vertex-coloured copy of a shared material (white base so vertex colours carry the palette). */
export function painted(base: THREE.Material, extra: Partial<THREE.MeshStandardMaterialParameters> = {}): THREE.MeshStandardMaterial {
  const b = base as THREE.MeshStandardMaterial;
  const m = b.clone();
  // keep the shared material's shader detail (weathering, tile courses) and its live uniforms
  m.onBeforeCompile = b.onBeforeCompile;
  m.customProgramCacheKey = b.customProgramCacheKey;
  m.vertexColors = true;
  m.color.setHex(0xffffff);
  Object.assign(m, extra);
  return m;
}

/** Builds one mesh per non-empty bucket, all under a group placed by the frame. */
export function assemble(frame: Frame, parts: [Bucket, THREE.Material, string][]): THREE.Group {
  const group = new THREE.Group();
  group.position.set(frame.ox, 0, frame.oz);
  group.rotation.y = frame.yaw;
  for (const [b, mat, name] of parts) {
    if (b.triangles === 0) continue;
    const mesh = new THREE.Mesh(b.toGeometry(), mat);
    mesh.name = name;
    group.add(mesh);
  }
  group.updateMatrixWorld(true);
  return group;
}

/** Collider helpers that take local-frame shapes. */
export function colliders(ctx: LandmarkCtx, f: Frame) {
  return {
    prism(poly: V2[], yMin: number, yMax: number, walkableTop = false) {
      ctx.addCollider({ kind: 'prism', polygon: poly.map(([u, v]) => toWorld(f, u, v)), yMin, yMax, walkableTop });
    },
    /** Box from local min/max corners. */
    box(u0: number, y0: number, v0: number, u1: number, y1: number, v1: number, walkableTop = false) {
      const [x, z] = toWorld(f, (u0 + u1) / 2, (v0 + v1) / 2);
      ctx.addCollider({
        kind: 'box', center: [x, (y0 + y1) / 2, z],
        half: [Math.abs(u1 - u0) / 2, Math.abs(y1 - y0) / 2, Math.abs(v1 - v0) / 2], yaw: f.yaw, walkableTop,
      });
    },
    cylinder(u: number, v: number, r: number, yMin: number, yMax: number, walkableTop = false) {
      ctx.addCollider({ kind: 'cylinder', center: toWorld(f, u, v), radius: r, yMin, yMax, walkableTop });
    },
    /** Walkable surface from a local-frame bucket (invisible). */
    walkable(b: Bucket) {
      if (b.triangles === 0) return;
      const mesh = new THREE.Mesh(b.toGeometry(), new THREE.MeshBasicMaterial({ visible: false, side: THREE.DoubleSide }));
      mesh.position.set(f.ox, 0, f.oz);
      mesh.rotation.y = f.yaw;
      mesh.updateMatrixWorld(true);
      ctx.addWalkable(mesh);
    },
  };
}

/** Ground height in local coordinates. */
export function groundFn(ctx: LandmarkCtx, f: Frame) {
  return (u: number, v: number) => {
    const [x, z] = toWorld(f, u, v);
    return ctx.heightAt(x, z);
  };
}

/** Min / max of the ground over a local rectangle, sampled every `step` metres. */
export function groundRange(g: (u: number, v: number) => number, u0: number, v0: number, u1: number, v1: number, step = 1) {
  let lo = Infinity, hi = -Infinity;
  for (let u = u0; u <= u1 + 1e-9; u += step) {
    for (let v = v0; v <= v1 + 1e-9; v += step) {
      const h = g(u, v);
      lo = Math.min(lo, h); hi = Math.max(hi, h);
    }
  }
  return { lo, hi };
}
