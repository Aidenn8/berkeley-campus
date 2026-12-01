/**
 * Street furniture: lamps (black posts with lantern globes that glow at night, plus soft halos that work
 * even without bloom), benches, bike racks and fountains (granite basins with water and a gentle jet).
 * Posts, benches and racks are instanced and re-picked by distance and view as the camera moves or turns:
 * lamps near the camera use the full model and cast shadows, further ones a light model; out of view only the
 * near shadow casters stay. Instances keep their slots, so a re-pick uploads only what changed.
 */
import * as THREE from 'three';
import { indexGeometry } from './indexGeometry';
import type { Points, World } from '../data/types';
import { hash1 } from './glsl';
import { waterMaterial } from './water';
import type { SharedUniforms } from './uniforms';
import type { WorldTier } from './settings';
import { frustumHalfAngle, makeCone, setCone, sphereInCone, type ViewCone } from './cull';
import { SlotList, uploadSlots } from './instances';

export interface PropsView {
  group: THREE.Group;
  lampHeads: THREE.Vector3[];
  update(camera: THREE.Camera, tier: WorldTier, night: number, force?: boolean): void;
  dispose(): void;
}

/** Lamp post height to the centre of the globe (m). */
export const LAMP_HEIGHT = 4.1;

const col = (hex: number) => new THREE.Color().setHex(hex);

/** Merges geometries (non-indexed) and paints each with a vertex colour. */
function painted(parts: [THREE.BufferGeometry, THREE.Color][]): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], cs: number[] = [];
  for (const [g0, c] of parts) {
    const g = g0.index ? g0.toNonIndexed() : g0;
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    const P = g.getAttribute('position'), N = g.getAttribute('normal');
    for (let i = 0; i < P.count; i++) {
      pos.push(P.getX(i), P.getY(i), P.getZ(i));
      nor.push(N.getX(i), N.getY(i), N.getZ(i));
      cs.push(c.r, c.g, c.b);
    }
    if (g !== g0) g.dispose();
    g0.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(cs, 3));
  out.computeBoundingSphere();
  // Indexed: shared corners run the vertex shader once per instance (same triangles).
  return indexGeometry(out);
}

function at<T extends THREE.BufferGeometry>(g: T, x: number, y: number, z: number): T { g.translate(x, y, z); return g; }

function lampPostGeometry(): THREE.BufferGeometry {
  const iron = col(0x1e2124), trim = col(0x2b2f33);
  return painted([
    [at(new THREE.CylinderGeometry(0.16, 0.2, 0.55, 8), 0, 0.275, 0), iron],
    [at(new THREE.CylinderGeometry(0.11, 0.15, 0.12, 8), 0, 0.6, 0), trim],
    [at(new THREE.CylinderGeometry(0.055, 0.075, 3.0, 8, 1, true), 0, 2.1, 0), iron],
    [at(new THREE.CylinderGeometry(0.09, 0.07, 0.16, 8), 0, 3.66, 0), trim],
    // Lantern cap above the globe.
    [at(new THREE.ConeGeometry(0.26, 0.22, 8), 0, LAMP_HEIGHT + 0.42, 0), iron],
    [at(new THREE.CylinderGeometry(0.03, 0.03, 0.12, 6), 0, LAMP_HEIGHT + 0.58, 0), iron],
  ]);
}

/** Distant lamp post: one tapered shaft, base and cap (~40 triangles instead of ~150). */
function farPostGeometry(): THREE.BufferGeometry {
  const iron = col(0x1e2124);
  return painted([
    [at(new THREE.CylinderGeometry(0.17, 0.2, 0.6, 6, 1, true), 0, 0.3, 0), iron],
    [at(new THREE.CylinderGeometry(0.07, 0.11, 3.1, 5, 1, true), 0, 2.1, 0), iron],
    [at(new THREE.ConeGeometry(0.26, 0.26, 6), 0, LAMP_HEIGHT + 0.42, 0), iron],
  ]);
}

function globeGeometry(far = false): THREE.BufferGeometry {
  const g = far ? new THREE.SphereGeometry(0.24, 7, 5) : new THREE.SphereGeometry(0.24, 12, 8);
  g.scale(1, 1.25, 1);
  g.translate(0, LAMP_HEIGHT, 0);
  return g;
}

