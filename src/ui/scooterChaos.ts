/**
 * Scooter Chaos, the mode: you ride an electric scooter through the busiest hour on campus for a timed run and
 * score every bit of slapstick disruption (src/game/scooterChaos.ts).
 *
 * Starting it fixes the clock at a busy hour (the 10:52 class change, or the 17:30 rush in the afternoon),
 * drops you at the busiest spot for it (Upper Sproul, or Telegraph at Bancroft), swaps the player's step for the
 * scooter ride (src/engine/physics/scooter.ts), puts the rider on the scooter (src/character/scooter.ts), and
 * links the crowd (knockdowns, src/traffic/people/knock.ts) and the traffic (src/game/chaosTraffic.ts) to the
 * score. Leaving puts every one of those back: the clock, the walk, the camera, a calm crowd.
 *
 * On screen it is louder than the museum-placard UI: a big score, a combo meter, points popping off people
 * (stacked so they never overlap), speech bubbles, honks over car roofs, stars circling the dazed. A hit
 * punches the camera in (a 4-6 degree FOV kick that eases back) and pulses a soft vignette. Nothing flashes:
 * popups scale and fade, the vignette is mid-tone and eased, at most two pulses a second.
 */
import './scooterChaos.css';
import * as THREE from 'three';
import type { Engine } from '../engine/types';
import type { World } from '../data/types';
import type { PlayerImpl } from '../engine/player';
import type { ControlInput } from '../engine/physics/controller';
import { ScooterRide } from '../engine/physics/scooter';
import type { CharacterRig } from '../character/types';
import { applyRider, buildScooter, makeRiderPose, riderPose, type RiderInput, type ScooterModel } from '../character/scooter';
import type { TrafficView } from '../traffic/types';
import type { PeopleView } from '../traffic/people';
import type { VehicleDebug } from '../traffic/vehicles';
import { ST, type ChaosLink } from '../traffic/people/sim';
import { KP, knockAt, knockBody, type KnockBody, type KnockSample } from '../traffic/people/knock';
import { SPECS } from '../traffic/vehicles/specs';
import type { Store } from '../game/save';
import {
  PULSES_PER_SECOND, ROUND_SECONDS, chaosHour, chaosStore, createChaosRun, formatClock, kickPunch, newPunch, punchDegrees, stackPopups, stepPunch,
  vignetteEnvelope, type Award, type ChaosRecord, type ChaosResult, type ChaosRun, type PopupBox,
} from '../game/scooterChaos';
import { ChaosTraffic, signalNodes, type RiderLike } from '../game/chaosTraffic';
import { createChaosSound, type ChaosSound } from '../game/chaosAudio';
import { button, h } from './dom';
import { createChaosFx } from './chaosFx';

export interface ChaosDeps {
  touch: boolean;
  traffic: TrafficView | null;
  rig: CharacterRig | null;
  audio: { readonly context: AudioContext | null; readonly volume: number; readonly unlocked: boolean } | null;
  soundOn: () => boolean;
  store?: Store<ChaosRecord>;
  /** The end card's "Back to campus". */
  onLeave(): void;
}

export interface ChaosUI {
  readonly active: boolean;
  readonly run: ChaosRun;
  /** Starts (or restarts) a run. */
  start(): void;
  /** Leaves the mode, restoring everything it changed. */
  stop(): void;
  /** Keys while playing; true when used. */
  key(code: string): boolean;
  /** Per frame. `running`: the game is being played (not paused, no menu, map or photo mode). */
  update(dt: number, running: boolean): void;
  dispose(): void;
}

/** Month (1-12) on the Berkeley calendar today. */
function berkeleyMonth(): number {
  try {
    return Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', month: 'numeric' }).format(new Date())) || 6;
  } catch { return new Date().getMonth() + 1; }
}

/** Where a run starts for the chosen hour. */
export function hotspot(world: World, hour: number): { x: number; z: number; yaw: number } {
  const sproul = { x: -150, z: 218, yaw: -0.45 };
  if (hour < 14) return sproul;
  // Telegraph Avenue just south of Bancroft, heading down it (south).
  const t = world.traffic;
  let best: [number, number] | null = null, bd = Infinity;
  for (const e of t?.edges ?? []) {
    if (!e.name || !/telegraph/i.test(e.name)) continue;
    for (const p of e.points) {
      const d = Math.hypot(p[0] - sproul.x, p[1] - (sproul.z + 120));
      if (d < bd) { bd = d; best = [p[0], p[1]]; }
    }
  }
  return best && bd < 400 ? { x: best[0], z: best[1], yaw: Math.PI } : sproul;
}

