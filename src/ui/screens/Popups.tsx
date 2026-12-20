import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { X } from 'lucide-preact';
import type { ComponentChildren } from 'preact';
import type { Stat } from '../../data/schema';
import type { HexKey } from '../../core/hex';
import { objDef, statBreakdown, unitCard } from '../../core/stats';
import type { GameState, UnitState } from '../../core/types';
import { AbilityChips } from '../components/CardView';
import { StatAmt, StatIcon, StatRow } from '../components/Icons';
import { UnitIcon } from '../components/sprites';
import { ctl, type UI } from '../controller';
import { hexClient } from '../map/HexMap';
import { canOrder, clickUnit, contestPreviews, eligibleTargetUnit, holdPosition, needsOrder, type ContestPreview } from '../ordersUI';
import { PCOLOR } from '../theme';

/** Positions its children beside a hex, flipping/clamping to stay inside the map area. */
export function Anchored({ hex, children, wrap, closable = true, cls = '' }: { hex: HexKey; children: ComponentChildren; wrap: HTMLElement | null; closable?: boolean; cls?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const [, bump] = useState(0);
  useEffect(() => { const f = () => bump((x) => x + 1); window.addEventListener('resize', f); return () => window.removeEventListener('resize', f); }, []);
  useLayoutEffect(() => {
    const c = hexClient(hex);
    const el = ref.current;
    if (!c || !el || !wrap) return;
    const wr = wrap.getBoundingClientRect();
    const w = el.offsetWidth, h = el.offsetHeight;
    let left = c.x - wr.left + c.r * 0.95 + 8;
    if (left + w > wr.width - 6) left = c.x - wr.left - c.r * 0.95 - 8 - w;
    left = Math.max(6, left);
    const top = Math.min(Math.max(6, c.y - wr.top - 40), wr.height - h - 6);
    if (!pos || Math.abs(pos.left - left) > 0.5 || Math.abs(pos.top - top) > 0.5) setPos({ left, top });
  });
  return (
    <div ref={ref} class={'map-popup ' + cls} style={{ left: `${pos?.left ?? -9999}px`, top: `${pos?.top ?? 0}px`, visibility: pos ? 'visible' : 'hidden' }} onPointerDown={(e) => e.stopPropagation()}>
      {closable && <button class="popup-x" title="Close" onClick={() => ctl.set({ popup: null, selectedHex: null })}><X size={14} /></button>}
      {children}
    </div>
  );
}

/** Streamlined Objective rules: what to roll, what to beat, what you get. */
export function ObjectiveInfo({ s, typeId, preview }: { s: GameState; typeId: string; preview?: ContestPreview }) {
  const d = objDef(typeId);
  const holder = s.ongoing[typeId];
  const entries = Object.entries(d.stats) as [Stat, number][];
  return (
    <div class="obj-info">
      <div class="obj-head"><b>{d.name}</b><span class="obj-xp" title="XP reward, split among the winning Units">★ {d.xp} XP</span></div>
      <div class="obj-rule">
        <span class="obj-k">Roll</span>
        <span class="obj-dice">
          {entries.map(([st, v], i) => (
            <span key={st} class="obj-die">{i > 0 && <span class="muted">+</span>}<span class="die-chip">d{v}</span> per <StatIcon stat={st} size={13} /></span>
          ))}
        </span>
      </div>
      <div class="obj-rule"><span class="obj-k">Beat</span><span><b>{d.threshold}</b> or more <span class="muted">· highest total wins</span></span></div>
      {d.ongoing && (
        <div class="obj-rule"><span class="obj-k">Hold</span><span>{d.ongoing.text} <span class="muted">({holder === undefined ? 'unclaimed' : `held by ${ctl.ui.names[holder]}`})</span></span></div>
      )}
      {preview && <PreviewLine pv={preview} />}
      <div class="small muted obj-foot">Counts your non-Exhausted Units here. Once won, the Objective moves elsewhere.</div>
    </div>
  );
}

export function PreviewLine({ pv }: { pv: ContestPreview }) {
  const ok = pv.mean >= pv.threshold;
  return (
    <div class={'preview-line ' + (ok ? 'ok' : 'low')} title="If your current Orders succeed and every Unit you send here contests it (opponent ignored)">
      Your plan: avg roll <b>{pv.mean.toFixed(1)}</b> vs {pv.threshold} · ≈{Math.round(pv.p * 100)}% to clear · {pv.uids.length} Unit{pv.uids.length === 1 ? '' : 's'}
    </div>
  );
}

function UnitRow({ u, ui }: { u: UnitState; ui: UI }) {
  const c = unitCard(u.cardId);
  const order = ui.orders.moves[u.uid];
  return (
    <div class={'unit-row' + (u.exhausted ? ' exhausted' : '')} onClick={() => clickUnit(u.uid)} title="Show full sheet">
      <UnitIcon cardId={u.cardId} owner={u.owner} exhausted={u.exhausted} size={22} />
      <span>{c.name}</span>
      {u.exhausted && <span class="chip bad">zz</span>}
      {u.owner === 0 && canOrder() && (needsOrder(u.uid) ? <span class="need">!</span> : <span class="muted small">{order ? 'moving' : 'holding'}</span>)}
    </div>
  );
}

export function HexPopup({ ui, hex, wrap }: { ui: UI; hex: HexKey; wrap: HTMLElement | null }) {
  const s = ui.state!;
  const board = ui.display ?? s;
  const here = board.units.filter((u) => u.status === 'field' && u.pos === hex).map((snap) => ({ ...s.units.find((x) => x.uid === snap.uid)!, ...snap }));
  const obj = board.objectives.find((o) => o.pos === hex);
  const hq = s.hq.indexOf(hex);
  const arriving = canOrder() ? Object.entries(ui.orders.moves).filter(([, d]) => d === hex).map(([uid]) => s.units.find((u) => u.uid === uid)!) : [];
  const pv = obj ? contestPreviews().find((p) => p.oid === obj.oid) : undefined;
  if (!obj && !here.length && !arriving.length) return null;
  return (
    <Anchored hex={hex} wrap={wrap}>
      {hq >= 0 && <div class="popup-tag" style={{ color: PCOLOR[hq] }}>⚑ {ui.names[hq]} HQ</div>}
      {obj && <ObjectiveInfo s={s} typeId={obj.typeId} preview={pv} />}
      {here.length > 0 && (
        <div class="popup-sec">
          {obj && <div class="popup-sub">Units here</div>}
          {here.map((u) => <UnitRow key={u.uid} u={u} ui={ui} />)}
        </div>
      )}
      {arriving.length > 0 && (
        <div class="popup-sec">
          <div class="popup-sub">Arriving (your Orders)</div>
          {arriving.map((u) => <UnitRow key={u.uid} u={u} ui={ui} />)}
        </div>
      )}
    </Anchored>
  );
}

export function UnitPopup({ ui, uid, wrap }: { ui: UI; uid: string; wrap: HTMLElement | null }) {
  const s = ui.state!;
  const base = s.units.find((x) => x.uid === uid);
  const snap = ui.display?.units.find((x) => x.uid === uid);
  const u = base && snap ? { ...base, ...snap } : base;
  if (!u || u.status !== 'field' || !u.pos) return null;
  const c = unitCard(u.cardId);
  const b = statBreakdown(s, u);
  const order = ui.orders.moves[u.uid];
  const mine = u.owner === 0 && ui.mode === 'human';
  return (
    <Anchored hex={u.pos} wrap={wrap}>
      <div class={'unit-sheet' + (u.exhausted ? ' exhausted' : '')}>
        <div class="unit-head">
          <UnitIcon cardId={u.cardId} owner={u.owner} exhausted={u.exhausted} size={34} />
          <div>
            <b>{c.name}</b>
            <div class="muted small" style={{ color: PCOLOR[u.owner] }}>{ui.names[u.owner]}</div>
          </div>
          <span class="xp" title="XP toward Ascension">★ {u.xp}/{c.xpToAscend}</span>
        </div>
        <div class="xp-bar"><div style={{ width: `${Math.min(100, (100 * u.xp) / c.xpToAscend)}%` }} /></div>
        <StatRow stats={b.total} base={b.base} />
        <div class="unit-sub">
          <AbilityChips abilities={u.abilities} struck={u.exhausted} />
          {u.exhausted && <span class="chip bad" title="Exhausted: no abilities, can't contest. Cleared by Banishment or Purify.">EXHAUSTED</span>}
        </div>
        {b.sources.length > 0 && (
          <div class="small muted sources">
            {b.sources.map((x, i) => <span key={i}>{x.label} <StatAmt stat={x.stat} amount={x.amount} signed /></span>)}
          </div>
        )}
        {mine && canOrder() && (
          <div class="unit-actions">
            {order ? <span class="small">Moving (drag to change)</span> : needsOrder(u.uid) ? <span class="small need-text">No Orders — drag to move</span> : <span class="small muted">Holding position</span>}
            {needsOrder(u.uid) || order ? <button class="btn tiny" onClick={() => holdPosition(u.uid)}>Hold</button> : null}
            {ui.targeting && eligibleTargetUnit(u.uid) && <button class="btn tiny primary" onClick={() => clickUnit(u.uid)}>Target</button>}
          </div>
        )}
      </div>
    </Anchored>
  );
}
