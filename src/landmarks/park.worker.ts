/** Holds the landmarks' vertex arrays compressed (see park.ts). */
import { createHolder } from './park';

const scope = self as unknown as { postMessage(m: unknown, transfer: Transferable[]): void; onmessage: ((e: MessageEvent) => void) | null };
const take = createHolder((m, t) => scope.postMessage(m, t));
scope.onmessage = (e) => { void take(e.data as Parameters<typeof take>[0]); };
