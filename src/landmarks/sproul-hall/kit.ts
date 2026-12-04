/**
 * Small geometry kit for hand-built landmarks: collects geometry per material key in a local frame
 * (already transformed to world space), tints it with vertex colours and merges it into one mesh per
 * material so a landmark costs one draw call per material.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);
const UNIT_CYL = new Map<number, THREE.CylinderGeometry>();
const tmpM = new THREE.Matrix4();
const tmpQ = new THREE.Quaternion();
const tmpE = new THREE.Euler();
const tmpS = new THREE.Vector3();
const tmpP = new THREE.Vector3();
const tmpC = new THREE.Color();

export type XY = [number, number];

/** A transform from position, euler rotation (radians) and scale. */
export function trs(x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1): THREE.Matrix4 {
  tmpE.set(rx, ry, rz);
  tmpQ.setFromEuler(tmpE);
  return new THREE.Matrix4().compose(tmpP.set(x, y, z), tmpQ, tmpS.set(sx, sy, sz));
}

export class Kit {
  protected parts = new Map<string, THREE.BufferGeometry[]>();
  private frameM: THREE.Matrix4;
  tris = 0;

  /** frame: local landmark frame -> world. */
  constructor(frame: THREE.Matrix4) {
    this.frameM = frame.clone();
  }

  /** Adds a geometry (in local coordinates, optionally transformed by m) under a material key. */
  add(key: string, geo: THREE.BufferGeometry, m?: THREE.Matrix4, tint: number | THREE.Color = 0xffffff): void {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal' && name !== 'color') g.deleteAttribute(name);
    g.morphAttributes = {};
    g.clearGroups();
    if (!g.attributes.normal) g.computeVertexNormals();
    tmpM.copy(this.frameM);
    if (m) tmpM.multiply(m);
    g.applyMatrix4(tmpM);
    if (tmpM.determinant() < 0) flipWinding(g);
    const n = g.attributes.position.count;
    const c = new Float32Array(n * 3);
    if (tint instanceof THREE.Color) tmpC.copy(tint); else tmpC.set(tint);
    const own = g.attributes.color as THREE.BufferAttribute | undefined;
    for (let i = 0; i < n; i++) {
      const r = own ? own.getX(i) : 1, gg = own ? own.getY(i) : 1, b = own ? own.getZ(i) : 1;
      c[i * 3] = tmpC.r * r; c[i * 3 + 1] = tmpC.g * gg; c[i * 3 + 2] = tmpC.b * b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    let list = this.parts.get(key);
    if (!list) { list = []; this.parts.set(key, list); }
    list.push(g);
    this.tris += n / 3;
  }

  /** Axis-aligned (in the local frame, optionally turned by yaw) box from centre and full size. */
  box(key: string, cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, tint: number | THREE.Color = 0xffffff, yaw = 0): void {
    if (sx <= 0 || sy <= 0 || sz <= 0) return;
    this.add(key, UNIT_BOX, trs(cx, cy, cz, 0, yaw, 0, sx, sy, sz), tint);
  }

  /** Box from min/max corners. */
  boxMM(key: string, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, tint: number | THREE.Color = 0xffffff): void {
    this.box(key, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0), tint);
  }

  /** Vertical cylinder (radial segments seg) from y0 to y1. */
  cyl(key: string, x: number, z: number, y0: number, y1: number, r0: number, r1 = r0, seg = 12, tint: number | THREE.Color = 0xffffff): void {
    let g = UNIT_CYL.get(seg);
    if (!g) { g = new THREE.CylinderGeometry(1, 1, 1, seg, 1, false); UNIT_CYL.set(seg, g); }
    if (r0 === r1) {
      this.add(key, g, trs(x, (y0 + y1) / 2, z, 0, 0, 0, r0, y1 - y0, r0), tint);
    } else {
      const cg = new THREE.CylinderGeometry(r1, r0, y1 - y0, seg, 1, false);
      this.add(key, cg, trs(x, (y0 + y1) / 2, z), tint);
    }
  }

