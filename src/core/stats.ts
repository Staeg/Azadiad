import { ALL_STATS, getData, type Ability, type AbilityId, type Card, type Stats, type Stat, type UnitCard, type SpellCard, type PassiveCard } from '../data/schema';
import type { GameState, PlayerId, UnitState } from './types';

export const card = (id: string): Card => getData().cards[id];
export const unitCard = (id: string) => getData().cards[id] as UnitCard;
export const spellCard = (id: string) => getData().cards[id] as SpellCard;
export const passiveCard = (id: string) => getData().cards[id] as PassiveCard;
export const objDef = (id: string) => getData().objectives[id];
export const tuning = () => getData().tuning;

export interface StatBreakdown { base: Stats; total: Stats; sources: { label: string; stat: Stat; amount: number }[] }

/** Single place where every stat modifier is applied (PLAN §2.3). */
export function statBreakdown(s: GameState, u: UnitState): StatBreakdown {
  const c = unitCard(u.cardId);
  const base = { ...c.stats };
  const sources: StatBreakdown['sources'] = [];
  for (const st of ALL_STATS) if (u.statMods[st]) sources.push({ label: 'Ascension', stat: st, amount: u.statMods[st]! });
  for (const st of ALL_STATS) if (u.tempMods[st]) sources.push({ label: 'Spell (this phase)', stat: st, amount: u.tempMods[st]! });
  for (const p of s.passives) {
    if (p.owner !== u.owner) continue;
    const pc = passiveCard(p.cardId);
    if (pc.effect === 'statAll') {
      const st = pc.params.stat as Stat;
      if (pc.params.minBase && base[st] < pc.params.minBase) continue;
      sources.push({ label: pc.name, stat: st, amount: pc.params.amount });
    }
  }
  for (const [typeId, holder] of Object.entries(s.ongoing)) {
    if (holder !== u.owner) continue;
    const od = objDef(typeId);
    if (od?.ongoing?.effect === 'statAll') sources.push({ label: od.name, stat: od.ongoing.params.stat, amount: od.ongoing.params.amount });
  }
  if (u.pos) for (const fx of s.phaseFx.hexStat) if (fx.player === u.owner && fx.hex === u.pos) sources.push({ label: 'Spell (this phase)', stat: fx.stat, amount: fx.amount });
  const total = { ...base };
  for (const src of sources) total[src.stat] += src.amount;
  for (const st of ALL_STATS) total[st] = Math.max(0, total[st]);
  return { base, total, sources };
}

export const stats = (s: GameState, u: UnitState): Stats => statBreakdown(s, u).total;

/** Exhausted Units lose all abilities — enforced here, in one place. */
export const abilitiesOf = (u: { exhausted: boolean; abilities: Ability[] }): Ability[] => (u.exhausted ? [] : u.abilities);
export function ability(u: { exhausted: boolean; abilities: Ability[] }, id: AbilityId): Ability | undefined {
  return abilitiesOf(u).find((a) => a.id === id);
}

export const unitName = (u: UnitState) => unitCard(u.cardId).name;
export const playerName = (p: PlayerId, names: [string, string] = ['You', 'AI']) => names[p];

export function passiveCount(s: GameState, p: PlayerId, effect: PassiveCard['effect']) {
  return s.passives.filter((x) => x.owner === p && passiveCard(x.cardId).effect === effect);
}
export function ongoingHeld(s: GameState, p: PlayerId, effect: string) {
  return Object.entries(s.ongoing).filter(([t, h]) => h === p && objDef(t)?.ongoing?.effect === effect).map(([t]) => objDef(t));
}

export const ABILITY_TEXT: Record<AbilityId, (x: number) => string> = {
  initiatePhysical: () => 'Initiate (Physical): can start a Physical Battle when sharing a hex with enemies.',
  initiateMental: () => 'Initiate (Mental): can start a Mental Battle when sharing a hex with enemies.',
  barrage: () => 'Barrage: attacks hit every enemy within range.',
  shatter: (x) => `Shatter ${x}: each attack reduces the target's AR by ${x}.`,
  intimidate: (x) => `Intimidate ${x}: enemy Units on the same hex with lower STR have −${x} INT in Mental Battles.`,
  followup: () => 'Followup: a Physical Battle follows immediately after a Mental Battle this Unit is in (if not Exhausted).',
  bloodthirsty: () => `Bloodthirsty: gains ${tuning().bloodthirstyXp} XP when its side wins a Physical Battle.`,
  mastermind: () => `Mastermind: gains ${tuning().mastermindXp} XP when its side wins a Mental Battle.`,
};
export const ABILITY_SHORT: Record<AbilityId, (x: number) => string> = {
  initiatePhysical: () => 'Initiate ⚔', initiateMental: () => 'Initiate ✦', barrage: () => 'Barrage',
  shatter: (x) => `Shatter ${x}`, intimidate: (x) => `Intimidate ${x}`, followup: () => 'Followup',
  bloodthirsty: () => 'Bloodthirsty', mastermind: () => 'Mastermind',
};
