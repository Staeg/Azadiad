import { describe, expect, it } from 'vitest';
import { chooseDraft } from '../src/ai/draft';
import { chooseOrders } from '../src/ai/orders';
import { newMatch } from '../src/core/game';
import { activateCard } from '../src/core/state';
import { card } from '../src/core/stats';
import type { GameState, PlayerId, UnitState } from '../src/core/types';
import { playerView } from '../src/core/view';

// "Never look obviously dumb" scenarios (PLAN §5.3).

function ordersState(seed = 'ai'): GameState {
  const s = newMatch(seed);
  s.draft = null;
  s.phase = 'orders';
  s.objectives = [];
  return s;
}
function addUnit(s: GameState, p: PlayerId, cardId: string, pos: string): UnitState {
  activateCard(s, p, cardId, []);
  const u = s.units[s.units.length - 1];
  u.pos = pos;
  return u;
}

describe('AI blunder guards', () => {
  it('claims a free, uncontested, clearable objective in reach', () => {
    const s = ordersState();
    const u = addUnit(s, 1, 'duelist', '2,0');
    s.objectives.push({ oid: 'o99', typeId: 'training', pos: '0,0' });
    const o = chooseOrders(playerView(s, 1), 1);
    expect(o.moves[u.uid]).toBe('0,0');
  });

  it('does not walk a lone weak Unit into a hopeless fight', () => {
    const s = ordersState();
    const u = addUnit(s, 1, 'scout', '2,0');
    addUnit(s, 0, 'colossus', '0,0');
    addUnit(s, 0, 'brute', '0,0');
    s.objectives.push({ oid: 'o99', typeId: 'course', pos: '0,0' });
    const o = chooseOrders(playerView(s, 1), 1);
    expect(o.moves[u.uid] ?? u.pos).not.toBe('0,0');
  });

  it('never casts Truce where no battle can happen', () => {
    const s = ordersState();
    addUnit(s, 1, 'militia', '2,0');
    activateCard(s, 1, 'truce', []);
    const o = chooseOrders(playerView(s, 1), 1);
    expect(o.spells.length).toBe(0);
  });

  it('drafts at least one Unit on turn 1', () => {
    for (const seed of ['d1', 'd2', 'd3', 'd4', 'd5', 'd6']) {
      const s = newMatch(seed);
      const hand = s.draft!.hands[1];
      if (!hand.some((c) => card(c.cardId).kind === 'unit')) continue;
      const keep = chooseDraft(playerView(s, 1), 1);
      // Round 1 keeps 1 card; with no Units yet it should be a Unit when one is offered.
      expect(card(hand.find((c) => c.iid === keep[0])!.cardId).kind).toBe('unit');
    }
  });

  it('does not overstack an uncontested objective when another is free', () => {
    const s = ordersState();
    const a = addUnit(s, 1, 'brute', '1,0');
    const b = addUnit(s, 1, 'duelist', '1,0');
    s.objectives.push({ oid: 'o98', typeId: 'training', pos: '0,0' });
    s.objectives.push({ oid: 'o99', typeId: 'training', pos: '2,0' });
    const o = chooseOrders(playerView(s, 1), 1);
    const da = o.moves[a.uid] ?? a.pos, db = o.moves[b.uid] ?? b.pos;
    expect(new Set([da, db])).toEqual(new Set(['0,0', '2,0']));
  });
});
