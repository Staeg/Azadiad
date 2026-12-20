import type { SpellWindow } from '../data/schema';
import { startAssembly } from './assembly';
import { label, type HexKey } from './hex';
import { spawnObjective } from './mapgen';
import { runMental } from './mental';
import { runPhysical } from './physical';
import { die } from './rng';
import { banish, checkAscensions, exhaust, grantXp, newId, snapshot, unitById } from './state';
import { ability, abilitiesOf, objDef, ongoingHeld, passiveCard, passiveCount, spellCard, stats, tuning, unitName } from './stats';
import { emptyFx, other, type Combatant, type GameEvent, type GameState, type PlayerId, type SpellCast, type UnitState } from './types';
import { runCulmination } from './culmination';

const PNAME = ['You', 'AI'];

export function combatantOf(s: GameState, u: UnitState): Combatant {
  return { uid: u.uid, side: u.owner, cardId: u.cardId, name: unitName(u), stats: stats(s, u), abilities: abilitiesOf(u) };
}

/** Battle type on a hex: highest-INI Initiator decides; Mental wins ties. */
export function battleType(units: UnitState[], getIni: (u: UnitState) => number, provoked: boolean): 'physical' | 'mental' | null {
  const inits = units.filter((u) => ability(u, 'initiatePhysical') || ability(u, 'initiateMental'));
  if (!inits.length) return provoked ? 'physical' : null;
  const top = Math.max(...inits.map(getIni));
  const best = inits.filter((u) => getIni(u) === top);
  return best.some((u) => ability(u, 'initiateMental')) ? 'mental' : 'physical';
}

export function mentalWpBonus(s: GameState): [number, number] {
  const b = (p: PlayerId) => ongoingHeld(s, p, 'mentalWp').reduce((a, o) => a + (o!.ongoing!.params.amount ?? 0), 0);
  return [b(0), b(1)];
}
export function secondWindSet(s: GameState, units: UnitState[]): Set<string> {
  return new Set(units.filter((u) => passiveCount(s, u.owner, 'secondWind').length > 0 && !u.secondWindUsed).map((u) => u.uid));
}

function castSpells(s: GameState, window: SpellWindow, ev: GameEvent[]) {
  // Spells in one window resolve simultaneously. Every effect is additive, an
  // idempotent flag, or touches only the caster's own Units (PLAN §3.1), so
  // applying them in any order gives the same result.
  for (const p of [0, 1] as PlayerId[]) {
    for (const c of s.orders[p]?.spells ?? []) {
      const sp = s.spells.find((x) => x.sid === c.sid);
      if (!sp) continue;
      const def = spellCard(sp.cardId);
      if (def.window !== window) continue;
      applySpell(s, p, def.id, c, ev);
      sp.cooldownLeft = (def.cooldown ?? 0) + 1;
      if (sp.usesLeft !== null) sp.usesLeft--;
    }
  }
}

function applySpell(s: GameState, p: PlayerId, cardId: string, c: SpellCast, ev: GameEvent[]) {
  const def = spellCard(cardId);
  const u = c.unit ? s.units.find((x) => x.uid === c.unit && x.status === 'field') : undefined;
  const obj = c.hex ? s.objectives.find((o) => o.pos === c.hex) : undefined;
  let text = `${PNAME[p]} cast ${def.name}`;
  switch (def.effect) {
    case 'addStat':
      if (!u) return;
      (u.tempMods as any)[def.params.stat] = ((u.tempMods as any)[def.params.stat] ?? 0) + def.params.amount;
      text += ` on ${unitName(u)} (+${def.params.amount} ${def.params.stat})`;
      break;
    case 'recall':
      if (!u) return;
      u.pos = s.hq[p];
      text += `: ${unitName(u)} returns to HQ`;
      break;
    case 'blink':
      if (!u || !c.hex) return;
      u.pos = c.hex;
      text += `: ${unitName(u)} blinks to ${label(c.hex)}`;
      break;
    case 'provoke':
      if (!s.phaseFx.provoked.includes(c.hex!)) s.phaseFx.provoked.push(c.hex!);
      text += ` on ${label(c.hex!)}`;
      break;
    case 'truce':
      if (!s.phaseFx.truced.includes(c.hex!)) s.phaseFx.truced.push(c.hex!);
      text += ` on ${label(c.hex!)}`;
      break;
    case 'hexOwnStat':
      s.phaseFx.hexStat.push({ player: p, hex: c.hex!, stat: def.params.stat, amount: def.params.amount });
      text += ` on ${label(c.hex!)} (+${def.params.amount} ${def.params.stat})`;
      break;
    case 'purify':
      if (!u) return;
      u.exhausted = false;
      text += `: ${unitName(u)} is no longer Exhausted`;
      break;
    case 'sabotage':
      if (!obj) return;
      s.phaseFx.sabotage.push({ player: p, oid: obj.oid, amount: def.params.amount });
      text += ` on ${objDef(obj.typeId).name} (opponent threshold +${def.params.amount})`;
      break;
    case 'blessing':
      if (!obj) return;
      s.phaseFx.blessing.push({ player: p, oid: obj.oid, dice: def.params.dice });
      text += ` on ${objDef(obj.typeId).name} (+${def.params.dice} dice)`;
      break;
  }
  ev.push({ t: 'spell', player: p, cardId, text, hex: c.hex, unit: c.unit });
}

