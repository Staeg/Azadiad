import { MentalDuel } from './mental';
import { PhysicalSim } from './physical';
import { combatantOf, mentalWpBonus, secondWindSet } from './resolution';
import { tuning } from './stats';
import type { GameEvent, GameState, MatchResult, PlayerId } from './types';

function xpTiebreak(s: GameState, why: string): MatchResult {
  const [a, b] = s.xpEarned;
  if (a === b) return { winner: null, reason: `${why} Total XP is tied (${a}), so the match is a draw.` };
  const w: PlayerId = a > b ? 0 : 1;
  return { winner: w, reason: `${why} ${w === 0 ? 'You' : 'The AI'} earned more total XP (${Math.max(a, b)} vs ${Math.min(a, b)}).` };
}

/**
 * Culmination (DESIGN §6): one hybrid battle among all Ascended Units. The
 * Physical sim runs continuously; a Mental round fires every X ticks. Units
 * Exhausted mentally lose abilities mid-fight; Units that die drop their dice.
 */
export function runCulmination(s: GameState, ev: GameEvent[]) {
  const asc = s.units.filter((u) => u.status === 'ascended');
  const counts = [asc.filter((u) => u.owner === 0).length, asc.filter((u) => u.owner === 1).length];
  let result: MatchResult;
  if (counts[0] === 0 || counts[1] === 0) {
    if (counts[0] === 0 && counts[1] === 0) result = xpTiebreak(s, 'Neither side has any Ascended Units.');
    else {
      const w: PlayerId = counts[0] === 0 ? 1 : 0;
      result = { winner: w, reason: `${w === 0 ? 'The AI' : 'You'} reached Culmination with no Ascended Units.` };
    }
    s.result = result;
    s.phase = 'over';
    ev.push({ t: 'culmination', physical: { combatants: [], frames: [], frameEvery: 2, winner: null, dead: [], ticks: 0 }, mental: null, result });
    return;
  }

  const combatants = asc.map((u) => combatantOf(s, u));
  const sim = new PhysicalSim(combatants, true, 2);
  const duel = new MentalDuel(combatants, mentalWpBonus(s), secondWindSet(s, asc));
  for (const uid of duel.exhausted) sim.exhaust(uid);
  const X = tuning().culmination.mentalEveryTicks;
  const max = tuning().culmination.maxTicks;
  const seenDead = new Set<string>();
  while (!sim.done() && sim.t < max) {
    sim.step();
    for (const uid of sim.dead()) if (!seenDead.has(uid)) { seenDead.add(uid); duel.removeUnit(uid); }
    if (sim.t % X === 0 && !duel.over) {
      const r = duel.round(s.rng.dice, sim.t);
      if (r) for (const uid of r.exhausted) sim.exhaust(uid);
    }
  }
  const phys = sim.replay();
  if (phys.winner !== null) {
    result = { winner: phys.winner, reason: `${phys.winner === 0 ? 'Your' : "The AI's"} Ascended army won the Culmination battle.` };
  } else if (!sim.alive(0) && !sim.alive(1)) {
    result = xpTiebreak(s, 'Both Ascended armies were wiped out.');
  } else {
    const f0 = sim.hpFraction(0), f1 = sim.hpFraction(1);
    if (Math.abs(f0 - f1) < 1e-9) result = xpTiebreak(s, 'Stalemate with equal remaining HP.');
    else {
      const w: PlayerId = f0 > f1 ? 0 : 1;
      result = { winner: w, reason: `Stalemate: ${w === 0 ? 'you' : 'the AI'} kept more HP (${Math.round(Math.max(f0, f1) * 100)}% vs ${Math.round(Math.min(f0, f1) * 100)}%).` };
    }
  }
  s.result = result;
  s.phase = 'over';
  ev.push({ t: 'culmination', physical: phys, mental: duel.replay(), result });
}
