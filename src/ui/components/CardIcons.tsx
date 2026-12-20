import { Bomb, Droplets, Drum, Flag, GraduationCap, Handshake, HandHeart, HeartPulse, Lightbulb, Mountain, Rabbit, ScrollText, ShieldCheck, ShieldPlus, Skull, Sparkles, Swords, Undo2, Users, Wind } from 'lucide-preact';
import type { Card } from '../../data/schema';
import { UnitIcon } from './sprites';

export const SPELL_ICON: Record<string, any> = {
  haste: Wind, recall: Undo2, blink: Sparkles, provoke: Swords, truce: Handshake,
  inspire: Lightbulb, fortify: ShieldPlus, purify: Droplets, sabotage: Bomb, blessing: HandHeart,
};
export const PASSIVE_ICON: Record<string, any> = {
  wardrums: Drum, scholars: GraduationCap, swiftboots: Rabbit, irondiscipline: ShieldCheck, stoic: Mountain,
  mentorship: Users, vengeance: Skull, secondwind: HeartPulse,
};

/** Round badge with a Spell or Passive icon (falls back to a scroll). */
export function KindIcon({ kind, id, size = 20, onDark }: { kind: 'spell' | 'passive' | 'ongoing'; id: string; size?: number; onDark?: boolean }) {
  const Icon = kind === 'spell' ? SPELL_ICON[id] ?? ScrollText : kind === 'passive' ? PASSIVE_ICON[id] ?? ScrollText : Flag;
  return (
    <span class={`kind-icon k-${kind}${onDark ? ' on-dark' : ''}`} style={{ width: `${size}px`, height: `${size}px` }}>
      <Icon size={Math.round(size * 0.62)} strokeWidth={2.3} />
    </span>
  );
}

/** Icon for any card: Unit sprite, or Spell / Passive badge. */
export function CardIcon({ card, size = 40 }: { card: Card; size?: number }) {
  if (card.kind === 'unit') return <UnitIcon cardId={card.id} owner={0} size={size} />;
  return <KindIcon kind={card.kind} id={card.id} size={size} />;
}

/** Spell icon inside an <svg> (map markers). */
export function SpellIconSvg({ id, x, y, size = 9 }: { id: string; x: number; y: number; size?: number }) {
  const Icon = SPELL_ICON[id] ?? ScrollText;
  return (
    <g pointer-events="none">
      <circle cx={x} cy={y} r={size * 0.72} fill="#7a4fc2" stroke="#fff" stroke-width="0.9" />
      <Icon x={x - size / 2 + 0.6} y={y - size / 2 + 0.6} width={size - 1.2} height={size - 1.2} size={size - 1.2} color="#fff" strokeWidth={2.6} />
    </g>
  );
}
