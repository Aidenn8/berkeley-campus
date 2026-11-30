// Character turntable: the student on a paved disc under a sun and sky light, with mode/speed controls,
// the customiser, and a debug hook (window.__char) to pause/step the clock and frame shots.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { DEFAULT_LOOK, createCharacter, loadLook, mountCustomizer, saveLook } from '../src/character';
import type { CharacterLook, CharacterState, MoveMode } from '../src/character';

const canvas = document.getElementById('view') as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(40, 1, 0.05, 400);

// Sky dome.
const skyU = { top: { value: new THREE.Color('#7fb2e5') }, bottom: { value: new THREE.Color('#e9eef0') } };
const sky = new THREE.Mesh(
  new THREE.SphereGeometry(300, 24, 12),
  new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: skyU,
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: 'uniform vec3 top; uniform vec3 bottom; varying vec3 vP; void main(){ float t = smoothstep(-0.05, 0.6, vP.y); gl_FragColor = vec4(mix(bottom, top, t), 1.0); }',
  }),
);
scene.add(sky);
scene.fog = new THREE.Fog('#e9eef0', 40, 160);

const hemi = new THREE.HemisphereLight('#cfe3ff', '#7d6b55', 1.15);
scene.add(hemi);
const sun = new THREE.DirectionalLight('#fff0da', 2.7);
/** Sun direction (from the character), azimuth from the character's front in degrees, and elevation. */
let sunAz = -40;
let sunEl = 50;
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -4;
sun.shadow.camera.right = 4;
sun.shadow.camera.top = 4;
sun.shadow.camera.bottom = -4;
sun.shadow.camera.near = 0.5;
sun.shadow.camera.far = 40;
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.025;
scene.add(sun, sun.target);
const lamp = new THREE.PointLight('#ffc98a', 0, 14, 2);
scene.add(lamp);
const lampPost = new THREE.Group();
{
  const m = new THREE.MeshStandardMaterial({ color: '#2d3136', roughness: 0.6 });
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 3.6, 8), m);
  pole.position.y = 1.8;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 8), new THREE.MeshStandardMaterial({ color: '#fff3dd', emissive: '#ffd59a', emissiveIntensity: 2 }));
  head.position.y = 3.7;
  pole.castShadow = true;
  lampPost.add(pole, head);
  lampPost.visible = false;
  scene.add(lampPost);
}

// Paved ground: 1 m pavers make foot sliding easy to see.
function paverTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = '#cfc6b6';
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
    const l = 78 + ((i * 7 + j * 13) % 5) * 1.6;
    g.fillStyle = `hsl(38, 14%, ${l}%)`;
    g.fillRect(i * 64 + 2, j * 64 + 2, 60, 60);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(100, 100);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshStandardMaterial({ map: paverTexture(), roughness: 0.92 }));
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);
const disc = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.7, 0.06, 48), new THREE.MeshStandardMaterial({ color: '#8fb07a', roughness: 0.95 }));
disc.position.y = 0.0;
disc.receiveShadow = true;
scene.add(disc);

// Props for climb/mantle/swim.
const wallMat = new THREE.MeshStandardMaterial({ color: '#d8cbb3', roughness: 0.9 });
const wall = new THREE.Mesh(new THREE.BoxGeometry(3, 12, 0.4), wallMat);
wall.receiveShadow = true;
wall.castShadow = true;
scene.add(wall);
const LEDGE_H = 1.6;
const ledge = new THREE.Mesh(new THREE.BoxGeometry(3, LEDGE_H + 2, 2), wallMat);
ledge.receiveShadow = true;
ledge.castShadow = true;
scene.add(ledge);
const water = new THREE.Mesh(
  new THREE.PlaneGeometry(40, 40),
  new THREE.MeshStandardMaterial({ color: '#3f86a6', roughness: 0.15, metalness: 0.0, transparent: true, opacity: 0.72 }),
);
water.rotation.x = -Math.PI / 2;
scene.add(water);

// Character.
let look: CharacterLook = loadLook();
const rig = createCharacter(look);
scene.add(rig.root);

const sim = {
  mode: 'idle' as MoveMode,
  speed: 4.5,
  lean: 0,
  turn: 0,
  climb: 1.5,
  timeScale: 1,
  paused: false,
  travel: true,
  t: 0,
  /** Scripted loops (jump/mantle) keep their own clock. */
  loopT: 0,
  vy: 0,
  shownMode: 'idle' as MoveMode,
  grounded: true,
};