const MAX_STARS = 32 * 3;
const MAX_FLOAT = 14;

function starGeometry(): THREE.BufferGeometry {
  const s = new THREE.Shape();
  for (let k = 0; k < 10; k++) {
    const a = (k / 10) * Math.PI * 2 + Math.PI / 2, r = k % 2 ? 0.42 : 1;
    const x = Math.cos(a) * r, y = Math.sin(a) * r;
    if (k) s.lineTo(x, y); else s.moveTo(x, y);
  }
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.35, bevelEnabled: false });
  g.translate(0, 0, -0.175);
  g.scale(0.075, 0.075, 0.075);
  return g;
}

interface Floater {
  el: HTMLElement; x: number; y: number; z: number; age: number; life: number; rise: number; on: boolean;
  /** Spawn order (newest stays on its anchor when stacking), measured size (px) and the eased stack lift. */
  seq: number; w: number; h: number; lift: number;
}

export function createScooterChaos(parent: HTMLElement, uiRoot: HTMLElement, engine: Engine, world: World, deps: ChaosDeps): ChaosUI {
  const store = deps.store ?? chaosStore();
  const run = createChaosRun(store);
  const player = engine.player as PlayerImpl;
  const ride = new ScooterRide(player.controller);
  const sound: ChaosSound | null = deps.audio ? createChaosSound(deps.audio, deps.soundOn) : null;
  const people = deps.traffic ? (deps.traffic.people as PeopleView).sim ?? null : null;
  const vdebug = deps.traffic ? (deps.traffic.vehicles.group.userData.debug as VehicleDebug | undefined) ?? null : null;
  const traffic = vdebug && world.traffic
    ? new ChaosTraffic(signalNodes(world.traffic.nodes, world.traffic.edges), (n, e) => vdebug.sim.signals.vehicleLight(n, e))
    : null;
  const link: ChaosLink = { radius: 0.46, air: false, weekday: 3, events: [] };

  // The scooter and the rider's bones -------------------------------------------------------------------
  const scooterMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.15 });
  scooterMat.name = 'scooter';
  const scooter: ScooterModel = buildScooter(scooterMat);
  scooter.group.visible = false;
  let bones: THREE.Bone[] | null = null;
  let body: THREE.Object3D | null = null;
  if (deps.rig) {
    deps.rig.root.traverse((o) => { const sm = o as THREE.SkinnedMesh; if (!bones && sm.isSkinnedMesh) bones = sm.skeleton.bones; });
    body = deps.rig.root.getObjectByName('student-body') ?? null;
  }
  const pose = makeRiderPose();
  const rin: RiderInput = { speed: 0, lean: 0, turnRate: 0, air: false, sinceLand: 9, landHard: 0, wobble: 0, braking: false, drifting: false, t: 0 };

  // Dazed stars: one instanced mesh for everyone.
  const starMat = new THREE.MeshBasicMaterial({ color: 0xffd84a });
  const stars = new THREE.InstancedMesh(starGeometry(), starMat, MAX_STARS);
  stars.name = 'chaos-stars';
  stars.frustumCulled = false;
  stars.count = 0;
  stars.visible = false;
  engine.scene.add(stars);

  // Impact effects in the world (starbursts, dust, lost papers and backpacks).
  const fx = createChaosFx((x, z) => world.heightAt(x, z));
  let trailAcc = 0, lastStop = -9;

  // HUD -----------------------------------------------------------------------------------------------------
  const scoreEl = h('span', { class: 'bk-chaos-score', text: '0' });
  const clockEl = h('span', { class: 'bk-chaos-clock', text: formatClock(ROUND_SECONDS) });
  const multEl = h('span', { class: 'bk-chaos-mult', text: 'x1' });
  const comboEl = h('span', { class: 'bk-chaos-combo' });
  const comboBar = h('i', { class: 'bk-chaos-combo-bar' });
  const comboWrap = h('div', { class: 'bk-chaos-combo-wrap' }, multEl, comboEl, h('div', { class: 'bk-chaos-combo-track' }, comboBar));
  const hud = h('div', { class: 'bk-chaos-hud', attrs: { role: 'status', 'aria-label': 'Scooter Chaos' } },
    h('div', { class: 'bk-chaos-top' }, h('span', { class: 'bk-chaos-kicker', text: 'Scooter Chaos' }), clockEl),
    scoreEl, comboWrap);
  const feed = h('div', { class: 'bk-chaos-feed', attrs: { 'aria-hidden': 'true' } });
  const big = h('div', { class: 'bk-chaos-big', attrs: { 'aria-hidden': 'true' } });
  const key = (k: string, label: string) => h('span', { class: 'bk-chaos-hint-item' }, ...k.split(' ').map((x) => h('kbd', { text: x })), h('span', { text: label }));
  const hint = h('p', { class: 'bk-chaos-hint' }, ...(deps.touch
    ? [h('span', { text: 'Joystick to ride · jump to hop · sprint to drift' })]
    : [key('W', 'ride'), key('S', 'brake'), key('A D', 'steer'), key('Shift', 'drift / boost'), key('Space', 'hop')]));
  const floatLayer = h('div', { class: 'bk-chaos-floats', attrs: { 'aria-hidden': 'true' } });
  // Speed lines at the screen edges while boosting (opacity follows speed; nothing flashes).
  const speedLines = h('div', { class: 'bk-chaos-fx', attrs: { 'aria-hidden': 'true' } });
  // Hit vignette: a soft mid-tone edge darkening that swells and eases away (opacity only, never a blink).
  const vignette = h('div', { class: 'bk-chaos-vignette', attrs: { 'aria-hidden': 'true' } });

  // End card.
  const resHead = h('h2', { class: 'bk-chaos-res-score' });
  const resBest = h('p', { class: 'bk-chaos-res-best' });
  const stat = (label: string) => { const dd = h('dd'); return { el: h('div', {}, h('dt', { text: label }), dd), dd }; };
  const sPeople = stat('People bumped'), sCars = stat('Cars stopped'), sCombo = stat('Best combo'), sJams = stat('Jams'), sChain = stat('Longest chain'), sReds = stat('Red lights');
  const again = button('Ride again', 'bk-button bk-button-primary', () => start());
  const leave = button('Back to campus', 'bk-button bk-button-line', () => deps.onLeave());
  if (!deps.touch) { again.append(h('kbd', { text: 'R' })); leave.append(h('kbd', { text: 'Enter' })); }
  const card = h('div', { class: 'bk-placard bk-chaos-card', attrs: { role: 'dialog', 'aria-label': 'Scooter Chaos result' } },
    h('p', { class: 'bk-chaos-card-kicker', text: 'Chaos report' }), resHead, resBest,
    h('dl', { class: 'bk-chaos-stats' }, sPeople.el, sCars.el, sCombo.el, sJams.el, sChain.el, sReds.el),
    h('p', { class: 'bk-chaos-card-note', text: 'Everyone got back up. Most of them are still muttering.' }),
    h('div', { class: 'bk-chaos-actions' }, again, leave));
  const layer = h('div', { class: 'bk-chaos', attrs: { hidden: '' } }, vignette, speedLines, floatLayer, hud, feed, big, hint, card);
  parent.append(layer);

  // Floating text (points, speech, honks) -------------------------------------------------------------------
  const floats: Floater[] = [];
  for (let k = 0; k < MAX_FLOAT; k++) {
    const el = h('div', { class: 'bk-chaos-float' });
    floatLayer.append(el);
    floats.push({ el, x: 0, y: 0, z: 0, age: 0, life: 1, rise: 0, on: false, seq: 0, w: 60, h: 30, lift: 0 });
  }
  let nextFloat = 0, floatSeq = 0;
  const addFloat = (cls: string, text: string, x: number, y: number, z: number, life: number, rise: number) => {
    // Reuse the oldest.
    let f = floats.find((q) => !q.on);
    if (!f) { f = floats[nextFloat]; nextFloat = (nextFloat + 1) % floats.length; }
    f.el.className = 'bk-chaos-float ' + cls;
    f.el.textContent = text;
    f.x = x; f.y = y; f.z = z; f.age = 0; f.life = life; f.rise = rise; f.on = true;
    f.seq = ++floatSeq; f.lift = 0;
    f.el.style.opacity = '0';
    f.el.style.transform = 'none';
    // Its laid-out size, once (a popup's text never changes while it is up).
    f.w = f.el.offsetWidth || 60; f.h = f.el.offsetHeight || 30;
  };
  const proj = new THREE.Vector3();
  const shown: { f: Floater; sx: number; sy: number; scale: number; fade: number }[] = [];
  const boxes: PopupBox[] = [];
  const placeFloats = (dt: number) => {
    const cam = engine.camera;
    const w = uiRoot.clientWidth || innerWidth, hh = uiRoot.clientHeight || innerHeight;
    shown.length = 0;
    for (const f of floats) {
      if (!f.on) continue;
      f.age += dt;
      if (f.age >= f.life) { f.on = false; f.el.style.opacity = '0'; continue; }
      const d2 = cam.position.distanceToSquared(proj.set(f.x, f.y, f.z));
      proj.set(f.x, f.y + f.rise * Math.min(1, f.age / f.life), f.z).project(cam);
      if (proj.z > 1 || d2 > 120 * 120) { f.el.style.opacity = '0'; continue; }
      const k = f.age / f.life;
      const pop = k < 0.12 ? 0.6 + 0.4 * (k / 0.12) + 0.15 * Math.sin((k / 0.12) * Math.PI) : 1;
      const fade = k > 0.75 ? 1 - (k - 0.75) / 0.25 : 1;
      const near = Math.max(0.65, Math.min(1.25, 14 / Math.sqrt(d2 + 1)));
      shown.push({ f, sx: (proj.x + 1) / 2 * w, sy: (1 - proj.y) / 2 * hh, scale: pop * near, fade });
    }
    // Newest first: it stays on its anchor; older popups are lifted above it, never overlapping.
    shown.sort((a, b) => b.f.seq - a.f.seq);
    boxes.length = 0;
    for (const e of shown) {
      const sc = Math.max(e.scale, 0.85);
      boxes.push({ x: e.sx, y: e.sy, w: e.f.w * sc, h: e.f.h * sc });
    }
    const lifts = stackPopups(boxes, 6);
    const k = 1 - Math.exp(-dt * 16);
    shown.forEach((e, i) => {
      const f = e.f;
      // Eased so a popup glides up when a new one lands under it, instead of jumping.
      f.lift = f.age < dt * 1.5 ? lifts[i] : f.lift + (lifts[i] - f.lift) * k;
      f.el.style.opacity = e.fade.toFixed(3);
      f.el.style.transform = `translate(${e.sx.toFixed(1)}px, ${(e.sy - f.lift).toFixed(1)}px) translate(-50%, -100%) scale(${e.scale.toFixed(3)})`;
    });
  };

  // State ---------------------------------------------------------------------------------------------------
  let active = false;
  let saved: { live: boolean; hours: number; bike: boolean; dist: number; pitch: number; density: number | null } | null = null;
  let origStep: PlayerImpl['step'] | null = null;
  const zeroInput: ControlInput = { moveX: 0, moveY: 0, sprint: false, jumpHeld: false, jumpPressed: false, camYaw: 0 };
  let shake = 0, baseFov = engine.camera.fov, lastFov = engine.camera.fov;
  // Hit punch and vignette: seconds since they started (large = idle) and their strength.
  const punchSt = newPunch();
  let punchDeg = 0, vigT = 9, vigAmp = 0, vigT0 = 9, vigAmp0 = 0, lastPulse = -9;
  let distSm = 6;
  let lastScore = -1, lastClock = '', lastMult = '', lastCombo = -1;
  let bigTimer = 0;
  let rideT = 0;
  let cardShown = false;
  const rider: RiderLike = { x: 0, y: 0, z: 0, vx: 0, vz: 0, onRoad: false };
  const ks: KnockSample = { phase: KP.done, u: 1, t: 0 };
  const kb: KnockBody = { tilt: 0, roll: 0, air: 0, spin: 0 };
  const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), v4 = new THREE.Vector3(), s4 = new THREE.Vector3(0.0, 0, 0);

  const showBig = (text: string, cls = '', secs = 0.9) => {
    big.textContent = text;
    big.className = 'bk-chaos-big is-on ' + cls;
    bigTimer = secs;
  };

  const pushFeed = (a: Award) => {
    const row = h('div', { class: 'bk-chaos-feed-row' }, h('b', { text: `+${a.points}` }), ' ', a.label, a.mult > 1 ? h('span', { text: ` x${a.mult}` }) : null);
    feed.prepend(row);
    while (feed.childElementCount > 5) feed.lastElementChild!.remove();
    setTimeout(() => row.classList.add('is-old'), 1400);
    setTimeout(() => row.remove(), 3200);
  };

  const award = (a: Award | null, at?: { x: number; y: number; z: number }) => {
    if (!a) return;
    pushFeed(a);
    if (at) addFloat(a.points >= 400 ? 'is-points is-big' : 'is-points', `+${a.points}`, at.x, at.y + 2.1, at.z, 1.2, 1.4);
    if (a.combo >= 2 && a.combo % 3 === 1) sound?.play('chime', { mult: a.mult });
    if (/STRIKE|YEET|AIR|GRIDLOCK|RED LIGHT|BUS/.test(a.label)) showBig(a.label, 'is-shout', 1.1);
  };

  function hideCard() {
    if (!cardShown) return;
    cardShown = false;
    card.classList.remove('is-on');
    if (card.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
  }

  function showCard(r: ChaosResult) {
    resHead.textContent = r.score.toLocaleString('en-US');
    resBest.textContent = r.newBest ? (r.previousBest > 0 ? `New best! (was ${r.previousBest.toLocaleString('en-US')})` : 'First run: that is the score to beat.')
      : `Best ${run.record.bestScore.toLocaleString('en-US')}`;
    resBest.classList.toggle('is-new', r.newBest);
    sPeople.dd.textContent = String(r.people);
    sCars.dd.textContent = String(r.cars);
    sCombo.dd.textContent = String(r.bestCombo);
    sJams.dd.textContent = String(r.jams);
    sChain.dd.textContent = r.bestChain > 1 ? `${r.bestChain} people` : '-';
    sReds.dd.textContent = String(r.reds);
    card.classList.add('is-on');
    cardShown = true;
    // Free the mouse for the buttons.
    if (document.pointerLockElement) document.exitPointerLock();
  }

  function start() {
    hideCard();
    const hour = chaosHour(saved && active ? saved.hours : engine.time.getHours(), berkeleyMonth());
    if (!active) {
      saved = {
        live: engine.time.mode === 'live', hours: engine.time.getHours(), bike: player.onBike,
        dist: engine.cameraRig.distance, pitch: engine.cameraRig.pitch, density: null,
      };
      active = true;
      origStep = player.step;
      player.step = (dt: number, input: ControlInput) => {
        const frozen = run.phase === 'countdown';
        ride.step(dt, frozen ? { ...zeroInput, camYaw: input.camYaw } : input);
      };
      layer.hidden = false;
      uiRoot.classList.add('bk-chaos-on');
      if (people) people.chaos = link;
      scooter.group.visible = true;
      player.object.add(scooter.group);
      engine.scene.add(stars);
      engine.scene.add(fx.group);
    }
    engine.time.setHours(hour);
    const spot = hotspot(world, hour);
    player.teleport(spot.x, spot.z, spot.yaw);
    player.setBike(true);
    ride.begin();
    ride.speed = 0;
    engine.cameraRig.setOrbit(spot.yaw, 0.16, 6);
    distSm = 6;
    link.events.length = 0;
    run.start();
    lastScore = -1; lastClock = ''; lastMult = ''; lastCombo = -1;
    feed.replaceChildren();
    for (const f of floats) { f.on = false; f.el.style.opacity = '0'; }
    showBig('3', 'is-count', 1);
    sound?.play('beep');
  }

  function stop() {
    if (!active) return;
    active = false;
    hideCard();
    run.cancel();
    if (origStep) player.step = origStep;
    origStep = null;
    if (people) people.chaos = null;
    scooter.group.removeFromParent();
    scooter.group.visible = false;
    stars.count = 0;
    stars.visible = false;
    stars.removeFromParent();
    fx.clear();
    fx.group.removeFromParent();
    speedLines.style.opacity = '0';
    layer.hidden = true;
    uiRoot.classList.remove('bk-chaos-on');
    big.className = 'bk-chaos-big';
    // Back to walking from where the ride ended, at the clock and camera from before.
    const p = player.position;
    player.setBike(false);
    if (saved?.bike) player.setBike(true);
    player.teleport(p.x, p.z, player.yaw);
    if (saved) {
      if (saved.live) engine.time.setLive(); else engine.time.setHours(saved.hours);
      engine.cameraRig.setOrbit(engine.cameraRig.yaw, saved.pitch, saved.dist);
    }
    saved = null;
    if (Math.abs(engine.camera.fov - lastFov) < 1e-3) { engine.camera.fov = baseFov; engine.camera.updateProjectionMatrix(); }
    shake = 0; punchSt.level = 0; punchSt.rising = false; vigT = 9;
    vignette.style.opacity = '0';
  }

  // Per frame ---------------------------------------------------------------------------------------------
  function updateStars() {
    if (!people) return;
    let n = 0;
    const t = performance.now() / 1000;
    for (let i = 0; i < people.n && n < MAX_STARS; i++) {
      if (people.state[i] !== ST.knock) continue;
      knockAt(people.kSev[i], people.seed[i], people.kT[i], ks);
      const sitting = ks.phase === KP.sit, lying = ks.phase === KP.down;
      const stumble = ks.phase === KP.stumble && ks.u > 0.3;
      if (!sitting && !lying && !stumble) continue;
      knockBody(people.kSev[i], people.seed[i], ks, people.kSpin[i], kb);
      const hgt = people.height[i], yaw = people.yaw[i];
      const fx = Math.sin(yaw), fz = Math.cos(yaw);
      // Head: along the back when lying, over the shoulders when sitting.
      const tilt = kb.tilt + (sitting && kb.tilt < 0.3 ? 0.22 : 0);
      const hip = lying || kb.tilt > 0.3 ? 0.14 * hgt : sitting ? 0.16 : 0.85 * hgt;
      const back = 0.75 * hgt * Math.sin(tilt), up = 0.75 * hgt * Math.cos(tilt);
      const hx = people.x[i] + fx * back, hy = people.y[i] + hip + up + 0.28, hz = people.z[i] + fz * back;
      for (let k = 0; k < 3 && n < MAX_STARS; k++) {
        const a = t * 4.2 + (k * Math.PI * 2) / 3 + people.seed[i] * 6;
        v4.set(hx + Math.cos(a) * 0.24, hy + 0.04 * Math.sin(a * 2), hz + Math.sin(a) * 0.24);
        q4.setFromAxisAngle(s4.set(0, 1, 0), -a * 1.7);
        m4.compose(v4, q4, s4.set(1, 1, 1));
        stars.setMatrixAt(n++, m4);
      }
    }
    stars.count = n;
    stars.visible = n > 0;
    if (n) stars.instanceMatrix.needsUpdate = true;
  }

  function onRoad(x: number, z: number): boolean {
    return people ? people.roads.inside(x, z) : false;
  }

  function refreshHud() {
    if (run.score !== lastScore) {
      if (lastScore >= 0 && run.score > lastScore) { scoreEl.classList.remove('is-bump'); void scoreEl.offsetWidth; scoreEl.classList.add('is-bump'); }
      lastScore = run.score;
      scoreEl.textContent = run.score.toLocaleString('en-US');
    }
    const c = run.phase === 'countdown' ? formatClock(ROUND_SECONDS) : formatClock(run.left);
    if (c !== lastClock) { lastClock = c; clockEl.textContent = c; clockEl.classList.toggle('is-urgent', run.phase === 'running' && run.left <= 10); }
    const m = `x${run.mult}`;
    if (m !== lastMult) { lastMult = m; multEl.textContent = m; }
    if (run.combo !== lastCombo) {
      lastCombo = run.combo;
      comboEl.textContent = run.combo >= 2 ? `${run.combo} combo` : '';
      comboWrap.classList.toggle('is-on', run.combo >= 2);
    }
    comboBar.style.transform = `scaleX(${run.comboLeft.toFixed(3)})`;
  }

  function update(dt: number, running: boolean) {
    if (!active) return;
    rideT += dt;
    if (!player.onBike) player.setBike(true);
    // Run clock and its events.
    for (const e of run.update(dt, !running)) {
      if (e.type === 'count') { showBig(String(e.n), 'is-count', 1); sound?.play('beep'); }
      else if (e.type === 'go') { showBig('GO!', 'is-go', 0.8); sound?.play('go'); }
      else if (e.type === 'tick') { sound?.play('beep'); }
      else if (e.type === 'end') { showBig('TIME!', 'is-shout', 1.2); sound?.play('fanfare'); showCard(e.result); }
    }
    const p = player.position, v = player.controller.velocity;
    // The crowd: hits, close shaves, shouts.
    link.air = ride.air;
    const scoring = run.phase === 'running' && running;
    for (const e of link.events) {
      if (e.type === 'shout') { addFloat(e.onlooker ? 'is-speech is-small' : 'is-speech', e.word ?? 'HEY!', e.x, e.y + 2.0, e.z, 1.7, 0.35); continue; }
      if (e.type === 'hit') {
        sound?.play('bonk', { sev: e.sev });
        if (e.air) sound?.play('boing');
        shake = Math.min(1, shake + 0.25 + 0.4 * e.sev);
        // Camera punch-in (a chain's later pins do not re-punch), and a vignette pulse at most twice a second.
        if (e.chain === 0) { kickPunch(punchSt); punchDeg = punchSt.level > 0.01 ? Math.max(punchDeg, punchDegrees(e.sev)) : punchDegrees(e.sev); }
        if (rideT - lastPulse >= 1 / PULSES_PER_SECOND) { lastPulse = rideT; vigT0 = vigT; vigAmp0 = vigAmp; vigT = 0; vigAmp = 0.55 + 0.45 * e.sev; }
        fx.hit(e.x, e.y, e.z, v.x, v.z, e.sev, rideT);
        // Hit-stop on the rider's own hits (not every pin down a chain), at most a few a second.
        if (e.chain === 0 && rideT - lastStop > 0.35) { lastStop = rideT; engine.hitStop?.(0.06 + 0.02 * e.sev); }
      }
      if (scoring) award(run.add({ kind: e.type, sev: e.sev, air: e.air, crowd: e.crowd, chain: e.chain, bike: e.bike }), e);
    }
    link.events.length = 0;
    // The road.
    if (traffic && vdebug && running) {
      rider.x = p.x; rider.y = p.y; rider.z = p.z; rider.vx = v.x; rider.vz = v.z; rider.onRoad = onRoad(p.x, p.z);
      const fr = traffic.update(dt, rider, vdebug.sim.vehicles, vdebug.sim.parkedNear(p.x, p.z, 10), (k) => SPECS[k as keyof typeof SPECS] ?? null);
      for (const hk of fr.honks) {
        addFloat(hk.bus ? 'is-honk is-bus' : 'is-honk', 'HONK!', hk.x, hk.y + 0.4, hk.z, 1.1, 0.6);
        sound?.play(hk.bus ? 'honkBus' : 'honk');
      }
      if (fr.bump) {
        ride.bounce(fr.bump.nx, fr.bump.nz, fr.bump.strength);
        sound?.play('bonk', { sev: 0.9 });
        shake = Math.min(1, shake + 0.6);
        addFloat('is-speech is-small', 'OOF', p.x, p.y + 2.1, p.z, 1, 0.4);
      }
      if (scoring) for (const e of fr.events) award(run.add(e), e.kind === 'carBump' && fr.bump ? fr.bump : { x: p.x, y: p.y, z: p.z });
    }
    // Ride feel: landings and bonks.
    const ev = ride.events;
    if (ev.landed > 0) {
      rin.sinceLand = 0;
      rin.landHard = Math.min(1, ev.landed / 0.8);
      if (ev.landed > 0.55) { shake = Math.min(1, shake + 0.3); if (ev.landed > 0.8) sound?.play('boing'); }
    } else rin.sinceLand += dt;
    if (ev.bonk > 0) { shake = Math.min(1, shake + 0.4); sound?.play('bonk', { sev: 0.7 }); }

    // Rider on the scooter (after the animator ran in player.sync).
    const st = player.state;
    rin.speed = ride.speed; rin.lean = st.lean; rin.turnRate = st.turnRate; rin.air = ride.air;
    rin.wobble = ride.wobble / 0.9; rin.drifting = ride.drifting; rin.t = rideT;
    rin.braking = ride.speed > 1 && ride.events.landed === 0 && (engine.input as unknown as { held?: (a: string) => boolean }).held?.('back') === true;
    riderPose(rin, pose);
    if (bones && body) applyRider(bones, body, scooter, pose);
    else scooter.lean.quaternion.setFromEuler(new THREE.Euler(0, 0, -st.lean));
    const wheelA = (ride.speed / 0.105) * dt;
    scooter.frontWheel.rotation.x -= wheelA;
    scooter.rearWheel.rotation.x -= wheelA;
    scooter.steer.quaternion.setFromAxisAngle(scooter.steerAxis, Math.max(-0.5, Math.min(0.5, st.turnRate * 0.09)));

    // Camera: lower and wider with speed, a gentle shake on impacts.
    const cam = engine.camera;
    if (Math.abs(cam.fov - lastFov) > 1e-3) baseFov = cam.fov; // the engine set a new base (resize)
    const k = Math.min(1, ride.speed / 11);
    vigT += dt; vigT0 += dt;
    const punch = stepPunch(punchSt, dt);
    cam.fov = baseFov + 9 * k - punchDeg * punch;
    cam.updateProjectionMatrix();
    lastFov = cam.fov;
    // The previous pulse keeps fading under a new one, so the edge never drops and swells again in a frame.
    vignette.style.opacity = Math.max(vigAmp * vignetteEnvelope(vigT), vigAmp0 * vignetteEnvelope(vigT0)).toFixed(3);
    if (engine.cameraRig.mode === 'follow' && running) {
      distSm += (5.6 + 2.2 * k - distSm) * (1 - Math.exp(-dt * 2));
      // The punch also dollies in a little, so the hit fills more of the frame.
      engine.cameraRig.setOrbit(engine.cameraRig.yaw, engine.cameraRig.pitch, distSm - 1.1 * punch);
      if (shake > 0.001) {
        const a = shake * shake * 0.09;
        cam.position.x += (Math.random() - 0.5) * a;
        cam.position.y += (Math.random() - 0.5) * a;
        cam.position.z += (Math.random() - 0.5) * a;
      }
    }
    shake = Math.max(0, shake - dt * 2.6);

    // Boost: dust kicked up behind the rear wheel and speed lines at the edges.
    const boost = Math.min(1, Math.max(0, (ride.speed - 9.5) / 2.5));
    const yawR = player.yaw;
    fx.ribbon(p.x + Math.sin(yawR) * 0.5, p.y + 0.02, p.z + Math.cos(yawR) * 0.5, boost > 0 && !ride.air ? boost : 0);
    if (boost > 0 && !ride.air) {
      // A few specks of grit flicked up off the rear wheel along with the dust ribbon.
      trailAcc += dt * (10 + 14 * boost);
      const yaw = player.yaw;
      const bx = Math.sin(yaw), bz = Math.cos(yaw);
      while (trailAcc >= 1) {
        trailAcc -= 1;
        const side = (Math.random() - 0.5) * 1.4, back = 1.2 + Math.random() * 2.2 * (0.6 + boost);
        fx.grit(p.x + bx * 0.5 + (Math.random() - 0.5) * 0.12, p.y + 0.06, p.z + bz * 0.5 + (Math.random() - 0.5) * 0.12,
          bx * back + bz * side, 1.2 + Math.random() * 1.8, bz * back - bx * side, 0.035 + Math.random() * 0.05);
      }
    } else trailAcc = 0;
    if (ev.landed > 0.4) {
      for (let k = 0; k < 2; k++) fx.dust(p.x + (Math.random() - 0.5) * 0.6, p.y + 0.1, p.z + (Math.random() - 0.5) * 0.6, 0.45, 0.4);
      for (let k = 0; k < 14; k++) {
        const a = Math.random() * Math.PI * 2, sp = 1 + Math.random() * 1.5;
        fx.grit(p.x, p.y + 0.05, p.z, Math.cos(a) * sp, 0.8 + Math.random() * 1.2, Math.sin(a) * sp, 0.035 + Math.random() * 0.04);
      }
    }
    speedLines.style.opacity = (boost * 0.85).toFixed(3);
    fx.update(dt, cam);
    updateStars();
    placeFloats(dt);
    if (bigTimer > 0) { bigTimer -= dt; if (bigTimer <= 0) big.classList.remove('is-on'); }
    hint.classList.toggle('is-on', run.phase === 'countdown' || (run.phase === 'running' && run.left > ROUND_SECONDS - 9));
    refreshHud();
  }

  return {
    get active() { return active; },
    run,
    start,
    stop,
    key(code) {
      if (!active) return false;
      if (code === 'KeyR' && (run.phase === 'done' || cardShown)) { start(); return true; }
      if (code === 'Enter' && cardShown) { deps.onLeave(); return true; }
      return false;
    },
    update,
    dispose() {
      stop();
      sound?.dispose();
      scooter.dispose();
      scooterMat.dispose();
      stars.geometry.dispose();
      starMat.dispose();
      stars.removeFromParent();
      fx.dispose();
      layer.remove();
    },
  };
}
