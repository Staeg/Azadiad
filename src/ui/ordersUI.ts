import { getData } from '../data/schema';
import { allHexes, distK, type HexKey } from '../core/hex';
import { legalDestinations, projectMove, validateCast } from '../core/orders';
import { spellCard } from '../core/stats';
import type { Orders, SpellCast } from '../core/types';
import { ctl } from './controller';

const st = () => ctl.ui.state!;
const canOrder = () => ctl.ui.mode === 'human' && st()?.phase === 'orders' && !st().orders[0] && !ctl.ui.playing;

/** Drop moves that became illegal (e.g. a Haste was removed). */
function normalize(o: Orders): Orders {
  const moves: Record<string, HexKey> = {};
  for (const [uid, dest] of Object.entries(o.moves)) {
    const pm = projectMove(st(), 0, o.spells, uid);
    if (pm && distK(dest, pm.origin) <= pm.dex && dest !== pm.origin) moves[uid] = dest;
  }
  return { moves, spells: o.spells };
}

function addSpell(c: SpellCast) {
  const o = ctl.ui.orders;
  const err = validateCast(st(), 0, c, [...o.spells, c]);
  if (err) { ctl.set({ error: err }); return; }
  ctl.set({ targeting: null });
  ctl.setOrders(normalize({ moves: o.moves, spells: [...o.spells, c] }));
}

export function eligibleTargetUnit(uid: string): boolean {
  const t = ctl.ui.targeting;
  if (!t) return false;
  const def = spellCard(st().spells.find((s) => s.sid === t.sid)!.cardId);
  const u = st().units.find((x) => x.uid === uid);
  if (!u || u.owner !== 0 || u.status !== 'field') return false;
  if (def.target === 'ownExhaustedUnit') return u.exhausted;
  return (def.target === 'ownUnit' || def.target === 'ownUnitThenHex') && !t.unit;
}

export function targetHexes(): Set<HexKey> | null {
  const t = ctl.ui.targeting;
  if (!t) return null;
  const s = st();
  const def = spellCard(s.spells.find((x) => x.sid === t.sid)!.cardId);
  if (def.target === 'objective') return new Set(s.objectives.map((o) => o.pos));
  if (def.target === 'hex') return new Set(legalAll());
  if (def.target === 'ownUnitThenHex' && t.unit) {
    const u = s.units.find((x) => x.uid === t.unit)!;
    return new Set(legalAll().filter((h) => distK(h, u.pos!) <= (def.params.range ?? 99)));
  }
  // Unit targets: highlight hexes holding eligible Units.
  return new Set(s.units.filter((u) => eligibleTargetUnit(u.uid)).map((u) => u.pos!));
}
const legalAll = (): HexKey[] => allHexes(getData().map.radius);

export function reachable(): Set<HexKey> | null {
  const uid = ctl.ui.selectedUnit;
  if (!uid || !canOrder() || ctl.ui.targeting) return null;
  return new Set(legalDestinations(st(), 0, ctl.ui.orders.spells, uid));
}

export function clickUnit(uid: string) {
  const s = st();
  const u = s.units.find((x) => x.uid === uid);
  if (!u) return;
  const t = ctl.ui.targeting;
  if (t && canOrder()) {
    if (!eligibleTargetUnit(uid)) { ctl.set({ error: 'That Unit is not a valid target for this spell.' }); return; }
    const def = spellCard(s.spells.find((x) => x.sid === t.sid)!.cardId);
    if (def.target === 'ownUnitThenHex') { ctl.set({ targeting: { ...t, unit: uid }, error: null, selectedHex: u.pos }); return; }
    addSpell({ sid: t.sid, unit: uid });
    return;
  }
  ctl.set({ selectedUnit: u.owner === 0 && u.status === 'field' && canOrder() ? uid : null, selectedHex: u.pos, error: null });
}

export function clickHex(h: HexKey) {
  const s = st();
  const t = ctl.ui.targeting;
  if (t && canOrder()) {
    const def = spellCard(s.spells.find((x) => x.sid === t.sid)!.cardId);
    if (def.target === 'hex' || def.target === 'objective' || (def.target === 'ownUnitThenHex' && t.unit)) {
      if (!targetHexes()!.has(h)) { ctl.set({ error: 'Not a valid target hex.' }); return; }
      addSpell({ sid: t.sid, unit: t.unit, hex: h });
      return;
    }
    const elig = s.units.filter((u) => u.pos === h && eligibleTargetUnit(u.uid));
    if (elig.length === 1) { clickUnit(elig[0].uid); return; }
    ctl.set({ selectedHex: h });
    return;
  }
  const sel = ctl.ui.selectedUnit;
  if (sel && canOrder()) {
    const r = reachable();
    if (r?.has(h)) {
      const pm = projectMove(s, 0, ctl.ui.orders.spells, sel)!;
      const moves = { ...ctl.ui.orders.moves };
      if (h === pm.origin) delete moves[sel]; else moves[sel] = h;
      ctl.setOrders({ moves, spells: ctl.ui.orders.spells });
      ctl.set({ selectedUnit: nextIdle(sel), selectedHex: h });
      return;
    }
  }
  // Select the hex; auto-select one of your Units there that has no order yet.
  const mine = s.units.filter((u) => u.owner === 0 && u.status === 'field' && u.pos === h);
  const pickU = canOrder() ? (mine.find((u) => !ctl.ui.orders.moves[u.uid]) ?? mine[0]) : undefined;
  ctl.set({ selectedHex: h, selectedUnit: pickU?.uid ?? null, error: null });
}

/** After ordering a Unit, nothing is auto-selected (keeps the flow predictable). */
function nextIdle(_uid: string): string | null { return null; }

export function startCast(sid: string) {
  if (!canOrder()) return;
  ctl.set({ targeting: { sid }, selectedUnit: null, error: null });
}
export function cancelTargeting() { ctl.set({ targeting: null, error: null }); }
export function removeSpell(i: number) {
  const o = ctl.ui.orders;
  ctl.setOrders(normalize({ moves: o.moves, spells: o.spells.filter((_, j) => j !== i) }));
}
export function holdPosition(uid: string) {
  const moves = { ...ctl.ui.orders.moves };
  delete moves[uid];
  ctl.setOrders({ moves, spells: ctl.ui.orders.spells });
}
export function clearOrders() { ctl.setOrders({ moves: {}, spells: [] }); ctl.set({ targeting: null }); }
export { canOrder };