function resetRoot(): void {
  rig.root.position.set(0, 0, 0);
  rig.root.rotation.y = 0;
  sim.loopT = 0;
  sim.vy = 0;
}

function step(dt: number): void {
  sim.t += dt;
  sim.loopT += dt;
  const r = rig.root;
  let mode = sim.mode;
  let speed = sim.speed;
  let vy = 0;
  let grounded = true;
  let climbSpeed = 0;
  const fwd = (d: number) => {
    if (!sim.travel) return;
    r.rotation.y += sim.turn * dt;
    r.position.x -= Math.sin(r.rotation.y) * d;
    r.position.z -= Math.cos(r.rotation.y) * d;
  };
  wall.visible = false;
  ledge.visible = false;
  water.visible = false;
  ground.visible = true;
  disc.visible = !sim.travel || !['walk', 'run', 'bike'].includes(sim.mode);
  switch (sim.mode) {
    case 'idle':
      speed = 0;
      r.position.y = 0;
      break;
    case 'walk':
    case 'run':
    case 'bike':
      r.position.y = 0;
      fwd(speed * dt);
      break;
    case 'jump': {
      // Idle 0.6 s, jump, land, repeat.
      const T = sim.loopT;
      if (T < 0.6) { mode = 'idle'; r.position.y = 0; sim.vy = 0; }
      else {
        if (sim.vy === 0 && r.position.y === 0) sim.vy = 7.2;
        sim.vy -= 22 * dt;
        r.position.y += sim.vy * dt;
        vy = sim.vy;
        grounded = false;
        mode = 'jump';
        if (r.position.y <= 0) { r.position.y = 0; sim.vy = 0; sim.loopT = 0; mode = 'idle'; grounded = true; }
      }
      fwd(speed * 0.4 * dt);
      speed = mode === 'idle' ? 0 : speed * 0.4;
      break;
    }
    case 'fall':
      vy = -7;
      grounded = false;
      r.position.y = 3 + 2 * Math.sin(sim.t * 0.3);
      speed = 1;
      break;
    case 'climb': {
      climbSpeed = sim.climb;
      speed = 0;
      r.position.y += climbSpeed * dt;
      if (r.position.y > 5) r.position.y = 0;
      if (r.position.y < 0) r.position.y = 5;
      wall.visible = true;
      break;
    }
    case 'mantle': {
      // As the engine does it: climb until the hands (0.75 x height) pass the top, then over 0.45 s the root
      // rises to the top (smoothstep over the first 60%) and slides 0.8 m past the wall face (last 55%).
      const T = sim.loopT;
      const top = LEDGE_H;
      const y0 = top - 1.3;
      ledge.visible = true;
      const ss = (a: number, b: number, x: number) => { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k); };
      if (T < 0.9) { mode = 'climb'; climbSpeed = 1.2; r.position.set(0, y0 - 1.08 + T * 1.2, 0); speed = 0; }
      else if (T < 1.35) {
        mode = 'mantle';
        const k = (T - 0.9) / 0.45;
        r.position.y = y0 + (top - y0) * ss(0, 0.6, k);
        r.position.z = -(0.37 + 0.8) * ss(0.45, 1, k);
        speed = 0;
      } else if (T < 2.8) { mode = 'idle'; r.position.set(0, top, -1.17); speed = 0; }
      else { sim.loopT = 0; r.position.set(0, y0 - 1.08, 0); mode = 'climb'; }
      break;
    }
    case 'swim':
      r.position.y = 0;
      water.visible = true;
      fwd(speed * dt);
      break;
  }
  // Props follow the character.
  const yaw = r.rotation.y;
  const fx = -Math.sin(yaw);
  const fz = -Math.cos(yaw);
  const W = 0.37;
  wall.position.set(r.position.x + fx * (W + 0.2), 3, r.position.z + fz * (W + 0.2));
  wall.rotation.y = yaw;
  ledge.position.set(0, LEDGE_H / 2 - 1.0, -(W + 1));
  ledge.rotation.y = 0;
  if (sim.mode === 'mantle') ground.position.y = LEDGE_H - 1.3 - 1.08;
  else ground.position.y = sim.mode === 'climb' ? -10 : 0;
  disc.position.y = ground.position.y;
  water.position.set(r.position.x, r.position.y + 1.25, r.position.z);
  if (sim.mode === 'swim') ground.position.y = -3;

  sim.shownMode = mode;
  sim.grounded = grounded;
  const st: CharacterState = { mode, speed, vy, grounded, climbSpeed, lean: mode === 'bike' ? sim.lean : 0, turnRate: sim.travel ? sim.turn : 0 };
  rig.update(dt, st);
}

