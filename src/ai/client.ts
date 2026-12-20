import type { Action, GameState, PlayerId } from '../core/types';
import { playerView } from '../core/view';
import { decide } from './index';

let worker: Worker | null = null;
let seq = 0;
const pending = new Map<number, (r: { action?: Action | null; error?: string }) => void>();

function getWorker(): Worker | null {
  if (worker) return worker;
  try {
    worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e) => { pending.get(e.data.id)?.(e.data); pending.delete(e.data.id); };
  } catch { worker = null; }
  return worker;
}

/** Ask the AI for its action. Falls back to the main thread if workers are unavailable. */
export async function askAI(state: GameState, p: PlayerId): Promise<Action | null> {
  const view = playerView(state, p);
  const w = getWorker();
  if (!w) return decide(view, p);
  const id = ++seq;
  const res = await new Promise<{ action?: Action | null; error?: string }>((resolve) => { pending.set(id, resolve); w.postMessage({ id, view, player: p }); });
  if (res.error) { console.error('AI error', res.error); return decide(view, p); }
  return res.action ?? null;
}
