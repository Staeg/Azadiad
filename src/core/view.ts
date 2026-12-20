import { other, type GameState, type PlayerId } from './types';

/**
 * What a player may know (PLAN §2.2). The AI only ever receives this, so it
 * cannot see queued orders, hidden draft picks, deck order or RNG state.
 */
export function playerView(s: GameState, p: PlayerId): GameState {
  const v: GameState = structuredClone(s);
  const o = other(p);
  v.orders[o] = v.orders[o] ? { moves: {}, spells: [] } : null;
  v.deck = [];
  v.scavenge = [];
  const blank = { s: 0 };
  v.rng = { map: { ...blank }, deck: { ...blank }, dice: { ...blank }, contest: { ...blank }, misc: { ...blank } };
  if (v.draft) {
    // You know what you passed, not what they kept.
    const passedByMe = new Set(v.draft.passed[p].map((c) => c.iid));
    v.draft.hands[o] = v.draft.hands[o].filter((c) => passedByMe.has(c.iid));
    v.draft.choices[o] = v.draft.choices[o] ? [] : null;
  }
  return v;
}