function runBattles(s: GameState, ev: GameEvent[]) {
  const hexes = [...new Set(s.units.filter((u) => u.status === 'field').map((u) => u.pos!))].sort();
  for (const hex of hexes) {
    const here = () => s.units.filter((u) => u.status === 'field' && u.pos === hex);
    const units = here();
    if (!units.some((u) => u.owner === 0) || !units.some((u) => u.owner === 1)) continue;
    if (s.phaseFx.truced.includes(hex)) { ev.push({ t: 'log', text: `Truce at ${label(hex)}: no Battle.` }); continue; }
    const provoked = s.phaseFx.provoked.includes(hex);
    const kind = battleType(units, (u) => stats(s, u).INI, provoked);
    if (!kind) continue;
    const top = units.filter((u) => ability(u, 'initiatePhysical') || ability(u, 'initiateMental')).sort((a, b) => stats(s, b).INI - stats(s, a).INI)[0];
    const reason = top ? `${unitName(top)} (${PNAME[top.owner]}, INI ${stats(s, top).INI}) initiates` : 'Provoked';
    if (kind === 'mental') {
      mentalBattle(s, hex, units, reason, ev);
      // Followup: a non-Exhausted Followup Unit forces a Physical Battle next.
      const after = here();
      const fu = after.find((u) => ability(u, 'followup'));
      if (fu && after.some((u) => u.owner === 0) && after.some((u) => u.owner === 1))
        physicalBattle(s, hex, after, `Followup by ${unitName(fu)}`, ev);
    } else {
      physicalBattle(s, hex, units, reason, ev);
    }
    checkAscensions(s, ev);
  }
}

function mentalBattle(s: GameState, hex: HexKey, units: UnitState[], reason: string, ev: GameEvent[]) {
  const duel = runMental(units.map((u) => combatantOf(s, u)), mentalWpBonus(s), secondWindSet(s, units), s.rng.dice);
  const rep = duel.replay();
  const winner: PlayerId | null = rep.loser === 0 ? 1 : rep.loser === 1 ? 0 : null;
  ev.push({ t: 'battle', hex, kind: 'mental', reason, mental: rep, winner });
  for (const uid of duel.secondWindUsed) unitById(s, uid).secondWindUsed = true;
  for (const uid of rep.exhausted) exhaust(s, unitById(s, uid), ev);
  if (winner !== null)
    for (const u of units) if (u.owner === winner && ability(u, 'mastermind')) grantXp(s, u, tuning().mastermindXp, 'Mastermind', ev);
}

function physicalBattle(s: GameState, hex: HexKey, units: UnitState[], reason: string, ev: GameEvent[]) {
  const rep = runPhysical(units.map((u) => combatantOf(s, u)), true);
  ev.push({ t: 'battle', hex, kind: 'physical', reason, physical: rep, winner: rep.winner });
  // Every Unit at 0 HP is Banished, whatever the outcome (incl. stalemate).
  for (const uid of rep.dead) banish(s, unitById(s, uid), ev);
  if (rep.winner !== null)
    for (const u of units) if (u.status === 'field' && u.owner === rep.winner && ability(u, 'bloodthirsty')) grantXp(s, u, tuning().bloodthirstyXp, 'Bloodthirsty', ev);
}

export function contestDice(s: GameState, oid: string, typeId: string, p: PlayerId, units: UnitState[]) {
  const def = objDef(typeId);
  const dice: number[] = [];
  for (const [st, sides] of Object.entries(def.stats)) {
    const total = units.reduce((a, u) => a + (stats(s, u) as any)[st], 0);
    for (let i = 0; i < total; i++) dice.push(sides!);
  }
  const bonus = s.phaseFx.blessing.filter((b) => b.player === p && b.oid === oid).reduce((a, b) => a + b.dice, 0);
  const bonusSides = Math.max(...Object.values(def.stats).map((v) => v!));
  for (let i = 0; i < bonus; i++) dice.push(bonusSides);
  const threshold = def.threshold + s.phaseFx.sabotage.filter((x) => x.player !== p && x.oid === oid).reduce((a, x) => a + x.amount, 0);
  return { dice, threshold };
}

