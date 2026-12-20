import type { Action, GameState, PlayerId } from '../core/types';
import { chooseDraft } from './draft';
import { chooseOrders } from './orders';

/** Given only a PlayerView, return the AI's next action (or null if nothing to do). */
export function decide(view: GameState, p: PlayerId): Action | null {
  if (view.phase === 'assembly' && view.draft && !view.draft.choices[p]) return { type: 'draftPick', player: p, keep: chooseDraft(view, p) };
  if (view.phase === 'orders' && !view.orders[p]) return { type: 'submitOrders', player: p, orders: chooseOrders(view, p) };
  return null;
}