function benchGeometry(): THREE.BufferGeometry {
  const wood = col(0x7a5636), metal = col(0x2a2d30);
  const parts: [THREE.BufferGeometry, THREE.Color][] = [];
  for (let i = 0; i < 4; i++) parts.push([at(new THREE.BoxGeometry(1.8, 0.04, 0.09), 0, 0.45, -0.18 + i * 0.12), wood]);
  for (let i = 0; i < 3; i++) {
    const b = new THREE.BoxGeometry(1.8, 0.09, 0.035);
    b.rotateX(-0.22);
    parts.push([at(b, 0, 0.62 + i * 0.13, 0.26 + i * 0.028), wood]);
  }
  for (const x of [-0.75, 0.75]) {
    parts.push([at(new THREE.BoxGeometry(0.06, 0.45, 0.5), x, 0.225, 0), metal]);
    const back = new THREE.BoxGeometry(0.05, 0.5, 0.05);
    back.rotateX(-0.22);
    parts.push([at(back, x, 0.7, 0.28), metal]);
  }
  return painted(parts);
}

function rackGeometry(): THREE.BufferGeometry {
  const steel = col(0x8d9296);
  const parts: [THREE.BufferGeometry, THREE.Color][] = [];
  for (let i = 0; i < 3; i++) {
    const x = (i - 1) * 0.85;
    const hoop = new THREE.TorusGeometry(0.38, 0.03, 5, 10, Math.PI);
    parts.push([at(hoop, x, 0.48, 0), steel]);
    for (const dx of [-0.38, 0.38]) parts.push([at(new THREE.CylinderGeometry(0.03, 0.03, 0.48, 5, 1, true), x + dx, 0.24, 0), steel]);
  }
  return painted(parts);
}

function haloTexture(): THREE.Texture {
  const size = 64;
  const data = new Uint8Array(size * size * 4);
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const d = Math.hypot(i + 0.5 - size / 2, j + 0.5 - size / 2) / (size / 2);
      const v = Math.max(0, 1 - d);
      const a = Math.pow(v, 2.2) * 0.9 + Math.pow(v, 8) * 0.6;
      const k = (j * size + i) * 4;
      data[k] = 255; data[k + 1] = 255; data[k + 2] = 255; data[k + 3] = Math.min(255, Math.round(a * 255));
    }
  }
  const t = new THREE.DataTexture(data, size, size);
  t.needsUpdate = true;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  return t;
}

/** Night glow of a lamp globe (HDR emissive intensity): above the night bloom threshold, small on screen. */
export const LAMP_GLOW = 2.3;

const haloSize = new THREE.Vector2();

/**
 * Lamp halo sprites: additive, world-sized (1.5 m) with a screen cap, fogged with the engine's curve, and faded
 * out within a few metres of the camera.
 */
