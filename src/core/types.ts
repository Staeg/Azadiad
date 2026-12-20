import type { Ability, Stats, Stat } from '../data/schema';
import type { HexKey } from './hex';
import type { RngHolder } from './rng';

export type PlayerId = 0 | 1;
export const other = (p: PlayerId): PlayerId => (p === 0 ? 1 : 0);

export interface UnitState {
  uid: string;
  cardId: string;
  owner: PlayerId;
  pos: HexKey | null;
  status: 'field' | 'banished' | 'ascended';
  xp: number;
  exhausted: boolean;
  /** Field phase number at whose start a Banished Unit returns to HQ. */
  returnPhase: number | null;
  abilities: Ability[];
  /** Permanent stat mods (e.g. from Ascension). */
  statMods: Partial<Stats>;
  /** Mods that last until the end of the current Field phase (spells). */
  tempMods: Partial<Stats>;
  secondWindUsed: boolean;
}

export interface SpellState { sid: string; cardId: string; owner: PlayerId; cooldownLeft: number; usesLeft: number | null }
export interface PassiveState { pid: string; cardId: string; owner: PlayerId }
export interface ObjectiveState { oid: string; typeId: string; pos: HexKey }

export interface DraftCard { iid: string; cardId: string }
export interface DraftState {
  round: 1 | 2 | 3 | 4;
  hands: [DraftCard[], DraftCard[]];
  /** Submitted keep choices for the current round (iids). */
  choices: [string[] | null, string[] | null];
  /** What each player passed to the other last round (both players know this). */
  passed: [DraftCard[], DraftCard[]];
  retention: [boolean, boolean];
}

export interface SpellCast { sid: string; unit?: string; hex?: HexKey }
export interface Orders { moves: Record<string, HexKey>; spells: SpellCast[] }

export type GamePhase = 'assembly' | 'orders' | 'culmination' | 'over';

export interface MatchResult {
  winner: PlayerId | null;
  reason: string;
}

export interface GameState {
  seed: string;
  rng: { map: RngHolder; deck: RngHolder; dice: RngHolder; contest: RngHolder; misc: RngHolder };
  phase: GamePhase;
  /** Number of the current (or next) Field phase, 1-based. */
  fieldPhase: number;
  deck: string[];
  scavenge: string[];
  draft: DraftState | null;
  units: UnitState[];
  spells: SpellState[];
  passives: PassiveState[];
  objectives: ObjectiveState[];
  /** objective type id → holder of its ongoing benefit */
  ongoing: Record<string, PlayerId>;
  spawnCount: number;
  lastSpawn: { pos: HexKey; typeId: string } | null;
  hq: [HexKey, HexKey];
  xpEarned: [number, number];
  orders: [Orders | null, Orders | null];
  nextId: number;
  result: MatchResult | null;
  /** Per-phase stat bonuses on hexes / objectives, cleared at end of phase. */
  phaseFx: PhaseFx;
}

export interface PhaseFx {
  provoked: HexKey[];
  truced: HexKey[];
  hexStat: { player: PlayerId; hex: HexKey; stat: Stat; amount: number }[];
  sabotage: { player: PlayerId; oid: string; amount: number }[];
  blessing: { player: PlayerId; oid: string; dice: number }[];
}
export const emptyFx = (): PhaseFx => ({ provoked: [], truced: [], hexStat: [], sabotage: [], blessing: [] });

// ---------------------------------------------------------------------------
// Events: the engine resolves instantly and emits a timeline the UI replays.

export interface UnitSnap { uid: string; pos: HexKey | null; status: UnitState['status']; exhausted: boolean; xp: number }
export interface BoardSnap { units: UnitSnap[]; objectives: ObjectiveState[]; ongoing: Record<string, PlayerId>; xpEarned: [number, number] }

export interface Combatant {
  uid: string; side: PlayerId; cardId: string; name: string; stats: Stats; abilities: Ability[];
}

export interface PhysFrame { t: number; u: [number, number, number][] /* x, y, hp per combatant idx */; hits: [number, number, number][] /* attacker, target, dmg */ }
export interface PhysicalReplay {
  combatants: Combatant[];
  frames: PhysFrame[];
  frameEvery: number;
  winner: PlayerId | null;
  dead: string[];
  ticks: number;
  /** tick → combatant indices that became exhausted (Culmination only) */
  exhaustAt?: { t: number; uid: string }[];
}

export interface MentalDie { uid: string; value: number }
export interface MentalRound {
  rolls: [MentalDie[], MentalDie[]];
  /** per pair: index into sorted rolls; result 0 / 1 = that side won, -1 tie */
  pairs: { a: number; b: number; winner: PlayerId | -1 }[];
  hits: [number, number];
  wpAfter: [number, number];
  removed: { side: PlayerId; uid: string }[];
  exhausted: string[];
  secondWind: string[];
  diceLeft: [number, number];
  /** Culmination: tick the round fired at */
  t?: number;
}
export interface MentalReplay {
  combatants: Combatant[];
  startWp: [number, number];
  startDice: [number, number];
  rounds: MentalRound[];
  loser: PlayerId | 'both' | null;
  exhausted: string[];
  intimidated: { uid: string; by: string; amount: number }[];
  startCounts: Record<string, number>;
}

export type GameEvent =
  | { t: 'step'; n: number; name: string }
  | { t: 'log'; text: string; player?: PlayerId }
  | { t: 'spell'; player: PlayerId; cardId: string; text: string; hex?: HexKey; unit?: string }
  | { t: 'move'; moves: { uid: string; from: HexKey; to: HexKey }[] }
  | { t: 'battle'; hex: HexKey; kind: 'physical' | 'mental'; reason: string; physical?: PhysicalReplay; mental?: MentalReplay; winner: PlayerId | null }
  | { t: 'banish'; uid: string }
  | { t: 'exhaust'; uid: string }
  | { t: 'xp'; uid: string; amount: number; reason: string }
  | { t: 'ascend'; uid: string; text?: string }
  | { t: 'contest'; oid: string; typeId: string; hex: HexKey; rolls: { player: PlayerId; dice: number[]; sides: number[]; sum: number; threshold: number; uids: string[] }[]; winner: PlayerId | null }
  | { t: 'spawn'; obj: ObjectiveState; mirrored: boolean }
  | { t: 'deploy'; uid: string }
  | { t: 'return'; uid: string }
  | { t: 'snapshot'; board: BoardSnap }
  | { t: 'culmination'; physical: PhysicalReplay; mental: MentalReplay | null; result: MatchResult };

export type Action =
  | { type: 'draftPick'; player: PlayerId; keep: string[] }
  | { type: 'submitOrders'; player: PlayerId; orders: Orders };
