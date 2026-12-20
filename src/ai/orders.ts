import { getData } from '../data/schema';
import { allHexes, distK, type HexKey } from '../core/hex';
import { projectMove, validateCast } from '../core/orders';
import { battleType } from '../core/resolution';
import { makeStreams } from '../core/rng';
import { spellReady } from '../core/state';
import { objDef, spellCard, stats, tuning, unitCard } from '../core/stats';
import { other, type GameState, type Orders, type PlayerId, type SpellCast, type UnitState } from '../core/types';
import { battleOutcome, clearPredictCache, contestMoments, pAtLeast, pBeats, unitWorth } from './predict';

/**
 * Heuristic Orders (PLAN §5.2): score (Unit, hex) options with real-engine
 * battle predictions and contest odds, coordinate via greedy local search,
 * then decide Spells against the planned moves.
 */
export function chooseOrders(view: GameState, p: PlayerId): Orders {
  const v = structuredClone(view);
  clearPredictCache();
  const rng = makeStreams(`${v.seed}:ai${p}:${v.fieldPhase}`).misc;
  const thr = tuning().ai.spellThreshold;
  const opp = other(p);
  const radius = getData().map.radius;
  const mine = v.units.filter((u) => u.owner === p && u.status === 'field' && u.pos);
  const enemies = v.units.filter((u) => u.owner === opp && u.status === 'field' && u.pos);
  const objAt = new Map(v.objectives.map((o) => [o.pos, o]));
  const dexOf = (u: UnitState) => stats(v, u).DEX;
  const spells: SpellCast[] = [];
  const ready = v.spells.filter((s) => s.owner === p && spellReady(s));
  const take = (cardEffect: string) => {
    const i = ready.findIndex((s) => spellCard(s.cardId).effect === cardEffect);
    return i < 0 ? null : ready.splice(i, 1)[0];
  };

  // Purify first: a worthy Exhausted Unit is planned as if already restored.
  for (const u of mine.filter((x) => x.exhausted).sort((a, b) => unitWorth(v, b) - unitWorth(v, a))) {
    if (unitWorth(v, u) < 1.2) break;
    const sp = take('purify');
    if (!sp) break;
    spells.push({ sid: sp.sid, unit: u.uid });
    u.exhausted = false;
  }

  const enemyAt = (h: HexKey) => enemies.filter((e) => e.pos === h);
  const enemyReach = (h: HexKey) => enemies.filter((e) => e.pos !== h && distK(e.pos!, h) <= dexOf(e));
  const assign = new Map<string, HexKey>(mine.map((u) => [u.uid, u.pos!]));
  const groupAt = (h: HexKey, except?: string) => mine.filter((u) => u.uid !== except && assign.get(u.uid) === h);

  function hexValue(h: HexKey, group: UnitState[]): number {
    if (!group.length) return 0;
    let val = 0;
    const stay = enemyAt(h);
    const reach = enemyReach(h).sort((a, b) => stats(v, b).STR + stats(v, b).INT - stats(v, a).STR - stats(v, a).INT).slice(0, 5);
    const obj = objAt.get(h);
    const attraction = obj ? 0.4 : 0.12;
    let pBattleWin = 0;
    // Chance our group is still able to contest after any Battle here.
    let pSurvive = 1;
    if (stay.length) {
      const o1 = battleOutcome(v, p, group, stay, rng);
      val += 0.65 * o1.score;
      if (o1.kind) { pBattleWin = o1.pWin; pSurvive *= 1 - 0.65 * (1 - o1.pWin); }
    }
    if (reach.length) {
      const o2 = battleOutcome(v, p, group, [...stay, ...reach], rng);
      val += attraction * o2.score + 0.15 * Math.min(0, o2.score);
      if (o2.kind) pSurvive *= 1 - attraction * (1 - o2.pWin);
    }
    if (obj) {
      const def = objDef(obj.typeId);
      const elig = group.filter((u) => !u.exhausted);
      if (elig.length) {
        const m = contestMoments(v, obj.typeId, elig);
        let pWin = pAtLeast(m.mean, m.varc, def.threshold);
        const foes = [...stay, ...reach].filter((e) => !e.exhausted);
        if (foes.length) {
          let pPresent = stay.some((e) => !e.exhausted) ? 0.65 : attraction;
          pPresent *= 1 - 0.7 * pBattleWin;
          const em = contestMoments(v, obj.typeId, foes);
          pWin *= 1 - pPresent * pBeats(em, m) * pAtLeast(em.mean, em.varc, def.threshold);
        }
        const worth = elig.reduce((a, u) => a + unitWorth(v, u), 0) / elig.length;
        let reward = def.xp * worth;
        const share = Math.floor(def.xp / elig.length);
        for (const u of elig) if (u.xp + share >= unitCard(u.cardId).xpToAscend && unitWorth(v, u) > 0.5) reward += 3;
        if (def.ongoing && v.ongoing[obj.typeId] !== p) reward += def.ongoing.effect === 'draftRetention' ? 2 : 3;
        val += pWin * pSurvive * reward;
      }
    }
    return val;
  }

  function positional(u: UnitState, h: HexKey, dex: number): number {
    const d = Math.max(dex, 1);
    if (u.exhausted) {
      // Exhausted: drift toward enemies (a Physical death would wash Exhaustion).
      let best = 0;
      for (const e of enemies) best = Math.max(best, 0.4 / (1 + distK(h, e.pos!) / d));
      return best * unitWorth(v, u);
    }
    let best = 0;
    for (const o of v.objectives) {
      if (o.pos === h) continue;
      const turns = Math.max(0, distK(h, o.pos) - 0.001) / d;
      best = Math.max(best, (objDef(o.typeId).xp * 0.3) / (1 + turns));
    }
    return best * unitWorth(v, u);
  }

  function candidates(origin: HexKey, dex: number): HexKey[] {
    const inRange = allHexes(radius).filter((h) => distK(h, origin) <= dex);
    const set = new Set<HexKey>([origin]);
    for (const h of inRange) if (objAt.has(h) || enemies.some((e) => e.pos === h) || mine.some((m) => m.pos === h)) set.add(h);
    // Best approach hex toward each objective and each enemy.
    for (const target of [...v.objectives.map((o) => o.pos), ...enemies.map((e) => e.pos!)]) {
      let bestH = origin, bestD = Infinity;
      for (const h of inRange) { const dd = distK(h, target); if (dd < bestD) { bestD = dd; bestH = h; } }
      set.add(bestH);
    }
    return [...set];
  }

  function bestFor(u: UnitState, origin: HexKey, dex: number, pool?: HexKey[]): { hex: HexKey; gain: number } {
    let best = { hex: origin, gain: -Infinity };
    for (const h of pool ?? candidates(origin, dex)) {
      const g = groupAt(h, u.uid);
      const gain = hexValue(h, [...g, u]) - hexValue(h, g) + positional(u, h, dexOf(u)) - 0.01 * distK(h, origin);
      if (gain > best.gain + 1e-9) best = { hex: h, gain };
    }
    return best;
  }

  const order = [...mine].sort((a, b) => unitWorth(v, b) - unitWorth(v, a) || (a.uid < b.uid ? -1 : 1));
  for (let pass = 0; pass < 3; pass++) {
    let changed = false;
    for (const u of order) {
      const b = bestFor(u, u.pos!, dexOf(u));
      if (assign.get(u.uid) !== b.hex) { assign.set(u.uid, b.hex); changed = true; }
    }
    if (!changed) break;
  }

  // --- Pre-Movement spells that change where a Unit can go ---------------
  const moved = new Set<string>();
  const curGain = (u: UnitState) => {
    const h = assign.get(u.uid)!;
    const g = groupAt(h, u.uid);
    return hexValue(h, [...g, u]) - hexValue(h, g) + positional(u, h, dexOf(u));
  };
  const tryMoveSpell = (effect: string, alt: (u: UnitState) => { hex: HexKey; gain: number; cast: SpellCast }, mult: number) => {
    const sp = ready.find((s) => spellCard(s.cardId).effect === effect);
    if (!sp) return;
    let best: { u: UnitState; hex: HexKey; d: number; cast: SpellCast } | null = null;
    for (const u of order) {
      if (moved.has(u.uid)) continue;
      const a = alt(u);
      const d = a.gain - curGain(u);
      if (d > thr * mult && (!best || d > best.d)) best = { u, hex: a.hex, d, cast: { ...a.cast, sid: sp.sid } };
    }
    if (!best) return;
    ready.splice(ready.indexOf(sp), 1);
    spells.push(best.cast);
    assign.set(best.u.uid, best.hex);
    moved.add(best.u.uid);
  };
  tryMoveSpell('addStat', (u) => {
    const def = spellCard(ready.find((s) => spellCard(s.cardId).effect === 'addStat')!.cardId);
    const b = bestFor(u, u.pos!, dexOf(u) + def.params.amount);
    return { ...b, cast: { sid: '', unit: u.uid } };
  }, 1);
  tryMoveSpell('blink', (u) => {
    const def = spellCard(ready.find((s) => spellCard(s.cardId).effect === 'blink')!.cardId);
    const b = bestFor(u, u.pos!, def.params.range);
    return { ...b, cast: { sid: '', unit: u.uid, hex: b.hex } };
  }, 2.5);
  tryMoveSpell('recall', (u) => {
    const b = bestFor(u, v.hq[p], dexOf(u));
    return { ...b, cast: { sid: '', unit: u.uid } };
  }, 1.5);

  // --- Battle spells on hexes where we expect to meet enemies -------------
  const myHexes = [...new Set([...assign.values()])];
  const contested = myHexes.filter((h) => enemyAt(h).length).map((h) => ({ h, o: battleOutcome(v, p, groupAt(h), enemyAt(h), rng) }));
  const truce = ready.find((s) => spellCard(s.cardId).effect === 'truce');
  if (truce) {
    const worst = contested.filter((c) => c.o.kind && 0.65 * c.o.score < -thr).sort((a, b) => a.o.score - b.o.score)[0];
    if (worst) { spells.push({ sid: truce.sid, hex: worst.h }); ready.splice(ready.indexOf(truce), 1); worst.o = { score: 0, pWin: 0.5, kind: null }; }
  }
  const provoke = ready.find((s) => spellCard(s.cardId).effect === 'provoke');
  if (provoke) {
    const best = contested
      .filter((c) => !c.o.kind && !battleType([...groupAt(c.h), ...enemyAt(c.h)], (u) => stats(v, u).INI, false))
      .map((c) => ({ ...c, po: battleOutcome(v, p, groupAt(c.h), enemyAt(c.h), rng, true) }))
      .filter((c) => 0.65 * c.po.score > thr)
      .sort((a, b) => b.po.score - a.po.score)[0];
    if (best) { spells.push({ sid: provoke.sid, hex: best.h }); ready.splice(ready.indexOf(provoke), 1); }
  }
  for (const sp of ready.filter((s) => spellCard(s.cardId).effect === 'hexOwnStat')) {
    const def = spellCard(sp.cardId);
    const stat = def.params.stat as string;
    let best: { h: HexKey; val: number } | null = null;
    for (const c of contested) {
      if (!c.o.kind) continue;
      const relevant = (c.o.kind === 'physical' && (stat === 'AR' || stat === 'STR' || stat === 'CON')) || (c.o.kind === 'mental' && (stat === 'INT' || stat === 'WP'));
      if (!relevant || c.o.pWin > 0.92) continue;
      const val = 1.5 + (1 - c.o.pWin) * 2;
      if (!best || val > best.val) best = { h: c.h, val };
    }
    if (!best && stat === 'INT') {
      for (const h of myHexes) {
        const o = objAt.get(h);
        if (!o || !objDef(o.typeId).stats.INT) continue;
        const g = groupAt(h).filter((u) => !u.exhausted);
        if (!g.length) continue;
        const def2 = objDef(o.typeId);
        const m0 = contestMoments(v, o.typeId, g);
        const extra = (2 * g.length * (def2.stats.INT! + 1)) / 2;
        const val = (pAtLeast(m0.mean + extra, m0.varc * 1.3, def2.threshold) - pAtLeast(m0.mean, m0.varc, def2.threshold)) * def2.xp;
        if (!best || val > best.val) best = { h, val };
      }
    }
    if (best && best.val >= thr) { spells.push({ sid: sp.sid, hex: best.h }); ready.splice(ready.indexOf(sp), 1); }
  }

  // --- Contest spells ------------------------------------------------------
  const blessing = ready.find((s) => spellCard(s.cardId).effect === 'blessing');
  if (blessing) {
    const dice = spellCard(blessing.cardId).params.dice;
    let best: { h: HexKey; val: number } | null = null;
    for (const h of myHexes) {
      const o = objAt.get(h);
      const g = groupAt(h).filter((u) => !u.exhausted);
      if (!o || !g.length) continue;
      const def = objDef(o.typeId);
      const m0 = contestMoments(v, o.typeId, g), m1 = contestMoments(v, o.typeId, g, dice);
      const val = (pAtLeast(m1.mean, m1.varc, def.threshold) - pAtLeast(m0.mean, m0.varc, def.threshold)) * (def.xp + (def.ongoing ? 3 : 0)) * 2;
      if (!best || val > best.val) best = { h, val };
    }
    if (best && best.val >= thr * 0.6) { spells.push({ sid: blessing.sid, hex: best.h }); ready.splice(ready.indexOf(blessing), 1); }
  }
  const sabotage = ready.find((s) => spellCard(s.cardId).effect === 'sabotage');
  if (sabotage) {
    const amt = spellCard(sabotage.cardId).params.amount;
    let best: { h: HexKey; val: number } | null = null;
    for (const o of v.objectives) {
      const foes = enemyAt(o.pos).filter((e) => !e.exhausted);
      if (!foes.length) continue;
      const def = objDef(o.typeId);
      const m = contestMoments(v, o.typeId, foes);
      const val = 0.65 * (pAtLeast(m.mean, m.varc, def.threshold) - pAtLeast(m.mean, m.varc, def.threshold + amt)) * (def.xp + (def.ongoing ? 3 : 0));
      if (!best || val > best.val) best = { h: o.pos, val };
    }
    if (best && best.val >= thr * 0.8) { spells.push({ sid: sabotage.sid, hex: best.h }); ready.splice(ready.indexOf(sabotage), 1); }
  }

  // --- Assemble & validate -----------------------------------------------
  const valid: SpellCast[] = [];
  for (const c of spells) if (!validateCast(view, p, c, [...valid, c])) valid.push(c);
  const moves: Record<string, HexKey> = {};
  for (const u of mine) {
    const dest = assign.get(u.uid)!;
    const pm = projectMove(view, p, valid, u.uid);
    if (!pm || dest === pm.origin) continue;
    if (distK(dest, pm.origin) <= pm.dex) moves[u.uid] = dest;
  }
  return { moves, spells: valid };
}
