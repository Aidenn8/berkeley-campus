/**
 * Keeps the landmarks' big vertex arrays out of the page's memory. The GPU has its own copy, and the page's is needed
 * again only if the browser loses the GPU context; so once uploaded, the arrays are handed to a worker (without a copy),
 * which holds them compressed, at about a quarter of their size. When the context is lost they come back, and three
 * uploads them to the new one. Without workers or compression streams everything simply stays as it is.
 */

type Arr = Float32Array | Int16Array | Uint16Array | Uint32Array;

/** A three BufferAttribute or InterleavedBuffer. */
export interface Store { array: ArrayLike<number> & { buffer: ArrayBufferLike }; onUpload(f: () => void): unknown }

/** The worker as seen from here (park.worker.ts). */
export interface Holder { postMessage(m: unknown, transfer?: Transferable[]): void; onmessage: ((e: MessageEvent) => void) | null; terminate(): void }

const through = async (b: Blob, t: CompressionStream | DecompressionStream) => new Response(b.stream().pipeThrough(t as unknown as ReadableWritablePair<Uint8Array, Uint8Array>));

/** The worker's side: takes `{ hold: ArrayBuffer[] }`, gives them back as often as asked with `{ recall: true }`. */
export function createHolder(post: (m: unknown, transfer: Transferable[]) => void): (m: { hold?: ArrayBuffer[]; recall?: boolean }) => Promise<void> {
  let held: Promise<Blob[]> = Promise.resolve([]);
  return async (m) => {
    // One after the other: the page's own threads come first.
    if (m.hold) { const raw = m.hold; held = (async () => { const out: Blob[] = []; while (raw.length) out.push(await (await through(new Blob([raw.shift()!]), new CompressionStream('gzip'))).blob()); return out; })(); }
    if (m.recall) { const bufs = await Promise.all((await held).map(async (b) => (await through(b, new DecompressionStream('gzip'))).arrayBuffer())); post(bufs, bufs); }
  };
}

const startWorker = (): Holder | null => {
  if (typeof Worker === 'undefined' || typeof CompressionStream === 'undefined') return null;
  try { return new Worker(new URL('./park.worker.ts', import.meta.url), { type: 'module' }) as unknown as Holder; } catch { return null; }
};

/**
 * Parks the arrays of `stores` once all are uploaded (`wait` ms later). `away(true)` is called when they are missing
 * although needed (nothing may be drawn from them), `away(false)` once they are back. Returns the clean-up.
 */
export function parkArrays(canvas: Pick<EventTarget, 'addEventListener' | 'removeEventListener'>, stores: Store[], away: (on: boolean) => void, wait = 3000, start = startWorker): () => void {
  let todo = new Set(stores), holder: Holder | null = null, held = false, timer: ReturnType<typeof setTimeout> | undefined;
  /** Arrays out of the page. */
  let parked = false;
  const types = stores.map((s) => s.array.constructor as new (b: ArrayBuffer | number) => Arr);
  const park = () => {
    if (todo.size || parked) return;
    if (!held) {
      holder ??= start();
      if (!holder) return;
      const bufs = stores.map((s) => s.array.buffer as ArrayBuffer);
      holder.onmessage = (e) => {
        (e.data as ArrayBuffer[]).forEach((b, i) => { stores[i].array = new types[i](b); });
        parked = false;
        away(false);
      };
      holder.postMessage({ hold: bufs }, bufs);
      held = true;
    }
    stores.forEach((s, i) => { s.array = new types[i](0); });
    parked = true;
  };
  stores.forEach((s) => s.onUpload(() => {
    todo.delete(s);
    if (!todo.size) { clearTimeout(timer); timer = setTimeout(park, wait); }
  }));
  const lost = () => {
    clearTimeout(timer);
    todo = new Set(stores);
    if (parked) { away(true); holder!.postMessage({ recall: true }); }
  };
  canvas.addEventListener('webglcontextlost', lost);
  return () => { clearTimeout(timer); canvas.removeEventListener('webglcontextlost', lost); holder?.terminate(); };
}
