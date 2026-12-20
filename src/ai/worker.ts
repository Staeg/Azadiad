/// <reference lib="webworker" />
import { decide } from './index';
import type { GameState, PlayerId } from '../core/types';

// The AI runs here, off the UI thread, and only ever sees a PlayerView.
self.onmessage = (e: MessageEvent<{ id: number; view: GameState; player: PlayerId }>) => {
  const { id, view, player } = e.data;
  try {
    (self as any).postMessage({ id, action: decide(view, player) });
  } catch (err) {
    (self as any).postMessage({ id, error: String((err as Error)?.stack ?? err) });
  }
};
