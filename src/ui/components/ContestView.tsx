import { useEffect, useRef, useState } from 'preact/hooks';
import type { Stat } from '../../data/schema';
import { objDef } from '../../core/stats';
import type { GameEvent, PlayerId } from '../../core/types';
import { ctl } from '../controller';
import { PCOLOR } from '../theme';
import { StatIcon } from './Icons';
import { DieFace } from './MentalView';
import { UnitIcon } from './sprites';

type ContestEv = Extract<GameEvent, { t: 'contest' }>;

const SHAPE: Record<number, string> = {
  4: '0,-11 10.5,8 -10.5,8',
  8: '0,-11.5 10,0 0,11.5 -10,0',
  10: '0,-11.5 10.5,-2 6.5,10 -6.5,10 -10.5,-2',
  12: '0,-11.5 10.9,-3.6 6.8,9.3 -6.8,9.3 -10.9,-3.6',
};
/** A die of any size: pips for d6, a coin for d2, a polygon with the number otherwise. */
export function AnyDie({ sides, value, color, size = 26 }: { sides: number; value: number; color: string; size?: number }) {
  if (sides === 6) return <DieFace value={value} color={color} size={size} />;
  return (
    <svg width={size} height={size} viewBox="-12 -12 24 24" class="die-face">
      {sides === 2 ? <circle r="10.5" fill={color} stroke="#0004" /> : SHAPE[sides] ? <polygon points={SHAPE[sides]} fill={color} stroke="#0004" stroke-linejoin="round" />
        : <rect x="-11" y="-11" width="22" height="22" rx="6" fill={color} stroke="#0004" />}
      <text y={sides === 4 ? 5.5 : 4} text-anchor="middle" font-size={sides === 4 ? 9 : 10.5} font-weight="800" fill="#fff">{value}</text>
    </svg>
  );
}

// Phase lengths in ms at 1× speed.
const ROLL = 1000, POOL = 1100, COMPARE = 600, HOLD = 1400;

/** Animated Contest: dice tumble, settle, pool into a total, and meet (or miss) the target. */
export function ContestView({ ev, onDone }: { ev: ContestEv; onDone: () => void }) {
  const def = objDef(ev.typeId);
  const [t, setT] = useState(0);
  const tRef = useRef(0);
  const total = ROLL + POOL + COMPARE + HOLD;
  useEffect(() => {
    let raf = 0, last = performance.now();
    const loop = (now: number) => {
      tRef.current += (now - last) * ctl.ui.speed;
      last = now;
      setT(tRef.current);
      if (tRef.current < total) raf = requestAnimationFrame(loop);
      else onDone();
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);
  const rolling = t < ROLL;
  const poolF = Math.max(0, Math.min(1, (t - ROLL) / POOL));
  const compared = t >= ROLL + POOL + COMPARE * 0.5;
  const verdict = t >= ROLL + POOL + COMPARE;
  const scale = Math.max(...ev.rolls.map((r) => Math.max(r.sum, r.threshold))) * 1.15 || 1;
  const tick = Math.floor(t / 70);

  return (
    <div class="contest-card">
      <div class="contest-head">
        <b>{def.name}</b>
        <span class="contest-req">
          {(Object.entries(def.stats) as [Stat, number][]).map(([st, v]) => <span key={st} class="obj-die"><span class="die-chip">d{v}</span>/<StatIcon stat={st} size={12} /></span>)}
        </span>
        <span class="muted small">★ {def.xp} XP</span>
      </div>
      {ev.rolls.map((r) => {
        const n = r.dice.length;
        const size = n > 24 ? 18 : n > 12 ? 22 : 26;
        const shown = Math.floor(poolF * n + 0.0001);
        const running = r.dice.slice(0, shown).reduce((a, b) => a + b, 0);
        const ok = r.sum >= r.threshold;
        const win = ev.winner === r.player;
        return (
          <div key={r.player} class={'contest-side' + (verdict ? (win ? ' win' : ' lose') : '')} style={{ borderColor: PCOLOR[r.player] }}>
            <div class="cs-head">
              <span class="cs-name" style={{ color: PCOLOR[r.player] }}>{ctl.ui.names[r.player]}</span>
              <span class="cs-units">{r.uids.map((uid) => {
                const u = ctl.ui.state!.units.find((x) => x.uid === uid);
                return u ? <UnitIcon key={uid} cardId={u.cardId} owner={u.owner} size={16} /> : null;
              })}</span>
              <span class="cs-count muted small">{n} {n === 1 ? 'die' : 'dice'}</span>
            </div>
            <div class="cs-dice">
              {r.dice.map((v, i) => {
                const sides = r.sides[i];
                const face = rolling ? 1 + ((v * 7 + i * 13 + tick * 5) % sides) : v;
                return (
                  <span key={i} class={'cs-die' + (rolling ? ' rolling' : '') + (!rolling && i < shown ? ' pooled' : '')} style={{ animationDelay: `${(i % 5) * 40}ms` }}>
                    <AnyDie sides={sides} value={face} color={PCOLOR[r.player]} size={size} />
                  </span>
                );
              })}
              {!n && <span class="muted small">no dice</span>}
            </div>
            <div class="cs-meter">
              <div class="cs-fill" style={{ width: `${(100 * (rolling ? 0 : running)) / scale}%`, background: PCOLOR[r.player] }} />
              <div class="cs-thr" style={{ left: `${(100 * r.threshold) / scale}%` }} title={`Needs ${r.threshold}`}><span>{r.threshold}</span></div>
            </div>
            <div class="cs-total">
              <b>{rolling ? '…' : running}</b>
              <span class="muted"> / {r.threshold}</span>
              {compared && <span class={'cs-mark ' + (ok ? 'ok' : 'no')}>{ok ? '✓ cleared' : '✗ short'}</span>}
            </div>
          </div>
        );
      })}
      <div class={'contest-verdict' + (verdict ? ' on' : '')}>
        {verdict && (ev.winner === null
          ? (ev.rolls.some((r) => r.sum >= r.threshold) ? 'Tied for highest — nobody claims it.' : 'Nobody reached the target.')
          : <span style={{ color: PCOLOR[ev.winner as PlayerId] }}>{ctl.ui.names[ev.winner]} claim{ev.winner === 0 && ctl.ui.mode === 'human' ? '' : 's'} {def.name} — {def.xp} XP</span>)}
      </div>
      <div class="row"><span class="grow" /><button class="btn tiny" onClick={onDone}>Skip ⏭</button></div>
    </div>
  );
}
