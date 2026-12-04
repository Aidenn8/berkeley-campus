import { describe, expect, it } from 'vitest';
import { createHolder, parkArrays, type Holder, type Store } from './park';

/** A stand-in for a three attribute: `up()` is what the renderer calls after an upload. */
const store = (array: Float32Array | Int16Array | Uint32Array) => { const s = { array, up: () => {}, onUpload(f: () => void) { s.up = f; } }; return s; };

/** A worker in the same thread; buffers are moved as a real one would. */
function fakeWorker() {
  const made: Holder[] = [];
  const start = () => {
    const h: Holder = { onmessage: null, terminate() {}, postMessage(m, t) { void take(structuredClone(m, { transfer: t }) as Parameters<typeof take>[0]); } };
    const take = createHolder((m, t) => h.onmessage?.({ data: structuredClone(m, { transfer: t }) } as MessageEvent));
    made.push(h);
    return h;
  };
  return { start, made };
}
const until = async (f: () => boolean) => { for (let i = 0; i < 400 && !f(); i++) await new Promise((r) => setTimeout(r, 5)); expect(f()).toBe(true); };

describe('parked vertex arrays', () => {
  const setup = () => {
    const a = Float32Array.from({ length: 5000 }, (_, i) => Math.sin(i)), b = Uint32Array.from({ length: 3000 }, (_, i) => i * 7), c = Int16Array.from([5, -3, 32767]);
    const stores = [store(a.slice()), store(b.slice()), store(c.slice())], canvas = new EventTarget(), log: boolean[] = [], w = fakeWorker();
    const stop = parkArrays(canvas, stores as unknown as Store[], (on) => log.push(on), 1, w.start);
    return { stores, canvas, log, w, stop, same: () => [a, b, c].every((x, i) => stores[i].array.length === x.length && x.every((v, k) => v === stores[i].array[k])), gone: () => stores.every((s) => s.array.length === 0) };
  };

  it('leave once all are uploaded, not before', async () => {
    const t = setup();
    t.stores[0].up(); t.stores[1].up();
    await new Promise((r) => setTimeout(r, 20));
    expect(t.same()).toBe(true);
    t.stores[2].up();
    await until(t.gone);
    expect(t.stores.map((s) => s.array.constructor.name)).toEqual(['Float32Array', 'Uint32Array', 'Int16Array']);
    expect(t.log).toEqual([]);
    t.stop();
  });

  it('come back when the context is lost, every time', async () => {
    const t = setup();
    for (let k = 1; k <= 2; k++) {
      for (const s of t.stores) s.up();
      await until(t.gone);
      t.canvas.dispatchEvent(new Event('webglcontextlost'));
      expect(t.log.at(-1)).toBe(true);
      await until(t.same);
      expect(t.log).toEqual([true, false, true, false].slice(0, k * 2));
    }
    expect(t.w.made.length).toBe(1);
    t.stop();
  });

  it('stay when the context goes before they are parked, or there is no worker', async () => {
    const t = setup();
    for (const s of t.stores) s.up();
    t.canvas.dispatchEvent(new Event('webglcontextlost'));
    await new Promise((r) => setTimeout(r, 20));
    expect(t.same() && !t.log.length).toBe(true);
    t.stop();
    const s = store(new Float32Array(4)), stop = parkArrays(new EventTarget(), [s] as unknown as Store[], () => {}, 1, () => null);
    s.up();
    await new Promise((r) => setTimeout(r, 20));
    expect(s.array.length).toBe(4);
    stop();
  });
});