// Camera and follow.
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.target.set(0, 1.0, 0);
const lastRoot = new THREE.Vector3();
let camPreset = 'three';
function setCam(p: string | { az: number; el: number; dist: number; y?: number }): void {
  const presets: Record<string, { az: number; el: number; dist: number; y?: number }> = {
    game: { az: 180, el: 24, dist: 6.2, y: 1.2 },
    gamefar: { az: 180, el: 30, dist: 8.5, y: 1.2 },
    front: { az: 0, el: 8, dist: 4.2, y: 1.0 },
    three: { az: 35, el: 12, dist: 4.4, y: 1.0 },
    back: { az: 160, el: 14, dist: 4.4, y: 1.0 },
    side: { az: 90, el: 6, dist: 4.4, y: 1.0 },
    face: { az: 15, el: 6, dist: 1.5, y: 1.55 },
    bike: { az: 60, el: 12, dist: 4.6, y: 0.9 },
  };
  const c = typeof p === 'string' ? presets[p] ?? presets.three : p;
  if (typeof p === 'string') camPreset = p;
  const yaw = rig.root.rotation.y;
  // az is measured from the character's front (0 = looking at its face).
  const a = THREE.MathUtils.degToRad(c.az) + yaw;
  const e = THREE.MathUtils.degToRad(c.el);
  const tgt = rig.root.position.clone().add(new THREE.Vector3(0, c.y ?? 1.0, 0));
  controls.target.copy(tgt);
  camera.position.set(tgt.x - Math.sin(a) * Math.cos(e) * c.dist, tgt.y + Math.sin(e) * c.dist, tgt.z - Math.cos(a) * Math.cos(e) * c.dist);
  controls.update();
  lastRoot.copy(rig.root.position);
}

function follow(): void {
  const d = rig.root.position.clone().sub(lastRoot);
  camera.position.add(d);
  controls.target.add(d);
  lastRoot.copy(rig.root.position);
  // Keep the ground tiling seamless far from the origin.
  ground.position.x = Math.round(rig.root.position.x / 4) * 4;
  ground.position.z = Math.round(rig.root.position.z / 4) * 4;
  disc.position.x = rig.root.position.x;
  disc.position.z = rig.root.position.z;
  const sa = THREE.MathUtils.degToRad(sunAz);
  const se = THREE.MathUtils.degToRad(sunEl);
  sun.position.set(rig.root.position.x - Math.sin(sa) * Math.cos(se) * 10, rig.root.position.y + Math.sin(se) * 10, rig.root.position.z - Math.cos(sa) * Math.cos(se) * 10);
  sun.target.position.copy(rig.root.position);
  lamp.position.set(rig.root.position.x + 1.6, 3.6, rig.root.position.z - 1.2);
  lampPost.position.set(lamp.position.x, 0, lamp.position.z);
}

function setNight(on: boolean): void {
  hemi.intensity = on ? 0.18 : 1.15;
  hemi.color.set(on ? '#5d74a8' : '#cfe3ff');
  hemi.groundColor.set(on ? '#1c1a22' : '#7d6b55');
  sun.intensity = on ? 0.35 : 2.7;
  sun.color.set(on ? '#9fb4e0' : '#fff0da');
  lamp.intensity = on ? 26 : 0;
  lampPost.visible = on;
  skyU.top.value.set(on ? '#0d1730' : '#7fb2e5');
  skyU.bottom.value.set(on ? '#29324a' : '#e9eef0');
  (scene.fog as THREE.Fog).color.set(on ? '#29324a' : '#e9eef0');
}

