import { getData } from '../data/schema';
import { allHexes, distK, type HexKey } from './hex';
import { spellReady } from './state';
import { spellCard, stats } from './stats';
import type { GameState, Orders, PlayerId, SpellCast } from './types';

/**
 * Where a Unit starts Movement and how far it can go, after its owner's own
 * Pre-Movement Spells (Haste / Recall / Blink). Used by the UI, validation and AI.
 */
export function projectMove(s: GameState, p: PlayerId, spells: SpellCast[], uid: string): { origin: HexKey; dex: number } | null {
  const u = s.units.find((x) => x.uid === uid);
  if (!u || u.owner !== p || u.status !== 'field' || !u.pos) return null;
  let origin = u.pos;
  let dex = stats(s, u).DEX;
  for (const c of spells) {
    const sp = s.spells.find((x) => x.sid === c.sid);
    if (!sp || sp.owner !== p || c.unit !== uid) continue;
    const def = spellCard(sp.cardId);
    if (def.window !== 'preMovement') continue;
    if (def.effect === 'addStat' && def.params.stat === 'DEX') dex += def.params.amount;
    if (def.effect === 'recall') origin = s.hq[p];
    if (def.effect === 'blink' && c.hex) origin = c.hex;
  }
  return { origin, dex };
}

export function legalDestinations(s: GameState, p: PlayerId, spells: SpellCast[], uid: string): HexKey[] {
  const pm = projectMove(s, p, spells, uid);
  if (!pm) return [];
  return allHexes(getData().map.radius).filter((h) => distK(h, pm.origin) <= pm.dex);
}

const onMap = (h: HexKey | undefined) => !!h && allHexes(getData().map.radius).includes(h);

/** Validate a single spell cast in isolation (plus conflicts with others in the list). */
export function validateCast(s: GameState, p: PlayerId, c: SpellCast, all: SpellCast[]): string | null {
  const sp = s.spells.find((x) => x.sid === c.sid);
  if (!sp || sp.owner !== p) return 'Not your spell';
  if (!spellReady(sp)) return 'Spell not ready';
  if (all.filter((x) => x.sid === c.sid).length > 1) return 'Each spell can be cast once per phase';
  const def = spellCard(sp.cardId);
  const unit = c.unit ? s.units.find((u) => u.uid === c.unit) : undefined;
  const ownField = unit && unit.owner === p && unit.status === 'field';
  switch (def.target) {
    case 'ownUnit':
      if (!ownField) return 'Target one of your Units on the Field';
      break;
    case 'ownExhaustedUnit':
      if (!ownField || !unit!.exhausted) return 'Target one of your Exhausted Units';
      break;
    case 'ownUnitThenHex':
      if (!ownField) return 'Target one of your Units on the Field';
      if (!onMap(c.hex) || distK(c.hex!, unit!.pos!) > (def.params.range ?? 99)) return `Pick a hex within ${def.params.range}`;
      break;
    case 'hex':
      if (!onMap(c.hex)) return 'Pick a hex';
      break;
    case 'objective':
      if (!c.hex || !s.objectives.some((o) => o.pos === c.hex)) return 'Pick an Objective';
      break;
  }
  // Two position-changing spells on one Unit would be order-dependent (PLAN §3.1).
  if (def.effect === 'recall' || def.effect === 'blink') {
    const movers = all.filter((x) => {
      const d = s.spells.find((y) => y.sid === x.sid);
      return d && x.unit === c.unit && ['recall', 'blink'].includes(spellCard(d.cardId).effect);
    });
    if (movers.length > 1) return 'Only one of Recall / Blink per Unit each phase';
  }
  return null;
}

export function validateOrders(s: GameState, p: PlayerId, o: Orders): string | null {
  if (s.phase !== 'orders') return 'Not in Orders';
  if (s.orders[p]) return 'Orders already submitted';
  for (const c of o.spells) {
    const e = validateCast(s, p, c, o.spells);
    if (e) return e;
  }
  for (const [uid, dest] of Object.entries(o.moves)) {
    const pm = projectMove(s, p, o.spells, uid);
    if (!pm) return `Unit ${uid} can't move`;
    if (!onMap(dest) || distK(dest, pm.origin) > pm.dex) return `Unit ${uid}: destination out of range`;
  }
  return null;
}
