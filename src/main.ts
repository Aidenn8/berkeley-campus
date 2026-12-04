/**
 * Entry point: loading screen → WebGL2 check → world data → engine → world view → landmarks → character →
 * UI → first frame → title. Any failure shows a plain-language message with a retry.
 *
 * Data: the real campus from `loadWorld('./data/')`; `?stub` uses the small stub world, `?debug` the plain
 * debug world view.
 */
import './ui/fonts';
import { createEngine, NO_WEBGL2_MESSAGE } from './engine';
import type { Engine } from './engine/types';
import type { World } from './data/types';
import { makeStubWorld } from './data/stub';
import { dataBase } from './data/base';
import { loadWorld } from './data/load';
import { buildDebugWorld } from './world/debug';
import { buildWorld } from './world';
import { LANDMARKS, buildLandmarks, markReplaced } from './landmarks/registry';
import { batchLandmarks } from './landmarks/batch';
import { createSharedMaterials } from './landmarks/materials';
import { landmarkShots } from './ui/landmarkShots';
import { planFlyover } from './ui/flyover';
import { startTraffic } from './traffic';
import type { TrafficView } from './traffic/types';
import { createStreets } from './world/streets';
import { digCreekBeds } from './world/creekBed';
import { walkCover } from './world/streetsPlan';
import { createLandmarkCover } from './world/landmarkCover';
import { indexStaticMeshes } from './world/indexGeometry';
import { bindCharacterNightLight, createCharacter, loadLook, mountCustomizer, saveLook } from './character';
import { createSharedUniforms } from './world/uniforms';
import { settingsStore } from './game/save';
import { createLoadingScreen, hasWebGL2 } from './ui/loading';
import { mountUI } from './ui';

// The module ran, so this browser can run the game: index.html's watchdog stands down.
(window as Window & { __bkStarted?: boolean }).__bkStarted = true;

const params = new URLSearchParams(location.search);
const canvas = document.getElementById('view') as HTMLCanvasElement;
const uiRoot = document.getElementById('ui') as HTMLElement;
const loading = createLoadingScreen(uiRoot, { onRetry: () => location.reload() });

/** Lets the loading text paint between heavy steps (with a fallback for background tabs). */
const breathe = () => new Promise<void>((r) => {
  const t = setTimeout(r, 60);
  requestAnimationFrame(() => { clearTimeout(t); setTimeout(r, 0); });
});

async function loadData(onProgress: (f: number) => void): Promise<World> {
  if (params.has('stub')) return makeStubWorld();
  const world = await loadWorld(dataBase('data/', document.baseURI), onProgress);
  digCreekBeds(world);
  nudgeSpawn(world);
  return world;
}

/**
 * The baked spawn (Upper Sproul, -150, 227.1) stands under the real redwoods by Sather Gate, which hide the
 * Campanile. South of the fountain the lidar leaves the tower clear above the trees: the first view takes in the
 * fountain, the planes, the gate and the Campanile.
 */
function nudgeSpawn(world: World): void {
  const s = world.meta.spawn;
  if (Math.hypot(s.x + 150, s.z - 227.1) > 2) return; // a different bake: leave its spawn alone
  world.meta.spawn = { x: -149.5, z: 286.5, yaw: -0.3 };
}

/** World view + hand-built landmarks. Replaced buildings, false trees and doubled props are removed first. */
async function buildView(engine: Engine, world: World, step: (label: string, f: number) => Promise<void>): Promise<TrafficView | null> {
  markReplaced(world);
  if (params.has('debug')) { buildDebugWorld(engine, world); return null; }
  const mats = createSharedMaterials(engine);
  const view = await buildWorld(engine, world, mats);
  await step('Raising the landmarks', 0.6);
  const lms = await buildLandmarks(engine, world, mats);
  // The landmarks' merged soups drawn indexed (shared corners shade once; same triangles).
  indexStaticMeshes(lms.group);
  view.addLightPools(lms.lamps.map((p) => ({ x: p.x, z: p.z })));
  // The ground the landmarks pave (Upper Sproul, Sather Gate, the esplanade...): no lawn dressing on it.
  const cover = createLandmarkCover(lms.group, view.heightAt);
  view.setLandmarkCover(cover);
  // All landmarks in a few shared meshes (a few draws instead of hundreds). Dev: ?batch=off, ?batch=keep to compare.
  const how = import.meta.env.DEV ? params.get('batch') : null;
  if (how !== 'off') Object.assign(lms.group.userData, { batches: batchLandmarks(engine, lms.group, { keep: how === 'keep' }) });
  await step('Filling the streets', 0.7);
  const traffic = startTraffic(engine, world);
  // Lane lines, kerbs, signs and traffic lights, lit from the vehicles' live signals.
  const streets = createStreets(engine, world, () => traffic?.shared.signals ?? null);
  // No grass through the sidewalks either: the ground under them is often still lawn in the ground map.
  if (streets) {
    const walk = walkCover(streets.plan);
    view.setLandmarkCover({ triangles: cover.triangles, covered: (x, z) => cover.covered(x, z) || walk(x, z) });
  }
  return traffic;
}

let booted = false;
async function boot() {
  if (!hasWebGL2()) throw new Error(NO_WEBGL2_MESSAGE);
  loading.download(0);
  const world = await loadData((f) => loading.download(f));

  loading.building('Starting the 3D view', 0.05);
  await breathe();
  const settings = settingsStore();
  let firstFrame = () => {};
  const first = new Promise<void>((r) => { firstFrame = r; });
  const engine = await createEngine(canvas, world, { quality: settings.value.quality ?? undefined, onFirstFrame: () => firstFrame() });

  loading.building('Building the campus', 0.3);
  await breathe();
  const traffic = await buildView(engine, world, async (label, f) => { loading.building(label, f); await breathe(); });

  loading.building('Placing your student', 0.75);
  await breathe();
  const look = loadLook();
  const rig = createCharacter(look);
  engine.setCharacter(rig);
  // Street-lamp pools on the player at night (the world's lamp map, as the crowd uses).
  bindCharacterNightLight(createSharedUniforms(engine));

  // Title flyover: the landmarks' photo angles, then the planner's high establishing pass.
  const planned = planFlyover(world);
  const shots = [...landmarkShots(world, LANDMARKS), ...planned.slice(-1)];
  const ui = mountUI(engine, world, {
    root: uiRoot, settings, character: { rig, look, mountCustomizer, saveLook },
    shots: shots.length >= 3 ? shots : planned,
    traffic,
  });
  loading.building('First light', 0.9);
  engine.start();
  await first;
  loading.building('Ready', 1);
  booted = true;
  // Dev builds, or ?bench on a production build (frame-time benches): the engine, world and UI for scripts.
  if (import.meta.env.DEV || new URLSearchParams(location.search).has('bench')) Object.assign(window, { __bk: { engine, world, ui } });
  await loading.hide();
}

const fail = (err: unknown) => {
  if (booted) return;
  console.error(err);
  loading.fail(err);
};
window.addEventListener('unhandledrejection', (e) => fail(e.reason));
// A script error during boot (e.g. in the first frame) would otherwise leave the loading screen waiting.
window.addEventListener('error', (e) => {
  if (/ResizeObserver/.test(e.message)) return; // benign browser notice, not a failure
  fail(e.error ?? e.message);
});
boot().catch(fail);
