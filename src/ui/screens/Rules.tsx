import { tuning } from '../../core/stats';
import { StatIcon, STAT_INFO } from '../components/Icons';
import type { Stat } from '../../data/schema';

export function Rules({ onClose }: { onClose: () => void }) {
  const t = tuning();
  return (
    <div class="modal-back" onClick={onClose}>
      <div class="modal rules" onClick={(e) => e.stopPropagation()}>
        <div class="overlay-title">How to play Azadiad</div>
        <p><b>Goal.</b> Build an army of <b>Ascended</b> Units. After {t.fieldPhases} Field phases, every Ascended Unit fights in the <b>Culmination</b>; its winner wins the match.</p>
        <p><b>Assembly (draft).</b> Before each Field phase you get 4 cards. Keep 1 and pass 3 to the AI; then hold 4 again, keep 2, pass 2; keep 3, pass 1; finally discard 1 facedown and keep 3. Units deploy at your HQ, Spells go to your hand, Passives apply permanently.</p>
        <p><b>Orders.</b> Both players order at once, blind. Each Unit may move up to its DEX in hexes (paths don't matter). Queue Spells; they fire in their timing window. Drag a Unit onto a hex to order it there (drop it back on its own hex to Hold); small ghost tokens show where each ordered Unit will arrive.</p>
        <p><b>Resolution.</b> 1 Pre-Movement Spells → 2 Movement → 3 Pre-Battle Spells → 4 Battles → 5 Pre-Contest Spells → 6 Contests. Spells in the same window resolve simultaneously.</p>
        <p><b>Battles</b> happen where rival Units share a hex and one has <b>Initiate</b>. The highest-INI Initiator picks the type (Mental wins ties).</p>
        <ul>
          <li><b>Physical ⚔:</b> an autobattle. Units at 0 HP are <b>Banished</b>: they miss the next Field phase and return to HQ after it. Banishment also clears Exhaustion.</li>
          <li><b>Mental ✦:</b> pooled d6 duel (one die per INT). Dice are compared in pairs; losers take hits. WP absorbs hits, then the losing die is removed. A Unit with no dice left is <b>Exhausted</b>: no abilities and no contesting, until it's Banished. A side that runs out of dice loses, and all its Units are Exhausted.</li>
        </ul>
        <p><b>Contests.</b> On an Objective, each player rolls one die per point of the listed stat(s) across their non-Exhausted Units there. The highest roll that meets the threshold wins the XP (split among those Units) and any ongoing benefit. The won Objective then moves elsewhere as a type not already on the board (every second spawn mirrors the previous one's position). Each Objective type appears at most once, so its ongoing benefit is decided by one Contest.</p>
        <p><b>Ascension.</b> When a Unit reaches its XP threshold it immediately leaves the Field for your Culmination pool.</p>
        <p><b>Culmination.</b> One battle with Physical and Mental at the same time: a Mental round every {t.culmination.mentalEveryTicks} ticks. Mentally Exhausted Units lose abilities mid-fight; fallen Units lose their dice. With no Ascended Units you lose. If both sides are wiped out, total XP earned breaks the tie.</p>
        <div class="stat-legend">
          {(Object.keys(STAT_INFO) as Stat[]).map((s) => (
            <div key={s}><StatIcon stat={s} /> <b>{STAT_INFO[s].name}</b> — {STAT_INFO[s].rule}</div>
          ))}
        </div>
        <p class="small muted">Map: ⚑ HQ · each Objective shows the stat icon(s) it rolls, the die size and the total to beat · the dot on an Objective shows who holds its ongoing benefit · the gold ring around a token is XP progress · grey dashed tokens are Exhausted · a red ! marks your Units without Orders · ≈N badges show your planned average roll.</p>
        <div class="row"><span class="grow" /><button class="btn primary" onClick={onClose}>Close</button></div>
      </div>
    </div>
  );
}
