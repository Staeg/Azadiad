import { Brain, Crosshair, Dices, Footprints, Heart, Shield, Sword, Zap } from 'lucide-preact';
import type { Stat, Stats } from '../../data/schema';

export const STAT_INFO: Record<Stat, { name: string; rule: string; Icon: any }> = {
  CON: { name: 'Constitution', rule: 'Starting HP in Physical Battles.', Icon: Heart },
  STR: { name: 'Strength', rule: 'Damage per attack (minus target AR). Checked by Intimidate and Contests.', Icon: Sword },
  DEX: { name: 'Dexterity', rule: 'Hexes moved per Field phase, and attack speed in Physical Battles.', Icon: Footprints },
  WP: { name: 'Willpower', rule: 'Pooled hit buffer in Mental Battles before dice are lost.', Icon: Brain },
  INT: { name: 'Intelligence', rule: 'Number of d6 this Unit adds to its side’s Mental pool.', Icon: Dices },
  INI: { name: 'Initiative', rule: 'Highest-INI Initiator decides the Battle type (Mental wins ties).', Icon: Zap },
  RA: { name: 'Range', rule: 'Attack reach in Physical Battles.', Icon: Crosshair },
  AR: { name: 'Armor', rule: 'Reduces each hit taken (minimum 1 damage).', Icon: Shield },
};

export function StatIcon({ stat, size = 13 }: { stat: Stat; size?: number }) {
  const { Icon, name, rule } = STAT_INFO[stat];
  return (
    <span class="stat-icon" title={`${name} (${stat}): ${rule}`}>
      <Icon size={size} strokeWidth={2.2} />
    </span>
  );
}

export function StatRow({ stats, base, compact, only }: { stats: Stats; base?: Stats; compact?: boolean; only?: Stat[] }) {
  const list = (only ?? (['CON', 'STR', 'DEX', 'WP', 'INT', 'INI', 'RA', 'AR'] as Stat[])).filter(
    (s) => !compact || !(s === 'RA' || s === 'AR') || stats[s] > 0,
  );
  return (
    <span class="stat-row">
      {list.map((s) => {
        const d = base ? stats[s] - base[s] : 0;
        return (
          <span class={'stat ' + (d > 0 ? 'up' : d < 0 ? 'down' : '')} key={s} title={`${STAT_INFO[s].name} (${s}): ${STAT_INFO[s].rule}${d ? ` (base ${base![s]})` : ''}`}>
            <StatIcon stat={s} />
            {stats[s]}
          </span>
        );
      })}
    </span>
  );
}

/** A stat icon drawn inside an <svg> (map labels). */
export function StatIconSvg({ stat, x, y, size = 9, color = '#6b5a2e' }: { stat: Stat; x: number; y: number; size?: number; color?: string }) {
  const { Icon } = STAT_INFO[stat];
  return <Icon x={x - size / 2} y={y - size / 2} width={size} height={size} size={size} color={color} strokeWidth={2.6} />;
}

/** Inline "icon + amount" for modifier text, e.g. +1 [shield]. */
export function StatAmt({ stat, amount, signed }: { stat: Stat; amount: number; signed?: boolean }) {
  return (
    <span class="stat-amt" title={STAT_INFO[stat].name}>
      {signed && amount > 0 ? '+' : ''}{amount}<StatIcon stat={stat} size={12} />
    </span>
  );
}
