import { decide } from '../src/ai/index';
import { applyAction, newMatch } from '../src/core/game';
import type { GameEvent, GameState } from '../src/core/types';
import { playerView } from '../src/core/view';

/** Play a full AI-vs-AI match headlessly. */
export function runMatch(seed: string, onEvents?: (ev: GameEvent[], s: GameState) => void): GameState {
  let s = newMatch(seed);
  let guard = 0;
  while (s.phase !== 'over') {
    if (++guard > 5000) throw new Error('match did not terminate');
    let acted = false;
    for (const p of [0, 1] as const) {
      const a = decide(playerView(s, p), p);
      if (!a) continue;
      const r = applyAction(s, a);
      s = r.state;
      onEvents?.(r.events, s);
      acted = true;
      if (s.phase === 'over') break;
    }
    if (!acted) throw new Error(`stuck in phase ${s.phase}`);
  }
  return s;
}
