import { useEffect, useRef, useState } from 'preact/hooks';
import { tuning } from '../../core/stats';
import type { MatchResult, MentalReplay, PhysicalReplay } from '../../core/types';
import { MentalRoundView, MentalSides } from '../components/MentalView';
import { ctl } from '../controller';
import { spriteImage } from '../components/sprites';
import { PCOLOR } from '../theme';

const SCALE = 60;

/** Canvas replay of a deterministic Physical Battle (and the Culmination hybrid). */
export function Arena({ rep, mental, title, result, onDone }: { rep: PhysicalReplay; mental?: MentalReplay | null; title: string; result?: MatchResult; onDone: () => void }) {
  const cfg = tuning().arena;
  const W = cfg.width * SCALE, H = cfg.height * SCALE;
  const canvas = useRef<HTMLCanvasElement>(null);
  const [t, setT] = useState(0);
  const tRef = useRef(0);
  const done = t >= rep.ticks;

  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    const loop = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      tRef.current = Math.min(rep.ticks, tRef.current + dt * cfg.ticksPerSecond * ctl.ui.speed);
      setT(tRef.current);
      if (tRef.current < rep.ticks) raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [rep]);

  useEffect(() => {
    const cv = canvas.current;
    if (!cv) return;
    const ctx = cv.getContext('2d')!;
    draw(ctx, rep, t, W, H);
  }, [t]);

  useEffect(() => {
    if (!done || ctl.ui.mode !== 'spectate') return;
    const h = setTimeout(onDone, (result ? 5000 : 2200) / ctl.ui.speed);
    return () => clearTimeout(h);
  }, [done]);

  const skip = () => { tRef.current = rep.ticks; setT(rep.ticks); };

  // Culmination: latest Mental round fired by now
  let mIdx = -1;
  if (mental) for (let i = 0; i < mental.rounds.length; i++) if ((mental.rounds[i].t ?? 0) <= t) mIdx = i;
  const dead = new Set<string>();
  const fr = frameAt(rep, t);
  if (fr) rep.combatants.forEach((c, i) => { if (fr.u[i][2] <= 0) dead.add(c.uid); });

  return (
    <div class={'overlay-card arena' + (mental ? ' culm' : '')}>
      <div class="overlay-title">{title}</div>
      <div class="small muted">
        Units start at HP = CON, walk to the nearest enemy and lock onto the first one in range. Attack speed scales with DEX; damage is STR − target AR (min 1).
        {mental && ` A Mental dice round fires every ${tuning().culmination.mentalEveryTicks} ticks; Exhausted Units (grey) lose their abilities mid-fight; fallen Units drop their dice.`}
      </div>
      <div class="arena-wrap">
        <canvas ref={canvas} width={W} height={H} class="arena-canvas" />
        {mental && (
          <div class="culm-mental">
            <div class="round-label">{mIdx < 0 ? 'Mental: first round soon…' : `Mental round ${mIdx + 1}${mental.loser !== null && mIdx === mental.rounds.length - 1 ? ' (final)' : ''}`}</div>
            <MentalSides rep={mental} idx={mIdx} dead={dead} />
            {mIdx >= 0 && <MentalRoundView rep={mental} idx={mIdx} />}
          </div>
        )}
      </div>
      <div class="row">
        <span class="small muted">tick {Math.floor(t)} / {rep.ticks}</span>
        <span class="grow" />
        {[0.5, 1, 2, 4, 8].map((s) => <button key={s} class={'btn tiny' + (ctl.ui.speed === s ? ' primary' : '')} onClick={() => ctl.setSpeed(s)}>{s === 0.5 ? '½' : s}×</button>)}
        {!done && <button class="btn" onClick={skip}>Skip to end</button>}
        <button class={'btn' + (done ? ' primary' : '')} onClick={onDone}>{done ? 'Continue' : 'Close'}</button>
      </div>
      {done && (
        <div class={'result-banner ' + (rep.winner === null ? '' : 'side' + rep.winner)}>
          {result ? result.reason : rep.winner === null ? `No winner (${rep.ticks >= tuning().arena.maxTicks ? 'stalemate' : 'mutual destruction'}). Units at 0 HP are Banished.` : `${ctl.ui.names[rep.winner]} win${rep.winner === 0 && ctl.ui.mode === 'human' ? '' : 's'} the Physical Battle. Fallen Units are Banished.`}
        </div>
      )}
    </div>
  );
}

