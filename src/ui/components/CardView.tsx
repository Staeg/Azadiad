import type { Card } from '../../data/schema';
import { ABILITY_SHORT, ABILITY_TEXT } from '../../core/stats';
import { StatRow } from './Icons';
import { CardIcon } from './CardIcons';

const WINDOW_LABEL = { preMovement: 'PRE-MOVEMENT', preBattle: 'PRE-BATTLE', preContest: 'PRE-CONTEST' } as const;

export function AbilityChips({ abilities, struck }: { abilities: { id: keyof typeof ABILITY_TEXT; x: number }[]; struck?: boolean }) {
  if (!abilities.length) return <span class="muted small">No abilities</span>;
  return (
    <span class="chips">
      {abilities.map((a, i) => (
        <span key={i} class={'chip ability' + (struck ? ' struck' : '')} title={ABILITY_TEXT[a.id](a.x)}>
          {ABILITY_SHORT[a.id](a.x)}
        </span>
      ))}
    </span>
  );
}

export function CardView({ card, selected, onClick, small, note }: { card: Card; selected?: boolean; onClick?: () => void; small?: boolean; note?: string }) {
  return (
    <div class={`card card-${card.kind}${selected ? ' selected' : ''}${small ? ' small' : ''}${onClick ? ' clickable' : ''}`} onClick={onClick}>
      <div class="card-band">{card.kind.toUpperCase()}</div>
      <div class="card-head"><CardIcon card={card} size={38} /><div class="card-name">{card.name}</div></div>
      {card.kind === 'unit' && (
        <>
          <StatRow stats={card.stats} compact />
          <div class="card-xp" title="XP needed to Ascend">★ Ascends at {card.xpToAscend} XP</div>
          <AbilityChips abilities={card.abilities} />
          {card.ascend && (
            <div class="card-text small">
              On Ascend:{' '}
              {[
                ...card.ascend.removeAbilities.map((a) => `loses ${ABILITY_SHORT[a](0)}`),
                ...card.ascend.addAbilities.map((a) => `gains ${ABILITY_SHORT[a.id](a.x)}`),
                ...Object.entries(card.ascend.statMods).map(([k, v]) => `${v! > 0 ? '+' : ''}${v} ${k}`),
                ...(card.ascend.scavenge ? ['draws a random card from the discard pile'] : []),
              ].join(', ')}
            </div>
          )}
        </>
      )}
      {card.kind === 'spell' && (
        <>
          <div class="chips">
            <span class="chip window">{WINDOW_LABEL[card.window]}</span>
            <span class="chip">{card.uses ? `${card.uses} use${card.uses > 1 ? 's' : ''}` : `Cooldown ${card.cooldown}`}</span>
          </div>
          <div class="card-text">{card.text}</div>
        </>
      )}
      {card.kind === 'passive' && <div class="card-text">{card.text}{card.unique ? ' (Unique)' : ''}</div>}
      {note && <div class="card-note">{note}</div>}
    </div>
  );
}
