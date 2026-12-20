import { label } from '../../core/hex';
import { spellReady } from '../../core/state';
import { objDef, spellCard, statBreakdown, tuning, unitCard } from '../../core/stats';
import type { GameState, UnitState } from '../../core/types';
import { AbilityChips } from '../components/CardView';
import { StatRow } from '../components/Icons';
import { ctl, type UI } from '../controller';
import { PCOLOR } from '../map/HexMap';
import { cancelTargeting, canOrder, clearOrders, clickUnit, eligibleTargetUnit, holdPosition, removeSpell, startCast } from '../ordersUI';

const TARGET_HELP: Record<string, string> = {
  ownUnit: 'click one of your Units',
  ownExhaustedUnit: 'click one of your Exhausted Units',
  ownUnitThenHex: 'click one of your Units, then a destination hex',
  hex: 'click any hex',
  objective: 'click an Objective',
};

export function UnitLine({ s, u, ui }: { s: GameState; u: UnitState; ui: UI }) {
  const c = unitCard(u.cardId);
  const b = statBreakdown(s, u);
  const order = ui.orders.moves[u.uid];
  const mine = u.owner === 0 && ui.mode === 'human';
  return (
    <div class={'unit-line' + (ui.selectedUnit === u.uid ? ' selected' : '') + (u.exhausted ? ' exhausted' : '')} onClick={() => clickUnit(u.uid)}>
      <div class="unit-head">
        <span class="dot" style={{ background: u.exhausted ? '#999' : PCOLOR[u.owner] }} />
        <b>{c.name}</b>
        <span class="muted small"> {ui.names[u.owner]}</span>
        <span class="xp" title="XP toward Ascension">★ {u.xp}/{c.xpToAscend}</span>
      </div>
      <StatRow stats={b.total} base={b.base} compact />
      <div class="unit-sub">
        <AbilityChips abilities={u.abilities} struck={u.exhausted} />
        {u.exhausted && <span class="chip bad" title="Exhausted: no abilities, can't contest. Cleared by Banishment or Purify.">EXHAUSTED</span>}
      </div>
      {b.sources.length > 0 && <div class="muted small">{b.sources.map((x) => `${x.label} ${x.amount > 0 ? '+' : ''}${x.amount} ${x.stat}`).join(' · ')}</div>}
      {mine && canOrder() && (
        <div class="unit-actions">
          {order ? <span class="small">Moving → {label(order)}</span> : <span class="small muted">Holding position</span>}
          {order && <button class="btn tiny" onClick={(e) => { e.stopPropagation(); holdPosition(u.uid); }}>Hold</button>}
          {ui.targeting && eligibleTargetUnit(u.uid) && <button class="btn tiny primary" onClick={(e) => { e.stopPropagation(); clickUnit(u.uid); }}>Target</button>}
        </div>
      )}
    </div>
  );
}