function frameAt(rep: PhysicalReplay, t: number) {
  const f = rep.frames;
  if (!f.length) return null;
  let lo = 0, hi = f.length - 1;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (f[mid].t <= t) lo = mid; else hi = mid - 1; }
  return f[lo];
}

function draw(ctx: CanvasRenderingContext2D, rep: PhysicalReplay, t: number, W: number, H: number) {
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = '#f1ede3';
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = '#0001';
  for (let x = 0; x <= W; x += SCALE) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
  for (let y = 0; y <= H; y += SCALE) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
  const f = rep.frames;
  if (!f.length) return;
  let lo = 0, hi = f.length - 1;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (f[mid].t <= t) lo = mid; else hi = mid - 1; }
  const a = f[lo], b = f[Math.min(lo + 1, f.length - 1)];
  const k = b.t > a.t ? Math.min(1, (t - a.t) / (b.t - a.t)) : 0;
  const pos = rep.combatants.map((_, i) => ({ x: (a.u[i][0] + (b.u[i][0] - a.u[i][0]) * k) * SCALE, y: (a.u[i][1] + (b.u[i][1] - a.u[i][1]) * k) * SCALE }));
  const exhausted = new Set((rep.exhaustAt ?? []).filter((e) => e.t <= t).map((e) => e.uid));
  const r = tuning().arena.unitRadius * SCALE;

  // Recent hits: attack lines + floating damage numbers
  for (let j = lo; j >= 0 && f[j].t > t - 10; j--) {
    const age = (t - f[j].t) / 10;
    for (const [ai, ti, dmg] of f[j].hits) {
      const p = pos[ai], q = pos[ti];
      ctx.strokeStyle = `rgba(${rep.combatants[ai].side === 0 ? '20,145,143' : '224,112,31'},${0.8 * (1 - age)})`;
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.stroke();
      ctx.fillStyle = `rgba(200,30,30,${1 - age})`;
      ctx.font = 'bold 13px sans-serif';
      ctx.fillText(`-${dmg}`, q.x + r * 0.6, q.y - r - 6 - age * 14);
    }
  }
  rep.combatants.forEach((c, i) => {
    const { x, y } = pos[i];
    const hp = a.u[i][2];
    const deadNow = hp <= 0;
    ctx.globalAlpha = deadNow ? 0.3 : 1;
    const img = spriteImage(c.cardId, exhausted.has(c.uid) ? '#9a9a9a' : PCOLOR[c.side]);
    if (img.complete && img.naturalWidth) ctx.drawImage(img, x - r * 1.06, y - r * 1.06, r * 2.12, r * 2.12);
    else {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = exhausted.has(c.uid) ? '#9a9a9a' : PCOLOR[c.side];
      ctx.fill();
    }
    ctx.textAlign = 'center';
    if (deadNow) {
      ctx.strokeStyle = '#a00'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(x - r * 0.7, y - r * 0.7); ctx.lineTo(x + r * 0.7, y + r * 0.7); ctx.moveTo(x + r * 0.7, y - r * 0.7); ctx.lineTo(x - r * 0.7, y + r * 0.7); ctx.stroke();
    } else {
      const w = r * 2.2, frac = hp / Math.max(1, c.stats.CON);
      ctx.fillStyle = '#0005'; ctx.fillRect(x - w / 2, y - r - 9, w, 5);
      ctx.fillStyle = frac > 0.5 ? '#3bb44a' : frac > 0.25 ? '#e8b923' : '#d33';
      ctx.fillRect(x - w / 2, y - r - 9, w * frac, 5);
      if (exhausted.has(c.uid)) { ctx.fillStyle = '#333'; ctx.font = 'bold 10px sans-serif'; ctx.fillText('zz', x + r, y - r + 2); }
    }
    ctx.globalAlpha = 1;
    ctx.textAlign = 'start';
  });
}
