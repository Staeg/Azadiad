import { describe, expect, it } from 'vitest';
import { loadData, getData } from '../src/data/schema';
import { keepCount } from '../src/core/assembly';
import { applyAction, newMatch } from '../src/core/game';
import { distK, mirrorK } from '../src/core/hex';
import { MentalDuel } from '../src/core/mental';
import { legalDestinations, projectMove, validateOrders } from '../src/core/orders';
import { runPhysical } from '../src/core/physical';
import { battleType } from '../src/core/resolution';
import { spawnObjective } from '../src/core/mapgen';
import { activateCard, newId } from '../src/core/state';
import { unitCard } from '../src/core/stats';
import type { Combatant, GameState, PlayerId, UnitState } from '../src/core/types';
import { playerView } from '../src/core/view';
import { runMatch } from '../tools/run-match';

function combatant(uid: string, side: PlayerId, cardId: string, over: Partial<Combatant['stats']> = {}): Combatant {
  const c = unitCard(cardId);
  return { uid, side, cardId, name: c.name, stats: { ...c.stats, ...over }, abilities: c.abilities };
}
/** A match in the Orders phase with no units, for building scenarios. */
function ordersState(seed = 't'): GameState {
  const s = newMatch(seed);
  s.draft = null;
  s.phase = 'orders';
  return s;
}
function addUnit(s: GameState, p: PlayerId, cardId: string, pos: string): UnitState {
  activateCard(s, p, cardId, []);
  const u = s.units[s.units.length - 1];
  u.pos = pos;
  return u;
}

describe('data', () => {
  it('loads and validates', () => {
    expect(Object.keys(getData().cards).length).toBe(36);
  });
  it('reports a readable error for a bad card', () => {
    const d = getData();
    expect(() =>
      loadData({
        unitsJson: [{ id: 'oops', name: 'Oops', stats: { CON: 'x' } }],
        spellsJson: [], passivesJson: [], objectivesJson: Object.values(d.objectives), mapJson: d.map, tuningJson: d.tuning,
      } as any),
    ).toThrow(/`oops`: stats.CON/);
  });
});

describe('assembly', () => {
  it('keep counts follow the 4-round draft', () => {
    expect([1, 2, 3, 4].map((r) => keepCount(r, false))).toEqual([1, 2, 3, 3]);
    expect(keepCount(4, true)).toBe(4);
  });
  it('passes cards to the opponent and activates 3 cards each', () => {
    let s = newMatch('draft');
    for (let round = 1; round <= 4; round++) {
      for (const p of [0, 1] as PlayerId[]) {
        const keep = s.draft!.hands[p].slice(0, keepCount(round, false)).map((c) => c.iid);
        s = applyAction(s, { type: 'draftPick', player: p, keep }).state;
      }
    }
    expect(s.phase).toBe('orders');
    expect(s.scavenge.length).toBe(2);
    const owned = (p: PlayerId) => s.units.filter((u) => u.owner === p).length + s.spells.filter((x) => x.owner === p).length + s.passives.filter((x) => x.owner === p).length;
    expect(owned(0)).toBe(3);
    expect(owned(1)).toBe(3);
  });
  it('hides the opponent’s kept cards in the player view', () => {
    let s = newMatch('view');
    const p0 = s.draft!.hands[0].slice(0, 1).map((c) => c.iid);
    const p1 = s.draft!.hands[1].slice(0, 1).map((c) => c.iid);
    s = applyAction(s, { type: 'draftPick', player: 0, keep: p0 }).state;
    s = applyAction(s, { type: 'draftPick', player: 1, keep: p1 }).state;
    const v = playerView(s, 0);
    expect(v.draft!.hands[1].length).toBe(3); // only what I passed
    expect(v.deck).toEqual([]);
  });
});

describe('map & objectives', () => {
  it('initial objective positions are point-symmetric and every type is unique', () => {
    for (const seed of ['sym', 'sym2', 'sym3']) {
      const s = newMatch(seed);
      const pos = s.objectives.map((o) => o.pos);
      for (const o of s.objectives) expect(pos).toContain(mirrorK(o.pos));
      const types = s.objectives.map((o) => o.typeId);
      expect(new Set(types).size).toBe(types.length);
    }
  });
  it('even spawns mirror the previous position with a type not already on the board', () => {
    const s = ordersState('spawn');
    for (let i = 0; i < 6; i++) {
      // Free up a type each round, as a won Objective would.
      s.objectives = s.objectives.filter((o) => o.typeId === 'nexus' || o !== s.objectives.find((x) => x.typeId !== 'nexus'));
      const prev = s.lastSpawn;
      const r = spawnObjective(s, () => newId(s, 'o'))!;
      expect(r).not.toBeNull();
      const types = s.objectives.map((o) => o.typeId);
      expect(new Set(types).size).toBe(types.length);
      if (s.spawnCount % 2 === 0) {
        expect(r.mirrored).toBe(true);
        // nearest free hex to the mirror point (often exactly it)
        expect(distK(r.obj.pos, mirrorK(prev!.pos))).toBeLessThanOrEqual(1);
      }
    }
  });
  it('never has two Objectives of the same type on the board during a match', () => {
    for (const seed of ['uniq-a', 'uniq-b']) {
      runMatch(seed, (_ev, st) => {
        const types = st.objectives.map((o) => o.typeId);
        expect(new Set(types).size).toBe(types.length);
      });
    }
  });
});

