import { runMental } from '../core/mental';
import { runPhysical } from '../core/physical';
import { battleType, combatantOf, mentalWpBonus, secondWindSet } from '../core/resolution';
import type { RngHolder } from '../core/rng';
import { ability, objDef, stats, tuning, unitCard } from '../core/stats';
import type { GameState, PlayerId, UnitState } from '../core/types';

/** How much the AI cares about keeping a Unit healthy/active right now. */
export function unitWorth(v: GameState, u: UnitState): number {
  const c = unitCard(u.cardId);
  const remaining = tuning().fieldPhases - v.fieldPhase + 1;
  const need = c.xpToAscend - u.xp;
  const canAscend = need <= remaining * 2.5;
  const progress = u.xp / c.xpToAscend;
  return canAscend ? 1 + 2 * progress : 0.35;
}

export interface Outcome { score: number; pWin: number; kind: 'physical' | 'mental' | null }

const cache = new Map<string, Outcome>();
export function clearPredictCache() { cache.clear(); }

/**
 * Predict a Battle between `mine` and `theirs` on one hex, from `me`'s point of
 * view, using the real engine (deterministic Physical sim / Mental Monte-Carlo).
 */
export function battleOutcome(v: GameState, me: PlayerId, mine: UnitState[], theirs: UnitState[], rng: RngHolder, provoked = false): Outcome {
  if (!mine.length || !theirs.length) return { score: 0, pWin: 1, kind: null };
  const k = mine.map((u) => u.uid).sort().join(',') + '|' + theirs.map((u) => u.uid).sort().join(',') + (provoked ? '!' : '');
  const hit = cache.get(k);
  if (hit) return hit;
  const all = [...mine, ...theirs];
  const kind = battleType(all, (u) => stats(v, u).INI, provoked);
  const cfg = tuning().ai;
  let out: Outcome;
  if (!kind) out = { score: 0, pWin: 0.5, kind: null };
  else if (kind === 'physical') {
    const rep = runPhysical(all.map((u) => combatantOf(v, u)), false);
    out = { score: physScore(v, me, all, rep.dead, rep.winner), pWin: rep.winner === me ? 1 : rep.winner === null ? 0.5 : 0, kind };
  } else {
    let total = 0, wins = 0;
    const n = cfg.mentalSamples;
    for (let i = 0; i < n; i++) {
      const duel = runMental(all.map((u) => combatantOf(v, u)), mentalWpBonus(v), secondWindSet(v, all), rng);
      const loser = duel.loser;
      const winner = loser === 0 ? 1 : loser === 1 ? 0 : null;
      if (winner === me) wins++;
      let sc = 0;
      for (const uid of duel.exhausted) {
        const u = all.find((x) => x.uid === uid)!;
        if (u.exhausted) continue;
        sc += (u.owner === me ? -1 : 0.8) * cfg.exhaustionCost * unitWorth(v, u);
      }
      for (const u of all) if (winner !== null && u.owner === winner && ability(u, 'mastermind')) sc += (u.owner === me ? 1 : -1) * tuning().mastermindXp * 0.7;
      // Followup turns a Mental win into a Physical fight too; approximate as a bonus for the Followup side.
      total += sc;
    }
    out = { score: total / n, pWin: wins / n, kind };
  }
  cache.set(k, out);
  return out;
}

function physScore(v: GameState, me: PlayerId, all: UnitState[], dead: string[], winner: PlayerId | null): number {
  const cfg = tuning().ai;
  let sc = 0;
  for (const uid of dead) {
    const u = all.find((x) => x.uid === uid)!;
    const sign = u.owner === me ? -1 : 0.8;
    // Banishment washes Exhaustion: dying is *good* for an Exhausted Unit that can still Ascend.
    const val = u.exhausted ? -cfg.banishCost * 0.6 * unitWorth(v, u) : cfg.banishCost * unitWorth(v, u);
    sc += sign * val;
  }
  for (const u of all)
    if (winner !== null && u.owner === winner && !dead.includes(u.uid) && ability(u, 'bloodthirsty'))
      sc += (u.owner === me ? 1 : -1) * tuning().bloodthirstyXp * 0.7;
  return sc;
}

// --- Contest estimates (normal approximation of dice sums) -------------------

export function contestMoments(v: GameState, typeId: string, units: UnitState[], bonusDice = 0) {
  const def = objDef(typeId);
  let mean = 0, varc = 0;
  for (const [st, sides] of Object.entries(def.stats)) {
    const n = units.filter((u) => !u.exhausted).reduce((a, u) => a + (stats(v, u) as any)[st], 0);
    mean += (n * (sides! + 1)) / 2;
    varc += (n * (sides! * sides! - 1)) / 12;
  }
  const big = Math.max(...Object.values(def.stats).map((x) => x!));
  mean += (bonusDice * (big + 1)) / 2;
  varc += (bonusDice * (big * big - 1)) / 12;
  return { mean, varc };
}

export function pAtLeast(mean: number, varc: number, thr: number): number {
  if (varc <= 0) return mean >= thr ? 1 : 0;
  return 1 - phi((thr - 0.5 - mean) / Math.sqrt(varc));
}
/** P(A > B) for two independent normal sums. */
export function pBeats(a: { mean: number; varc: number }, b: { mean: number; varc: number }): number {
  const v = a.varc + b.varc;
  if (v <= 0) return a.mean > b.mean ? 1 : 0;
  return 1 - phi((0.5 - (a.mean - b.mean)) / Math.sqrt(v));
}
function phi(z: number) {
  // Abramowitz–Stegun approximation of the standard normal CDF.
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const d = 0.3989423 * Math.exp((-z * z) / 2);
  const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  return z > 0 ? 1 - p : p;
}
