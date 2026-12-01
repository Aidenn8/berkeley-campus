/**
 * Pigeons, for clip moments:
 *
 * - The belfry flock: when the Campanile strikes the hour, a flock bursts out of the belfry openings, drops a
 *   little, then wheels round the tower in a widening loose circle for about half a minute and spirals back in.
 *   Hidden while roosting (they would be specks inside the openings anyway).
 * - Sproul pigeons: a few pecking about on Sproul Plaza. Walk or ride through them and they scatter, flap up
 *   and away on an arc and glide down again a little further off.
 *
 * Cheap: one instanced mesh (body and two wings, about 20 triangles a bird) for every pigeon, wings flapped in
 * the vertex shader from a per-bird phase and rate, so the CPU only writes one matrix a bird a frame.
 *
 * Paths are pure functions of time (`belfryPath`, `hopPath`) so they are testable without three.js state.
 */
import * as THREE from 'three';
import { indexGeometry } from './indexGeometry';
import type { World } from '../data/types';
import type { Engine } from '../engine/types';

/** Birds in the belfry flock. */
export const BELFRY_BIRDS = 34;
/** Pigeons on Sproul. */
export const PLAZA_BIRDS = 12;
/** Seconds the belfry flock is out. */
export const FLIGHT_SECONDS = 38;
/** Where the Sproul pigeons peck (world metres): Upper Sproul, west of the Student Union steps. */
export const PLAZA = { x: -146, z: 226, r: 7 };
/** Scatter when the player comes this close (m), or this close when moving fast. */
export const SCATTER_NEAR = 3.2;
export const SCATTER_FAST = 7;
/** Birds are drawn a little larger than life so the flock reads at tower distance (stylised). */
const SCALE = 2.6;
/** Plaza pigeons are seen up close: a little over life size (stylised, so they read among the crowd). */
const PLAZA_SCALE = 1.45;

const smooth = (u: number) => { const k = Math.min(1, Math.max(0, u)); return k * k * (3 - 2 * k); };

/** Per-bird constants for the belfry flock (from the bird's index, deterministic). */
export function belfryBird(i: number): { theta0: number; radius: number; height: number; omega: number; delay: number; bob: number } {
  const r = (k: number) => { const v = Math.sin((i + 1) * 12.9898 + k * 78.233) * 43758.5453; return v - Math.floor(v); };
  return {
    theta0: (i / BELFRY_BIRDS) * Math.PI * 2 + r(1) * 0.5,
    radius: 16 + r(2) * 18,
    height: 2 + r(3) * 10,
    omega: 0.36 + r(4) * 0.1,
    delay: r(5) * 0.9,
    bob: r(6) * Math.PI * 2,
  };
}

/**
 * Where belfry bird `i` is `t` seconds after the first strike, relative to the belfry centre (x, y up, z),
 * and whether it is out (false before its take-off and after it is back in).
 */
export function belfryPath(i: number, t: number, out: { x: number; y: number; z: number }): boolean {
  const b = belfryBird(i);
  const tt = t - b.delay;
  if (tt < 0 || tt > FLIGHT_SECONDS) return false;
  // Out to the circle over the first 5 s, back in over the last 7 s; the ring breathes a little.
  const outK = smooth(tt / 5), inK = smooth((tt - (FLIGHT_SECONDS - 7)) / 7);
  const ring = 6.5 + (b.radius * (1 + 0.15 * Math.sin(tt * 0.21 + b.bob)) - 6.5) * outK * (1 - inK);
  // All one way round, a little faster while leaving (the burst).
  const th = b.theta0 + b.omega * tt + 0.6 * smooth(tt / 2.5);
  // Off the ledge: a drop of a few metres in the first second, then climbing to the flock's height.
  const drop = -3.2 * Math.sin(Math.PI * Math.min(1, tt / 1.4));
  const y = drop + (b.height * outK + 1.8 * Math.sin(tt * 0.9 + b.bob)) * (1 - inK);
  out.x = Math.cos(th) * ring;
  out.y = y;
  out.z = Math.sin(th) * ring;
  return true;
}

/**
 * A plaza pigeon's escape hop: from (0,0,0) to (dx, 0, dz) over `dur` seconds, up an arc `apex` m high
 * (quick climb, long glide down). u = t / dur in 0..1.
 */
export function hopPath(u: number, dx: number, dz: number, apex: number, out: { x: number; y: number; z: number }): void {
  const k = Math.min(1, Math.max(0, u));
  // Horizontal: eased out; vertical: a steep climb then a glide.
  const h = 1 - (1 - k) * (1 - k);
  out.x = dx * h;
  out.z = dz * h;
  out.y = apex * Math.sin(Math.PI * Math.pow(k, 0.6));
}