export function SidePanel({ ui }: { ui: UI }) {
  const s = ui.state!;
  const hex = ui.selectedHex;
  const hereUnits = hex ? s.units.filter((u) => u.status === 'field' && u.pos === hex) : [];
  const obj = hex ? s.objectives.find((o) => o.pos === hex) : undefined;
  const mySpells = s.spells.filter((x) => x.owner === 0);
  const ordering = canOrder();
  const fieldMine = s.units.filter((u) => u.owner === 0 && u.status === 'field');
  const tDef = ui.targeting ? spellCard(s.spells.find((x) => x.sid === ui.targeting!.sid)!.cardId) : null;

  return (
    <div class="side">
      {ui.mode === 'human' && s.phase === 'orders' && (
        <div class="panel orders-panel">
          <div class="panel-title">Orders — Field phase {s.fieldPhase} / {tuning().fieldPhases}</div>
          {ui.playing ? <div class="muted">Resolving…</div> : s.orders[0] ? <div class="muted">Waiting for the AI…</div> : (
            <>
              <div class="small muted">
                Click a hex with your Units (or a token) to select one, then click a highlighted hex to move it. Queue Spells below.
                Orders are blind and simultaneous.
              </div>
              <div class="small">{Object.keys(ui.orders.moves).length} of {fieldMine.length} Units moving · {ui.orders.spells.length} spell{ui.orders.spells.length === 1 ? '' : 's'} queued</div>
              {tDef && (
                <div class="targeting">
                  Casting <b>{tDef.name}</b>: {ui.targeting!.unit ? 'now click a destination hex' : TARGET_HELP[tDef.target]}.
                  <button class="btn tiny" onClick={cancelTargeting}>Cancel</button>
                </div>
              )}
              {ui.error && <div class="error">{ui.error}</div>}
              <div class="row">
                <button class="btn primary big" disabled={!!ui.error || ui.thinking && false} onClick={() => ctl.resolve()}>Resolve ▶</button>
                <button class="btn" onClick={clearOrders}>Clear</button>
              </div>
            </>
          )}
        </div>
      )}

      {mySpells.length > 0 && ui.mode === 'human' && (
        <div class="panel">
          <div class="panel-title">Your Spells</div>
          {mySpells.map((sp) => {
            const d = spellCard(sp.cardId);
            const queuedIdx = ui.orders.spells.findIndex((c) => c.sid === sp.sid);
            const ready = spellReady(sp);
            return (
              <div class="spell-line" key={sp.sid} title={d.text}>
                <span class="chip window">{d.window.replace('pre', 'Pre-')}</span> <b>{d.name}</b>{' '}
                <span class="muted small">
                  {sp.usesLeft !== null ? `${sp.usesLeft} use${sp.usesLeft === 1 ? '' : 's'} left` : ''}
                  {sp.cooldownLeft > 0 ? ` ready in ${sp.cooldownLeft}` : ''}
                </span>
                <span class="grow" />
                {queuedIdx >= 0 ? (
                  <button class="btn tiny" onClick={() => removeSpell(queuedIdx)}>Unqueue</button>
                ) : (
                  <button class="btn tiny primary" disabled={!ready || !ordering} onClick={() => startCast(sp.sid)}>Cast</button>
                )}
                <div class="small muted spell-text">{d.text}</div>
                {queuedIdx >= 0 && <div class="small queued">Queued{ui.orders.spells[queuedIdx].hex ? ` → ${label(ui.orders.spells[queuedIdx].hex!)}` : ''}{ui.orders.spells[queuedIdx].unit ? ` on ${unitCard(s.units.find((u) => u.uid === ui.orders.spells[queuedIdx].unit)!.cardId).name}` : ''}</div>}
              </div>
            );
          })}
        </div>
      )}

      <div class="panel">
        <div class="panel-title">{hex ? `Hex ${label(hex)}${s.hq.indexOf(hex) >= 0 ? ` — ${ui.names[s.hq.indexOf(hex)]} HQ` : ''}` : 'Select a hex'}</div>
        {obj && (() => {
          const d = objDef(obj.typeId);
          return (
            <div class="obj-info">
              <b>{d.name}</b> — roll {Object.entries(d.stats).map(([k, v]) => `${k} → d${v}`).join(' + ')} (one die per stat point of your eligible Units), need <b>{d.threshold}</b>. Reward <b>{d.xp} XP</b> (split).
              {d.ongoing && <div class="small">Ongoing: {d.ongoing.text} {s.ongoing[obj.typeId] !== undefined ? `(held by ${ui.names[s.ongoing[obj.typeId]]})` : '(unclaimed)'}</div>}
              <div class="small muted">Won Objectives are replaced by a new one elsewhere.</div>
            </div>
          );
        })()}
        {hereUnits.length === 0 && hex && <div class="muted small">No Units here.</div>}
        {hereUnits.map((u) => <UnitLine key={u.uid} s={s} u={u} ui={ui} />)}
      </div>
    </div>
  );
}