  /** Thin flat strip lying on a surface: a box between two points (local), with width w and thickness t. */
  bar(key: string, a: THREE.Vector3, b: THREE.Vector3, w: number, t: number, tint: number | THREE.Color = 0xffffff, up = new THREE.Vector3(0, 1, 0)): void {
    const d = new THREE.Vector3().subVectors(b, a);
    const len = d.length();
    if (len < 1e-6) return;
    const xAxis = d.clone().divideScalar(len);
    const zAxis = new THREE.Vector3().crossVectors(xAxis, up).normalize();
    if (zAxis.lengthSq() < 1e-8) zAxis.set(0, 0, 1);
    const yAxis = new THREE.Vector3().crossVectors(zAxis, xAxis).normalize();
    const m = new THREE.Matrix4().makeBasis(xAxis, yAxis, zAxis);
    m.scale(new THREE.Vector3(len, t, w));
    m.setPosition(new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5));
    this.add(key, UNIT_BOX, m, tint);
  }

  /** Merged meshes, one per key that has a material. */
  meshes(mats: Record<string, THREE.Material>): THREE.Mesh[] {
    const out: THREE.Mesh[] = [];
    for (const [key, list] of this.parts) {
      const mat = mats[key];
      if (!mat || !list.length) continue;
      const g = mergeGeometries(list, false);
      if (!g) throw new Error(`merge failed for ${key}`);
      g.computeBoundingBox();
      g.computeBoundingSphere();
      const mesh = new THREE.Mesh(g, mat);
      mesh.name = key;
      out.push(mesh);
    }
    return out;
  }

  keys(): string[] {
    return [...this.parts.keys()];
  }
}

function flipWinding(g: THREE.BufferGeometry): void {
  for (const name of Object.keys(g.attributes)) {
    const a = g.attributes[name] as THREE.BufferAttribute;
    const s = a.itemSize;
    const arr = a.array as Float32Array;
    for (let t = 0; t + 2 < a.count; t += 3) {
      for (let k = 0; k < s; k++) {
        const i1 = (t + 1) * s + k, i2 = (t + 2) * s + k;
        const tmp = arr[i1]; arr[i1] = arr[i2]; arr[i2] = tmp;
      }
    }
    a.needsUpdate = true;
  }
}

/** Triangle soup from a list of triangles (each 3 points), flat normals. */
export function soup(tris: THREE.Vector3[][]): THREE.BufferGeometry {
  const pos = new Float32Array(tris.length * 9);
  tris.forEach((t, i) => t.forEach((p, k) => { pos[i * 9 + k * 3] = p.x; pos[i * 9 + k * 3 + 1] = p.y; pos[i * 9 + k * 3 + 2] = p.z; }));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

/** A quad a-b-c-d (counter-clockwise seen from the front) as two triangles. */
export function quad(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3): THREE.BufferGeometry {
  return soup([[a, b, c], [a, c, d]]);
}

/**
 * Hipped roof over the local rectangle [x0,x1] x [z0,z1]: eaves at yE, ridge at yR along the longer side.
 * Returns the roof surface (four planes, outward normals).
 */
export function hipRoof(x0: number, x1: number, z0: number, z1: number, yE: number, yR: number): THREE.BufferGeometry {
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const w = x1 - x0, d = z1 - z0;
  if (w >= d) {
    const h = d / 2, zm = (z0 + z1) / 2;
    const ra = V(x0 + h, yR, zm), rb = V(x1 - h, yR, zm);
    return soup([
      // south (+z) slope
      [V(x0, yE, z1), V(x1, yE, z1), rb], [V(x0, yE, z1), rb, ra],
      // north (-z) slope
      [V(x1, yE, z0), V(x0, yE, z0), ra], [V(x1, yE, z0), ra, rb],
      // west hip
      [V(x0, yE, z0), V(x0, yE, z1), ra],
      // east hip
      [V(x1, yE, z1), V(x1, yE, z0), rb],
    ]);
  }
  const h = w / 2, xm = (x0 + x1) / 2;
  const ra = V(xm, yR, z0 + h), rb = V(xm, yR, z1 - h);
  return soup([
    [V(x1, yE, z1), V(x1, yE, z0), ra], [V(x1, yE, z1), ra, rb],
    [V(x0, yE, z0), V(x0, yE, z1), rb], [V(x0, yE, z0), rb, ra],
    [V(x1, yE, z0), V(x0, yE, z0), ra],
    [V(x0, yE, z1), V(x1, yE, z1), rb],
  ]);
}

/** Extruded 2D shape (x, y in the shape plane), depth along +z starting at z = 0. */
export function extrude(points: XY[], depth: number, holes: XY[][] = [], curveSegments = 12): THREE.BufferGeometry {
  const shape = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
  for (const h of holes) shape.holes.push(new THREE.Path(h.map(([x, y]) => new THREE.Vector2(x, y))));
  return new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments });
}

/** Points along an arc (centre cx, cy; radius r) from angle a0 to a1 (radians), n segments. */
export function arc(cx: number, cy: number, r: number, a0: number, a1: number, n: number): XY[] {
  const out: XY[] = [];
  for (let i = 0; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n;
    out.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  return out;
}

/** Deterministic pseudo-random in [0, 1) from an integer seed. */
export function hash01(n: number): number {
  let x = (n | 0) * 374761393 + 668265263;
  x = (x ^ (x >>> 13)) * 1274126177;
  x = x ^ (x >>> 16);
  return (x >>> 0) / 4294967296;
}
