/**
 * createEngine: renderer + quality tiers, time of day, sky/env, post, input, physics, player and camera,
 * wired into one frame loop. See src/engine/types.ts for the contract.
 */
import * as THREE from 'three';
import type { CreateEngine, Engine, EngineOptions, FrameStats, Quality } from './types';
import type { World } from '../data/types';
import type { CharacterRig } from '../character/types';
import { TIERS, detectDevice, dprFor, dprRange, pickQuality, requireWebGL2, type DeviceInfo } from './quality';
import { ResolutionController } from './adaptive';
import { clampDt, createTimeControl } from './time';
import { createEnv, type EngineEnvUniforms } from './env';
import { createPost, type Post } from './post';
import { createInput } from './input';
import { createPhysics, type ControlInput } from './physics';
import { createPlayer } from './player';
import { createCameraRig, type CameraRigImpl, type FollowTarget, type RigInput } from './camera';

const LOOK_RAD_PER_PX = 0.0024;

export interface EngineInternals {
  /** What auto quality was picked from. */
  readonly device: DeviceInfo;
  /** EnvUniforms plus uLightDir (direction of env.sun: the sun by day, the moon at night). */
  readonly envUniforms: EngineEnvUniforms;
  /** The camera rig with its extras (setOrbit, snap, yaw/pitch/distance). */
  readonly cameraRig: CameraRigImpl;
  /** Pixel ratio the scene renders at right now (adaptive resolution moves it inside the tier's range). */
  readonly pixelRatio: number;
  /**
   * Adaptive resolution on (default) or off: off renders at the tier's cap, or at `fixedDpr` when given, for
   * fixed-size benches.
   */
  setAdaptiveResolution(on: boolean, fixedDpr?: number): void;
  /**
   * Bench only: runs `n` frames back to back outside the display loop (simulated 60 Hz clock), each waited out on
   * the GPU with a one-pixel read, and returns each frame's milliseconds (CPU to submit, and to GPU done). Free of
   * vsync rounding, so A/B toggles show their real cost.
   */
  timeFrames(n: number): { cpu: number[]; total: number[] };
  /** Bench only: stops (true) or restarts the display loop, so a second tab's bench has the GPU to itself. */
  suspend(on: boolean): void;
}

const LOWER: Record<Quality, Quality> = { high: 'medium', medium: 'low', low: 'low' };
/**
 * Decision windows in a row clearly too slow (under ~43 fps) at the lowest pixel ratio before auto quality steps
 * down: about seven seconds of it. A hot laptop at 50 fps in the heaviest views keeps its tier.
 */
const TIER_DROP_WINDOWS = 6;
/** Longest a quality switch holds the picture while its shaders are built. */
const HOLD_MAX_MS = 4000;