function haloMaterial(map: THREE.Texture, shared: SharedUniforms): THREE.ShaderMaterial {
  const mat = new THREE.ShaderMaterial({
    name: 'lamp halos',
    uniforms: {
      uMap: { value: map },
      uColor: { value: new THREE.Color(1.0, 0.68, 0.36) },
      uOpacity: { value: 0 },
      uSize: { value: 1.5 },
      uScale: { value: 600 },
      uMaxPx: { value: 48 },
      uFogNear: shared.env.uFogNear,
      uFogFar: shared.env.uFogFar,
    },
    vertexShader: /* glsl */ `
uniform float uSize, uScale, uMaxPx, uFogNear, uFogFar;
varying float vFade;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  float d = max(-mv.z, 0.1);
  gl_PointSize = min(uSize * uScale / d, uMaxPx);
  float fog = 1.0 - exp(-3.0 * pow(max(d - uFogNear, 0.0) / max(uFogFar - uFogNear, 1.0), 1.3)); // engine FOG_POWER
  vFade = smoothstep(2.5, 9.0, d) * (1.0 - fog);
  gl_Position = projectionMatrix * mv;
}`,
    fragmentShader: /* glsl */ `
uniform sampler2D uMap;
uniform vec3 uColor;
uniform float uOpacity;
varying float vFade;
void main() {
  float a = texture2D(uMap, gl_PointCoord).a * uOpacity * vFade;
  if (a < 0.002) discard;
  gl_FragColor = vec4(uColor * a, 1.0);
}`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  return mat;
}

/** Lamps nearer than this use the full model and cast shadows, whichever way the camera looks (m). */
const NEAR_LAMPS = 130;
/** Benches and racks this close cast shadows into view even when behind the camera (m). */
const SHADOW_REACH = 60;
const CONE_PAD = (12 * Math.PI) / 180;
const TURN_RECULL = Math.cos((6 * Math.PI) / 180);

/** Instanced items picked by distance and view: per-item matrices, positions and a stable slot list. */
interface Pool {
  mesh: THREE.InstancedMesh;
  xs: Float32Array; ys: Float32Array; zs: Float32Array;
  mats: Float32Array;
  slots: SlotList;
  want: Uint32Array;
  cand: Uint32Array;
}

function itemMatrices(items: { x: number; y: number; z: number; yaw: number; s?: number }[], rotate = true): Float32Array {
  const mats = new Float32Array(items.length * 16);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3();
  items.forEach((it, i) => {
    q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, rotate ? it.yaw : 0);
    m4.compose(p.set(it.x, it.y, it.z), q, s.setScalar(it.s ?? 1));
    m4.toArray(mats, i * 16);
  });
  return mats;
}

function makePool(geo: THREE.BufferGeometry, mat: THREE.Material, items: { x: number; y: number; z: number; yaw: number; s?: number }[], name: string, mats = itemMatrices(items)): Pool {
  const n = items.length;
  const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, n));
  mesh.name = name;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.count = 0;
  const xs = new Float32Array(n), ys = new Float32Array(n), zs = new Float32Array(n);
  items.forEach((it, i) => { xs[i] = it.x; ys[i] = it.y; zs[i] = it.z; });
  return { mesh, xs, ys, zs, mats, slots: new SlotList(n), want: new Uint32Array(Math.max(1, n)), cand: new Uint32Array(Math.max(1, n)) };
}

/**
 * Re-picks a pool: items within `far` that are in view (padded cone, item radius r) or, for shadow casters,
 * within `reach` in any direction; with `minD`, only items at least that far (the far level of a split pool).
 */
function fillPool(pool: Pool, cam: THREE.Vector3, cone: ViewCone, stamp: number, far: number, r: number, reach: number, minD = 0): void {
  const f2 = far * far, m2 = minD * minD, r2 = reach * reach;
  let nc = 0;
  for (let i = 0; i < pool.xs.length; i++) {
    const dx = pool.xs[i] - cam.x, dy = pool.ys[i] - cam.y, dz = pool.zs[i] - cam.z;
    const d2 = dx * dx + dy * dy + dz * dz;
    if (d2 > f2 || d2 < m2) continue;
    if (d2 > r2 && !sphereInCone(cone, pool.xs[i], pool.ys[i] + r * 0.5, pool.zs[i], r)) continue;
    pool.want[i] = stamp;
    pool.cand[nc++] = i;
  }
  pool.slots.sync(stamp, pool.want, pool.cand, nc);
  uploadSlots(pool.slots, pool.mats, 16, pool.mesh.instanceMatrix);
  pool.mesh.count = pool.slots.count;
}

/** A second mesh drawing the same picks as `pool` with its own per-item matrices (lamp globes). */
function mirrorPool(pool: Pool, mesh: THREE.InstancedMesh, mats: Float32Array): void {
  uploadSlots(pool.slots, mats, 16, mesh.instanceMatrix);
  mesh.count = pool.slots.count;
}

/** Fountain basin (granite) as a lathe: low rim round a shallow bowl. */
function basinGeometry(r: number): THREE.BufferGeometry {
  const pts = [
    new THREE.Vector2(0.01, 0.05), new THREE.Vector2(r - 0.4, 0.05), new THREE.Vector2(r - 0.35, 0.47),
    new THREE.Vector2(r - 0.3, 0.52), new THREE.Vector2(r + 0.05, 0.52), new THREE.Vector2(r + 0.12, 0.44),
    new THREE.Vector2(r + 0.12, -0.4),
  ];
  return new THREE.LatheGeometry(pts, Math.max(24, Math.round(r * 10)));
}

