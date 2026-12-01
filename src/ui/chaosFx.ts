/**
 * Scooter Chaos impact effects in the world: a cartoon starburst where someone is hit, dust puffs, and lost
 * belongings (sheets of paper, now and then a backpack) flying off and settling on the ground; a dust trail
 * behind the wheel at boost. Everything only scales, moves and fades (no strobing): bursts ease in over a few
 * frames in mid-luminance colours, and at most a couple per second start.
 *
 * The starburst is sized on screen (about a sixth to a third of the screen height), so a hit 15 m ahead reads as
 * clearly as one under the wheel. Flying papers and backpacks draw short tapering motion streaks along their
 * arcs. The boost trail is a stylised dust ribbon: a camera-facing strip from the rear wheel that widens,
 * lifts and thins out behind the rider, with lumpy cartoon edges, plus a few specks of grit. Papers and
 * backpacks that come within a metre of the camera are hidden (a sheet at the lens would clip into a big dark
 * wedge).
 *
 * Draws: one sprite pool (bursts), one instanced mesh each of dust quads, grit specks, papers, backpacks and
 * prop streaks, and one ribbon mesh.
 */
import * as THREE from 'three';

const MAX_BURSTS = 3;
const MAX_DUST = 64;
const MAX_PAPERS = 36;
const MAX_PACKS = 4;
const MAX_GRIT = 160;
/** Streak segments behind each flying paper or backpack. */
const STREAK_SEGS = 3;
/** Seconds between streak samples. */
const STREAK_DT = 0.03;
/** Points in the boost ribbon. */
const RIBBON_N = 32;
/** Seconds a ribbon point lives. */
export const RIBBON_LIFE = 0.75;
/** Starburst diameter as a share of the screen height: at least, at most. */
export const BURST_SCREEN = [0.17, 0.34] as const;
/** Papers and backpacks closer than this to the camera are hidden (m). */
export const NEAR_HIDE = 1.0;

/** Starburst scale and opacity over its life (0..1): eased pop in, hold, fade out. Pure, for tests. */
export function burstCurve(u: number): { scale: number; alpha: number } {
  const k = Math.min(1, Math.max(0, u));
  const pop = k < 0.18 ? 0.45 + 0.75 * (1 - (1 - k / 0.18) ** 2) : 1.2 - 0.15 * ((k - 0.18) / 0.82);
  const alpha = k < 0.1 ? k / 0.1 : k > 0.55 ? Math.max(0, 1 - (k - 0.55) / 0.45) : 1;
  return { scale: pop, alpha };
}

/** Whether a new burst may start: at most one per minGap seconds. */
export function burstAllowed(now: number, last: number, minGap = 0.5): boolean {
  return now - last >= minGap;
}