function runContests(s: GameState, ev: GameEvent[]) {
  const completed: string[] = [];
  for (const o of [...s.objectives].sort((a, b) => (a.oid < b.oid ? -1 : 1))) {
    const def = objDef(o.typeId);
    const eligible = s.units.filter((u) => u.status === 'field' && u.pos === o.pos && !u.exhausted);
    if (!eligible.length) continue;
    const rolls: Extract<GameEvent, { t: 'contest' }>['rolls'] = [];
    for (const p of [0, 1] as PlayerId[]) {
      const mine = eligible.filter((u) => u.owner === p);
      if (!mine.length) continue;
      const { dice, threshold } = contestDice(s, o.oid, o.typeId, p, mine);
      const vals = dice.map((sides) => die(s.rng.contest, sides));
      rolls.push({ player: p, dice: vals, sides: dice, sum: vals.reduce((a, b) => a + b, 0), threshold, uids: mine.map((u) => u.uid) });
    }
    const cleared = rolls.filter((r) => r.sum >= r.threshold);
    const top = Math.max(-1, ...cleared.map((r) => r.sum));
    const best = cleared.filter((r) => r.sum === top);
    const winner = best.length === 1 ? best[0].player : null;
    ev.push({ t: 'contest', oid: o.oid, typeId: o.typeId, hex: o.pos, rolls, winner });
    if (winner === null) continue;
    // XP split evenly; remainder to the biggest contributors of the contest stats.
    const mine = eligible.filter((u) => u.owner === winner);
    const contrib = (u: UnitState) => Object.keys(def.stats).reduce((a, st) => a + (stats(s, u) as any)[st], 0);
    const order = [...mine].sort((a, b) => contrib(b) - contrib(a) || (a.uid < b.uid ? -1 : 1));
    const per = Math.floor(def.xp / mine.length);
    let rem = def.xp - per * mine.length;
    for (const u of order) {
      const amt = per + (rem > 0 ? 1 : 0);
      if (rem > 0) rem--;
      grantXp(s, u, amt, def.name, ev);
    }
    for (const pc of passiveCount(s, winner, 'contestXp'))
      for (const u of mine) grantXp(s, u, passiveCard(pc.cardId).params.amount ?? 1, passiveCard(pc.cardId).name, ev);
    if (def.ongoing && s.ongoing[o.typeId] !== winner) {
      s.ongoing[o.typeId] = winner;
      ev.push({ t: 'log', player: winner, text: `${PNAME[winner]} now hold${winner === 0 ? '' : 's'} ${def.name} (ongoing for its holder: ${def.ongoing.text})` });
    }
    completed.push(o.oid);
    checkAscensions(s, ev);
  }
  // Completed Objectives are removed and replaced (PLAN §1).
  s.objectives = s.objectives.filter((o) => !completed.includes(o.oid));
  for (let i = 0; i < completed.length; i++) {
    const r = spawnObjective(s, () => newId(s, 'o'));
    if (r) ev.push({ t: 'spawn', obj: r.obj, mirrored: r.mirrored });
  }
}

/** Full Resolution sub-phase. Both players' orders must be in. */
export function resolveField(s: GameState, ev: GameEvent[]) {
  const step = (n: number, name: string) => ev.push({ t: 'step', n, name });
  const snap = () => ev.push({ t: 'snapshot', board: snapshot(s) });

  step(1, 'Pre-Movement Spells');
  castSpells(s, 'preMovement', ev);
  snap();

  step(2, 'Movement');
  const moves: { uid: string; from: HexKey; to: HexKey }[] = [];
  for (const p of [0, 1] as PlayerId[]) {
    for (const [uid, to] of Object.entries(s.orders[p]?.moves ?? {})) {
      const u = s.units.find((x) => x.uid === uid);
      if (!u || u.status !== 'field' || !u.pos || u.pos === to) continue;
      moves.push({ uid, from: u.pos, to });
    }
  }
  for (const m of moves) unitById(s, m.uid).pos = m.to;
  ev.push({ t: 'move', moves });
  snap();

  step(3, 'Pre-Battle Spells');
  castSpells(s, 'preBattle', ev);
  snap();

  step(4, 'Battles');
  runBattles(s, ev);
  snap();

  step(5, 'Pre-Contest Spells');
  castSpells(s, 'preContest', ev);
  snap();

  step(6, 'Contests');
  runContests(s, ev);
  snap();

  endFieldPhase(s, ev);
}

function endFieldPhase(s: GameState, ev: GameEvent[]) {
  for (const sp of s.spells) if (sp.cooldownLeft > 0) sp.cooldownLeft--;
  for (const u of s.units) u.tempMods = {};
  s.phaseFx = emptyFx();
  s.orders = [null, null];
  s.fieldPhase += 1;
  if (s.fieldPhase > tuning().fieldPhases) {
    s.phase = 'culmination';
    runCulmination(s, ev);
  } else {
    startAssembly(s);
  }
}
export { other };