// Controls panel.
const panel = document.getElementById('controls')!;
function buttonRow(title: string, items: string[], onPick: (v: string) => void, current: () => string): void {
  const h = document.createElement('h2');
  h.textContent = title;
  const row = document.createElement('div');
  row.className = 'row';
  const btns = items.map((it) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = it;
    b.addEventListener('click', () => {
      onPick(it);
      sync();
    });
    row.appendChild(b);
    return b;
  });
  const sync = () => btns.forEach((b, i) => b.setAttribute('aria-pressed', String(items[i] === current())));
  syncers.push(sync);
  panel.append(h, row);
}
function slider(label: string, min: number, max: number, stepV: number, get: () => number, put: (v: number) => void): void {
  const l = document.createElement('label');
  const span = document.createElement('span');
  span.textContent = label;
  const input = document.createElement('input');
  input.type = 'range';
  input.min = String(min);
  input.max = String(max);
  input.step = String(stepV);
  input.value = String(get());
  const out = document.createElement('output');
  out.textContent = get().toFixed(2);
  input.addEventListener('input', () => {
    put(Number(input.value));
    out.textContent = Number(input.value).toFixed(2);
  });
  syncers.push(() => {
    input.value = String(get());
    out.textContent = get().toFixed(2);
  });
  l.append(span, input, out);
  panel.appendChild(l);
}
const syncers: Array<() => void> = [];
const MODES: MoveMode[] = ['idle', 'walk', 'run', 'jump', 'fall', 'climb', 'mantle', 'swim', 'bike'];
const SPEEDS: Partial<Record<MoveMode, number>> = { walk: 4.5, run: 8.5, bike: 9, swim: 1.6, jump: 4.5 };
function setMode(m: MoveMode): void {
  sim.mode = m;
  sim.loopT = 0;
  if (SPEEDS[m] !== undefined) sim.speed = SPEEDS[m]!;
  if (m !== 'mantle' && m !== 'climb' && m !== 'fall') rig.root.position.y = 0;
  if (m === 'mantle') rig.root.position.set(0, LEDGE_H - 2.38, 0);
  syncers.forEach((s) => s());
}
buttonRow('Mode', MODES, (m) => setMode(m as MoveMode), () => sim.mode);
slider('Speed', 0, 12, 0.1, () => sim.speed, (v) => (sim.speed = v));
slider('Lean', -0.6, 0.6, 0.01, () => sim.lean, (v) => (sim.lean = v));
slider('Turn', -2, 2, 0.01, () => sim.turn, (v) => (sim.turn = v));
slider('Climb', -2, 2, 0.05, () => sim.climb, (v) => (sim.climb = v));
slider('Time', 0, 1, 0.05, () => sim.timeScale, (v) => (sim.timeScale = v));
buttonRow('Camera', ['game', 'three', 'front', 'side', 'back', 'face'], (c) => setCam(c), () => camPreset);
let night = false;
buttonRow('Light', ['day', 'night'], (v) => { night = v === 'night'; setNight(night); }, () => (night ? 'night' : 'day'));
buttonRow('Clock', ['play', 'pause', 'step'], (v) => {
  if (v === 'play') sim.paused = false;
  if (v === 'pause') sim.paused = true;
  if (v === 'step') { sim.paused = true; step(1 / 60); }
}, () => (sim.paused ? 'pause' : 'play'));
syncers.forEach((s) => s());

// Customiser.
mountCustomizer(document.getElementById('cust')!, look, (l) => {
  look = l;
  rig.setLook(l);
  saveLook(l);
});

