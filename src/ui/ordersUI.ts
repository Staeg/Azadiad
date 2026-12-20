import { getData } from '../data/schema';
import { allHexes, distK, type HexKey } from '../core/hex';
import { legalDestinations, projectMove, validateCast } from '../core/orders';
import { objDef, spellCard } from '../core/stats';
import { contestMoments, pAtLeast } from '../ai/predict';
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
  const open = ctl.ui.popup?.kind === 'unit' && ctl.ui.popup.uid === uid;
  ctl.set({ popup: open ? null : { kind: 'unit', uid }, selectedUnit: null, selectedHex: u.pos, error: null });
}

/** Does a hex have anything worth a popup? */
export function hexHasInfo(h: HexKey) {
  const s = st();
  const board = ctl.ui.display ?? s;
  return board.units.some((u) => u.status === 'field' && u.pos === h) || board.objectives.some((o) => o.pos === h)
    || (canOrder() && Object.values(ctl.ui.orders.moves).includes(h));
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
  const open = ctl.ui.popup?.kind === 'hex' && ctl.ui.popup.hex === h;
  ctl.set({ selectedHex: hexHasInfo(h) && !open ? h : null, popup: hexHasInfo(h) && !open ? { kind: 'hex', hex: h } : null, selectedUnit: null, error: null });
}

/** Drag-and-drop Movement: drop a Unit on a hex. Dropping on its own start hex = Hold. */
export function dropUnit(uid: string, h: HexKey): boolean {
  if (!canOrder()) return false;
  const pm = projectMove(st(), 0, ctl.ui.orders.spells, uid);
  if (!pm) return false;
  if (!legalDestinations(st(), 0, ctl.ui.orders.spells, uid).includes(h)) {
    ctl.set({ error: `Out of range: this Unit can move ${pm.dex} hex${pm.dex === 1 ? '' : 'es'}.`, selectedUnit: null });
    return false;
  }
  if (h === pm.origin) { holdPosition(uid); ctl.set({ selectedUnit: null }); return true; }
  const moves = { ...ctl.ui.orders.moves, [uid]: h };
  ctl.set({ holds: ctl.ui.holds.filter((x) => x !== uid), selectedUnit: null, popup: null });
  ctl.setOrders({ moves, spells: ctl.ui.orders.spells });
  return true;
}

/** Your Units that still need an Order (no move and no explicit Hold). */
export function needsOrder(uid: string) {
  return canOrder() && !ctl.ui.orders.moves[uid] && !ctl.ui.holds.includes(uid);
}

/** Where each of your Units would end up if its Orders succeed. */
export function plannedPos(uid: string): HexKey | null {
  const o = ctl.ui.orders;
  if (o.moves[uid]) return o.moves[uid];
  return projectMove(st(), 0, o.spells, uid)?.origin ?? st().units.find((u) => u.uid === uid)?.pos ?? null;
}

export interface ContestPreview { oid: string; typeId: string; hex: HexKey; uids: string[]; mean: number; threshold: number; p: number; xp: number }

/** Average expected roll on every Objective your planned Units would contest (ignores the opponent). */
export function contestPreviews(): ContestPreview[] {
  const s = st();
  if (!canOrder()) return [];
  const o = ctl.ui.orders;
  const hexStat = [...s.phaseFx.hexStat];
  const temp = new Map<string, Partial<Record<string, number>>>();
  const bless = new Map<string, number>();
  for (const c of o.spells) {
    const sp = s.spells.find((x) => x.sid === c.sid);
    if (!sp) continue;
    const d = spellCard(sp.cardId);
    if (d.effect === 'hexOwnStat' && c.hex) hexStat.push({ player: 0, hex: c.hex, stat: d.params.stat, amount: d.params.amount });
    if (d.effect === 'addStat' && c.unit) { const m = temp.get(c.unit) ?? {}; m[d.params.stat] = (m[d.params.stat] ?? 0) + d.params.amount; temp.set(c.unit, m); }
    if (d.effect === 'blessing' && c.hex) bless.set(c.hex, (bless.get(c.hex) ?? 0) + (d.params.dice ?? 0));
  }
  const v = { ...s, phaseFx: { ...s.phaseFx, hexStat } };
  const mine = s.units.filter((u) => u.owner === 0 && u.status === 'field' && !u.exhausted).map((u) => {
    const t = temp.get(u.uid);
    const tempMods = { ...u.tempMods };
    if (t) for (const [k, n] of Object.entries(t)) (tempMods as any)[k] = ((tempMods as any)[k] ?? 0) + n!;
    return { ...u, pos: plannedPos(u.uid), tempMods };
  });
  const out: ContestPreview[] = [];
  for (const ob of s.objectives) {
    const here = mine.filter((u) => u.pos === ob.pos);
    if (!here.length) continue;
    const def = objDef(ob.typeId);
    const m = contestMoments(v, ob.typeId, here, bless.get(ob.pos) ?? 0);
    const threshold = def.threshold + s.phaseFx.sabotage.filter((x) => x.player !== 0 && x.oid === ob.oid).reduce((a, x) => a + x.amount, 0);
    out.push({ oid: ob.oid, typeId: ob.typeId, hex: ob.pos, uids: here.map((u) => u.uid), mean: m.mean, threshold, p: pAtLeast(m.mean, m.varc, threshold), xp: def.xp });
  }
  return out;
}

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
  ctl.set({ holds: [...ctl.ui.holds.filter((x) => x !== uid), uid] });
  ctl.setOrders({ moves, spells: ctl.ui.orders.spells });
}
export function clearOrders() { ctl.setOrders({ moves: {}, spells: [] }); ctl.set({ targeting: null, holds: [], popup: null }); }
export { canOrder };
