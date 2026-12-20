/**
 * Headless balance simulator (PLAN §6 M10).
 *   npm run sim -- --games 200 [--seed prefix] [--out sim-report.md]
 * Plays AI-vs-AI matches with the real engine and writes a Markdown report.
 */
import { writeFileSync } from 'node:fs';
import { getData } from '../src/data/schema';
import type { GameEvent } from '../src/core/types';
import { runMatch } from './run-match';

const args = process.argv.slice(2);
const opt = (k: string, d: string) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
const games = Number(opt('games', '50'));
const prefix = opt('seed', 'sim');
const out = opt('out', 'sim-report.md');

const wins = [0, 0, 0];
let phys = 0, ment = 0, contests = 0, contestWon = 0, culmTicks = 0, culmRounds = 0, mentalSweeps = 0, noAscended = 0;
const asc = [0, 0];
const cardSeen: Record<string, { games: number; wins: number }> = {};
const ascTiming: number[] = [];
const t0 = Date.now();

for (let g = 0; g < games; g++) {
  const owned: [Set<string>, Set<string>] = [new Set(), new Set()];
  let culm: Extract<GameEvent, { t: 'culmination' }> | null = null;
  const s = runMatch(`${prefix}-${g}`, (ev, st) => {
    for (const e of ev) {
      if (e.t === 'battle') e.kind === 'physical' ? phys++ : ment++;
      if (e.t === 'contest') { contests++; if (e.winner !== null) contestWon++; }
      if (e.t === 'ascend') ascTiming.push(st.fieldPhase - 1);
      if (e.t === 'culmination') culm = e;
    }
  });
  for (const sp of s.spells) owned[sp.owner].add(sp.cardId);
  for (const p of s.passives) owned[p.owner].add(p.cardId);
  for (const u of s.units) owned[u.owner].add(u.cardId);
  const w = s.result!.winner;
  wins[w === null ? 2 : w]++;
  for (const p of [0, 1] as const) {
    asc[p] += s.units.filter((u) => u.owner === p && u.status === 'ascended').length;
    for (const id of owned[p]) {
      cardSeen[id] ??= { games: 0, wins: 0 };
      cardSeen[id].games++;
      if (w === p) cardSeen[id].wins++;
    }
  }
  const c = culm as Extract<GameEvent, { t: 'culmination' }> | null;
  if (c) {
    if (!c.physical.combatants.length) noAscended++;
    culmTicks += c.physical.ticks;
    if (c.mental) {
      culmRounds += c.mental.rounds.length;
      // Mental "sweep": a dice round (not deaths) emptied a side's pool before the Physical fight ended.
      const last = c.mental.rounds[c.mental.rounds.length - 1];
      if (c.mental.loser !== null && last && last.removed.length && (last.t ?? 0) < c.physical.ticks) mentalSweeps++;
    }
  }
  process.stdout.write(`\r${g + 1}/${games}`);
}
const n = games;
const pct = (x: number, d = n) => `${((100 * x) / Math.max(1, d)).toFixed(1)}%`;
const lines = [
  `# Azadiad balance report`,
  ``,
  `${n} AI-vs-AI matches (seed prefix \`${prefix}\`), ${((Date.now() - t0) / 1000).toFixed(1)} s.`,
  ``,
  `| Metric | Value |`, `| :-- | --: |`,
  `| Seat 0 (Teal) wins | ${wins[0]} (${pct(wins[0])}) |`,
  `| Seat 1 (Orange) wins | ${wins[1]} (${pct(wins[1])}) |`,
  `| Draws | ${wins[2]} |`,
  `| Avg Ascended per player | ${((asc[0] + asc[1]) / (2 * n)).toFixed(1)} |`,
  `| Matches where a side had no Ascended Units | ${noAscended} |`,
  `| Battles per match (Physical / Mental) | ${(phys / n).toFixed(1)} / ${(ment / n).toFixed(1)} |`,
  `| Contests per match (won) | ${(contests / n).toFixed(1)} (${pct(contestWon, contests)}) |`,
  `| Avg Culmination length (ticks) | ${(culmTicks / n).toFixed(0)} |`,
  `| Avg Mental rounds in Culmination | ${(culmRounds / n).toFixed(1)} |`,
  `| Culminations where a Mental round emptied a side's dice before the fight ended | ${pct(mentalSweeps)} |`,
  `| Avg Field phase of Ascension | ${(ascTiming.reduce((a, b) => a + b, 0) / Math.max(1, ascTiming.length)).toFixed(1)} |`,
  ``,
  `## Card presence vs win rate`,
  `Win rate of players who drafted the card at least once (≈50% = neutral; small samples are noisy).`,
  ``,
  `| Card | Kind | Games | Win rate |`, `| :-- | :-- | --: | --: |`,
  ...Object.entries(cardSeen)
    .sort((a, b) => b[1].wins / b[1].games - a[1].wins / a[1].games)
    .map(([id, v]) => `| ${getData().cards[id].name} | ${getData().cards[id].kind} | ${v.games} | ${pct(v.wins, v.games)} |`),
];
writeFileSync(out, lines.join('\n') + '\n');
console.log(`\nWrote ${out}`);
console.log(lines.slice(4, 18).join('\n'));