// Resize, loop, stats.
function resize(): void {
  const w = innerWidth;
  const h = innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();
setCam('three');

const stats = document.getElementById('stats')!;
const timer = new THREE.Timer();
timer.connect(document);
let frames = 0;
function frame(): void {
  timer.update();
  const dt = Math.min(timer.getDelta(), 0.1);
  if (!sim.paused) step(dt * sim.timeScale);
  follow();
  controls.update();
  renderer.render(scene, camera);
  if (++frames % 20 === 0) {
    const t = rig.triangles();
    stats.textContent = `tris ${t.visible} (all variants ${t.allVariants}, bike ${t.bike}) · draws ${renderer.info.render.calls} · mode ${sim.shownMode}`;
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Debug hook for scripted screenshots.
const api = {
  rig,
  sim,
  setMode,
  set(p: Partial<{ speed: number; lean: number; turn: number; climb: number; travel: boolean; timeScale: number }>) {
    Object.assign(sim, p);
    syncers.forEach((s) => s());
  },
  setLook(p: Partial<CharacterLook>) {
    look = { ...look, ...p };
    rig.setLook(look);
  },
  resetLook() {
    look = { ...DEFAULT_LOOK };
    rig.setLook(look);
  },
  pause(on = true) {
    sim.paused = on;
    syncers.forEach((s) => s());
  },
  /** Advances the simulation n frames of dt seconds, then renders once. */
  step(n = 1, dt = 1 / 60) {
    for (let i = 0; i < n; i++) step(dt);
    follow();
    renderer.render(scene, camera);
    return { phase: rig.animator.phase, crank: rig.animator.crank, mode: sim.shownMode, y: rig.root.position.y };
  },
  cam: setCam,
  sun(az: number, el = 50) {
    sunAz = az;
    sunEl = el;
  },
  night: setNight,
  clean(on = true) {
    document.body.classList.toggle('clean', on);
  },
  reset: resetRoot,
  /**
   * Contact sheet: renders n frames, `every` sim steps apart, cropped around the centre, into an overlay.
   * Call clearStrip() to remove it.
   */
  strip(n = 8, every = 4, cols = 8, cropW = 0.34, cropH = 0.8, dt = 1 / 60) {
    api.clearStrip();
    const src = renderer.domElement;
    const sw = Math.round(src.width * cropW);
    const sh = Math.round(src.height * cropH);
    const sx = Math.round((src.width - sw) / 2);
    const sy = Math.round((src.height - sh) / 2);
    const rows = Math.ceil(n / cols);
    const out = document.createElement('canvas');
    out.id = 'strip';
    out.width = innerWidth * devicePixelRatio;
    out.height = innerHeight * devicePixelRatio;
    Object.assign(out.style, { position: 'fixed', inset: '0', width: '100%', height: '100%', background: '#fff', zIndex: '10' });
    const g = out.getContext('2d')!;
    g.fillStyle = '#fff';
    g.fillRect(0, 0, out.width, out.height);
    const cellW = out.width / cols;
    const cellH = out.height / rows;
    const k = Math.min(cellW / sw, cellH / sh);
    for (let i = 0; i < n; i++) {
      if (i > 0) for (let j = 0; j < every; j++) step(dt);
      follow();
      controls.update();
      renderer.render(scene, camera);
      const c = i % cols;
      const r = Math.floor(i / cols);
      g.drawImage(src, sx, sy, sw, sh, c * cellW + (cellW - sw * k) / 2, r * cellH + (cellH - sh * k) / 2, sw * k, sh * k);
      g.fillStyle = '#333';
      g.font = `${Math.round(14 * devicePixelRatio)}px system-ui`;
      g.fillText(String(i), c * cellW + 8, r * cellH + 20 * devicePixelRatio);
    }
    document.body.appendChild(out);
    return { phase: rig.animator.phase };
  },
  /**
   * Sheet of cells, each with its own look, mode, warm-up steps and camera; drawn into an overlay grid.
   */
  sheet(
    cells: Array<{ look?: Partial<CharacterLook>; mode?: MoveMode; speed?: number; lean?: number; steps?: number; cam?: string | { az: number; el: number; dist: number; y?: number }; label?: string }>,
    cols = 4,
    cropW = 0.3,
    cropH = 0.9,
  ) {
    api.clearStrip();
    const src = renderer.domElement;
    const sw = Math.round(src.width * cropW);
    const sh = Math.round(src.height * cropH);
    const sx = Math.round((src.width - sw) / 2);
    const sy = Math.round((src.height - sh) / 2);
    const rows = Math.ceil(cells.length / cols);
    const out = document.createElement('canvas');
    out.id = 'strip';
    out.width = innerWidth * devicePixelRatio;
    out.height = innerHeight * devicePixelRatio;
    Object.assign(out.style, { position: 'fixed', inset: '0', width: '100%', height: '100%', background: '#fff', zIndex: '10' });
    const g = out.getContext('2d')!;
    g.fillStyle = '#fff';
    g.fillRect(0, 0, out.width, out.height);
    const cellW = out.width / cols;
    const cellH = out.height / rows;
    const k = Math.min(cellW / sw, cellH / sh);
    cells.forEach((cell, i) => {
      if (cell.look) api.setLook(cell.look);
      if (cell.mode && cell.mode !== sim.mode) { resetRoot(); setMode(cell.mode); }
      if (cell.speed !== undefined) sim.speed = cell.speed;
      if (cell.lean !== undefined) sim.lean = cell.lean;
      for (let j = 0; j < (cell.steps ?? 30); j++) step(1 / 60);
      if (cell.cam) setCam(cell.cam);
      follow();
      controls.update();
      renderer.render(scene, camera);
      const c = i % cols;
      const r = Math.floor(i / cols);
      g.drawImage(src, sx, sy, sw, sh, c * cellW + (cellW - sw * k) / 2, r * cellH + (cellH - sh * k) / 2, sw * k, sh * k);
      g.fillStyle = '#333';
      g.font = `${Math.round(13 * devicePixelRatio)}px system-ui`;
      g.fillText(cell.label ?? String(i), c * cellW + 8, r * cellH + 18 * devicePixelRatio);
    });
    document.body.appendChild(out);
    return true;
  },
  clearStrip() {
    document.getElementById('strip')?.remove();
  },
  info() {
    return { tris: rig.triangles(), weights: { ...rig.animator.weights }, phase: rig.animator.phase, calls: renderer.info.render.calls };
  },
};
(window as unknown as { __char: typeof api }).__char = api;
