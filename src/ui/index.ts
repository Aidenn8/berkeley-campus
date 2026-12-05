/**
 * mountUI: the whole shell around the engine. Title over a live flyover → Play (fade into the follow
 * camera at spawn) → HUD with captions and minimap; pause menu, campus map with fast travel, settings,
 * help, credits, character customiser and photo mode.
 *
 * Pausing: the engine pauses itself on blur, hidden tab, pointer-lock loss and Escape. This shell decides
 * what that means in each mode (the pause menu while playing; nothing on the title, in the customiser or in
 * photo mode, which keep running). Escape is also a "back" key, so when it closes something the pause it
 * triggers is swallowed.
 */
import './style.css';
import type { Engine } from '../engine/types';
import type { Place, World } from '../data/types';
import { foundStore, settingsStore, type Settings, type Store } from '../game/save';
import { PlaceTracker, createFoundPlaces, fastTravel, type FoundPlaces } from '../game/places';
import { planFlyover, runFlyover, type Shot } from './flyover';
import { createCampusMap } from './mapdraw';
import { createHud } from './hud';
import { createBigMap } from './bigmap';
import { createPanel, creditsPage, helpPage, pausePage, settingsPage } from './menus';
import { createTitle } from './title';
import { createCharacterPanel, type CharacterDeps } from './character';
import { createPhotoUI } from './photo';
import { createPigeons } from '../world/pigeons';
import { h, reducedMotion } from './dom';
import { createBerkeleyTimeUI, type BerkeleyTimeUI } from './berkeleyTime';
import { bindAudio, campanileBells, createGameAudio, type GameAudio } from '../game/audio';
import { createScooterChaos, type ChaosUI } from './scooterChaos';
import type { TrafficView } from '../traffic/types';

export type Mode = 'title' | 'entering' | 'play' | 'pause' | 'map' | 'photo' | 'character';

export interface UIOptions {
  root: HTMLElement;
  settings?: Store<Settings>;
  found?: Store<string[]>;
  /** The player's character and the customiser; without it the Character entries are hidden. */
  character?: CharacterDeps | null;
  /** Game sound; made here (silent until the player interacts) when not given. */
  audio?: GameAudio;
  /** Title flyover shots; planned from the world data when not given. */
  shots?: Shot[];
  /** The running traffic (Scooter Chaos links the crowd and the cars to its score). */
  traffic?: TrafficView | null;
}

export interface UI {
  readonly mode: Mode;
  readonly found: FoundPlaces;
  play(): void;
  pause(): void;
  openMap(): void;
  photo(): void;
  character(): void;
  /** Shows a place caption as if the player had just walked in (for screenshots and tests). */
  caption(placeId: string): void;
  readonly audio: GameAudio;
  /** Berkeley Time: calls a class (same as T while playing). */
  readonly berkeleyTime: BerkeleyTimeUI;
  /** Scooter Chaos (same as K while playing). */
  readonly chaos: ChaosUI;
  /** Starts Scooter Chaos from the title or while playing. */
  scooterChaos(): void;
  dispose(): void;
}

