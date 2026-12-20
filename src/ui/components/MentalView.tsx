import { useEffect, useState } from 'preact/hooks';
import type { Combatant, MentalReplay, MentalRound, PlayerId } from '../../core/types';
import { ctl } from '../controller';
import { monogram } from '../map/HexMap';

const HUE = [178, 24];
export function unitShade(rep: { combatants: Combatant[] }, uid: string) {
  const c = rep.combatants.find((x) => x.uid === uid);
  if (!c) return '#888';
  const idx = rep.combatants.filter((x) => x.side === c.side).findIndex((x) => x.uid === uid);
  return `hsl(${HUE[c.side]}, ${55 + (idx % 3) * 12}%, ${30 + ((idx * 11) % 30)}%)`;
}

/** Which hits were soaked by WP and which removed a die, per pair. */
function pairFates(r: MentalRound, wpBefore: [number, number]) {
  const used: [number, number] = [0, 0];
  return r.pairs.map((p) => {
    const fate: [string | null, string | null] = [null, null];
    for (const side of [0, 1] as PlayerId[]) {
      if (p.winner === side) continue;
      fate[side] = used[side] < wpBefore[side] ? 'wp' : 'lost';
      used[side]++;
    }
    return fate;
  });
}

export function MentalRoundView({ rep, idx }: { rep: MentalReplay; idx: number }) {
  const r = rep.rounds[idx];
  if (!r) return null;
  const wpBefore = (idx === 0 ? rep.startWp : rep.rounds[idx - 1].wpAfter) as [number, number];
  const fates = pairFates(r, wpBefore);
  const n = Math.max(r.rolls[0].length, r.rolls[1].length);
  return (
    <div class="dice-grid" style={{ gridTemplateColumns: `repeat(${n}, 30px)` }}>
      {[0, 1].map((side) =>
        Array.from({ length: n }).map((_, i) => {
          const d = r.rolls[side][i];
          if (!d) return <div key={side + '-' + i} class="die empty" />;
          const fate = i < fates.length ? fates[i][side] : 'unpaired';
          const pair = r.pairs[i];
          const won = pair && pair.winner === side;
          return (
            <div key={side + '-' + i} class={`die ${fate ?? ''} ${won ? 'won' : ''}`} style={{ background: unitShade(rep, d.uid) }}
              title={`${rep.combatants.find((c) => c.uid === d.uid)?.name}: rolled ${d.value}${fate === 'lost' ? ' — die removed' : fate === 'wp' ? ' — hit absorbed by WP' : fate === 'unpaired' ? ' — unpaired (no effect)' : ''}`}>
              <span class="pip">{d.value}</span>
              <span class="who">{monogram(rep.combatants.find((c) => c.uid === d.uid)!.cardId)}</span>
              {fate === 'lost' && <span class="x">✕</span>}
              {fate === 'wp' && <span class="wpmark">◈</span>}
            </div>
          );
        }),
      )}
    </div>
  );
}

export function MentalSides({ rep, idx, dead }: { rep: MentalReplay; idx: number; dead?: Set<string> }) {
  const exhausted = new Set<string>();
  const counts = new Map<string, number>();
  const r = rep.rounds[idx];
  if (r) {
    for (const side of [0, 1]) for (const d of r.rolls[side]) counts.set(d.uid, (counts.get(d.uid) ?? 0) + 1);
    for (const x of r.removed) counts.set(x.uid, (counts.get(x.uid) ?? 0) - 1);
    for (const uid of r.secondWind) counts.set(uid, (counts.get(uid) ?? 0) + 1);
  } else {
    for (const [uid, n] of Object.entries(rep.startCounts)) counts.set(uid, n);
  }
  for (let i = 0; i <= idx && i < rep.rounds.length; i++) for (const uid of rep.rounds[i].exhausted) exhausted.add(uid);
  if (idx >= rep.rounds.length - 1 && rep.loser !== null && !rep.rounds.length) for (const uid of rep.exhausted) exhausted.add(uid);
  const wp = r ? r.wpAfter : rep.startWp;
  return (
    <div class="mental-sides">
      {[0, 1].map((side) => (
        <div class={`mside side${side}`} key={side}>
          <div class="mside-head">
            <b>{ctl.ui.names[side]}</b> <span title="Pooled Willpower: absorbs hits before dice are lost">◈ WP {wp[side]}</span>{' '}
            <span title="Dice left in pool">⚄ {r ? r.diceLeft[side] : rep.startDice[side]}</span>
          </div>
          {rep.combatants.filter((c) => c.side === side).map((c) => (
            <div key={c.uid} class={'mside-unit' + (exhausted.has(c.uid) ? ' exhausted' : '') + (dead?.has(c.uid) ? ' dead' : '')}>
              <span class="swatch" style={{ background: unitShade(rep, c.uid) }} /> {c.name}{' '}
              <span class="muted small">{dead?.has(c.uid) ? 'fallen' : `${counts.get(c.uid) ?? 0} dice`}</span>
              {exhausted.has(c.uid) && <span class="stamp">EXHAUSTED</span>}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

/** Hex Mental Battle overlay: steps through dice rounds. */
export function MentalView({ rep, title, onDone }: { rep: MentalReplay; title: string; onDone: () => void }) {
  const [idx, setIdx] = useState(-1);
  const speed = ctl.ui.speed;
  const end = idx >= rep.rounds.length - 1;
  useEffect(() => {
    if (end) return;
    const h = setTimeout(() => setIdx((i) => i + 1), (idx < 0 ? 1200 : 1500) / speed);
    return () => clearTimeout(h);
  }, [idx, speed, end]);
  const loser = rep.loser;
  return (
    <div class="overlay-card mental">
      <div class="overlay-title">{title}</div>
      <div class="small muted">
        Each side rolls its pooled d6s (one per INT), sorted high→low and compared in pairs. The lower die of each pair is a hit: WP absorbs hits first, then
        that die is removed. Ties hit both. A Unit with no dice left is <b>Exhausted</b>.
      </div>
      {rep.intimidated.length > 0 && (
        <div class="small">Intimidate: {rep.intimidated.map((x) => `${rep.combatants.find((c) => c.uid === x.uid)?.name} −${x.amount} INT`).join(', ')}</div>
      )}
      <MentalSides rep={rep} idx={idx} />
      <div class="round-label">{idx < 0 ? 'Pools ready…' : `Round ${idx + 1} of ${rep.rounds.length}`}</div>
      {idx >= 0 && <MentalRoundView rep={rep} idx={idx} />}
      {end && (
        <div class={'result-banner ' + (loser === 0 ? 'side1' : loser === 1 ? 'side0' : '')}>
          {loser === 'both' ? 'Both sides ran out of dice — both lose.' : loser === null ? 'No result.' : `${ctl.ui.names[loser === 0 ? 1 : 0]} win${loser === 1 && ctl.ui.mode === 'human' ? '' : 's'} the Mental Battle.`}
          {rep.exhausted.length > 0 && ` Exhausted: ${rep.exhausted.map((u) => rep.combatants.find((c) => c.uid === u)?.name).join(', ')}.`}
        </div>
      )}
      <div class="row">
        {!end && <button class="btn" onClick={() => setIdx(rep.rounds.length - 1)}>Skip to end</button>}
        <button class={'btn' + (end ? ' primary' : '')} onClick={onDone}>{end ? 'Continue' : 'Close'}</button>
      </div>
    </div>
  );
}
