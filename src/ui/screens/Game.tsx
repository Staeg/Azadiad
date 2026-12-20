import { useEffect, useRef, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { ScrollText } from 'lucide-preact';
import { keepCount } from '../../core/assembly';
import { spellReady } from '../../core/state';
import { card, objDef, passiveCard, spellCard, tuning, unitCard } from '../../core/stats';
import type { GameState, PlayerId } from '../../core/types';
import { Arena } from '../arena/Arena';
import { CardView } from '../components/CardView';
import { MentalView } from '../components/MentalView';
import { ctl, type UI } from '../controller';
import { UnitIcon } from '../components/sprites';
import { KindIcon } from '../components/CardIcons';
import { HexMap } from '../map/HexMap';
import { cancelTargeting, canOrder, clearOrders, contestPreviews, needsOrder, removeSpell, startCast } from '../ordersUI';
import { PCOLOR } from '../theme';
import { Anchored, HexPopup, UnitPopup } from './Popups';
import { ContestView } from '../components/ContestView';
import { Rules } from './Rules';

export function Tip({ tip, children, cls, side = 'below' }: { tip: ComponentChildren; children: ComponentChildren; cls?: string; side?: 'below' | 'right' | 'left' | 'above' }) {
  return <span class={'tip-host ' + (cls ?? '')}>{children}<span class={'tip tip-' + side}>{tip}</span></span>;
}

const TARGET_HELP: Record<string, string> = {
  ownUnit: 'click one of your Units',
  ownExhaustedUnit: 'click one of your Exhausted Units',
  ownUnitThenHex: 'click one of your Units, then a destination hex',
  hex: 'click any hex',
  objective: 'click an Objective',
};

const STEPS = ['Pre-Movement Spells', 'Movement', 'Pre-Battle Spells', 'Battles', 'Pre-Contest Spells', 'Contests'];
const STEP_SHORT = ['Pre-Move', 'Move', 'Pre-Battle', 'Battle', 'Pre-Contest', 'Contest'];

function TopBar({ ui, s }: { ui: UI; s: GameState }) {
  const asc = (p: PlayerId) => s.units.filter((u) => u.owner === p && u.status === 'ascended').length;
  const phaseLabel = s.phase === 'assembly' ? `Assembly → Field ${s.fieldPhase}` : s.phase === 'orders' ? `Field ${s.fieldPhase} / ${tuning().fieldPhases}` : s.phase === 'over' || s.phase === 'culmination' ? 'Culmination' : '';
  return (
    <div class="topbar">
      <b class="logo">AZADIAD</b>
      <span class="phase">{phaseLabel}</span>
      <div class="steps">
        {STEPS.map((n, i) => <span key={n} class={'step' + (ui.step?.n === i + 1 ? ' on' : '') + (ui.step && ui.step.n > i + 1 ? ' past' : '')} title={`${i + 1}. ${n}`}>{i + 1}. {STEP_SHORT[i]}</span>)}
      </div>
      <span class="grow" />
      <OrdersControls ui={ui} s={s} />
      <span class="grow" />
      <span class="scores">
      {[0, 1].map((p) => (
        <span key={p} class="score" style={{ color: PCOLOR[p] }} title="Total XP earned (tiebreaker) · Ascended Units in the Culmination pool">
          {ui.names[p]}: {s.xpEarned[p]} XP · ★{asc(p as PlayerId)}
        </span>
      ))}
      </span>
      {ui.thinking && <span class="thinking">AI thinking…</span>}
      {ui.playing && !ui.ffwd && <button class="btn tiny" onClick={() => ctl.skipPlayback()}>Skip resolution ⏭</button>}
      {ui.mode === 'spectate' && s.phase !== 'over' && !ui.ffwd && <button class="btn tiny" onClick={() => ctl.fastForward()}>Skip to Culmination ⏩</button>}
      <span class="speed" title="Playback speed">
        {[0.5, 1, 2, 4].map((x) => <button key={x} class={'btn tiny' + (ui.speed === x ? ' primary' : '')} onClick={() => ctl.setSpeed(x)}>{x === 0.5 ? '½' : x}×</button>)}
      </span>
      <button class="btn tiny" onClick={() => ctl.set({ showRules: true })}>Rules</button>
      <button class="btn tiny" onClick={() => { if (ui.mode === 'spectate' || confirm('Leave this match? (It is autosaved; use Continue on the title screen.)')) ctl.toTitle(); }}>Menu</button>
    </div>
  );
}

function DraftModal({ ui }: { ui: UI }) {
  const s = ui.state!;
  const d = s.draft!;
  const hand = d.hands[0];
  const k = keepCount(d.round, d.retention[0]);
  const waiting = !!d.choices[0];
  const sel = ui.draftSel.filter((iid) => hand.some((c) => c.iid === iid));
  const action = d.round < 4 ? `keep ${k}, pass ${4 - k} to the AI` : d.retention[0] ? 'keep all 4 (Archive: no discard)' : 'keep 3, discard 1 facedown';
  return (
    <div class="modal-back">
      <div class="modal draft">
        <div class="overlay-title">Assembly before Field phase {s.fieldPhase} — Round {d.round} of 4</div>
        <div>Choose cards to <b>{action}</b>.{d.round > 1 ? " Last round's keeps are pre-selected; you may swap them out." : ''} After round 4 your kept cards take effect: Units deploy at your HQ, Spells join your hand, Passives apply.</div>
        {waiting ? <div class="muted">Waiting for the AI…</div> : (
          <div class="hand">
            {hand.map((c) => (
              <CardView key={c.iid} card={card(c.cardId)} selected={sel.includes(c.iid)} onClick={() => ctl.toggleDraft(c.iid)}
                note={d.passed[1].some((x) => x.iid === c.iid) ? 'Passed to you by the AI' : d.round > 1 ? 'Kept last round' : undefined} />
            ))}
          </div>
        )}
        {d.passed[0].length > 0 && (
          <div class="small">You passed to the AI last round: {d.passed[0].map((c) => card(c.cardId).name).join(', ')}.</div>
        )}
        <div class="row">
          <span class="small muted">{sel.length} / {k} selected</span>
          <span class="grow" />
          <button class="btn primary big" disabled={waiting || sel.length !== k} onClick={() => ctl.confirmDraft()}>Confirm</button>
        </div>
      </div>
    </div>
  );
}

function OrdersControls({ ui, s }: { ui: UI; s: GameState }) {
  if (ui.mode !== 'human' || s.phase !== 'orders') return null;
  if (ui.playing) return <span class="orders-status">Resolving…</span>;
  if (s.orders[0]) return <span class="orders-status">Waiting for the AI…</span>;
  const field = s.units.filter((u) => u.owner === 0 && u.status === 'field');
  const pending = field.filter((u) => needsOrder(u.uid)).length;
  const pvs = contestPreviews();
  const exp = pvs.reduce((a, p) => a + p.p * p.xp, 0);
  return (
    <span class="orders-ctl">
      <span class={'orders-status' + (pending ? ' pending' : '')} title="Units without Orders are marked ! on the map">
        {pending ? `${pending} Unit${pending === 1 ? '' : 's'} without Orders` : 'All Units have Orders'}
      </span>
      {pvs.length > 0 && (
        <Tip tip={<div class="exp-tip">
          <b>Expected Contest results</b> if these Orders succeed and every Unit contests its target (opponent ignored):
          {pvs.map((p) => <div key={p.oid}>{objDef(p.typeId).name}: avg <b>{p.mean.toFixed(1)}</b> vs {p.threshold} · ≈{Math.round(p.p * 100)}% · {p.xp} XP</div>)}
        </div>}>
          <span class="exp-chip">★ ≈{exp.toFixed(1)} XP expected</span>
        </Tip>
      )}
      <Tip tip="Undo every queued move, hold and spell for this Field phase.">
        <button class="btn tiny" onClick={clearOrders}>Clear</button>
      </Tip>
      <Tip cls="resolve-host" tip={<div class="howto">
        <b>Issue your Orders, then Resolve</b>
        <ul>
          <li><b>Move:</b> drag one of your Units onto a green hex (range = its DEX). Drop it back on its own hex to <b>Hold</b>.</li>
          <li><b>!</b> marks Units that have no Orders yet.</li>
          <li><b>Spells:</b> click one in your column on the left, then click its target.</li>
          <li><b>Info:</b> click a Unit for its sheet, or an Objective for its rules.</li>
          <li>Both sides order blind and at once; Resolution then plays out in 6 steps.</li>
        </ul>
      </div>}>
        <button class="btn primary resolve" disabled={!!ui.error && !ui.error.startsWith('Out of range')} onClick={() => ctl.resolve()}>Resolve ▶</button>
      </Tip>
    </span>
  );
}

function SpellChip({ s, sid, ui }: { s: GameState; sid: string; ui: UI }) {
  const sp = s.spells.find((x) => x.sid === sid)!;
  const d = spellCard(sp.cardId);
  const ready = spellReady(sp);
  const mine = sp.owner === 0 && ui.mode === 'human';
  const qi = ui.orders.spells.findIndex((c) => c.sid === sid);
  const casting = ui.targeting?.sid === sid;
  const usable = mine && ready && canOrder();
  const status = sp.cooldownLeft > 0 ? `ready in ${sp.cooldownLeft}` : sp.usesLeft !== null ? `${sp.usesLeft} use${sp.usesLeft === 1 ? '' : 's'}` : 'ready';
  const onClick = !mine ? undefined : qi >= 0 ? () => removeSpell(qi) : casting ? cancelTargeting : usable ? () => startCast(sid) : undefined;
  return (
    <Tip side={sp.owner === 0 ? 'right' : 'left'} tip={<div><b>{d.name}</b> <span class="chip window">{d.window.replace('pre', 'Pre-')}</span><div>{d.text}</div>
      <div class="muted small">{d.uses ? `${d.uses} use${d.uses > 1 ? 's' : ''} per match` : `Cooldown ${d.cooldown}`}{mine && canOrder() ? (qi >= 0 ? ' · click to unqueue' : usable ? ' · click to cast' : '') : ''}</div></div>}>
      <div class={'spell-chip' + (ready ? '' : ' cd') + (qi >= 0 ? ' queued' : '') + (casting ? ' casting' : '') + (onClick ? ' clickable' : '')} onClick={onClick}>
        <KindIcon kind="spell" id={sp.cardId} size={20} onDark={qi >= 0} />
        <span class="sc-name">{d.name}</span>
        <span class="sc-status">{qi >= 0 ? 'queued ✓' : casting ? 'pick target…' : status}</span>
      </div>
    </Tip>
  );
}

function SideCol({ s, p, ui }: { s: GameState; p: PlayerId; ui: UI }) {
  const units = s.units.filter((u) => u.owner === p);
  const ban = units.filter((u) => u.status === 'banished');
  const asc = units.filter((u) => u.status === 'ascended');
  const held = Object.entries(s.ongoing).filter(([, h]) => h === p).map(([t]) => objDef(t));
  const spells = s.spells.filter((x) => x.owner === p);
  const passives = s.passives.filter((x) => x.owner === p);
  const side = p === 0 ? 'right' : 'left';
  return (
    <div class={'side-col side' + p}>
      <div class="corner asc" title="Ascended Units wait here for the Culmination">
        <div class="corner-title" style={{ color: PCOLOR[p] }}>{ui.names[p]} · ★ Ascended {asc.length}</div>
        <div class="corner-units">
          {asc.map((u) => (
            <Tip key={u.uid} side={side} tip={<div><b>{unitCard(u.cardId).name}</b> — Ascended. Fights in the Culmination.</div>}>
              <span class="corner-unit ascended"><UnitIcon cardId={u.cardId} owner={p} size={asc.length > 8 ? 22 : 28} /></span>
            </Tip>
          ))}
          {!asc.length && <span class="muted small">none yet</span>}
        </div>
      </div>
      <div class="col-mid">
        <div class="col-sec">
          <div class="col-label">Spells</div>
          {spells.map((sp) => <SpellChip key={sp.sid} s={s} sid={sp.sid} ui={ui} />)}
          {!spells.length && <span class="muted small">none</span>}
        </div>
        <div class="col-sec">
          <div class="col-label">Passives</div>
          {[...new Set(passives.map((pp) => pp.cardId))].map((id) => {
            const n = passives.filter((pp) => pp.cardId === id).length;
            return (
              <Tip key={id} side={side} tip={<div><b>{passiveCard(id).name}</b>{n > 1 ? ` ×${n} (effects stack)` : ''}<div>{passiveCard(id).text}</div></div>}>
                <div class="passive-chip"><KindIcon kind="passive" id={id} size={20} /><span>{passiveCard(id).name}</span>{n > 1 && <span class="count">×{n}</span>}</div>
              </Tip>
            );
          })}
          {held.map((o) => (
            <Tip key={o.id} side={side} tip={<div><b>{o.name}</b> (held Objective)<div>{o.ongoing!.text}</div></div>}>
              <div class="passive-chip ongoing"><KindIcon kind="ongoing" id={o.id} size={20} /><span>{o.name}</span></div>
            </Tip>
          ))}
          {!passives.length && !held.length && <span class="muted small">none</span>}
        </div>
      </div>
      <div class="corner ban">
        {ban.length > 0 && <div class="corner-title muted">Banished</div>}
        <div class="corner-units">
          {ban.map((u) => (
            <Tip key={u.uid} side={side} tip={<div><b>{unitCard(u.cardId).name}</b> — Banished. Returns to HQ at the start of Field phase {u.returnPhase}.</div>}>
              <span class="corner-unit banished"><UnitIcon cardId={u.cardId} owner={p} size={28} /><small>ph.{u.returnPhase}</small></span>
            </Tip>
          ))}
        </div>
      </div>
    </div>
  );
}

function Log({ ui }: { ui: UI }) {
  const ref = useRef<HTMLDivElement>(null);
  const open = ui.logOpen;
  useEffect(() => { ref.current?.scrollTo(0, ref.current.scrollHeight); }, [ui.log.length, open]);
  const last = ui.log[ui.log.length - 1];
  return (
    <div class={'scroll-log' + (open ? ' open' : '')}>
      {open && (
        <div class="parchment" ref={ref}>
          {ui.log.map((l, i) => (
            <div key={i} class={'log-line ' + (l.kind ?? '') + (l.player !== undefined ? ' p' + l.player : '')}>{l.text}</div>
          ))}
        </div>
      )}
      <button class="scroll-rod" onClick={() => ctl.set({ logOpen: !open })} title={open ? 'Roll up the Chronicle' : 'Unroll the Chronicle (match log)'}>
        <span class="rod-end" /><ScrollText size={14} /> <span class="rod-text">{open ? 'Roll up' : last ? last.text : 'Chronicle'}</span><span class="rod-end" />
      </button>
    </div>
  );
}

/** During playback, show the HUD as of the board being replayed (no spoilers). */
function viewState(ui: UI): GameState {
  const s = ui.state!;
  const d = ui.display;
  if (!d) return s;
  const snap = new Map(d.units.map((u) => [u.uid, u]));
  return {
    ...s,
    xpEarned: d.xpEarned,
    ongoing: d.ongoing,
    objectives: d.objectives,
    units: s.units.filter((u) => snap.has(u.uid)).map((u) => ({ ...u, ...snap.get(u.uid)! })),
  };
}

export function Game({ ui }: { ui: UI }) {
  const s = viewState(ui);
  const o = ui.overlay;
  const [wrap, setWrap] = useState<HTMLElement | null>(null);
  const tDef = ui.targeting && canOrder() ? spellCard(s.spells.find((x) => x.sid === ui.targeting!.sid)!.cardId) : null;
  return (
    <div class="game">
      <TopBar ui={ui} s={s} />
      <div class="main">
        <SideCol s={s} p={0} ui={ui} />
        <div class="map-wrap" ref={setWrap}>
          <HexMap ui={ui} />
          {ui.banner && <div class={'banner' + (ui.banner.player != null ? ' p' + ui.banner.player : '')}>{ui.banner.text}</div>}
          {!ui.banner && tDef && (
            <div class="banner targeting">
              Casting <b>{tDef.name}</b>: {ui.targeting!.unit ? 'now click a destination hex' : TARGET_HELP[tDef.target]}.{' '}
              <button class="btn tiny" onClick={cancelTargeting}>Cancel</button>
            </div>
          )}
          {!ui.banner && ui.error && <div class="banner error-banner" onClick={() => ctl.set({ error: null })}>{ui.error}</div>}
          {ui.progress && <div class="progress">{ui.progress}</div>}
          {o?.kind === 'contest' && (
            <Anchored key={o.ev.oid} hex={o.ev.hex} wrap={wrap} closable={false} cls="contest-pop">
              <ContestView ev={o.ev} onDone={() => ctl.closeOverlay()} />
            </Anchored>
          )}
          {ui.popup?.kind === 'hex' && <HexPopup ui={ui} hex={ui.popup.hex} wrap={wrap} />}
          {ui.popup?.kind === 'unit' && <UnitPopup ui={ui} uid={ui.popup.uid} wrap={wrap} />}
          <Log ui={ui} />
        </div>
        <SideCol s={s} p={1} ui={ui} />
      </div>
      {ui.mode === 'human' && s.phase === 'assembly' && s.draft && !ui.playing && <DraftModal ui={ui} />}
      {o && o.kind !== 'contest' && (
        <div class="modal-back">
          {o.kind === 'physical' && <Arena rep={o.ev.physical!} title={`Physical Battle — ${o.ev.reason}`} onDone={() => ctl.closeOverlay()} />}
          {o.kind === 'mental' && <MentalView rep={o.ev.mental!} title={`Mental Battle — ${o.ev.reason}`} onDone={() => ctl.closeOverlay()} />}
          {o.kind === 'culmination' && <Arena rep={o.ev.physical} mental={o.ev.mental} result={o.ev.result} title="CULMINATION — all Ascended Units, Physical + Mental at once" onDone={() => ctl.closeOverlay()} />}
        </div>
      )}
      {ui.showRules && <Rules onClose={() => ctl.set({ showRules: false })} />}
    </div>
  );
}