export function mountUI(engine: Engine, world: World, opts: UIOptions): UI {
  const root = opts.root;
  const settings = opts.settings ?? settingsStore();
  const found = createFoundPlaces(opts.found ?? foundStore(), world.places);
  const touch = engine.input.isTouch;
  const canvas = engine.renderer.domElement;
  const disposers: (() => void)[] = [];
  let mode: Mode = 'title';

  // Saved settings.
  {
    const s = settings.value;
    if (s.quality && s.quality !== engine.quality) engine.setQuality(s.quality);
    if (s.timeMode === 'fixed') engine.time.setHours(s.hours); else engine.time.setLive();
    engine.setSensitivity(s.sensitivity);
    engine.setInvertY(s.invertY);
  }

  // Layers, back to front.
  const veil = h('div', { class: 'bk-veil' });
  const dimEl = h('div', { class: 'bk-dim' });
  root.append(veil);
  const campus = createCampusMap(world);
  const refreshGold = () => campus.refreshFound(new Set(found.list().map((p) => p.id)));
  refreshGold();
  disposers.push(found.onChange(refreshGold));

  const audio = opts.audio ?? createGameAudio({ settings, bells: campanileBells(world) });
  // Berkeley Time lives in the HUD; the maps ask it where class is (it is created just below).
  let bt: BerkeleyTimeUI | null = null;
  const classTarget = () => bt?.target() ?? null;
  const hud = createHud(root, engine, campus, found, {
    touch, northUp: settings.value.northUp,
    onMap: () => openMap(),
    onPause: () => { engine.setPaused(true); pause(); },
    classTarget,
  });
  const berkeleyTime = createBerkeleyTimeUI(hud.el, root, engine, world, { touch, audio });
  bt = berkeleyTime;
  const chaos = createScooterChaos(hud.el, root, engine, world, {
    touch, traffic: opts.traffic ?? null, rig: opts.character?.rig ?? null, audio,
    soundOn: () => settings.value.sound,
    onLeave: () => leaveChaos(),
  });
  disposers.push(bindAudio(audio, engine, world, () => mode === 'pause' || mode === 'map' || mode === 'character'));
  // Pigeons: the belfry flock takes off when the hour strikes; a few peck on Sproul and scatter.
  const pigeons = createPigeons(engine, world);
  disposers.push(audio.onHour?.(() => pigeons.takeOff()) ?? (() => {}), () => pigeons.dispose());
  const title = createTitle(root, {
    touch,
    play: () => play(),
    character: () => openCharacter(),
    settings: () => openPage(settingsPage({ engine, settings, onNorthUp: (v) => hud.setNorthUp(v), audio })),
    credits: () => openPage(creditsPage(world)),
    chaos: () => { void startChaosFromTitle(); },
  });
  root.append(dimEl);
  const panel = createPanel(root, () => {
    // Backed out of the root page.
    if (mode === 'title') { dim(false); title.show(true); } else if (mode === 'pause') resume(false);
  });
  const bigmap = createBigMap(root, engine, world, campus, found, {
    touch,
    onClose: () => closeMap(true),
    onTravel: (p) => travel(p),
    classTarget,
  });
  const charPanel = opts.character ? createCharacterPanel(root, engine, opts.character, () => closeCharacter()) : null;
  const photoUI = createPhotoUI(root, engine, settings, { touch, world, onDone: () => exitPhoto(true) });
  if (!charPanel) title.el.querySelectorAll('.bk-row').forEach((b) => { if (b.textContent === 'Character') (b.parentElement as HTMLElement).hidden = true; });

  const tracker = new PlaceTracker(world.places);

  // Veil (ink fade) ---------------------------------------------------------------------------------
  let veilA = 0;
  let tweenId = 0;
  let tweening = false;
  const setVeil = (a: number) => { veilA = a; veil.style.opacity = a.toFixed(3); };
  const tweenVeil = (to: number, ms: number) => new Promise<void>((resolve) => {
    const id = ++tweenId;
    const from = veilA;
    const t0 = performance.now();
    const dur = reducedMotion() ? Math.min(ms, 250) : ms;
    tweening = true;
    const step = (now: number) => {
      if (id !== tweenId) { resolve(); return; }
      const k = dur <= 0 ? 1 : Math.min(1, (now - t0) / dur);
      setVeil(from + (to - from) * k * k * (3 - 2 * k));
      if (k < 1) requestAnimationFrame(step);
      else { tweening = false; resolve(); }
    };
    requestAnimationFrame(step);
  });
  const dim = (on: boolean) => {
    dimEl.classList.toggle('is-on', on);
    root.classList.toggle('bk-menu-open', on); // hides captions and hints under menus
  };

  // Flyover --------------------------------------------------------------------------------------
  const shots = opts.shots?.length ? opts.shots : planFlyover(world);
  let stopFly: (() => void) | null = null;
  const startFlyover = (fadeIn: boolean) => {
    stopFly?.();
    stopFly = runFlyover(engine, shots, {
      veil: (a) => { if (mode === 'title' && !tweening) setVeil(a); },
      onShot: (s) => title.shot(s.place),
    }, fadeIn);
  };
  const endFlyover = () => { stopFly?.(); stopFly = null; title.shot(null); };

  // Modes ---------------------------------------------------------------------------------------
  const lock = () => { if (!touch) engine.input.requestPointerLock(); };
  const unlock = () => { if (document.pointerLockElement) document.exitPointerLock(); };

  function toTitle(fadeIn: boolean) {
    mode = 'title';
    engine.keepQuality?.(true); // the flyover keeps the picked quality; it is judged during play
    hud.show(false);
    engine.input.showTouchControls(false);
    engine.input.enabled = false;
    engine.player.enabled = false;
    engine.setPaused(false);
    title.show(true);
    startFlyover(fadeIn);
  }

  function enterPlay() {
    mode = 'play';
    engine.keepQuality?.(false);
    hud.show(true);
    engine.input.enabled = true;
    engine.player.enabled = true;
    engine.setPaused(false);
    engine.input.showTouchControls(touch);
  }

  async function play() {
    if (mode !== 'title') return;
    mode = 'entering';
    lock(); // inside the click / key handler, so the browser allows it
    panel.close();
    dim(false);
    title.show(false);
    await tweenVeil(1, 750);
    endFlyover();
    const s = world.meta.spawn;
    engine.cameraRig.follow();
    engine.cameraRig.setOrbit(s.yaw, 0.18, 6.5);
    engine.player.teleport(s.x, s.z, s.yaw);
    enterPlay();
    hud.hints();
    await tweenVeil(0, 1200);
  }

  function showPauseMenu() {
    panel.open(pausePage({
      touch,
      foundLine: () => `${found.count} of ${found.total} places found`,
      resume: () => resume(true),
      map: () => openMap(),
      photo: () => enterPhoto(),
      settings: () => panel.push(settingsPage({ engine, settings, onNorthUp: (v) => hud.setNorthUp(v), audio })),
      character: () => openCharacter(),
      help: () => panel.push(helpPage(touch)),
      credits: () => panel.push(creditsPage(world)),
      chaos: chaos.active
        ? [{ label: 'Ride again', key: 'R', run: () => { resume(true); chaos.start(); } }, { label: 'Leave Scooter Chaos', run: () => { resume(true); leaveChaos(); } }]
        : [{ label: 'Scooter Chaos', key: 'K', run: () => { resume(true); startChaos(); } }],
      berkeleyTime: chaos.active ? undefined : berkeleyTime.active
        ? { label: 'Skip this class', run: () => { berkeleyTime.cancel(); resume(true); } }
        : { label: 'Berkeley Time', key: 'T', run: () => { resume(true); berkeleyTime.start(); } },
    }));
  }

  function pause() {
    if (mode !== 'play') return;
    mode = 'pause';
    engine.input.enabled = false;
    engine.input.showTouchControls(false);
    dim(true);
    showPauseMenu();
  }

  function resume(withLock: boolean) {
    panel.close();
    dim(false);
    enterPlay();
    if (withLock) lock();
  }

  let mapFrom: 'play' | 'pause' = 'play';
  function openMap() {
    if (mode !== 'play' && mode !== 'pause') return;
    mapFrom = mode;
    mode = 'map';
    engine.setPaused(true);
    engine.input.enabled = false;
    engine.input.showTouchControls(false);
    unlock();
    panel.close();
    hud.show(false);
    dim(true);
    bigmap.open();
  }

  function closeMap(withLock: boolean) {
    if (mode !== 'map') return;
    bigmap.close();
    hud.show(true);
    if (mapFrom === 'pause') { mode = 'pause'; showPauseMenu(); return; }
    dim(false);
    enterPlay();
    if (withLock) lock();
  }

  function travel(p: Place) {
    // No fast travel to class: during Berkeley Time the map shows where to go, and you have to get there.
    if (berkeleyTime.active || chaos.active) return;
    if (!fastTravel(engine.player, p, found)) return;
    bigmap.close();
    dim(false);
    enterPlay();
    lock();
    // Arriving names the place (the landing spot can be just outside a building's area).
    tracker.markCaptioned(p.id, performance.now());
    hud.caption(p);
  }

  function enterPhoto() {
    if (mode !== 'play' && mode !== 'pause') return;
    panel.close();
    dim(false);
    mode = 'photo';
    engine.keepQuality?.(true);
    hud.show(false);
    engine.input.showTouchControls(false);
    unlock();
    engine.player.enabled = false;
    engine.input.enabled = true;
    engine.setPaused(false);
    engine.cameraRig.free();
    photoUI.enter();
  }

  function exitPhoto(withLock: boolean) {
    if (mode !== 'photo') return;
    photoUI.exit();
    engine.cameraRig.follow();
    enterPlay();
    if (withLock) lock();
  }

  let charFrom: 'title' | 'pause' = 'title';
  function openCharacter() {
    if (!charPanel || (mode !== 'title' && mode !== 'pause')) return;
    charFrom = mode;
    if (mode === 'title') { endFlyover(); title.show(false); setVeil(0); }
    panel.close();
    dim(false);
    mode = 'character';
    hud.show(false);
    engine.input.showTouchControls(false);
    engine.input.enabled = false;
    engine.player.enabled = false;
    engine.setPaused(false);
    charPanel.open();
  }

  async function closeCharacter() {
    if (!charPanel || mode !== 'character') return;
    charPanel.close();
    if (charFrom === 'title') {
      setVeil(1);
      toTitle(true);
      return;
    }
    // Back to the pause menu: let one frame run so the follow camera settles behind the player again.
    engine.cameraRig.follow();
    mode = 'pause';
    hud.show(true);
    dim(true);
    showPauseMenu();
    engine.setPaused(false);
    const off = engine.onUpdate(() => { off(); if (mode === 'pause') engine.setPaused(true); });
  }

  function openPage(page: Parameters<typeof panel.open>[0]) {
    if (mode !== 'title') return;
    title.show(false);
    dim(true);
    panel.open(page);
  }

  // Scooter Chaos ---------------------------------------------------------------------------------------
  function startChaos() {
    if (mode !== 'play') return;
    if (berkeleyTime.active) berkeleyTime.cancel();
    chaos.start();
  }
  function leaveChaos() {
    chaos.stop();
    if (mode === 'play') lock();
  }
  async function startChaosFromTitle() {
    if (mode !== 'title') return;
    await play();
    startChaos();
  }

  // Keys and pause events ----------------------------------------------------------------------------
  let swallowUntil = 0;
  disposers.push(engine.input.onKey((code) => {
    if (code === 'Escape') {
      swallowUntil = performance.now() + 300;
      switch (mode) {
        case 'title': if (panel.isOpen) panel.back(); break;
        case 'character': void closeCharacter(); break;
        case 'play': pause(); break;
        case 'pause': panel.back(); break;
        case 'map': closeMap(false); break;
        case 'photo': exitPhoto(false); break;
        default: break;
      }
      return;
    }
    if (code === 'KeyM') {
      if (mode === 'play' || mode === 'pause') openMap();
      else if (mode === 'map') closeMap(true);
    } else if (code === 'KeyP') {
      if (mode === 'play') enterPhoto();
      else if (mode === 'photo') exitPhoto(true);
    } else if (mode === 'play' && chaos.key(code)) {
      // used by Scooter Chaos (ride again, back to campus)
    } else if (code === 'KeyH') {
      // Clean HUD for recording: hides the HUD while playing (photo mode has its own clean view).
      if (mode === 'play' || mode === 'pause') hud.setClean(!hud.clean);
    } else if (code === 'KeyK') {
      if (mode === 'play' && !chaos.active) startChaos();
    } else if (code === 'KeyT') {
      if (mode === 'play' && !chaos.active) berkeleyTime.key();
    } else if (code === 'Enter' && mode === 'title' && !panel.isOpen) {
      const a = document.activeElement;
      if (!a || a === document.body) void play();
    }
  }));
  disposers.push(engine.input.onPause(() => {
    const keepRunning = mode === 'title' || mode === 'character' || mode === 'photo' || mode === 'play';
    if (performance.now() < swallowUntil) { if (keepRunning) engine.setPaused(false); return; }
    if (mode === 'play') pause();
    else if (mode === 'title' || mode === 'character' || mode === 'photo') engine.setPaused(false);
  }));
  const onCanvasClick = () => {
    if (mode === 'play' && !touch && document.pointerLockElement !== canvas) lock();
  };
  canvas.addEventListener('click', onCanvasClick);
  disposers.push(() => canvas.removeEventListener('click', onCanvasClick));

  // Per frame: places, HUD, photo bar ----------------------------------------------------------------
  let acc = 0;
  disposers.push(engine.onUpdate((dt) => {
    if (mode === 'play') {
      acc += dt;
      if (acc >= 0.2) {
        acc = 0;
        const p = engine.player.position;
        const r = tracker.update(p.x, p.z, performance.now());
        const fresh = new Set<string>();
        for (const e of r.entered) if (found.add(e.id)) fresh.add(e.id);
        if (r.caption) hud.caption(r.caption, fresh.has(r.caption.id) ? { count: found.count, total: found.total } : undefined);
      }
    }
    if (mode === 'play' || mode === 'pause' || mode === 'entering') hud.update(dt, mode === 'play');
    if (mode === 'photo') photoUI.update();
    // The class clock only runs while you are actually playing (not paused, in the map, photo mode or a menu).
    berkeleyTime.update(dt, mode === 'play' && !engine.paused);
    chaos.update(dt, mode === 'play' && !engine.paused);
  }));

  toTitle(false);

  return {
    get mode() { return mode; },
    found,
    play: () => { void play(); },
    pause: () => { engine.setPaused(true); pause(); },
    openMap,
    photo: enterPhoto,
    character: openCharacter,
    caption(id) {
      const p = world.places.find((q) => q.id === id);
      if (p) hud.caption(p, found.has(id) ? undefined : { count: found.count, total: found.total });
    },
    audio,
    berkeleyTime,
    chaos,
    scooterChaos: () => { if (mode === 'title') void startChaosFromTitle(); else startChaos(); },
    dispose() {
      endFlyover();
      chaos.dispose();
      for (const d of disposers.splice(0)) d();
      berkeleyTime.dispose();
      if (!opts.audio) audio.dispose();
      hud.dispose();
      bigmap.dispose();
      root.replaceChildren();
    },
  };
}
