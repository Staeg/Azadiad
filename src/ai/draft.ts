import { keepCount } from '../core/assembly';
import { card, passiveCard, tuning, unitCard } from '../core/stats';
import { other, type DraftCard, type GameState, type PlayerId } from '../core/types';

/** Heuristic value of a card to a player given their current toolkit. */
export function cardValue(v: GameState, p: PlayerId, cardId: string, alsoKeeping: string[] = []): number {
  const c = card(cardId);
  const mine = v.units.filter((u) => u.owner === p);
  const active = mine.filter((u) => u.status !== 'ascended').length + alsoKeeping.filter((id) => card(id).kind === 'unit').length;
  const allUnits = mine.length + alsoKeeping.filter((id) => card(id).kind === 'unit').length;
  const remaining = tuning().fieldPhases - v.fieldPhase + 1;
  if (c.kind === 'unit') {
    let val = c.aiValue;
    if (active < 2) val += 4;
    else if (active < 4) val += 2;
    else if (active > 8) val -= 2;
    // A Unit that can't plausibly Ascend before Culmination is worth much less.
    const xpPace = 2.2;
    if (c.xpToAscend > remaining * xpPace) val *= remaining <= 1 ? 0.15 : 0.4;
    return val;
  }
  if (c.kind === 'spell') {
    let val = c.aiValue;
    if (active === 0) val *= 0.3;
    if (remaining < 3 && c.uses === undefined) val *= 0.7;
    const dupes = v.spells.filter((s) => s.owner === p && s.cardId === cardId).length + alsoKeeping.filter((id) => id === cardId).length;
    val *= 1 / (1 + dupes * 0.6);
    return val;
  }
  const pc = passiveCard(cardId);
  const have = v.passives.some((x) => x.owner === p && x.cardId === cardId) || alsoKeeping.includes(cardId);
  if (pc.unique && have) return 0;
  const n = Math.max(1, allUnits);
  switch (pc.effect) {
    case 'statAll': {
      const st = pc.params.stat as string;
      const relevant = mine.filter((u) => !pc.params.minBase || (unitCard(u.cardId).stats as any)[st] >= pc.params.minBase).length + 1;
      const weight = { STR: 0.9, DEX: 1.0, INT: 0.9, AR: 0.8, WP: 0.6 }[st] ?? 0.6;
      return 1.5 + relevant * weight * (remaining > 3 ? 1 : 0.7);
    }
    case 'contestXp': return 1 + n * 0.5 * Math.min(1, remaining / 6);
    case 'vengeance': return 1 + n * 0.25 * Math.min(1, remaining / 6);
    case 'secondWind': return 1 + mine.filter((u) => unitCard(u.cardId).stats.INT > 0).length * 0.4;
  }
  return pc.aiValue;
}

function combos<T>(arr: T[], k: number): T[][] {
  if (k === 0) return [[]];
  if (k > arr.length) return [];
  const [h, ...t] = arr;
  return [...combos(t, k - 1).map((c) => [h, ...c]), ...combos(t, k)];
}

/** Choose which cards to keep this draft round (with 1v1 counter-drafting). */
export function chooseDraft(v: GameState, p: PlayerId): string[] {
  const d = v.draft!;
  const hand = d.hands[p];
  const k = keepCount(d.round, d.retention[p]);
  const denial = tuning().ai.denialWeight;
  let best: DraftCard[] = hand.slice(0, k);
  let bestScore = -Infinity;
  for (const keep of combos(hand, k)) {
    const ids = keep.map((c) => c.cardId);
    let sc = 0;
    keep.forEach((c, i) => { sc += cardValue(v, p, c.cardId, ids.filter((_, j) => j !== i)); });
    // Is the kept set functional? Spells/passives need Units to use them.
    const hasUnitNow = v.units.some((u) => u.owner === p && u.status !== 'ascended');
    if (!hasUnitNow && !ids.some((id) => card(id).kind === 'unit') && hand.some((c) => card(c.cardId).kind === 'unit')) sc -= 8;
    if (d.round < 4) {
      const passed = hand.filter((c) => !keep.includes(c));
      for (const c of passed) sc -= denial * cardValue(v, other(p), c.cardId);
    }
    if (sc > bestScore + 1e-9) { bestScore = sc; best = keep; }
  }
  return best.map((c) => c.iid);
}
