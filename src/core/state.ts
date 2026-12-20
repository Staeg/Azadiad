import { getData } from '../data/schema';
import { hqs, initialObjectives } from './mapgen';
import { makeStreams, pick, shuffle } from './rng';
import { card, passiveCard, spellCard, unitCard, unitName } from './stats';
import { emptyFx, type BoardSnap, type GameEvent, type GameState, type PlayerId, type UnitState } from './types';

export function newId(s: GameState, prefix: string): string {
  return `${prefix}${s.nextId++}`;
}

export function buildDeck(s: GameState): string[] {
  const { cardIds, tuning } = getData();
  const deck: string[] = [];
  for (const id of cardIds) for (let i = 0; i < tuning.copiesPerCard; i++) deck.push(id);
  return shuffle(s.rng.deck, deck);
}

export function createGame(seed: string): GameState {
  const { map } = getData();
  const s: GameState = {
    seed,
    rng: makeStreams(seed),
    phase: 'assembly',
    fieldPhase: 1,
    deck: [],
    scavenge: [],
    draft: null,
    units: [],
    spells: [],
    passives: [],
    objectives: [],
    ongoing: {},
    spawnCount: 0,
    lastSpawn: null,
    hq: hqs(map.radius),
    xpEarned: [0, 0],
    orders: [null, null],
    nextId: 1,
    result: null,
    phaseFx: emptyFx(),
  };
  s.deck = buildDeck(s);
  s.objectives = initialObjectives(s.rng.map, () => newId(s, 'o'));
  return s;
}

export function snapshot(s: GameState): BoardSnap {
  return {
    units: s.units.map((u) => ({ uid: u.uid, pos: u.pos, status: u.status, exhausted: u.exhausted, xp: u.xp })),
    objectives: s.objectives.map((o) => ({ ...o })),
    ongoing: { ...s.ongoing },
    xpEarned: [...s.xpEarned] as [number, number],
  };
}

export const unitById = (s: GameState, uid: string) => s.units.find((u) => u.uid === uid)!;
export const fieldUnits = (s: GameState, p?: PlayerId) => s.units.filter((u) => u.status === 'field' && (p === undefined || u.owner === p));

/** A drafted card takes effect immediately on the Field. */
export function activateCard(s: GameState, p: PlayerId, cardId: string, ev: GameEvent[]) {
  const c = card(cardId);
  if (c.kind === 'unit') {
    const u: UnitState = {
      uid: newId(s, 'u'), cardId, owner: p, pos: s.hq[p], status: 'field', xp: 0, exhausted: false,
      returnPhase: null, abilities: c.abilities.map((a) => ({ ...a })), statMods: {}, tempMods: {}, secondWindUsed: false,
    };
    s.units.push(u);
    ev.push({ t: 'deploy', uid: u.uid });
  } else if (c.kind === 'spell') {
    s.spells.push({ sid: newId(s, 's'), cardId, owner: p, cooldownLeft: 0, usesLeft: c.uses ?? null });
  } else {
    s.passives.push({ pid: newId(s, 'p'), cardId, owner: p });
  }
}

export function grantXp(s: GameState, u: UnitState, amount: number, reason: string, ev: GameEvent[]) {
  if (u.status !== 'field' || amount <= 0) return;
  u.xp += amount;
  s.xpEarned[u.owner] += amount;
  ev.push({ t: 'xp', uid: u.uid, amount, reason });
}

/** Immediate Ascension: any Field Unit at its threshold leaves for the Culmination pool. */
export function checkAscensions(s: GameState, ev: GameEvent[]) {
  for (const u of [...s.units]) {
    if (u.status !== 'field' || u.xp < unitCard(u.cardId).xpToAscend) continue;
    u.status = 'ascended';
    u.pos = null;
    const tr = unitCard(u.cardId).ascend;
    let text: string | undefined;
    if (tr) {
      u.abilities = u.abilities.filter((a) => !tr.removeAbilities.includes(a.id));
      for (const a of tr.addAbilities) u.abilities.push({ ...a });
      for (const [st, v] of Object.entries(tr.statMods)) (u.statMods as any)[st] = ((u.statMods as any)[st] ?? 0) + v!;
      const bits: string[] = [];
      if (tr.removeAbilities.length) bits.push(`loses ${tr.removeAbilities.join(', ')}`);
      if (tr.addAbilities.length) bits.push(`gains ${tr.addAbilities.map((a) => a.id + (a.x > 1 ? ' ' + a.x : '')).join(', ')}`);
      if (Object.keys(tr.statMods).length) bits.push(Object.entries(tr.statMods).map(([k, v]) => `${v! > 0 ? '+' : ''}${v} ${k}`).join(', '));
      if (tr.scavenge) {
        if (s.scavenge.length) {
          const cid = pick(s.rng.deck, s.scavenge);
          s.scavenge.splice(s.scavenge.indexOf(cid), 1);
          bits.push(`scavenges ${card(cid).name} from the discard pile`);
          ev.push({ t: 'ascend', uid: u.uid, text: bits.join('; ') });
          activateCard(s, u.owner, cid, ev);
          continue;
        }
        bits.push('finds nothing to scavenge');
      }
      text = bits.join('; ') || undefined;
    }
    ev.push({ t: 'ascend', uid: u.uid, text });
  }
}

export function banish(s: GameState, u: UnitState, ev: GameEvent[]) {
  if (u.status !== 'field') return;
  u.status = 'banished';
  u.pos = null;
  u.returnPhase = s.fieldPhase + 2;
  // Cleanse: Banishment clears Exhaustion and all other status effects.
  u.exhausted = false;
  u.tempMods = {};
  u.secondWindUsed = false;
  ev.push({ t: 'banish', uid: u.uid });
  for (const p of s.passives) {
    const pc = passiveCard(p.cardId);
    if (p.owner !== u.owner || pc.effect !== 'vengeance') continue;
    for (const o of fieldUnits(s, u.owner)) grantXp(s, o, pc.params.amount ?? 1, `${pc.name} (${unitName(u)} Banished)`, ev);
  }
}

export function exhaust(s: GameState, u: UnitState, ev: GameEvent[]) {
  if (u.exhausted) return;
  u.exhausted = true;
  ev.push({ t: 'exhaust', uid: u.uid });
}

/** Start of a Field phase's Orders: Banished Units due back return to HQ. */
export function startFieldPhase(s: GameState, ev: GameEvent[]) {
  for (const u of s.units) {
    if (u.status === 'banished' && u.returnPhase !== null && u.returnPhase <= s.fieldPhase) {
      u.status = 'field';
      u.pos = s.hq[u.owner];
      u.returnPhase = null;
      ev.push({ t: 'return', uid: u.uid });
    }
  }
  s.phase = 'orders';
  s.orders = [null, null];
}

export function spellReady(sp: { cooldownLeft: number; usesLeft: number | null }) {
  return sp.cooldownLeft === 0 && (sp.usesLeft === null || sp.usesLeft > 0);
}
export const spellOf = (s: GameState, sid: string) => s.spells.find((x) => x.sid === sid)!;
export const spellDef = (s: GameState, sid: string) => spellCard(spellOf(s, sid).cardId);
