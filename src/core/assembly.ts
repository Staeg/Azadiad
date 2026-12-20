import { activateCard, buildDeck, newId, startFieldPhase } from './state';
import { ongoingHeld } from './stats';
import { other, type DraftCard, type GameEvent, type GameState, type PlayerId } from './types';

/** How many cards a player keeps in a given round (Inis-style 4-round draft). */
export function keepCount(round: number, retention: boolean): number {
  return round === 4 ? (retention ? 4 : 3) : round;
}

export function startAssembly(s: GameState) {
  const deal = (): DraftCard[] => {
    const out: DraftCard[] = [];
    for (let i = 0; i < 4; i++) {
      if (!s.deck.length) s.deck = buildDeck(s);
      out.push({ iid: newId(s, 'c'), cardId: s.deck.pop()! });
    }
    return out;
  };
  s.phase = 'assembly';
  s.draft = {
    round: 1,
    hands: [deal(), deal()],
    choices: [null, null],
    passed: [[], []],
    retention: [ongoingHeld(s, 0, 'draftRetention').length > 0, ongoingHeld(s, 1, 'draftRetention').length > 0],
  };
}

export function validateDraftPick(s: GameState, p: PlayerId, keep: string[]): string | null {
  const d = s.draft;
  if (!d || s.phase !== 'assembly') return 'Not drafting';
  if (d.choices[p]) return 'Already chose this round';
  const need = keepCount(d.round, d.retention[p]);
  if (new Set(keep).size !== keep.length) return 'Duplicate pick';
  if (keep.length !== need) return `Keep exactly ${need}`;
  if (!keep.every((iid) => d.hands[p].some((c) => c.iid === iid))) return 'Card not in hand';
  return null;
}

export function draftPick(s: GameState, p: PlayerId, keep: string[], ev: GameEvent[]) {
  const err = validateDraftPick(s, p, keep);
  if (err) throw new Error(err);
  const d = s.draft!;
  d.choices[p] = keep;
  if (!d.choices[0] || !d.choices[1]) return;

  const kept = [0, 1].map((pl) => d.hands[pl].filter((c) => d.choices[pl]!.includes(c.iid)));
  const rest = [0, 1].map((pl) => d.hands[pl].filter((c) => !d.choices[pl]!.includes(c.iid)));
  if (d.round < 4) {
    // 1v1: "clockwise" = to the opponent.
    d.passed = [rest[0], rest[1]];
    d.hands = [[...kept[0], ...rest[1]], [...kept[1], ...rest[0]]];
    d.round = (d.round + 1) as 2 | 3 | 4;
    d.choices = [null, null];
    return;
  }
  // Round 4: the facedown discard goes to the Scavenge pile; the rest activate.
  for (const pl of [0, 1] as PlayerId[]) {
    for (const c of rest[pl]) s.scavenge.push(c.cardId);
    for (const c of kept[pl]) activateCard(s, pl, c.cardId, ev);
    ev.push({ t: 'log', player: pl, text: `${pl === 0 ? 'You' : 'AI'} drafted ${kept[pl].length} cards${d.retention[pl] ? ' (Archive: no discard)' : ''}.` });
  }
  s.draft = null;
  startFieldPhase(s, ev);
}

/** What the opponent definitely holds from cards you passed (both know in 1v1). */
export const passedTo = (s: GameState, p: PlayerId) => s.draft?.passed[p] ?? [];
export { other };