function burstTexture(): THREE.Texture {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  if (g) {
    const spikes = 11;
    const path = (r0: number, r1: number) => {
      g.beginPath();
      for (let k = 0; k <= spikes * 2; k++) {
        const a = (k / (spikes * 2)) * Math.PI * 2 - Math.PI / 2;
        const j = k % 2 ? r0 : r1 * (0.86 + 0.14 * Math.sin(k * 2.3));
        const x = S / 2 + Math.cos(a) * j, y = S / 2 + Math.sin(a) * j;
        if (k) g.lineTo(x, y); else g.moveTo(x, y);
      }
      g.closePath();
    };
    g.lineJoin = 'round';
    path(S * 0.24, S * 0.47);
    g.fillStyle = '#f05a28';
    g.fill();
    g.lineWidth = 9;
    g.strokeStyle = '#182740';
    g.stroke();
    path(S * 0.15, S * 0.31);
    g.fillStyle = '#f2c14e';
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function dustTexture(): THREE.Texture {
  const S = 64;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  if (g) {
    const gr = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.55, 'rgba(255,255,255,0.55)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, S, S);
  }
  return new THREE.CanvasTexture(c);
}

/**
 * World size (m) of a starburst `dist` m from a camera with vertical field of view `fovDeg`: its own size,
 * held between BURST_SCREEN shares of the screen height. Pure, for tests.
 */
export function burstWorldSize(size: number, dist: number, fovDeg: number): number {
  const viewH = 2 * Math.max(0.1, dist) * Math.tan((Math.min(170, Math.max(1, fovDeg)) * Math.PI) / 360);
  return Math.min(BURST_SCREEN[1] * viewH, Math.max(BURST_SCREEN[0] * viewH, size));
}

/** Ribbon half-width (m), lift (m) and alpha for a point `age` seconds old, at boost 0..1. Pure, for tests. */
export function ribbonPoint(age: number, boost: number): { half: number; lift: number; alpha: number } {
  const u = Math.min(1, Math.max(0, age / RIBBON_LIFE));
  const b = Math.min(1, Math.max(0, boost));
  const head = Math.min(1, age / 0.06);
  return {
    half: (0.1 + 0.62 * Math.sqrt(u)) * (0.6 + 0.4 * b),
    lift: 0.1 + 0.7 * u * u,
    alpha: 0.55 * head * (1 - u) ** 1.4 * (0.5 + 0.5 * b),
  };
}

/** A band of dust with puffy cartoon edges: lighter core, warm rim, along u (tiles), across v. */
function ribbonTexture(): THREE.Texture {
  const W = 128, H = 64;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  if (g) {
    const blobs = (r0: number, col: string, yJit: number) => {
      g.fillStyle = col;
      for (let k = 0; k < 9; k++) {
        const x = (k / 8) * W, r = r0 * (0.75 + 0.25 * Math.sin(k * 2.7));
        for (const dx of [-W, 0, W]) { g.beginPath(); g.arc(x + dx, H / 2 + yJit * Math.sin(k * 1.9), r, 0, Math.PI * 2); g.fill(); }
      }
    };
    blobs(H * 0.44, 'rgba(201,173,132,0.45)', H * 0.06);
    blobs(H * 0.34, 'rgba(214,193,152,0.75)', H * 0.05);
    blobs(H * 0.22, '#e6d6b4', H * 0.03);
    blobs(H * 0.1, '#f1e7d0', H * 0.02);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  return t;
}

/** Small round speck with a crisp edge (a little soft rim against aliasing). */
function gritTexture(): THREE.Texture {
  const S = 32;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  if (g) {
    const gr = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.7, 'rgba(255,255,255,1)');
    gr.addColorStop(0.9, 'rgba(255,255,255,0.4)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, S, S);
  }
  return new THREE.CanvasTexture(c);
}

interface Burst { sprite: THREE.Sprite; age: number; life: number; size: number; on: boolean }
interface Bit {
  x: number; y: number; z: number; vx: number; vy: number; vz: number; rx: number; ry: number; rz: number; wx: number; wy: number; wz: number;
  age: number; life: number; size: number; on: boolean; rest: boolean;
  /** Past positions for the motion streak (newest first) and the time since the last sample. */
  hist?: Float32Array; nHist?: number; histT?: number;
}

const newBit = (): Bit => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, rx: 0, ry: 0, rz: 0, wx: 0, wy: 0, wz: 0, age: 0, life: 1, size: 1, on: false, rest: false });
const trailBit = (): Bit => ({ ...newBit(), hist: new Float32Array(STREAK_SEGS * 3), nHist: 0, histT: 0 });

export interface ChaosFx {
  readonly group: THREE.Group;
  /** Someone was knocked down at (x, y, z) by a rider moving (dx, dz) with severity 0..1. */
  hit(x: number, y: number, z: number, dx: number, dz: number, sev: number, now: number): void;
  /** A dust puff (hits, landing). */
  dust(x: number, y: number, z: number, size: number, vy?: number): void;
  /** A speck of grit thrown with velocity (vx, vy, vz). */
  grit(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number): void;
  /** The boost ribbon's head this frame: the rear wheel at (x, y, z) at boost 0..1 (0 = not boosting). */
  ribbon(x: number, y: number, z: number, boost: number): void;
  update(dt: number, cam: THREE.Camera): void;
  clear(): void;
  dispose(): void;
}

export function createChaosFx(heightAt: (x: number, z: number) => number): ChaosFx {
  const group = new THREE.Group();
  group.name = 'chaos-fx';

  // Starbursts: camera-facing sprites drawn over nearby geometry a little (no depth write).
  const bTex = burstTexture();
  const bursts: Burst[] = [];
  for (let k = 0; k < MAX_BURSTS; k++) {
    const m = new THREE.SpriteMaterial({ map: bTex, transparent: true, depthWrite: false, depthTest: false, toneMapped: false, opacity: 0 });
    const sp = new THREE.Sprite(m);
    sp.visible = false;
    sp.renderOrder = 5;
    group.add(sp);
    bursts.push({ sprite: sp, age: 0, life: 0.6, size: 1, on: false });
  }
  let lastBurst = -9;

  // Dust: instanced camera-facing quads, colour per instance.
  const dTex = dustTexture();
  // One soft opacity for every puff (they fade by shrinking): the texture's own falloff does the rest.
  const dMat = new THREE.MeshBasicMaterial({ map: dTex, transparent: true, depthWrite: false, color: 0xc9b896, opacity: 0.34 });
  const dust = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), dMat, MAX_DUST);
  dust.frustumCulled = false;
  dust.count = 0;
  dust.renderOrder = 4;
  group.add(dust);
  const dBits: Bit[] = Array.from({ length: MAX_DUST }, newBit);
  let dNext = 0;

  // Grit: small camera-facing specks with a colour each, alpha-tested so they stay crisp.
  const gTex = gritTexture();
  const gMat = new THREE.MeshBasicMaterial({ map: gTex, alphaTest: 0.5, color: 0xffffff });
  const grit = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), gMat, MAX_GRIT);
  grit.frustumCulled = false;
  grit.count = 0;
  const gritColours = [0xb59f7c, 0x8f7c62, 0xcdbb98, 0x6f6458, 0xa8a49c].map((c) => new THREE.Color(c));
  for (let k = 0; k < MAX_GRIT; k++) grit.setColorAt(k, gritColours[k % gritColours.length]);
  group.add(grit);
  const gBits: Bit[] = Array.from({ length: MAX_GRIT }, newBit);
  let gNext = 0;

  // Papers: thin white sheets, double-sided.
  const pGeo = new THREE.PlaneGeometry(0.26, 0.34);
  const pMat = new THREE.MeshStandardMaterial({ color: 0xece6d8, roughness: 0.9, side: THREE.DoubleSide });
  const papers = new THREE.InstancedMesh(pGeo, pMat, MAX_PAPERS);
  papers.frustumCulled = false;
  papers.count = 0;
  papers.castShadow = false;
  group.add(papers);
  const pBits: Bit[] = Array.from({ length: MAX_PAPERS }, trailBit);
  let pNext = 0;

  // Backpacks: a rounded-ish box in a few colours.
  const kGeo = new THREE.BoxGeometry(0.3, 0.4, 0.17);
  const kMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.75 });
  const packs = new THREE.InstancedMesh(kGeo, kMat, MAX_PACKS);
  packs.frustumCulled = false;
  packs.count = 0;
  const packColours = [0x2f5d9e, 0xb8321a, 0x3d6b45, 0x5b4a7a].map((c) => new THREE.Color(c));
  for (let k = 0; k < MAX_PACKS; k++) packs.setColorAt(k, packColours[k % packColours.length]);
  group.add(packs);
  const kBits: Bit[] = Array.from({ length: MAX_PACKS }, trailBit);
  let kNext = 0;

  // Motion streaks behind flying props: camera-facing quads from each past sample to the next, tapering.
  const sMat = new THREE.MeshBasicMaterial({ color: 0xf4eee0, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide });
  const MAX_STREAKS = (MAX_PAPERS + MAX_PACKS) * STREAK_SEGS;
  const streaks = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), sMat, MAX_STREAKS);
  streaks.frustumCulled = false;
  streaks.count = 0;
  streaks.renderOrder = 3;
  group.add(streaks);
  let nStreak = 0;
  const sa = new THREE.Vector3(), sb = new THREE.Vector3(), sd = new THREE.Vector3(), sv = new THREE.Vector3(), sx = new THREE.Vector3(), sz = new THREE.Vector3();
  const addStreak = (ax: number, ay: number, az: number, bx: number, by: number, bz: number, w: number) => {
    if (nStreak >= MAX_STREAKS) return;
    sa.set(ax, ay, az); sb.set(bx, by, bz);
    sd.subVectors(sb, sa);
    const L = sd.length();
    if (L < 0.02) return;
    sd.multiplyScalar(1 / L);
    sv.addVectors(sa, sb).multiplyScalar(0.5);
    sz.subVectors(camP, sv);
    sx.crossVectors(sd, sz);
    if (sx.lengthSq() < 1e-8) return;
    sx.normalize();
    sz.crossVectors(sx, sd);
    m4.makeBasis(sx.multiplyScalar(w), sd.multiplyScalar(L), sz).setPosition(sv);
    streaks.setMatrixAt(nStreak++, m4);
  };

  // Boost ribbon: a strip of RIBBON_N points (ring buffer), rebuilt each frame facing the camera.
  const rTex = ribbonTexture();
  const rMat = new THREE.MeshBasicMaterial({ map: rTex, vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  const rGeo = new THREE.BufferGeometry();
  const rPos = new Float32Array(RIBBON_N * 2 * 3), rCol = new Float32Array(RIBBON_N * 2 * 4), rUv = new Float32Array(RIBBON_N * 2 * 2);
  rGeo.setAttribute('position', new THREE.BufferAttribute(rPos, 3).setUsage(THREE.DynamicDrawUsage));
  rGeo.setAttribute('color', new THREE.BufferAttribute(rCol, 4).setUsage(THREE.DynamicDrawUsage));
  rGeo.setAttribute('uv', new THREE.BufferAttribute(rUv, 2).setUsage(THREE.DynamicDrawUsage));
  const rIdx: number[] = [];
  for (let i = 0; i < RIBBON_N - 1; i++) { const a = i * 2; rIdx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  rGeo.setIndex(rIdx);
  const ribbonMesh = new THREE.Mesh(rGeo, rMat);
  ribbonMesh.frustumCulled = false;
  ribbonMesh.renderOrder = 3;
  ribbonMesh.visible = false;
  group.add(ribbonMesh);
  // Points, newest first: x, y, z, age, u (distance along), boost.
  const rp = new Float32Array(RIBBON_N * 6);
  let rCount = 0, rDist = 0, rSampleT = 0;
  const rHead = { x: 0, y: 0, z: 0, boost: 0, on: false };

  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), s = new THREE.Vector3();
  const camQ = new THREE.Quaternion(), qz = new THREE.Quaternion(), camP = new THREE.Vector3();

  const launch = (b: Bit, x: number, y: number, z: number, dx: number, dz: number, speed: number, up: number, life: number, size: number) => {
    b.nHist = 0; b.histT = 0;
    const a = Math.atan2(dz, dx) + (Math.random() - 0.5) * 1.6;
    b.x = x; b.y = y; b.z = z;
    b.vx = Math.cos(a) * speed * (0.5 + Math.random() * 0.7);
    b.vz = Math.sin(a) * speed * (0.5 + Math.random() * 0.7);
    b.vy = up * (0.6 + Math.random() * 0.6);
    b.rx = Math.random() * 6; b.ry = Math.random() * 6; b.rz = Math.random() * 6;
    b.wx = (Math.random() - 0.5) * 14; b.wy = (Math.random() - 0.5) * 8; b.wz = (Math.random() - 0.5) * 14;
    b.age = 0; b.life = life; b.size = size; b.on = true; b.rest = false;
  };

  const rT = new THREE.Vector3(), rV = new THREE.Vector3(), rS = new THREE.Vector3();
  /** Ages the ribbon, adds a point at the head while boosting, and rebuilds the strip facing the camera. */
  function updateRibbon(dt: number) {
    for (let i = 0; i < rCount; i++) rp[i * 6 + 3] += dt;
    while (rCount > 0 && rp[(rCount - 1) * 6 + 3] >= RIBBON_LIFE) rCount--;
    rSampleT += dt;
    if (rHead.on) {
      const moved = rCount ? Math.hypot(rHead.x - rp[0], rHead.z - rp[2]) : 1;
      if (rSampleT >= 0.022 && moved > 0.08) {
        rSampleT = 0;
        rDist += rCount ? moved : 0;
        rp.copyWithin(6, 0, (RIBBON_N - 1) * 6);
        rp[0] = rHead.x; rp[1] = rHead.y; rp[2] = rHead.z; rp[3] = 0; rp[4] = rDist; rp[5] = rHead.boost;
        rCount = Math.min(RIBBON_N, rCount + 1);
      }
    }
    // The newest point follows the wheel between samples so the ribbon stays attached.
    if (rHead.on && rCount) { rp[0] = rHead.x; rp[1] = rHead.y; rp[2] = rHead.z; }
    if (rCount < 2) { ribbonMesh.visible = false; return; }
    for (let i = 0; i < RIBBON_N; i++) {
      const k = Math.min(i, rCount - 1);
      const a = Math.max(0, k - 1), b = Math.min(rCount - 1, k + 1);
      const o = k * 6;
      const pt = ribbonPoint(rp[o + 3], rp[o + 5]);
      // Drift: older dust rises and lags a little.
      const x = rp[o], y = rp[o + 1] + pt.lift, z = rp[o + 2];
      rT.set(rp[b * 6] - rp[a * 6], rp[b * 6 + 1] - rp[a * 6 + 1], rp[b * 6 + 2] - rp[a * 6 + 2]);
      if (rT.lengthSq() < 1e-8) rT.set(1, 0, 0);
      rV.set(camP.x - x, camP.y - y, camP.z - z);
      rS.crossVectors(rT, rV);
      if (rS.lengthSq() < 1e-8) rS.set(0, 1, 0);
      rS.normalize().multiplyScalar(i < rCount ? pt.half : 0);
      const v = i * 2;
      rPos[v * 3] = x + rS.x; rPos[v * 3 + 1] = y + rS.y; rPos[v * 3 + 2] = z + rS.z;
      rPos[v * 3 + 3] = x - rS.x; rPos[v * 3 + 4] = y - rS.y; rPos[v * 3 + 5] = z - rS.z;
      const al = i < rCount ? pt.alpha : 0;
      for (let e2 = 0; e2 < 2; e2++) { const c = (v + e2) * 4; rCol[c] = 1; rCol[c + 1] = 1; rCol[c + 2] = 1; rCol[c + 3] = al; }
      const u = rp[o + 4] / 1.6;
      rUv[v * 2] = u; rUv[v * 2 + 1] = 0; rUv[v * 2 + 2] = u; rUv[v * 2 + 3] = 1;
    }
    (rGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (rGeo.attributes.color as THREE.BufferAttribute).needsUpdate = true;
    (rGeo.attributes.uv as THREE.BufferAttribute).needsUpdate = true;
    ribbonMesh.visible = true;
  }

  const fx: ChaosFx = {
    group,
    hit(x, y, z, dx, dz, sev, now) {
      const l = Math.hypot(dx, dz) || 1;
      const ux = dx / l, uz = dz / l;
      if (burstAllowed(now, lastBurst)) {
        lastBurst = now;
        const b = bursts.find((q2) => !q2.on) ?? bursts[0];
        b.on = true; b.age = 0; b.life = 0.62; b.size = 2.5 * (1.35 + 0.65 * sev);
        b.sprite.position.set(x, y + 1.0, z);
        b.sprite.material.rotation = Math.random() * Math.PI;
        b.sprite.visible = true;
      }
      for (let k = 0; k < 3 + Math.round(3 * sev); k++) fx.dust(x + (Math.random() - 0.5) * 0.6, y + 0.15, z + (Math.random() - 0.5) * 0.6, 0.4 + Math.random() * 0.3, 0.6 + Math.random());
      for (let k = 0; k < 10 + Math.round(10 * sev); k++) {
        const a = Math.random() * Math.PI * 2, sp = 1 + Math.random() * 2.5;
        fx.grit(x + (Math.random() - 0.5) * 0.4, y + 0.1, z + (Math.random() - 0.5) * 0.4, Math.cos(a) * sp + ux * 1.5, 1.5 + Math.random() * 2.5, Math.sin(a) * sp + uz * 1.5, 0.05 + Math.random() * 0.06);
      }
      const nPapers = 3 + Math.round(5 * sev);
      for (let k = 0; k < nPapers; k++) {
        launch(pBits[pNext], x, y + 1.1, z, ux, uz, 2.5 + 3 * sev, 3 + 2.5 * sev, 4.5, 1);
        pNext = (pNext + 1) % MAX_PAPERS;
      }
      if (sev > 0.45 && Math.random() < 0.6) {
        launch(kBits[kNext], x, y + 1.2, z, ux, uz, 3 + 3 * sev, 4 + 2 * sev, 6, 1);
        kNext = (kNext + 1) % MAX_PACKS;
      }
    },
    dust(x, y, z, size, vy = 0.5) {
      const b = dBits[dNext];
      dNext = (dNext + 1) % MAX_DUST;
      b.x = x; b.y = y; b.z = z;
      b.vx = (Math.random() - 0.5) * 1.2; b.vz = (Math.random() - 0.5) * 1.2; b.vy = vy;
      b.rz = Math.random() * 6;
      b.age = 0; b.life = 0.7 + Math.random() * 0.4; b.size = size; b.on = true;
    },
    grit(x, y, z, vx, vy, vz, size) {
      const b = gBits[gNext];
      gNext = (gNext + 1) % MAX_GRIT;
      b.x = x; b.y = y; b.z = z; b.vx = vx; b.vy = vy; b.vz = vz;
      b.age = 0; b.life = 0.45 + Math.random() * 0.35; b.size = size; b.on = true; b.rest = false;
    },
    ribbon(x, y, z, boost) {
      rHead.x = x; rHead.y = y; rHead.z = z; rHead.boost = boost; rHead.on = boost > 0;
    },
    update(dt, cam) {
      cam.getWorldQuaternion(camQ);
      cam.getWorldPosition(camP);
      for (const b of bursts) {
        if (!b.on) continue;
        b.age += dt;
        const u = b.age / b.life;
        if (u >= 1) { b.on = false; b.sprite.visible = false; continue; }
        const c = burstCurve(u);
        const fov = (cam as THREE.PerspectiveCamera).isPerspectiveCamera ? (cam as THREE.PerspectiveCamera).fov : 60;
        b.sprite.scale.setScalar(burstWorldSize(b.size, b.sprite.position.distanceTo(camP), fov) * c.scale);
        b.sprite.material.opacity = c.alpha;
      }
      let n = 0;
      for (const b of dBits) {
        if (!b.on) continue;
        b.age += dt;
        if (b.age >= b.life) { b.on = false; continue; }
        const u = b.age / b.life;
        b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
        b.vy *= Math.exp(-dt * 2.5);
        const sc = b.size * (0.5 + 1.1 * Math.sqrt(u)) * (1 - u * u);
        e.set(0, 0, b.rz);
        q.copy(camQ).multiply(qz.setFromEuler(e));
        m4.compose(v.set(b.x, b.y, b.z), q, s.set(sc, sc, sc));
        dust.setMatrixAt(n++, m4);
      }
      dust.count = n;
      dust.visible = n > 0;
      if (n) dust.instanceMatrix.needsUpdate = true;

      let gn = 0;
      for (let k = 0; k < gBits.length; k++) {
        const b = gBits[k];
        if (!b.on) continue;
        b.age += dt;
        if (b.age >= b.life) { b.on = false; continue; }
        b.vy -= 9.8 * dt;
        b.vx *= Math.exp(-dt * 1.2); b.vz *= Math.exp(-dt * 1.2);
        b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
        const g = heightAt(b.x, b.z) + 0.02;
        if (b.y < g) { b.y = g; b.vy = 0; b.vx *= 0.5; b.vz *= 0.5; }
        const u = b.age / b.life;
        const sc = b.size * (1 - u * u * u);
        m4.compose(v.set(b.x, b.y, b.z), camQ, s.set(sc, sc, sc));
        grit.setMatrixAt(gn, m4);
        grit.setColorAt(gn, gritColours[k % gritColours.length]);
        gn++;
      }
      grit.count = gn;
      grit.visible = gn > 0;
      if (gn) { grit.instanceMatrix.needsUpdate = true; if (grit.instanceColor) grit.instanceColor.needsUpdate = true; }

      const fly = (bits: Bit[], mesh: THREE.InstancedMesh, flutter: boolean, lie: number) => {
        let c = 0;
        for (let k = 0; k < bits.length; k++) {
          const b = bits[k];
          if (!b.on) continue;
          b.age += dt;
          if (b.age >= b.life) { b.on = false; continue; }
          if (!b.rest) {
            if (flutter) {
              // Paper: heavy drag, sways down.
              b.vx *= Math.exp(-dt * 1.6); b.vz *= Math.exp(-dt * 1.6);
              b.vy = Math.max(b.vy - 9.8 * dt, -1.1 + 0.4 * Math.sin(b.age * 7 + k));
              b.vx += Math.sin(b.age * 5 + k) * 0.8 * dt;
            } else {
              b.vy -= 9.8 * dt;
            }
            if (b.hist) {
              b.histT = (b.histT ?? 0) + dt;
              if (b.histT >= STREAK_DT) {
                b.histT = 0;
                b.hist.copyWithin(3, 0, (STREAK_SEGS - 1) * 3);
                b.hist[0] = b.x; b.hist[1] = b.y; b.hist[2] = b.z;
                b.nHist = Math.min(STREAK_SEGS, (b.nHist ?? 0) + 1);
              }
            }
            b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
            b.rx += b.wx * dt; b.ry += b.wy * dt; b.rz += b.wz * dt;
            const g = heightAt(b.x, b.z) + lie;
            if (b.y <= g && b.vy < 0) {
              if (!flutter && b.vy < -2.5) { b.vy *= -0.3; b.vx *= 0.5; b.vz *= 0.5; b.wx *= 0.5; b.wz *= 0.5; b.y = g; }
              else { b.y = g; b.rest = true; b.rx = flutter ? -Math.PI / 2 : 0; b.rz = flutter ? 0 : Math.PI / 2; }
            }
          }
          // Streak while flying fast enough to blur (fades out as it slows or settles).
          if (b.hist && !b.rest && (b.nHist ?? 0) > 0 && b.vx * b.vx + b.vy * b.vy + b.vz * b.vz > 4) {
            const w0 = mesh === packs ? 0.22 : 0.16;
            let px = b.x, py = b.y, pz = b.z;
            for (let j = 0; j < (b.nHist ?? 0); j++) {
              const hx = b.hist[j * 3], hy = b.hist[j * 3 + 1], hz = b.hist[j * 3 + 2];
              addStreak(hx, hy, hz, px, py, pz, w0 * (1 - j / STREAK_SEGS));
              px = hx; py = hy; pz = hz;
            }
          }
          const near = (b.x - camP.x) ** 2 + (b.y - camP.y) ** 2 + (b.z - camP.z) ** 2 < NEAR_HIDE * NEAR_HIDE;
          const fade = near ? 0.0001 : b.age > b.life - 0.6 ? Math.max(0.001, (b.life - b.age) / 0.6) : 1;
          e.set(b.rx, b.ry, b.rz);
          q.setFromEuler(e);
          m4.compose(v.set(b.x, b.y, b.z), q, s.setScalar(b.size * fade));
          mesh.setMatrixAt(c, m4);
          if (mesh === packs) mesh.setColorAt(c, packColours[k % packColours.length]);
          c++;
        }
        mesh.count = c;
        mesh.visible = c > 0;
        if (c) { mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true; }
      };
      nStreak = 0;
      fly(pBits, papers, true, 0.01);
      fly(kBits, packs, false, 0.085);
      streaks.count = nStreak;
      streaks.visible = nStreak > 0;
      if (nStreak) streaks.instanceMatrix.needsUpdate = true;
      updateRibbon(dt);
    },
    clear() {
      rCount = 0; rHead.on = false; ribbonMesh.visible = false; streaks.count = 0;
      for (const b of bursts) { b.on = false; b.sprite.visible = false; }
      for (const b of [...dBits, ...pBits, ...kBits, ...gBits]) b.on = false;
      dust.count = 0; papers.count = 0; packs.count = 0; grit.count = 0;
    },
    dispose() {
      group.removeFromParent();
      bTex.dispose(); dTex.dispose();
      for (const b of bursts) b.sprite.material.dispose();
      dust.geometry.dispose(); dMat.dispose();
      grit.geometry.dispose(); gMat.dispose(); gTex.dispose();
      pGeo.dispose(); pMat.dispose();
      kGeo.dispose(); kMat.dispose();
      streaks.geometry.dispose(); sMat.dispose();
      rGeo.dispose(); rMat.dispose(); rTex.dispose();
    },
  };
  // For dev tools: scene.getObjectByName('chaos-fx').userData.fx.
  group.userData.fx = fx;
  return fx;
}
