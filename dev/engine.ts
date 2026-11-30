/**
 * Engine test page: loads the stub world (or the real one with ?real once the data loader and packs
 * exist), builds the debug world view and shows a small overlay.
 */
import { createEngine } from '../src/engine';
import type { EngineInternals } from '../src/engine';
import type { Engine, Quality } from '../src/engine/types';
import type { World } from '../src/data/types';
import { makeStubWorld } from '../src/data/stub';
import { buildDebugWorld } from '../src/world/debug';

const params = new URLSearchParams(location.search);
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

async function getWorld(): Promise<World> {
  if (!params.has('real')) return makeStubWorld();
  // Feature-detect the loader: the glob is empty until src/data/load.ts exists.
  const loaders = import.meta.glob('../src/data/load.ts');
  const load = loaders['../src/data/load.ts'];
  if (!load) { console.warn('src/data/load.ts not found, using the stub world'); return makeStubWorld(); }
  try {
    const mod = (await load()) as { loadWorld: (base: string, p?: (f: number) => void) => Promise<World> };
    return await mod.loadWorld(new URL('/data/', location.href).href, (f) => { $('stats').textContent = `loading ${(f * 100).toFixed(0)}%`; });
  } catch (err) {
    console.warn('real world failed to load, using the stub', err);
    return makeStubWorld();
  }
}

async function main() {
  const canvas = $<HTMLCanvasElement>('view');
  const world = await getWorld();
  const q = params.get('q');
  const engine = await createEngine(canvas, world, {
    quality: q === 'low' || q === 'medium' || q === 'high' ? q : undefined,
    onFirstFrame: () => console.info('first frame'),
  }) as Engine & EngineInternals;
  const dbg = buildDebugWorld(engine, world);

  const t = params.get('t');
  if (t !== null && Number.isFinite(Number(t))) engine.time.setHours(Number(t));
  const at = params.get('at');
  if (at) {
    const [x, z, yaw] = at.split(',').map(Number);
    engine.player.teleport(x, z, Number.isFinite(yaw) ? yaw : undefined);
  }
  engine.input.showTouchControls(engine.input.isTouch);
  engine.start();

  // Overlay.
  const timeEl = $<HTMLInputElement>('time');
  const qEl = $<HTMLSelectElement>('quality');
  qEl.value = engine.quality;
  qEl.onchange = () => engine.setQuality(qEl.value as Quality);
  timeEl.oninput = () => engine.time.setHours(Number(timeEl.value));
  $('live').onclick = () => engine.time.setLive();
  $('bike').onclick = () => engine.player.setBike(!engine.player.onBike);
  $('free').onclick = () => {
    if (engine.cameraRig.mode === 'free') { engine.cameraRig.follow(); engine.player.enabled = true; }
    else { engine.cameraRig.free(); engine.player.enabled = false; }
  };
  for (const el of [qEl, timeEl]) el.addEventListener('keydown', (e) => e.stopPropagation());

  const pauseEl = $('pause');
  canvas.addEventListener('click', () => {
    engine.setPaused(false);
    engine.input.requestPointerLock();
  });

  const hh = (h: number) => `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.floor((h % 1) * 60)).padStart(2, '0')}`;
  let acc = 0;
  engine.onUpdate((dt) => {
    pauseEl.classList.toggle('on', engine.paused);
    acc += dt;
    if (acc < 0.25) return;
    acc = 0;
    const s = engine.stats();
    const p = engine.player;
    if (engine.time.mode === 'live' && document.activeElement !== timeEl) timeEl.value = String(engine.env.hours);
    $('stats').innerHTML = [
      `${s.fps.toFixed(0)} fps · ${s.drawCalls} calls · ${(s.triangles / 1000).toFixed(0)}k tris`,
      `${engine.quality} · ${engine.time.mode} ${hh(engine.env.hours)} · sun ${engine.env.sunElevation.toFixed(1)}° · night ${engine.env.night.toFixed(2)}`,
      `${p.state.mode}${p.onBike ? ' (bike)' : ''} · ${p.state.speed.toFixed(1)} m/s · cam ${engine.cameraRig.mode}`,
      `pos ${p.position.x.toFixed(1)}, ${p.position.y.toFixed(1)}, ${p.position.z.toFixed(1)} · colliders ${dbg.colliders}`,
    ].join('<br>');
  });

  /** For scripted screenshots: Berkeley hour, camera yaw relative to the sun, pitch, distance. */
  const shot = async (hours: number, relYaw: number, pitch: number, dist: number, hideHud = true) => {
    $('hud').style.display = hideHud ? 'none' : '';
    engine.setPaused(false);
    engine.time.setHours(hours);
    await new Promise((r) => setTimeout(r, 300));
    const d = engine.envUniforms.uSunDir.value;
    engine.cameraRig.setOrbit(Math.atan2(-d.x, -d.z) + relYaw, pitch, dist);
    await new Promise((r) => setTimeout(r, 700));
    const s = engine.stats();
    return { hours: engine.env.hours, elev: +engine.env.sunElevation.toFixed(2), night: +engine.env.night.toFixed(2), fps: Math.round(s.fps), calls: s.drawCalls };
  };
  /** Scripted establishing shot from (x, height above ground, z), looking relYaw from the sun's azimuth. */
  const vista = async (hours: number, x: number, h: number, z: number, relYaw: number, pitch: number, absYaw?: number) => {
    $('hud').style.display = 'none';
    engine.setPaused(false);
    engine.time.setHours(hours);
    await new Promise((r) => setTimeout(r, 300));
    const d = engine.envUniforms.uSunDir.value;
    const yaw = absYaw ?? Math.atan2(-d.x, -d.z) + relYaw;
    const y = world.heightAt(x, z) + h;
    engine.cameraRig.scripted((_t, cam) => {
      cam.position.set(x, y, z);
      cam.rotation.set(-pitch, yaw, 0, 'YXZ');
    });
    await new Promise((r) => setTimeout(r, 700));
    const s = engine.stats();
    return { hours: engine.env.hours, elev: +engine.env.sunElevation.toFixed(2), fps: Math.round(s.fps), calls: s.drawCalls, tris: s.triangles };
  };
  Object.assign(window, { __engine: engine, __world: world, __debugWorld: dbg, __shot: shot, __vista: vista });
}

main().catch((err: unknown) => {
  const el = $('err');
  el.style.display = 'flex';
  el.textContent = err instanceof Error ? err.message : String(err);
  console.error(err);
});
