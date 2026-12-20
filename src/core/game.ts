import { draftPick, startAssembly } from './assembly';
import { validateOrders } from './orders';
import { resolveField } from './resolution';
import { createGame } from './state';
import type { Action, GameEvent, GameState } from './types';

export function newMatch(seed: string): GameState {
  const s = createGame(seed);
  startAssembly(s);
  return s;
}

/**
 * The single entry point for changing a match. Mutates a *clone* and returns it
 * with the event timeline the UI should replay.
 */
export function applyAction(state: GameState, a: Action): { state: GameState; events: GameEvent[] } {
  const s: GameState = structuredClone(state);
  const ev: GameEvent[] = [];
  if (a.type === 'draftPick') {
    draftPick(s, a.player, a.keep, ev);
  } else if (a.type === 'submitOrders') {
    const err = validateOrders(s, a.player, a.orders);
    if (err) throw new Error(err);
    s.orders[a.player] = a.orders;
    if (s.orders[0] && s.orders[1]) resolveField(s, ev);
  }
  return { state: s, events: ev };
}