/** A pigeon: plump low-poly body and head, beak, tail fan and two wings the shader flaps (attribute `wing`: side, reach 0..1). */
function pigeonGeometry(): THREE.BufferGeometry {
  const pos: number[] = [], wing: number[] = [], col: number[] = [];
  // Linear colours: slate-grey body, darker wing bars and tips, a green-violet sheen on the neck.
  const body = [0.13, 0.14, 0.18], dark = [0.045, 0.047, 0.06], neck = [0.05, 0.12, 0.11], beak = [0.55, 0.3, 0.2], head = [0.1, 0.105, 0.14], belly = [0.2, 0.21, 0.25];
  const tri = (a: number[], b: number[], c: number[], w: [number, number][], cl: number[]) => {
    for (const [p, ww] of [[a, w[0]], [b, w[1]], [c, w[2]]] as [number[], [number, number]][]) { pos.push(...p); wing.push(...ww); col.push(...cl); }
  };
  const z0: [number, number][] = [[0, 0], [0, 0], [0, 0]];
  /** A low-poly ellipsoid (radii rx, ry, rz) at (cx, cy, cz); the lower half gets `under`. */
  const blob = (cx: number, cy: number, cz: number, rx: number, ry: number, rz: number, top: number[], under: number[]) => {
    const g = new THREE.SphereGeometry(1, 7, 5).toNonIndexed();
    const P = g.attributes.position.array as Float32Array;
    for (let i = 0; i < P.length; i += 9) {
      const pts = [0, 1, 2].map((k) => [cx + P[i + k * 3] * rx, cy + P[i + k * 3 + 1] * ry, cz + P[i + k * 3 + 2] * rz]);
      const low = (P[i + 1] + P[i + 4] + P[i + 7]) / 3 < -0.2;
      tri(pts[0], pts[1], pts[2], z0, low ? under : top);
    }
    g.dispose();
  };
  blob(0, 0.07, -0.01, 0.075, 0.07, 0.13, body, belly);
  blob(0, 0.112, 0.065, 0.05, 0.045, 0.045, neck, neck);
  blob(0, 0.14, 0.105, 0.04, 0.04, 0.045, head, head);
  tri([-0.012, 0.14, 0.14], [0.012, 0.14, 0.14], [0, 0.13, 0.175], z0, beak);
  tri([0.012, 0.14, 0.14], [-0.012, 0.14, 0.14], [0, 0.13, 0.175], z0, beak);
  // Tail fan.
  tri([-0.05, 0.065, -0.24], [0.05, 0.065, -0.24], [0, 0.08, -0.1], z0, dark);
  tri([0.05, 0.065, -0.24], [-0.05, 0.065, -0.24], [0, 0.08, -0.1], z0, dark);
  // Wings from the shoulders: inner panel (body colour), outer panel (dark tips); reach is how far out.
  for (const s of [-1, 1]) {
    const root0 = [s * 0.05, 0.11, 0.05], root1 = [s * 0.05, 0.11, -0.08];
    const mid0 = [s * 0.18, 0.11, 0.03], mid1 = [s * 0.18, 0.11, -0.07];
    const tip = [s * 0.33, 0.11, -0.05];
    const w0: [number, number] = [s, 0], w1: [number, number] = [s, 0.5], w2: [number, number] = [s, 1];
    tri(root0, mid0, root1, [w0, w1, w0], body); tri(root1, mid0, mid1, [w0, w1, w1], body);
    tri(root1, mid0, root0, [w0, w1, w0], body); tri(mid1, mid0, root1, [w1, w1, w0], body);
    tri(mid0, tip, mid1, [w1, w2, w1], dark); tri(mid1, tip, mid0, [w1, w2, w1], dark);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('wing', new THREE.Float32BufferAttribute(wing, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  g.scale(SCALE, SCALE, SCALE);
  return g;
}

export interface Pigeons {
  readonly group: THREE.Group;
  /** The hour strikes: the belfry flock takes off. */
  takeOff(): void;
  /** Seconds since the belfry flock took off (Infinity when roosting). */
  readonly flockT: number;
  dispose(): void;
}

interface PlazaBird {
  hx: number; hz: number; x: number; z: number; yaw: number;
  mode: 0 | 1; // 0 on the ground, 1 flying
  t: number; dur: number; fx: number; fz: number; dx: number; dz: number; apex: number;
  next: number; seed: number;
}

export function createPigeons(engine: Engine, world: World): Pigeons {
  const group = new THREE.Group();
  group.name = 'pigeons';
  const ground = (x: number, z: number) => { const y = world.heightAt(x, z); return Number.isFinite(y) ? y : 0; };
  const belfry = { x: 0, y: ground(0, 0) + 64, z: 0 };

  const N = BELFRY_BIRDS + PLAZA_BIRDS;
  const geo = indexGeometry(pigeonGeometry());
  // Flap: phase, rate (Hz), amplitude per bird; written per frame for the few that change.
  const flap = new THREE.InstancedBufferAttribute(new Float32Array(N * 3), 3);
  flap.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('aFlap', flap);
  const uTime = { value: 0 };
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide });
  mat.name = 'pigeon';
  mat.onBeforeCompile = (s) => {
    s.uniforms.uPigeonTime = uTime;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 wing;\nattribute vec3 aFlap;\nuniform float uPigeonTime;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
{
  // Wing beat about the body's long axis: inner panel by the angle, the tip a little behind it (a whip).
  float ph = aFlap.x + uPigeonTime * aFlap.y * 6.2832;
  float a = aFlap.z * (sin(ph) * 0.9 + 0.25) + wing.y * aFlap.z * 0.35 * sin(ph - 0.8);
  if (wing.x != 0.0) {
    float r = abs(transformed.x);
    if (aFlap.z < 0.0) {
      // On the ground: wings folded along the back, tips crossed over the tail.
      transformed.x = sign(transformed.x) * (0.068 - 0.025 * wing.y) * ${SCALE.toFixed(2)};
      transformed.y -= (0.015 + 0.02 * wing.y) * ${SCALE.toFixed(2)};
      transformed.z -= wing.y * 0.12 * ${SCALE.toFixed(2)};
    } else {
      transformed.x = sign(transformed.x) * r * cos(a);
      transformed.y += r * sin(a);
      // Glide: wings held level and a touch swept back when not flapping.
      transformed.z -= wing.y * 0.04 * (1.0 - aFlap.z) * ${SCALE.toFixed(2)};
    }
  }
}`);
  };
  const mesh = new THREE.InstancedMesh(geo, mat, N);
  mesh.name = 'pigeon-flock';
  mesh.frustumCulled = false;
  mesh.castShadow = true;
  mesh.count = 0;
  group.add(mesh);

  // Plaza pigeons.
  const rnd = (k: number) => { const v = Math.sin(k * 91.17 + 3.3) * 43758.5453; return v - Math.floor(v); };
  const plaza: PlazaBird[] = [];
  for (let i = 0; i < PLAZA_BIRDS; i++) {
    const a = rnd(i) * Math.PI * 2, r = Math.sqrt(rnd(i + 40)) * PLAZA.r;
    const x = PLAZA.x + Math.cos(a) * r, z = PLAZA.z + Math.sin(a) * r;
    plaza.push({ hx: x, hz: z, x, z, yaw: rnd(i + 80) * 6.28, mode: 0, t: 0, dur: 1, fx: x, fz: z, dx: 0, dz: 0, apex: 0, next: rnd(i + 9) * 2, seed: rnd(i + 120) });
  }

  let flockT = Infinity;
  let time = 0;
  const lastP = new THREE.Vector3().copy(engine.player.position);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YXZ'), v = new THREE.Vector3(), sc = new THREE.Vector3(1, 1, 1);
  const scP = new THREE.Vector3().setScalar(PLAZA_SCALE / SCALE);
  const pa = { x: 0, y: 0, z: 0 }, pb = { x: 0, y: 0, z: 0 };
  const F = flap.array as Float32Array;

  const off = engine.onUpdate((dt) => {
    if (!(dt > 0)) return;
    time += dt;
    uTime.value = time;
    const cam = engine.camera.position;
    const pp = engine.player.position;
    const speed = lastP.distanceTo(pp) / dt;
    lastP.copy(pp);
    let n = 0;

    // Belfry flock.
    if (flockT < FLIGHT_SECONDS + 2) {
      flockT += dt;
      for (let i = 0; i < BELFRY_BIRDS; i++) {
        if (!belfryPath(i, flockT, pa)) continue;
        belfryPath(i, flockT + 0.05, pb);
        const dx = pb.x - pa.x, dy = pb.y - pa.y, dz = pb.z - pa.z;
        const yaw = Math.atan2(dx, dz), pitch = -Math.atan2(dy, Math.hypot(dx, dz));
        // Bank into the turn (the circle is anticlockwise seen from above).
        e.set(pitch * 0.7, yaw, 0.35);
        q.setFromEuler(e);
        m4.compose(v.set(belfry.x + pa.x, belfry.y + pa.y, belfry.z + pa.z), q, sc);
        mesh.setMatrixAt(n, m4);
        const b = belfryBird(i);
        // Flapping hard on the burst and the climb, gliding in stretches on the circle.
        const glide = Math.max(0, Math.sin(flockT * 0.5 + b.bob)) > 0.55 && flockT > 4 ? 0.15 : 1;
        F[n * 3] = b.bob; F[n * 3 + 1] = 4.2 + b.bob * 0.2; F[n * 3 + 2] = 0.75 * glide;
        n++;
      }
    }

    // Sproul pigeons (only near the camera; nobody sees them from across campus).
    if (Math.hypot(cam.x - PLAZA.x, cam.z - PLAZA.z) < 220) {
      const pdx = pp.x, pdz = pp.z;
      for (let i = 0; i < plaza.length; i++) {
        const b = plaza[i];
        if (b.mode === 0) {
          const d = Math.hypot(b.x - pdx, b.z - pdz);
          if (d < SCATTER_NEAR || (d < SCATTER_FAST && speed > 3.2)) {
            // Away from the player, a bit randomised, then land again a way off (and drift home later).
            let ax = b.x - pdx, az = b.z - pdz;
            const l = Math.hypot(ax, az) || 1;
            ax /= l; az /= l;
            const turn = (b.seed - 0.5) * 1.2, c = Math.cos(turn), s = Math.sin(turn);
            const dist = 9 + b.seed * 10;
            b.mode = 1; b.t = 0; b.dur = 2.2 + b.seed * 1.4; b.fx = b.x; b.fz = b.z;
            b.dx = (ax * c - az * s) * dist; b.dz = (ax * s + az * c) * dist; b.apex = 2.5 + b.seed * 3.5;
          } else {
            // Peck about: little steps toward home now and then.
            b.next -= dt;
            if (b.next <= 0) {
              b.next = 0.6 + rnd(i + time) * 1.8;
              const hx = b.hx - b.x, hz = b.hz - b.z, toHome = Math.hypot(hx, hz);
              const a = toHome > 2 ? Math.atan2(hx, hz) + (rnd(i * 3 + time) - 0.5) : rnd(i * 7 + time) * 6.28;
              b.yaw = a;
              const step = toHome > 2 ? 0.45 : 0.18;
              b.x += Math.sin(a) * step; b.z += Math.cos(a) * step;
            }
          }
        } else {
          b.t += dt;
          if (b.t >= b.dur) { b.mode = 0; b.x = b.fx + b.dx; b.z = b.fz + b.dz; b.next = 1.5; }
        }
        let x = b.x, z = b.z, y = ground(b.x, b.z), pitch = 0, yaw = b.yaw, amp = 0;
        if (b.mode === 1) {
          const u = b.t / b.dur;
          hopPath(u, b.dx, b.dz, b.apex, pa);
          hopPath(Math.min(1, u + 0.02), b.dx, b.dz, b.apex, pb);
          x = b.fx + pa.x; z = b.fz + pa.z;
          y = ground(b.fx, b.fz) * (1 - u) + ground(b.fx + b.dx, b.fz + b.dz) * u + pa.y;
          yaw = Math.atan2(b.dx, b.dz);
          pitch = -Math.atan2(pb.y - pa.y, Math.hypot(pb.x - pa.x, pb.z - pa.z) + 1e-3) * 0.6;
          amp = u < 0.45 ? 0.95 : u > 0.9 ? 0.7 : 0.12;
          b.yaw = yaw;
        } else {
          // Pecking: the whole bird nods forward in quick dips.
          const pk = Math.max(0, Math.sin(time * 7 + b.seed * 20));
          pitch = 0.5 * pk * pk * pk;
          y += 0.02;
        }
        e.set(pitch, yaw, 0);
        q.setFromEuler(e);
        m4.compose(v.set(x, y, z), q, scP);
        mesh.setMatrixAt(n, m4);
        F[n * 3] = b.seed * 6.28; F[n * 3 + 1] = 5.5; F[n * 3 + 2] = b.mode === 1 ? amp : -1;
        n++;
      }
    }
    mesh.count = n;
    mesh.visible = n > 0;
    if (n) { mesh.instanceMatrix.needsUpdate = true; flap.needsUpdate = true; }
  });

  engine.scene.add(group);
  const api: Pigeons = {
    group,
    takeOff() { flockT = 0; },
    get flockT() { return flockT; },
    dispose() {
      off();
      group.removeFromParent();
      geo.dispose();
      mat.dispose();
      mesh.dispose();
    },
  };
  group.userData.pigeons = api;
  return api;
}