export const createEngine: CreateEngine = async (canvas: HTMLCanvasElement, world: World, opts: EngineOptions = {}): Promise<Engine> => {
  const win = canvas.ownerDocument?.defaultView ?? window;
  const device = detectDevice(win);
  let quality: Quality = opts.quality ?? pickQuality(device);
  let tier = TIERS[quality];
  // Auto quality (nothing chosen in settings) may step down a tier if even the lowest resolution can't hold
  // the frame rate; a quality the player picks is kept.
  let autoQuality = opts.quality === undefined;
  // Set by the UI while nobody is playing (title flyover, photo mode): auto quality is judged during play only.
  let qualityKept = false;
  // A quality switch waiting for its shaders: the switch's number (0: none) and the picture held meanwhile.
  let holding = 0;
  let holdGen = 0;
  let holdEl: HTMLCanvasElement | null = null;

  const gl = requireWebGL2(canvas, {
    antialias: quality === 'low', // medium/high use MSAA in the post target instead
    alpha: false,
    depth: true,
    stencil: false,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: false,
  });
  const renderer = new THREE.WebGLRenderer({ canvas, context: gl });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.enabled = tier.shadows;
  renderer.info.autoReset = false;
  // Reading back every shader's log costs the first frame three waits per program; only worth it while developing.
  renderer.debug.checkShaderErrors = import.meta.env.DEV;
  renderer.setClearColor(0x000000, 1);

  const scene = new THREE.Scene();
  scene.name = 'Berkeley';
  const camera = new THREE.PerspectiveCamera(62, 1, 0.25, 40000);
  camera.name = 'main camera';

  const time = createTimeControl();
  const envSys = createEnv(scene, world.meta.origin);
  envSys.applyTier(tier);
  const physics = createPhysics(world);
  const player = createPlayer(physics, scene);
  const cameraRig = createCameraRig(camera, physics, (x, z) => world.heightAt(x, z));
  const input = createInput(canvas, { win });

  let post: Post | null = null;
  let width = 1, height = 1;
  let paused = false;
  /** Hit-stop: seconds of near-frozen simulation left (a game impact beat). */
  let stopLeft = 0;
  let sensitivity = 1;
  let invertY = false;
  let running = false;
  let disposed = false;
  let firstFrameDone = false;
  let lastMs = -1;
  let engineTime = 0;
  const updateFns = new Set<(dt: number, t: number) => void>();
  // Snapshot of updateFns for the frame loop, rebuilt only when the set changes (no per-frame array).
  let updateList: ((dt: number, t: number) => void)[] = [];
  let updateDirty = false;
  let adaptiveOn = true;
  let fixedDpr = 0;
  let deviceDpr = win.devicePixelRatio || 1;
  const makeRes = () => new ResolutionController(dprRange(quality, deviceDpr));
  let res = makeRes();
  let renderDpr = res.value;
  const stats: FrameStats = { fps: 0, drawCalls: 0, triangles: 0 };
  // The character's skeletons: their bone textures are uploaded before the passes (see uploadBones).
  let skeletons: { sk: THREE.Skeleton; root: THREE.Object3D }[] = [];
  let bonesOpen = false;
  let fpsFrames = 0, fpsStart = -1;

  // Pausing: losing focus, hiding the tab, losing pointer lock or pressing Escape pauses the game; the UI
  // resumes it with setPaused(false).
  input.onPause(() => setPaused(true));

  /** Pixel ratio to render at: the adaptive controller's pick, or the tier's cap when adaptivity is off. */
  const targetDpr = () => (adaptiveOn ? res.value : fixedDpr > 0 ? fixedDpr : dprFor(quality, deviceDpr));

  /**
   * A new render pixel ratio. With the post chain only its targets change size: the canvas keeps the tier's
   * cap and the final pass scales the scene up to it (resizing a canvas stalls the page for ~100 ms, so
   * adaptive changes never touch it). Without post the canvas itself is the target.
   */
  function applyDpr(dpr: number) {
    renderDpr = dpr;
    if (post) { post.setSize(width, height, dpr); return; }
    renderer.setPixelRatio(dpr);
    renderer.setSize(width, height, false);
  }

  function resize() {
    const w = canvas.clientWidth || win.innerWidth || 1;
    const h = canvas.clientHeight || win.innerHeight || 1;
    // Another screen (window moved to a different display): new resolution range.
    const d = win.devicePixelRatio || 1;
    if (d !== deviceDpr) { deviceDpr = d; res = makeRes(); }
    width = w; height = h;
    camera.aspect = w / h;
    // Portrait phones: widen the vertical field of view so the player doesn't fill the frame.
    camera.fov = camera.aspect < 1 ? 62 + (1 - camera.aspect) * 26 : 62;
    camera.updateProjectionMatrix();
    renderDpr = targetDpr();
    renderer.setPixelRatio(tier.post ? dprFor(quality, deviceDpr) : renderDpr);
    renderer.setSize(w, h, false);
    post?.setSize(w, h, renderDpr);
    res.reset();
  }

  function rebuildPost() {
    post?.dispose();
    post = tier.post ? createPost(renderer, scene, camera, tier, width, height, renderDpr) : null;
  }

  let ro: ResizeObserver | null = null;
  if (typeof ResizeObserver !== 'undefined') {
    ro = new ResizeObserver(() => resize());
    ro.observe(canvas);
  }
  const onWinResize = () => resize();
  win.addEventListener('resize', onWinResize);
  // Losing the GPU context (phones under memory pressure): pause through the UI so the player sees the pause
  // menu instead of a frozen frame. three.js rebuilds its resources if the context comes back.
  const onLost = (e: Event) => { e.preventDefault(); setPaused(true); input.forcePause(); };
  canvas.addEventListener('webglcontextlost', onLost);
  // The restored context starts with an empty sky reflection: build it again on the next frame.
  const onRestored = () => { envSys.invalidateEnvMap(); res.reset(30); };
  canvas.addEventListener('webglcontextrestored', onRestored);
  resize();
  rebuildPost();

  // Start at the world spawn.
  const spawn = world.meta.spawn;
  player.teleport(spawn.x, spawn.z, spawn.yaw);
  const followTarget: FollowTarget = { position: player.position, yaw: player.yaw, speed: 0, onBike: false };
  const syncTarget = () => {
    followTarget.yaw = player.yaw;
    followTarget.speed = player.state.speed;
    followTarget.onBike = player.onBike;
    return followTarget;
  };
  // Teleports (fast travel) also bring the camera along at once.
  const rawTeleport = player.teleport;
  let teleported = false;
  player.teleport = (x: number, z: number, yaw?: number) => {
    teleported = true;
    rawTeleport(x, z, yaw);
    cameraRig.snap(syncTarget());
  };
  cameraRig.snap(syncTarget());

  const look = { x: 0, y: 0 };
  const move = { x: 0, y: 0 };
  const rigIn: RigInput = { lookX: 0, lookY: 0, zoom: 0, moveX: 0, moveY: 0, moveZ: 0, fast: false };
  const control: ControlInput = { moveX: 0, moveY: 0, sprint: false, jumpHeld: false, jumpPressed: false, camYaw: 0 };

  function simulate(dt: number, nowMs: number) {
    input.consumeLook(look);
    const sens = LOOK_RAD_PER_PX * sensitivity;
    rigIn.lookX = look.x * sens;
    rigIn.lookY = look.y * sens * (invertY ? -1 : 1);
    rigIn.zoom = input.consumeZoom();
    input.move(move);
    const free = cameraRig.mode === 'free';
    rigIn.moveX = free ? move.x : 0;
    rigIn.moveY = free ? move.y : 0;
    rigIn.moveZ = free ? (input.held('jump') ? 1 : 0) - (input.held('down') ? 1 : 0) : 0;
    rigIn.fast = free && input.held('sprint');

    const drive = cameraRig.mode === 'follow' && player.enabled && input.enabled;
    const bikePressed = input.consumePressed('bike');
    const jumpPressed = input.consumePressed('jump');
    if (drive && bikePressed) player.setBike(!player.onBike);
    control.moveX = drive ? move.x : 0;
    control.moveY = drive ? move.y : 0;
    control.sprint = drive && input.held('sprint');
    control.jumpHeld = drive && input.held('jump');
    control.jumpPressed = drive && jumpPressed;
    control.camYaw = cameraRig.yaw;
    player.step(dt, control);
    player.sync(dt);

    const idleLook = nowMs - input.lastLookAt;
    const autoFollow = player.onBike ? idleLook > 900 : input.isTouch && idleLook > 1500;
    cameraRig.update(dt, rigIn, syncTarget(), autoFollow);
  }

  /** Adaptive resolution: feed the frame interval, apply a new pixel ratio when one is due. */
  function adapt(frameMs: number, nowMs: number) {
    if (!adaptiveOn) return;
    const next = res.update(frameMs, nowMs);
    if (next !== null) { applyDpr(next); return; }
    if (autoQuality && !qualityKept && quality !== 'low' && res.strugglingAtMin >= TIER_DROP_WINDOWS) changeQuality(LOWER[quality]);
  }

  /**
   * three updates a skeleton's bone texture while it draws the mesh, i.e. in the middle of a pass; on tile GPUs
   * (phones, Apple silicon) that upload ends the pass and the whole target goes to memory and back. Here the
   * bones are computed and uploaded before rendering, and the renderer's own update is skipped.
   */
  function uploadBones() {
    for (const { sk, root } of skeletons) {
      root.updateMatrixWorld(true);
      if (!sk.boneTexture) sk.computeBoneTexture();
      bonesOpen = true;
      sk.update();
      bonesOpen = false;
      if (sk.boneTexture) renderer.initTexture(sk.boneTexture);
    }
  }

  /**
   * Asks for the scene's shaders without waiting for them, so the driver builds them side by side; on first use each
   * would be built and waited for in turn. The programs depend on the target drawn into (colour space, tone mapping).
   * `shown`: only what is visible now.
   */
  function warmShaders(shown: boolean) {
    const s = shown ? { traverse: (f: (o: THREE.Object3D) => void) => scene.traverseVisible(f), traverseVisible: () => {} } as unknown as THREE.Scene : scene;
    const prev = renderer.getRenderTarget();
    renderer.setRenderTarget(post?.target ?? null);
    try { renderer.compile(s, camera, scene); } catch (err) { console.warn('shaders are built on first use', err); }
    renderer.setRenderTarget(prev);
  }

  /** Draws the scene as it stands (no simulation). */
  function draw(dt: number) {
    uploadBones();
    if (!firstFrameDone) warmShaders(true);
    renderer.info.reset();
    if (post) post.render(dt, engineTime);
    else renderer.render(scene, camera);
  }

  /**
   * Keeps the picture on screen while a quality switch's shaders are built: draws the current view once more (its
   * programs exist) and copies it into a plain canvas laid over the view. The copy has to happen in the same task
   * as the draw: once the frame is shown the WebGL drawing buffer is gone.
   */
  function holdPicture() {
    if (holdEl) return; // a second quick switch: the picture from before the first is still up
    draw(0);
    const el = canvas.ownerDocument.createElement('canvas');
    el.width = canvas.width;
    el.height = canvas.height;
    el.setAttribute('aria-hidden', 'true');
    el.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;display:block;pointer-events:none';
    const ctx = el.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(canvas, 0, 0);
    canvas.after(el);
    holdEl = el;
  }

  /**
   * After a quality switch: asks for every shader the new tier needs (hidden things included) and waits for the
   * driver to build them side by side, without drawing. Built on first draw instead, they froze the page for most
   * of a second and then stuttered at every new sight until all were built.
   */
  function waitForShaders() {
    const gen = ++holdGen;
    holding = gen;
    const release = () => {
      if (holding !== gen || disposed) return;
      holding = 0;
      lastMs = -1;
      res.reset();
    };
    const prev = renderer.getRenderTarget();
    renderer.setRenderTarget(post?.target ?? null);
    let ready: Promise<unknown> = Promise.resolve();
    try { ready = renderer.compileAsync(scene, camera, scene); } catch (err) { console.warn('shaders are built on first use', err); }
    renderer.setRenderTarget(prev);
    ready.then(release, release);
    // Whatever the driver does, the picture never stays still for long.
    setTimeout(release, HOLD_MAX_MS);
  }

  function frame(nowMs: number) {
    if (disposed) return;
    const realDt = lastMs < 0 ? 1 / 60 : clampDt((nowMs - lastMs) / 1000);
    if (lastMs >= 0 && !holding) adapt(nowMs - lastMs, nowMs);
    lastMs = nowMs;
    // A hit-stop slows the world to a crawl for a few frames (never to zero: physics divides by dt).
    const dt = stopLeft > 0 && !paused ? realDt * 0.04 : realDt;
    if (stopLeft > 0) stopLeft -= realDt;
    engineTime += dt;

    if (!paused) simulate(dt, nowMs);
    else {
      player.sync(0);
      if (cameraRig.mode === 'scripted') cameraRig.update(dt, rigIn, syncTarget(), false);
    }

    envSys.update(time.instant(), camera, player.position, engineTime, dt);
    envSys.updateEnvMap(renderer, nowMs);
    // Very close camera (backed against a wall): hide the player instead of filling the screen with it.
    if (cameraRig.mode !== 'follow') player.object.visible = true;
    else if (cameraRig.distance < 0.8) player.object.visible = false;
    else if (cameraRig.distance > 1.0) player.object.visible = true;
    post?.setNight(envSys.env.night);
    if (updateDirty) { updateList = [...updateFns]; updateDirty = false; }
    for (const fn of updateList) fn(dt, engineTime);

    // Still building a quality switch's shaders: the held picture stays up and nothing is drawn.
    if (holding) return;
    draw(dt);
    if (holdEl) { holdEl.remove(); holdEl = null; }
    stats.drawCalls = renderer.info.render.calls;
    stats.triangles = renderer.info.render.triangles;

    fpsFrames++;
    if (fpsStart < 0) fpsStart = nowMs;
    if (nowMs - fpsStart >= 500) {
      stats.fps = (fpsFrames * 1000) / (nowMs - fpsStart);
      fpsFrames = 0;
      fpsStart = nowMs;
    }
    if (!firstFrameDone) {
      firstFrameDone = true;
      // Everything not yet in view (hidden things included), so the flyover and the first walk don't stall when a
      // new material first shows.
      setTimeout(() => { if (!disposed) warmShaders(false); }, 0);
      try { opts.onFirstFrame?.(); } catch (err) { console.error(err); }
    }
  }

  function setPaused(p: boolean) {
    if (paused === p) return;
    paused = p;
    if (p) input.releaseAll();
    lastMs = -1;
  }

  function setQuality(q: Quality) {
    // A quality picked from outside (settings menu) is the player's choice: no automatic step-down after it.
    autoQuality = false;
    changeQuality(q);
  }

  function changeQuality(q: Quality) {
    if (q === quality) return;
    // Before the first frame there is nothing to hold, and the first frame builds the shaders anyway.
    const live = running && firstFrameDone && !disposed;
    if (live) holdPicture();
    const hadShadows = tier.shadows;
    quality = q;
    tier = TIERS[q];
    renderer.shadowMap.enabled = tier.shadows;
    envSys.applyTier(tier);
    if (hadShadows !== tier.shadows) {
      scene.traverse((o) => {
        const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(m)) m.forEach((x) => { x.needsUpdate = true; });
        else if (m) m.needsUpdate = true;
      });
    }
    res = makeRes();
    resize();
    rebuildPost();
    if (live) waitForShaders();
  }

  const engine: Engine & EngineInternals = {
    renderer,
    scene,
    camera,
    world,
    env: envSys.env,
    time,
    physics,
    player,
    cameraRig,
    input,
    get quality() { return quality; },
    setQuality,
    keepQuality(on: boolean) {
      qualityKept = on;
      // Frames from before (the flyover's aerials) say nothing about play.
      if (!on) res.reset();
    },
    setSensitivity(s: number) { if (Number.isFinite(s) && s > 0) sensitivity = s; },
    setInvertY(on: boolean) { invertY = on; },
    onUpdate(fn) {
      updateFns.add(fn);
      updateDirty = true;
      return () => { if (updateFns.delete(fn)) updateDirty = true; };
    },
    setCharacter(rig: CharacterRig) {
      player.setCharacter(rig);
      skeletons = [];
      rig.root.traverse((o) => {
        const sm = o as THREE.SkinnedMesh;
        if (!sm.isSkinnedMesh || !sm.skeleton || skeletons.some((s) => s.sk === sm.skeleton)) return;
        const sk = sm.skeleton;
        const update = sk.update.bind(sk);
        sk.update = () => { if (bonesOpen) update(); };
        skeletons.push({ sk, root: rig.root });
      });
    },
    start() {
      if (running || disposed) return;
      running = true;
      // Colliders are usually registered after createEngine; settle the spawn against them now.
      if (!teleported) { player.teleport(spawn.x, spawn.z, spawn.yaw); }
      lastMs = -1;
      // The first second (shader compiles, uploads) says nothing about the steady frame time.
      res.reset(60);
      renderer.setAnimationLoop(frame);
    },
    get paused() { return paused; },
    setPaused,
    hitStop(seconds: number) { stopLeft = Math.max(stopLeft, Math.min(0.15, seconds)); },
    stats() { return { ...stats }; },
    device,
    envUniforms: envSys.uniforms,
    get pixelRatio() { return renderDpr; },
    setAdaptiveResolution(on: boolean, fixed?: number) {
      const nextFixed = !on && fixed !== undefined && fixed > 0 ? Math.min(fixed, dprFor(quality, deviceDpr)) : 0;
      if (adaptiveOn === on && fixedDpr === nextFixed) return;
      adaptiveOn = on;
      fixedDpr = nextFixed;
      res = makeRes();
      applyDpr(targetDpr());
      res.reset();
    },
    timeFrames(n: number) {
      const gl = renderer.getContext();
      const px = new Uint8Array(4);
      const cpu: number[] = [], total: number[] = [];
      renderer.setRenderTarget(null);
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      let now = lastMs < 0 ? performance.now() : lastMs;
      for (let i = 0; i < n; i++) {
        now += 1000 / 60;
        const t0 = performance.now();
        frame(now);
        const t1 = performance.now();
        renderer.setRenderTarget(null);
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
        cpu.push(t1 - t0);
        total.push(performance.now() - t0);
      }
      lastMs = -1;
      return { cpu, total };
    },
    suspend(on: boolean) {
      if (!running || disposed) return;
      lastMs = -1;
      renderer.setAnimationLoop(on ? null : frame);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      renderer.setAnimationLoop(null);
      holdEl?.remove();
      holdEl = null;
      ro?.disconnect();
      win.removeEventListener('resize', onWinResize);
      canvas.removeEventListener('webglcontextlost', onLost);
      canvas.removeEventListener('webglcontextrestored', onRestored);
      input.dispose();
      post?.dispose();
      player.dispose();
      envSys.dispose();
      updateFns.clear();
      updateList = [];
      renderer.dispose();
    },
  };
  return engine;
};
