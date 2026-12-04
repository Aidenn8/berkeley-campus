import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CLUSTER_STRIDE, ClusterList, Ranges, clusterTriangles, facesAway, facesTo, sphereInView, sweptInView, viewPlanes } from './clusters';
import { SHADOW_LAYER, batchLandmarks } from './batch';
import type { Engine } from '../engine/types';

/** A building-like shape: many small boxes on a turned footprint, and some balls. */
function block(turn = 0.3, boxes = 14): THREE.BufferGeometry {
  const list: THREE.BufferGeometry[] = [];
  for (let i = 0; i < boxes; i++) for (let j = 0; j < 8; j++) list.push(new THREE.BoxGeometry(3, 2, 1.5, 2, 2, 2).translate(i * 4 - boxes * 2, 3 + j * 3, j % 2 ? 12 : -12));
  list.push(new THREE.SphereGeometry(4, 24, 16).translate(0, 30, 0));
  return mergeGeometries(list.map((g) => { g.deleteAttribute('uv'); return g; }), false)!.rotateY(turn);
}

const camera = (x: number, y: number, z: number, tx: number, ty: number, tz: number) => {
  const c = new THREE.PerspectiveCamera(62, 1.6, 0.25, 40000);
  c.position.set(x, y, z); c.lookAt(tx, ty, tz); c.updateMatrixWorld(true);
  return c;
};

describe('landmark clusters', () => {
  const g = block(), pos = g.getAttribute('position').array as Float32Array, idx = Uint32Array.from(g.index!.array), n = idx.length / 3;
  const out = new Uint32Array(idx.length), list = new ClusterList(), end = clusterTriangles(pos, idx, n, out, 0, list);

  it('keep every triangle once', () => {
    const key = (a: Uint32Array, t: number) => `${a[t * 3]},${a[t * 3 + 1]},${a[t * 3 + 2]}`;
    const area = (t: number) => { const p = [0, 1, 2].map((k) => new THREE.Vector3().fromArray(pos, idx[t * 3 + k] * 3)); return p[1].sub(p[0]).cross(p[2].sub(p[0])).length(); };
    const had = Array.from({ length: n }, (_, t) => t).filter((t) => area(t) > 1e-9).map((t) => key(idx, t)).sort();
    expect(Array.from({ length: end / 3 }, (_, t) => key(out, t)).sort()).toEqual(had);
    expect(list.count).toBeGreaterThan(4);
  });

  it('only leave out triangles that cannot be seen, or cannot throw a shadow', () => {
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), nn = new THREE.Vector3(), planes = new Float64Array(24), f = new THREE.Frustum();
    let culled = 0;
    for (let k = 0; k < 40; k++) {
      const cam = camera(Math.sin(k) * (20 + k), 2 + (k % 5) * 8, Math.cos(k * 1.7) * (20 + k * 2), Math.sin(k * 3) * 30, 8, Math.cos(k * 5) * 30);
      viewPlanes(planes, cam.projectionMatrix, cam.matrixWorldInverse);
      f.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
      f.planes.forEach((p) => expect([0, 4, 8, 12, 16, 20].some((o) => Math.abs(planes[o] - p.normal.x) + Math.abs(planes[o + 1] - p.normal.y) + Math.abs(planes[o + 2] - p.normal.z) < 1e-4)).toBe(true));
      const sun = new THREE.Vector3(Math.sin(k), 0.4 + (k % 3) * 0.5, Math.cos(k)).normalize();
      for (let i = 0; i < list.count; i++) {
        const o = i * CLUSTER_STRIDE, d = list.data, away = facesAway(d, o, cam.position.x, cam.position.y, cam.position.z), off = !sphereInView(planes, d[o], d[o + 1], d[o + 2], d[o + 3]), lit = facesTo(d, o, sun.x, sun.y, sun.z);
        if (!away && !off && !lit) continue;
        culled++;
        for (let t = list.range[i * 2] / 3; t < (list.range[i * 2] + list.range[i * 2 + 1]) / 3; t++) {
          a.fromArray(pos, out[t * 3] * 3); b.fromArray(pos, out[t * 3 + 1] * 3); c.fromArray(pos, out[t * 3 + 2] * 3);
          nn.copy(b).sub(a).cross(c.clone().sub(a)).normalize();
          if (away) expect(nn.dot(cam.position.clone().sub(a))).toBeLessThanOrEqual(0);
          if (lit) expect(nn.dot(sun)).toBeGreaterThanOrEqual(0);
          if (off) expect(f.planes.some((p) => [a, b, c].every((q) => p.distanceToPoint(q) < 1e-3))).toBe(true);
        }
      }
    }
    expect(culled).toBeGreaterThan(30);
  });

  it('keep a caster behind the camera while its shadow reaches into view', () => {
    const cam = camera(0, 2, 0, 0, 2, -50), p = viewPlanes(new Float64Array(24), cam.projectionMatrix, cam.matrixWorldInverse);
    expect(sphereInView(p, 0, 20, 30, 5)).toBe(false);
    expect(sweptInView(p, 0, 20, 30, 5, 0, -20, -60)).toBe(true); // sun behind the camera: the shadow falls ahead
    expect(sweptInView(p, 0, 20, 30, 5, 0, -20, 60)).toBe(false); // sun in front: it falls behind
  });

  it('join neighbouring ranges and small gaps', () => {
    const r = new Ranges(30);
    r.reset(); r.add(0, 30); r.add(30, 60); r.skip(90, 30); r.add(120, 30); r.skip(150, 300); r.add(450, 3); r.add(600, 3);
    expect([...r.starts.slice(0, r.n)].map((s) => s / 4)).toEqual([0, 450, 600]);
    expect([...r.counts.slice(0, r.n)]).toEqual([150, 3, 3]);
  });
});

