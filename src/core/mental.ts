import { die, type RngHolder } from './rng';
import { tuning } from './stats';
import type { Combatant, MentalDie, MentalReplay, MentalRound, PlayerId } from './types';

/**
 * Pooled dice duel (DESIGN §5 Mental Battles) with the locked-in rules:
 * - once WP is 0, the die that lost its pair is removed (ties: both tied dice);
 * - a Unit whose last die is removed is Exhausted immediately;
 * - when a side reaches 0 dice it loses and all its remaining Units (incl. 0-INT) are Exhausted.
 */
export class MentalDuel {
  wp: [number, number];
  pool: [string[], string[]] = [[], []];
  members: [string[], string[]] = [[], []];
  hadDice = new Set<string>();
  exhausted = new Set<string>();
  dead = new Set<string>();
  secondWindUsed = new Set<string>();
  rounds: MentalRound[] = [];
  loser: PlayerId | 'both' | null = null;
  over = false;
  intimidated: MentalReplay['intimidated'] = [];
  startWp: [number, number];
  startDice: [number, number];
  startCounts: Record<string, number> = {};

  constructor(public combatants: Combatant[], wpBonus: [number, number], private secondWind: Set<string>) {
    // Intimidate X: enemies on the hex with lower STR lose X INT.
    const intBy = new Map<string, number>();
    for (const c of combatants) {
      for (const a of c.abilities) {
        if (a.id !== 'intimidate') continue;
        for (const e of combatants) {
          if (e.side === c.side || e.stats.STR >= c.stats.STR) continue;
          intBy.set(e.uid, (intBy.get(e.uid) ?? 0) + a.x);
          this.intimidated.push({ uid: e.uid, by: c.uid, amount: a.x });
        }
      }
    }
    this.wp = [wpBonus[0], wpBonus[1]];
    for (const c of combatants) {
      this.members[c.side].push(c.uid);
      this.wp[c.side] += c.stats.WP;
      const n = Math.max(0, c.stats.INT - (intBy.get(c.uid) ?? 0));
      this.startCounts[c.uid] = n;
      for (let i = 0; i < n; i++) this.pool[c.side].push(c.uid);
      if (n > 0) this.hadDice.add(c.uid);
    }
    this.startWp = [...this.wp] as [number, number];
    this.startDice = [this.pool[0].length, this.pool[1].length];
    this.checkEnd();
  }

  private checkEnd(): string[] {
    const newly: string[] = [];
    const zero = [this.pool[0].length === 0, this.pool[1].length === 0];
    if (!zero[0] && !zero[1]) return newly;
    this.over = true;
    this.loser = zero[0] && zero[1] ? 'both' : zero[0] ? 0 : 1;
    for (const side of [0, 1] as PlayerId[]) {
      if (!zero[side]) continue;
      for (const uid of this.members[side]) {
        if (!this.exhausted.has(uid) && !this.dead.has(uid)) { this.exhausted.add(uid); newly.push(uid); }
      }
    }
    return newly;
  }

  /** Culmination: a Unit at 0 HP drops its remaining dice (no Exhaustion from that). */
  removeUnit(uid: string) {
    if (this.over) return;
    this.dead.add(uid);
    for (const side of [0, 1] as PlayerId[]) this.pool[side] = this.pool[side].filter((x) => x !== uid);
    this.members = [this.members[0].filter((x) => x !== uid), this.members[1].filter((x) => x !== uid)];
    // A side with no living members left has nothing to lose mentally; only end if dice ran out.
    if (this.pool[0].length === 0 || this.pool[1].length === 0) this.checkEnd();
  }

  round(rng: RngHolder, t?: number): MentalRound | null {
    if (this.over) return null;
    const rolls: [MentalDie[], MentalDie[]] = [
      this.pool[0].map((uid) => ({ uid, value: die(rng, 6) })),
      this.pool[1].map((uid) => ({ uid, value: die(rng, 6) })),
    ];
    for (const r of rolls) r.sort((a, b) => b.value - a.value || (a.uid < b.uid ? -1 : a.uid > b.uid ? 1 : 0));
    const pairs: MentalRound['pairs'] = [];
    const hitsOn: [string[], string[]] = [[], []]; // uid of the die that took each hit
    const n = Math.min(rolls[0].length, rolls[1].length);
    for (let i = 0; i < n; i++) {
      const a = rolls[0][i].value, b = rolls[1][i].value;
      const winner: PlayerId | -1 = a > b ? 0 : b > a ? 1 : -1;
      pairs.push({ a: i, b: i, winner });
      if (winner !== 1) hitsOn[1].push(rolls[1][i].uid);
      if (winner !== 0) hitsOn[0].push(rolls[0][i].uid);
    }
    const removed: MentalRound['removed'] = [];
    const exhausted: string[] = [];
    const sw: string[] = [];
    for (const side of [0, 1] as PlayerId[]) {
      for (const uid of hitsOn[side]) {
        if (this.wp[side] > 0) { this.wp[side]--; continue; }
        const idx = this.pool[side].indexOf(uid);
        if (idx < 0) continue;
        this.pool[side].splice(idx, 1);
        removed.push({ side, uid });
        if (!this.pool[side].includes(uid) && this.hadDice.has(uid) && !this.exhausted.has(uid)) {
          if (this.secondWind.has(uid) && !this.secondWindUsed.has(uid)) {
            this.secondWindUsed.add(uid);
            this.pool[side].push(uid);
            sw.push(uid);
          } else {
            this.exhausted.add(uid);
            exhausted.push(uid);
          }
        }
      }
    }
    exhausted.push(...this.checkEnd());
    if (!this.over && this.rounds.length + 1 >= tuning().mentalMaxRounds) this.over = true;
    const r: MentalRound = {
      rolls, pairs, hits: [hitsOn[0].length, hitsOn[1].length], wpAfter: [...this.wp] as [number, number], removed,
      exhausted, secondWind: sw, diceLeft: [this.pool[0].length, this.pool[1].length], t,
    };
    this.rounds.push(r);
    return r;
  }

  replay(): MentalReplay {
    return {
      combatants: this.combatants, startWp: this.startWp, startDice: this.startDice, rounds: this.rounds,
      loser: this.loser, exhausted: [...this.exhausted], intimidated: this.intimidated, startCounts: this.startCounts,
    };
  }
}

export function runMental(combatants: Combatant[], wpBonus: [number, number], secondWind: Set<string>, rng: RngHolder): MentalDuel {
  const duel = new MentalDuel(combatants, wpBonus, secondWind);
  while (!duel.over) duel.round(rng);
  return duel;
}