export function createProps(world: World, shared: SharedUniforms, granite: THREE.Material, points: Points = world.points): PropsView {
  const group = new THREE.Group();
  group.name = 'props';
  const disposables: { dispose(): void }[] = [];
  const track = <T extends { dispose(): void }>(x: T) => { disposables.push(x); return x; };
  const h = (x: number, z: number) => world.heightAt(x, z);

  const vcMat = track(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.2 }));
  vcMat.name = 'props';

  // Lamps: full models (shadow casters) near the camera, light ones further out; globes follow their posts.
  const lamps = points.lamps.map(([x, z], i) => ({ x, y: h(x, z) - 0.05, z, yaw: hash1(i * 31 + 1) * Math.PI * 2 }));
  const postMats = itemMatrices(lamps);
  const globeMats = itemMatrices(lamps, false);
  const posts = makePool(track(lampPostGeometry()), vcMat, lamps, 'lamp posts', postMats);
  posts.mesh.castShadow = true;
  posts.mesh.receiveShadow = true;
  const farPosts = makePool(track(farPostGeometry()), vcMat, lamps, 'lamp posts far', postMats);
  const globeMat = track(new THREE.MeshStandardMaterial({ color: 0xf4efe4, roughness: 0.35, metalness: 0, emissive: new THREE.Color(1.0, 0.74, 0.44), emissiveIntensity: 0 }));
  globeMat.name = 'lamp globes';
  const globeMesh = (geo: THREE.BufferGeometry, name: string) => {
    const m = new THREE.InstancedMesh(geo, globeMat, Math.max(1, lamps.length));
    m.name = name;
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.frustumCulled = false;
    m.count = 0;
    return m;
  };
  const globes = globeMesh(track(globeGeometry()), 'lamp globes');
  const farGlobes = globeMesh(track(globeGeometry(true)), 'lamp globes far');
  group.add(posts.mesh, globes, farPosts.mesh, farGlobes);

  // Halos: one Points draw for every lamp, faded in with night. Sized in metres but capped on screen, and faded
  // out close up (there the globe itself reads), so a lamp next to the camera never becomes a white disc.
  const haloPos = new Float32Array(lamps.length * 3);
  lamps.forEach((l, i) => { haloPos[i * 3] = l.x; haloPos[i * 3 + 1] = l.y + LAMP_HEIGHT; haloPos[i * 3 + 2] = l.z; });
  const haloGeo = track(new THREE.BufferGeometry());
  haloGeo.setAttribute('position', new THREE.BufferAttribute(haloPos, 3));
  haloGeo.computeBoundingSphere();
  const haloMat = track(haloMaterial(track(haloTexture()), shared));
  const halos = new THREE.Points(haloGeo, haloMat);
  halos.name = 'lamp halos';
  halos.renderOrder = 2;
  halos.frustumCulled = false;
  halos.onBeforeRender = (renderer, _scene, camera) => {
    const cam = camera as THREE.PerspectiveCamera;
    // Height of what is being drawn: the post chain's scene target (adaptive resolution), else the canvas.
    const rt = renderer.getRenderTarget();
    const h = rt ? rt.height : renderer.getDrawingBufferSize(haloSize).y;
    haloMat.uniforms.uScale.value = h / (2 * Math.tan(THREE.MathUtils.degToRad(cam.fov ?? 60) / 2));
    haloMat.uniforms.uMaxPx.value = Math.max(8, h * 0.045);
  };
  group.add(halos);

  // Benches and bike racks.
  const benches = makePool(track(benchGeometry()), vcMat, points.benches.map((b) => ({ x: b.x, y: h(b.x, b.z), z: b.z, yaw: b.yaw })), 'benches');
  benches.mesh.castShadow = true;
  benches.mesh.receiveShadow = true;
  const racks = makePool(track(rackGeometry()), vcMat, points.bikeRacks.map((b) => ({ x: b.x, y: h(b.x, b.z), z: b.z, yaw: b.yaw })), 'bike racks');
  racks.mesh.castShadow = true;
  group.add(benches.mesh, racks.mesh);

  // Fountains.
  const fountainWater = track(waterMaterial(shared, 'fountain'));
  const jetMat = track(new THREE.MeshStandardMaterial({ color: 0xeaf4f6, roughness: 0.2, transparent: true, opacity: 0.55, depthWrite: false }));
  jetMat.name = 'fountain jet';
  const jets: THREE.Mesh[] = [];
  for (const f of points.fountains) {
    const y = h(f.x, f.z);
    const r = Math.max(1.2, f.r);
    const basin = new THREE.Mesh(track(basinGeometry(r)), granite);
    basin.position.set(f.x, y, f.z);
    basin.castShadow = true;
    basin.receiveShadow = true;
    basin.name = `fountain ${f.name ?? ''}`.trim();
    const wg = track(new THREE.CircleGeometry(r - 0.36, 40));
    wg.rotateX(-Math.PI / 2);
    const n = wg.getAttribute('position').count;
    wg.setAttribute('aFlow', new THREE.Float32BufferAttribute(new Float32Array(n * 2), 2));
    wg.deleteAttribute('uv');
    const water = new THREE.Mesh(wg, fountainWater);
    water.position.set(f.x, y + 0.4, f.z);
    water.renderOrder = 1;
    const jetH = r > 4 ? 1.6 : 1.1;
    const jg = track(new THREE.CylinderGeometry(0.04, 0.16, jetH, 10, 1, true));
    jg.translate(0, jetH / 2, 0);
    const jet = new THREE.Mesh(jg, jetMat);
    jet.position.set(f.x, y + 0.4, f.z);
    jet.renderOrder = 2;
    jets.push(jet);
    const spout = new THREE.Mesh(track(new THREE.CylinderGeometry(0.22, 0.3, 0.5, 12)), granite);
    spout.position.set(f.x, y + 0.25, f.z);
    group.add(basin, water, jet, spout);
  }

  const camPos = new THREE.Vector3();
  const fwd = new THREE.Vector3();
  const last = new THREE.Vector3(Infinity, 0, 0);
  const lastFwd = new THREE.Vector3();
  const cone = makeCone();
  let lastFar = -1;
  let stamp = 0;
  return {
    group,
    lampHeads: lamps.map((l) => new THREE.Vector3(l.x, l.y + LAMP_HEIGHT, l.z)),
    update(camera, tier, night, force = false) {
      // Lamps: warm glow above the night bloom threshold, halos for tiers without bloom.
      const nt = THREE.MathUtils.smoothstep(night, 0.15, 0.6);
      globeMat.emissiveIntensity = LAMP_GLOW * nt;
      haloMat.uniforms.uOpacity.value = 0.42 * nt;
      halos.visible = nt > 0.01;
      for (const j of jets) j.scale.y = 0.96 + 0.04 * Math.sin(performance.now() * 0.004 + j.position.x);
      camera.getWorldPosition(camPos);
      camera.getWorldDirection(fwd);
      if (!force && camPos.distanceToSquared(last) < 15 * 15 && fwd.dot(lastFwd) > TURN_RECULL && tier.propFar === lastFar) return;
      last.copy(camPos);
      lastFwd.copy(fwd);
      lastFar = tier.propFar;
      const persp = camera as THREE.PerspectiveCamera;
      const half = persp.isPerspectiveCamera ? frustumHalfAngle(persp.fov, persp.aspect) : Math.PI / 2;
      setCone(cone, camPos.x, camPos.y, camPos.z, fwd.x, fwd.y, fwd.z, half + CONE_PAD);
      stamp++;
      const nearR = Math.min(NEAR_LAMPS, tier.propFar);
      fillPool(posts, camPos, cone, stamp, nearR, 3, nearR);
      mirrorPool(posts, globes, globeMats);
      fillPool(farPosts, camPos, cone, stamp, tier.propFar, 3, 0, nearR);
      mirrorPool(farPosts, farGlobes, globeMats);
      fillPool(benches, camPos, cone, stamp, tier.propFar * 0.6, 1.2, SHADOW_REACH);
      fillPool(racks, camPos, cone, stamp, tier.propFar * 0.45, 1.5, SHADOW_REACH);
    },
    dispose() {
      posts.mesh.dispose(); farPosts.mesh.dispose(); globes.dispose(); farGlobes.dispose(); benches.mesh.dispose(); racks.mesh.dispose();
      disposables.forEach((d) => d.dispose());
    },
  };
}