describe('orders', () => {
  it('movement range includes own Haste and Blink', () => {
    const s = ordersState();
    const u = addUnit(s, 0, 'militia', '0,0');
    const haste = (activateCard(s, 0, 'haste', []), s.spells[s.spells.length - 1]);
    const blink = (activateCard(s, 0, 'blink', []), s.spells[s.spells.length - 1]);
    expect(projectMove(s, 0, [], u.uid)!.dex).toBe(2);
    expect(projectMove(s, 0, [{ sid: haste.sid, unit: u.uid }], u.uid)!.dex).toBe(4);
    const pm = projectMove(s, 0, [{ sid: blink.sid, unit: u.uid, hex: '3,0' }], u.uid)!;
    expect(pm.origin).toBe('3,0');
    expect(legalDestinations(s, 0, [{ sid: blink.sid, unit: u.uid, hex: '3,0' }], u.uid)).toContain('5,0');
    expect(validateOrders(s, 0, { moves: { [u.uid]: '4,0' }, spells: [] })).toMatch(/out of range/);
    expect(validateOrders(s, 0, { moves: { [u.uid]: '4,0' }, spells: [{ sid: haste.sid, unit: u.uid }] })).toBeNull();
  });
  it('forbids Recall and Blink on one Unit (order-dependent)', () => {
    const s = ordersState();
    const u = addUnit(s, 0, 'militia', '0,0');
    activateCard(s, 0, 'recall', []); const r = s.spells[s.spells.length - 1];
    activateCard(s, 0, 'blink', []); const b = s.spells[s.spells.length - 1];
    expect(validateOrders(s, 0, { moves: {}, spells: [{ sid: r.sid, unit: u.uid }, { sid: b.sid, unit: u.uid, hex: '1,0' }] })).toMatch(/Only one/);
  });
});

describe('battle type', () => {
  it('highest INI initiator decides; Mental wins ties; Provoke defaults to Physical', () => {
    const s = ordersState();
    const brute = addUnit(s, 0, 'brute', '0,0'); // INI 3 physical
    const sage = addUnit(s, 1, 'sage', '0,0'); // INI 4 mental
    const ini = (u: UnitState) => unitCard(u.cardId).stats.INI;
    expect(battleType([brute, sage], ini, false)).toBe('mental');
    const pike = addUnit(s, 0, 'pikeguard', '0,0'); // INI 3 physical
    const warden = addUnit(s, 1, 'warden', '0,0'); // INI 4 mental
    expect(battleType([pike, brute], ini, false)).toBe('physical');
    expect(battleType([brute, { ...warden, abilities: [{ id: 'initiateMental', x: 1 }] }], () => 3, false)).toBe('mental');
    const scout = addUnit(s, 0, 'scout', '0,0');
    const sk = addUnit(s, 1, 'skirmisher', '0,0');
    expect(battleType([scout, sk], ini, false)).toBeNull();
    expect(battleType([scout, sk], ini, true)).toBe('physical');
  });
});

describe('physical battle', () => {
  it('is deterministic and a bigger force wins', () => {
    const cs = [combatant('a', 0, 'colossus'), combatant('b', 1, 'militia'), combatant('c', 1, 'scout')];
    const r1 = runPhysical(cs, false), r2 = runPhysical(cs, false);
    expect(r1).toEqual(r2);
    expect(r1.winner).toBe(0);
    expect(r1.dead.sort()).toEqual(['b', 'c']);
  });
  it('stalemate still reports dead units (to be Banished)', () => {
    // Two units that can never reach each other cannot both die; force a cap with huge HP.
    // A Barrage unit kills the fragile one but the two tanks can't finish each other.
    const a = { ...combatant('a', 0, 'militia', { CON: 9999, RA: 3 }), abilities: [{ id: 'barrage' as const, x: 1 }] };
    const cs = [a, combatant('b', 1, 'militia', { CON: 9999, RA: 3 }), combatant('c', 1, 'militia', { CON: 1, RA: 3 })];
    const r = runPhysical(cs, false);
    expect(r.winner).toBeNull();
    expect(r.dead).toContain('c');
  });
});

describe('mental battle', () => {
  const rng = { s: 42 };
  it('exhausts a Unit exactly when its last die is removed, and ends with a loser', () => {
    for (let i = 0; i < 50; i++) {
      const d = new MentalDuel([combatant('a', 0, 'sage'), combatant('b', 1, 'mystic'), combatant('z', 1, 'berserker')], [0, 0], new Set());
      while (!d.over) {
        const r = d.round(rng)!;
        for (const uid of r.exhausted) {
          const side = uid === 'a' ? 0 : 1;
          expect(d.pool[side].includes(uid)).toBe(false);
        }
        expect(d.pool[0].length + d.pool[1].length).toBeGreaterThanOrEqual(0);
      }
      expect(d.loser).not.toBeNull();
      // 0-INT berserker is exhausted iff side 1 lost
      expect(d.exhausted.has('z')).toBe(d.loser === 1 || d.loser === 'both');
    }
  });
  it('a side with 0 dice loses immediately and its Units are Exhausted', () => {
    const d = new MentalDuel([combatant('a', 0, 'sage'), combatant('z', 1, 'berserker')], [0, 0], new Set());
    expect(d.over).toBe(true);
    expect(d.loser).toBe(1);
    expect(d.exhausted.has('z')).toBe(true);
  });
  it('Intimidate reduces INT of weaker enemies', () => {
    const d = new MentalDuel([combatant('b', 0, 'brute'), combatant('s', 1, 'sage')], [0, 0], new Set());
    expect(d.pool[1].length).toBe(3);
  });
});

describe('full matches', () => {
  it('AI vs AI completes and is deterministic', () => {
    const a = runMatch('det');
    const b = runMatch('det');
    expect(a.phase).toBe('over');
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });
  it('several seeds complete without errors', () => {
    for (const seed of ['x1', 'x2', 'x3']) expect(runMatch(seed).result).not.toBeNull();
  });
});