describe('landmark batches', () => {
  const setup = (keep = false) => {
    const scene = new THREE.Scene(), group = new THREE.Group(), sun = new THREE.DirectionalLight();
    scene.add(sun, group);
    const std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(o);
    const red = std({ color: 0xff0000, roughness: 0.5 }), steel = std({ color: 0x888888, roughness: 0.3, metalness: 0.6 }), pane = std({ color: 0xffffff, transparent: true }), lamp = std({ emissive: 0xffaa66 });
    const hall = (x: number) => {
      const lod = new THREE.LOD(), core = block();
      lod.position.x = x;
      [[red, 0], [steel, 80], [red, 300]].forEach(([m, d], i) => { const g = new THREE.Group(), mesh = new THREE.Mesh(i ? core : block(0.3, 20), m as THREE.Material); mesh.castShadow = i !== 1; g.add(mesh); lod.addLevel(g, d as number); });
      lod.name = `hall ${x}`;
      return lod;
    };
    const glass = new THREE.Mesh(new THREE.BoxGeometry(), pane), globe = new THREE.Mesh(new THREE.SphereGeometry(1, 8, 6), lamp), glow = vi.fn();
    globe.onBeforeRender = glow;
    const rest = new THREE.Group();
    rest.name = 'rest'; rest.add(glass, globe);
    group.add(hall(0), hall(200), rest);
    const b = batchLandmarks({ scene } as unknown as Engine, group, { keep });
    const look = (c: THREE.Camera) => (scene.onBeforeRender as unknown as (...a: unknown[]) => void)(null, scene, c, null);
    const drawn = (m: THREE.Mesh) => (m.visible ? m.geometry.drawRange.count / 3 : 0);
    return { scene, group, sun, b, look, drawn, glass, globe, glow };
  };

  it('draw plain surfaces of every landmark and level in one mesh, and leave what does not fit', () => {
    const { b, group, glass, sun } = setup();
    expect(b.meshes.map((m) => m.name)).toEqual(['landmarks plain', 'landmarks own', 'landmarks shadow caster']);
    expect(b.stats().left).toBe(1); // the see-through pane
    expect(glass.parent!.name).toBe('rest');
    expect(group.children.map((c) => c.name).slice(0, 3)).toEqual(['hall 0', 'hall 200', 'rest']);
    const caster = b.meshes[2];
    expect(caster.layers.mask).toBe(1 << SHADOW_LAYER);
    expect(sun.shadow.camera.layers.isEnabled(SHADOW_LAYER) && sun.shadow.camera.layers.isEnabled(0)).toBe(true);
  });

  it('follow the levels of detail, the view and hidden landmarks', () => {
    const { b, look, group } = setup(), plain = b.meshes[0];
    const total = () => { look(cam); return b.stats().ranges; };
    let cam = camera(0, 10, 60, 0, 10, 0);
    expect(total()).toBeGreaterThan(0);
    cam = camera(0, 10, 60, 0, 10, 200); // looking away from all of it
    expect(total()).toBe(0);
    expect(plain.visible).toBe(false);
    cam = camera(100, 10, 900, 100, 10, 0);
    expect(total()).toBeGreaterThan(0);
    for (const c of group.children.slice(0, 3)) c.visible = false;
    expect(total()).toBe(0);
  });

  it('carry colour, roughness and metalness in the vertices, and run a module\'s own hooks', () => {
    const { b, glow } = setup(), g = b.meshes[0].geometry, col = g.getAttribute('color'), tail = g.getAttribute('aColTail'), rough = g.getAttribute('aNrmTail');
    const seen = new Set<string>();
    for (let i = 0; i < col.count; i++) seen.add([THREE.DataUtils.fromHalfFloat(col.getX(i)).toFixed(2), rough.getY(i).toFixed(2), THREE.DataUtils.fromHalfFloat(tail.getY(i)).toFixed(2)].join(' '));
    expect(seen.has('1.00 0.50 0.00')).toBe(true);
    expect([...seen].some((s) => s.endsWith('0.30 0.60'))).toBe(true);
    b.meshes[1].onBeforeRender(null as never, null as never, null as never, null as never, null as never, null as never);
    expect(glow).toHaveBeenCalledTimes(1);
  });

  it('can put the original meshes back', () => {
    const { b, group } = setup(true), count = () => { let n = 0; group.traverse((o) => { if ((o as THREE.Mesh).isMesh) n++; }); return n; };
    expect(count()).toBe(4); // pane, two batches, caster
    b.original(true);
    expect(count()).toBe(8); // three levels of two halls, pane, globe
  });
});
