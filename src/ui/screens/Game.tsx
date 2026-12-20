import { useEffect, useRef } from 'preact/hooks';
import { keepCount } from '../../core/assembly';
import { spellReady } from '../../core/state';
import { card, objDef, passiveCard, spellCard, tuning, unitCard } from '../../core/stats';
import type { GameState, PlayerId } from '../../core/types';
import { Arena } from '../arena/Arena';
import { CardView } from '../components/CardView';
import { MentalView } from '../components/MentalView';
import { ctl, type UI } from '../controller';
import { HexMap, PCOLOR } from '../map/HexMap';
import { clickUnit } from '../ordersUI';
import { Rules } from './Rules';
import { SidePanel } from './SidePanel';

const STEPS = ['Pre-Movement Spells', 'Movement', 'Pre-Battle Spells', 'Battles', 'Pre-Contest Spells', 'Contests'];

function TopBar({ ui, s }: { ui: UI; s: GameState }) {
  const asc = (p: PlayerId) => s.units.filter((u) => u.owner === p && u.status === 'ascended').length;
  const phaseLabel = s.phase === 'assembly' ? `Assembly → Field ${s.fieldPhase}` : s.phase === 'orders' ? `Field ${s.fieldPhase} / ${tuning().fieldPhases}` : s.phase === 'over' || s.phase === 'culmination' ? 'Culmination' : '';
  return (
    <div class="topbar">
      <b class="logo">AZADIAD</b>
      <span class="phase">{phaseLabel}</span>
      <div class="steps">
        {STEPS.map((n, i) => <span key={n} class={'step' + (ui.step?.n === i + 1 ? ' on' : '') + (ui.step && ui.step.n > i + 1 ? ' past' : '')} title={n}>{i + 1}. {n}</span>)}
      </div>
      <span class="grow" />
      {[0, 1].map((p) => (
        <span key={p} class="score" style={{ color: PCOLOR[p] }} title="Total XP earned (tiebreaker) · Ascended Units in the Culmination pool">
          {ui.names[p]}: {s.xpEarned[p]} XP · ★{asc(p as PlayerId)}
        </span>
      ))}
      {ui.thinking && <span class="thinking">AI thinking…</span>}
      {ui.playing && <button class="btn tiny" onClick={() => ctl.skipPlayback()}>Skip resolution ⏭</button>}
      <span class="speed">
        {[1, 2, 4].map((x) => <button key={x} class={'btn tiny' + (ui.speed === x ? ' primary' : '')} onClick={() => ctl.setSpeed(x)}>{x}×</button>)}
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
  const action = d.round < 4 ? `keep ${k}, pass ${4 - k} to the AI` : d.retention[0] ? 'keep all 4 (Archive: no discard)' : 'keep 3, discard 1 facedown';
  return (
    <div class="modal-back">
      <div class="modal draft">
        <div class="overlay-title">Assembly before Field phase {s.fieldPhase} — Round {d.round} of 4</div>
        <div>Choose cards to <b>{action}</b>. You may swap out cards kept in earlier rounds. Kept cards take effect immediately: Units deploy at your HQ, Spells join your hand, Passives apply.</div>
        {waiting ? <div class="muted">Waiting for the AI…</div> : (
          <div class="hand">
            {hand.map((c) => (
              <CardView key={c.iid} card={card(c.cardId)} selected={ui.draftSel.includes(c.iid)} onClick={() => ctl.toggleDraft(c.iid)}
                note={d.passed[1].some((x) => x.iid === c.iid) ? 'Passed to you by the AI' : undefined} />
            ))}
          </div>
        )}
        {d.passed[0].length > 0 && (
          <div class="small">You passed to the AI last round: {d.passed[0].map((c) => card(c.cardId).name).join(', ')}.</div>
        )}
        <div class="row">
          <span class="small muted">{ui.draftSel.length} / {k} selected</span>
          <span class="grow" />
          <button class="btn primary big" disabled={waiting || ui.draftSel.length !== k} onClick={() => ctl.confirmDraft()}>Confirm</button>
        </div>
      </div>
    </div>
  );
}

function Toolkit({ s, p, ui }: { s: GameState; p: PlayerId; ui: UI }) {
  const units = s.units.filter((u) => u.owner === p);
  const field = units.filter((u) => u.status === 'field');
  const ban = units.filter((u) => u.status === 'banished');
  const asc = units.filter((u) => u.status === 'ascended');
  const held = Object.entries(s.ongoing).filter(([, h]) => h === p).map(([t]) => objDef(t));
  return (
    <div class={'toolkit side' + p}>
      <div class="tk-title" style={{ color: PCOLOR[p] }}>{ui.names[p]}</div>
      <div class="tk-group" title="Units on the Field (click to locate)">
        <span class="tk-label">Field</span>
        {field.map((u) => (
          <span key={u.uid} class={'tk-unit' + (u.exhausted ? ' exhausted' : '')} onClick={() => clickUnit(u.uid)} title={`${unitCard(u.cardId).name}: XP ${u.xp}/${unitCard(u.cardId).xpToAscend}${u.exhausted ? ' (Exhausted)' : ''}`}>
            {unitCard(u.cardId).name} <small>{u.xp}/{unitCard(u.cardId).xpToAscend}</small>
          </span>
        ))}
        {!field.length && <span class="muted small">none</span>}
      </div>
      {ban.length > 0 && (
        <div class="tk-group"><span class="tk-label">Banished</span>
          {ban.map((u) => <span key={u.uid} class="tk-unit banished" title="Returns to HQ at the start of that Field phase">{unitCard(u.cardId).name} <small>back ph.{u.returnPhase}</small></span>)}
        </div>
      )}
      <div class="tk-group culm-pool" title="Ascended Units wait here for the Culmination">
        <span class="tk-label">★ Culmination pool</span>
        {asc.map((u) => <span key={u.uid} class="tk-unit ascended" title={u.abilities.map((a) => a.id).join(', ')}>{unitCard(u.cardId).name}</span>)}
        {!asc.length && <span class="muted small">empty</span>}
      </div>
      <div class="tk-group"><span class="tk-label">Spells</span>
        {s.spells.filter((x) => x.owner === p).map((sp) => (
          <span key={sp.sid} class={'tk-spell' + (spellReady(sp) ? '' : ' cd')} title={spellCard(sp.cardId).text}>
            {spellCard(sp.cardId).name}{sp.cooldownLeft > 0 ? ` (${sp.cooldownLeft})` : ''}{sp.usesLeft !== null ? ` ×${sp.usesLeft}` : ''}
          </span>
        ))}
      </div>
      <div class="tk-group"><span class="tk-label">Passives</span>
        {s.passives.filter((x) => x.owner === p).map((pp) => <span key={pp.pid} class="tk-passive" title={passiveCard(pp.cardId).text}>{passiveCard(pp.cardId).name}</span>)}
        {held.map((o) => <span key={o.id} class="tk-ongoing" title={o.ongoing!.text}>⚑ {o.name}</span>)}
      </div>
    </div>
  );
}

function Log({ ui }: { ui: UI }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { ref.current?.scrollTo(0, ref.current.scrollHeight); }, [ui.log.length]);
  return (
    <div class="panel log" ref={ref}>
      {ui.log.map((l, i) => (
        <div key={i} class={'log-line ' + (l.kind ?? '') + (l.player !== undefined ? ' p' + l.player : '')}>{l.text}</div>
      ))}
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
  return (
    <div class="game">
      <TopBar ui={ui} s={s} />
      <div class="main">
        <div class="map-wrap">
          <HexMap ui={ui} />
          {ui.banner && <div class={'banner' + (ui.banner.player != null ? ' p' + ui.banner.player : '')}>{ui.banner.text}</div>}
          {ui.progress && <div class="progress">{ui.progress}</div>}
        </div>
        <div class="right">
          <SidePanel ui={ui} />
          <Log ui={ui} />
        </div>
      </div>
      <div class="bottom">
        <Toolkit s={s} p={0} ui={ui} />
        <Toolkit s={s} p={1} ui={ui} />
      </div>
      {ui.mode === 'human' && s.phase === 'assembly' && s.draft && !ui.playing && <DraftModal ui={ui} />}
      {o && (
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
