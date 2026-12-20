import { useEffect, useState } from 'preact/hooks';
import type { MentalReplay, MentalRound, PlayerId } from '../../core/types';
import { ctl } from '../controller';
import { UnitIcon } from './sprites';
import { Brain, Dices } from 'lucide-preact';
import { PCOLOR } from '../theme';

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

const PIPS: Record<number, [number, number][]> = {
  1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [1, -1], [-1, 1], [1, 1]],
  5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]], 6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]],
};
/** A d6 face with pips. */
export function DieFace({ value, color, size = 26 }: { value: number; color: string; size?: number }) {
  const pips = PIPS[value];
  return (
    <svg width={size} height={size} viewBox="-12 -12 24 24" class="die-face">
      <rect x="-11" y="-11" width="22" height="22" rx="4.5" fill={color} stroke="#0004" stroke-width="1" />
      <rect x="-11" y="-11" width="22" height="22" rx="4.5" fill="url(#die-shine)" />
      {pips ? pips.map(([x, y], i) => <circle key={i} cx={x * 5.6} cy={y * 5.6} r="2.2" fill="#fff" />) : <text y="4" text-anchor="middle" font-size="11" fill="#fff" font-weight="800">{value}</text>}
    </svg>
  );
}

export function MentalRoundView({ rep, idx }: { rep: MentalReplay; idx: number }) {
  const r = rep.rounds[idx];
  if (!r) return null;
  const wpBefore = (idx === 0 ? rep.startWp : rep.rounds[idx - 1].wpAfter) as [number, number];
  const fates = pairFates(r, wpBefore);
  const n = Math.max(r.rolls[0].length, r.rolls[1].length);
  const name = (uid: string) => rep.combatants.find((c) => c.uid === uid)?.name ?? '?';
  const cell = (side: 0 | 1, i: number) => {
    const d = r.rolls[side][i];
    if (!d) return <div class="die empty" />;
    const fate = i < fates.length ? fates[i][side] : 'unpaired';
    const won = r.pairs[i] && r.pairs[i].winner === side;
    const what = fate === 'lost' ? ' — lost the pair: die removed' : fate === 'wp' ? ' — lost the pair: hit absorbed by WP' : fate === 'unpaired' ? ' — unpaired (no effect)' : won ? ' — won the pair' : ' — tie';
    return (
      <div class={`die ${fate ?? ''} ${won ? 'won' : ''}`} title={`${name(d.uid)} rolled ${d.value}${what}`}>
        <DieFace value={d.value} color={PCOLOR[side]} />
        {fate === 'lost' && <span class="x">✕</span>}
        {fate === 'wp' && <span class="wpmark"><Brain size={10} strokeWidth={2.6} /></span>}
      </div>
    );
  };
  return (
    <div class="dice-col">
      <svg width="0" height="0" style={{ position: 'absolute' }}>
        <defs><linearGradient id="die-shine" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".35" /><stop offset=".6" stop-color="#fff" stop-opacity="0" /></linearGradient></defs>
      </svg>
      <div class="dice-pair head"><span style={{ color: PCOLOR[0] }}>{ctl.ui.names[0]}</span><span /><span style={{ color: PCOLOR[1] }}>{ctl.ui.names[1]}</span></div>
      {Array.from({ length: n }).map((_, i) => {
        const pair = r.pairs[i];
        const mark = !pair ? '' : pair.winner === 0 ? '›' : pair.winner === 1 ? '‹' : '=';
        return (
          <div class="dice-pair" key={i}>
            {cell(0, i)}
            <span class="pair-mark">{mark}</span>
            {cell(1, i)}
          </div>
        );
      })}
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
            <b>{ctl.ui.names[side]}</b> <span class="mstat" title="Pooled Willpower: absorbs hits before dice are lost"><Brain size={13} /> {wp[side]}</span>{' '}
            <span class="mstat" title="Dice left in pool"><Dices size={13} /> {r ? r.diceLeft[side] : rep.startDice[side]}</span>
          </div>
          {rep.combatants.filter((c) => c.side === side).map((c) => (
            <div key={c.uid} class={'mside-unit' + (exhausted.has(c.uid) ? ' exhausted' : '') + (dead?.has(c.uid) ? ' dead' : '')}>
              <UnitIcon cardId={c.cardId} owner={c.side} exhausted={exhausted.has(c.uid)} size={18} /> {c.name}{' '}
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
  useEffect(() => {
    if (!end || ctl.ui.mode !== 'spectate') return;
    const h = setTimeout(onDone, 2200 / speed);
    return () => clearTimeout(h);
  }, [end]);
  const loser = rep.loser;
  return (
    <div class="overlay-card mental">
      <div class="overlay-title">{title}</div>
      <div class="small muted">
        Each side rolls one d6 per INT, sorted high→low and paired. The lower die of each pair is a hit: WP absorbs hits first, then
        that die is removed. Ties hit both. A Unit with no dice left is <b>Exhausted</b>. Hover a die to see whose it is.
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
