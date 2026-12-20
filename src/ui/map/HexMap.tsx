import { useEffect, useState } from 'preact/hooks';
import { getData, type PrimaryStat } from '../../data/schema';
import { allHexes, parse, toPixel, type HexKey } from '../../core/hex';
import { projectMove } from '../../core/orders';
import { objDef, spellCard, unitCard } from '../../core/stats';
import type { UnitSnap } from '../../core/types';
import { ctl, type UI } from '../controller';
import { clickHex, clickUnit, reachable, targetHexes } from '../ordersUI';

const SIZE = 30;
export const PCOLOR = ['#14918f', '#e0701f'];
export const PLIGHT = ['#cfeeed', '#fbe1cc'];
const STAT_GLYPH: Record<PrimaryStat, string> = { CON: '♥', STR: '⚔', DEX: '»', WP: '◈', INT: '⚄', INI: 'ϟ' };

function hexPoints(cx: number, cy: number, r: number) {
  const pts: string[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 180) * (60 * i - 30);
    pts.push(`${(cx + r * Math.cos(a)).toFixed(1)},${(cy + r * Math.sin(a)).toFixed(1)}`);
  }
  return pts.join(' ');
}
const center = (h: HexKey) => toPixel(parse(h), SIZE);

const CLUSTER: [number, number][][] = [
  [[0, 0]],
  [[-8, 0], [8, 0]],
  [[-8, 5], [8, 5], [0, -8]],
  [[-8, -7], [8, -7], [-8, 7], [8, 7]],
  [[0, 0], [-11, -7], [11, -7], [-11, 7], [11, 7]],
  [[-12, -6], [0, -6], [12, -6], [-12, 7], [0, 7], [12, 7]],
];

export const monogram = (cardId: string) => unitCard(cardId).name.replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase();

function Token({ u, x, y, r, selected, ghost, onClick, targetable }: { u: UnitSnap & { owner: 0 | 1; cardId: string }; x: number; y: number; r: number; selected?: boolean; ghost?: boolean; onClick?: (e: MouseEvent) => void; targetable?: boolean }) {
  const c = unitCard(u.cardId);
  const frac = Math.min(1, u.xp / c.xpToAscend);
  const circ = 2 * Math.PI * (r + 2);
  const fill = u.exhausted ? '#9a9a9a' : PCOLOR[u.owner];
  return (
    <g class={'token' + (ghost ? ' ghost' : '') + (onClick ? ' clickable' : '')} transform={`translate(${x},${y})`} onClick={onClick}>
      <title>{`${c.name} (${u.owner === 0 ? ctl.ui.names[0] : ctl.ui.names[1]}) — XP ${u.xp}/${c.xpToAscend}${u.exhausted ? ' — EXHAUSTED' : ''}`}</title>
      {targetable && <circle r={r + 5} class="target-ring" />}
      {selected && <circle r={r + 4.5} class="sel-ring" />}
      {!ghost && <circle r={r + 2} fill="none" stroke="#0003" stroke-width="2" />}
      {!ghost && frac > 0 && (
        <circle r={r + 2} fill="none" stroke="#f5c518" stroke-width="2.2" stroke-dasharray={`${circ * frac} ${circ}`} transform="rotate(-90)" />
      )}
      <circle r={r} fill={fill} stroke={u.exhausted ? '#555' : '#fff'} stroke-width="1.2" stroke-dasharray={u.exhausted ? '2 1.5' : undefined} />
      <text class="mono" y={r > 9 ? 3 : 2.4} font-size={r > 9 ? 7.5 : 5.6}>{monogram(u.cardId)}</text>
      {u.exhausted && <text class="zz" x={r - 1} y={-r + 2} font-size="6">zz</text>}
      {!u.exhausted && c.abilities.some((a) => a.id === 'initiatePhysical') && <text class="ini-badge" x={-r - 1} y={-r + 3} font-size="6">⚔</text>}
      {!u.exhausted && c.abilities.some((a) => a.id === 'initiateMental') && <text class="ini-badge" x={-r - 1} y={-r + 3} font-size="6">✦</text>}
    </g>
  );
}

export function HexMap({ ui }: { ui: UI }) {
  const s = ui.state!;
  const { map } = getData();
  const [, tick] = useState(0);
  // Re-render every frame while a move animation is running.
  useEffect(() => {
    if (!ui.moveAnim) return;
    let raf = 0;
    const loop = () => { tick((x) => x + 1); if (performance.now() < ui.moveAnim!.start + ui.moveAnim!.dur) raf = requestAnimationFrame(loop); };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [ui.moveAnim]);

  const board = ui.display ?? { units: s.units, objectives: s.objectives, ongoing: s.ongoing };
  const info = new Map(s.units.map((u) => [u.uid, u]));
  const units = board.units
    .filter((u) => u.status === 'field' && u.pos)
    .map((u) => ({ ...u, owner: info.get(u.uid)!.owner, cardId: info.get(u.uid)!.cardId }));
  const moving = new Map((ui.moveAnim?.moves ?? []).map((m) => [m.uid, m]));
  const byHex = new Map<HexKey, typeof units>();
  for (const u of units) {
    if (moving.has(u.uid)) continue;
    const arr = byHex.get(u.pos!) ?? [];
    arr.push(u);
    byHex.set(u.pos!, arr);
  }
  for (const arr of byHex.values()) arr.sort((a, b) => a.owner - b.owner || (a.uid < b.uid ? -1 : 1));

  const reach = reachable();
  const targets = targetHexes();
  const objByHex = new Map(board.objectives.map((o) => [o.pos, o]));
  const showGhosts = ui.mode === 'human' && s.phase === 'orders' && !ui.playing;
  const R = (map.radius + 1) * SIZE * Math.sqrt(3);

  const animPos = (m: { from: HexKey; to: HexKey }) => {
    const a = center(m.from), b = center(m.to);
    const t = ui.moveAnim ? Math.min(1, (performance.now() - ui.moveAnim.start) / Math.max(1, ui.moveAnim.dur)) : 1;
    const e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
    return { x: a.x + (b.x - a.x) * e, y: a.y + (b.y - a.y) * e };
  };

  return (
    <svg class="hexmap" viewBox={`${-R / 2 - 20} ${-(map.radius + 1) * SIZE * 1.5 + 8} ${R + 40} ${(map.radius + 1) * SIZE * 3 - 16}`}>
      <defs>
        <marker id="arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
          <path d="M 0 0 L 10 5 L 0 10 z" fill="#14918f" />
        </marker>
      </defs>
      {allHexes(map.radius).map((h) => {
        const { x, y } = center(h);
        const hq = s.hq.indexOf(h);
        const obj = objByHex.get(h);
        const cls = ['hex',
          hq >= 0 ? `hq hq${hq}` : '',
          obj ? 'obj' : '',
          reach?.has(h) ? 'reach' : '',
          targets?.has(h) ? 'targetable' : '',
          ui.selectedHex === h ? 'selected' : '',
          ui.flashHex === h ? 'flash' : ''].join(' ');
        return (
          <g key={h} onClick={() => clickHex(h)}>
            <polygon class={cls} points={hexPoints(x, y, SIZE - 1)} />
          </g>
        );
      })}
      {s.hq.map((h, p) => {
        const { x, y } = center(h);
        return <text key={'hq' + p} class="hq-label" x={x} y={y - SIZE * 0.55} fill={PCOLOR[p]}>⚑ HQ</text>;
      })}
      {board.objectives.map((o) => {
        const def = objDef(o.typeId);
        const { x, y } = center(o.pos);
        const holder = board.ongoing[o.typeId];
        const glyphs = Object.keys(def.stats).map((k) => STAT_GLYPH[k as PrimaryStat]).join('');
        return (
          <g key={o.oid} class="objective" pointer-events="none">
            <title>{`${def.name}: roll ${Object.entries(def.stats).map(([k, v]) => `${k}→d${v}`).join(' + ')}, need ${def.threshold}. Reward ${def.xp} XP${def.ongoing ? '; ongoing: ' + def.ongoing.text : ''}`}</title>
            <text class="obj-name" x={x} y={y - SIZE * 0.5}>{def.name.split(' ')[0]}</text>
            <text class="obj-glyph" x={x} y={y + SIZE * 0.62}>{glyphs.length > 3 ? '★' : glyphs} {def.threshold}</text>
            {def.ongoing && <circle cx={x + SIZE * 0.62} cy={y - SIZE * 0.36} r="3.6" fill={holder === undefined ? '#fff' : PCOLOR[holder]} stroke="#333" stroke-width="0.7" />}
          </g>
        );
      })}
      {/* Ghost silhouettes for your queued Orders */}
      {showGhosts &&
        Object.entries(ui.orders.moves).map(([uid, dest]) => {
          const u = s.units.find((x) => x.uid === uid);
          const pm = projectMove(s, 0, ui.orders.spells, uid);
          if (!u || !pm) return null;
          const a = center(u.pos!), o = center(pm.origin), b = center(dest);
          return (
            <g key={'g' + uid} pointer-events="none">
              {pm.origin !== u.pos && <line class="ghost-line spell" x1={a.x} y1={a.y} x2={o.x} y2={o.y} />}
              <line class="ghost-line" x1={o.x} y1={o.y} x2={b.x} y2={b.y} marker-end="url(#arrow)" />
              <Token u={{ ...u, owner: 0 }} x={b.x} y={b.y + 13} r={7} ghost />
            </g>
          );
        })}
      {showGhosts &&
        ui.orders.spells.map((c, i) => {
          const h = c.hex ?? s.units.find((u) => u.uid === c.unit)?.pos;
          if (!h) return null;
          const { x, y } = center(h);
          const def = spellCard(s.spells.find((x) => x.sid === c.sid)!.cardId);
          return <text key={'sp' + i} class="spell-mark" x={x + SIZE * 0.45} y={y + SIZE * 0.1} pointer-events="none"><title>{def.name}</title>✧</text>;
        })}
      {[...byHex.entries()].map(([h, arr]) => {
        const { x, y } = center(h);
        const shown = arr.slice(0, 6);
        const layout = CLUSTER[shown.length - 1];
        const r = shown.length === 1 ? 10 : 7;
        return (
          <g key={'u' + h}>
            {shown.map((u, i) => (
              <Token key={u.uid} u={u} x={x + layout[i][0]} y={y + layout[i][1]} r={r}
                selected={ui.selectedUnit === u.uid}
                targetable={!!ui.targeting && targets?.has(h) && u.owner === 0}
                onClick={(e) => { e.stopPropagation(); clickUnit(u.uid); }} />
            ))}
            {arr.length > 6 && <text class="more" x={x + SIZE * 0.55} y={y + SIZE * 0.62}>+{arr.length - 6}</text>}
          </g>
        );
      })}
      {[...moving.values()].map((m) => {
        const u = units.find((x) => x.uid === m.uid) ?? { ...s.units.find((x) => x.uid === m.uid)!, pos: m.to };
        const { x, y } = animPos(m);
        return <Token key={'m' + m.uid} u={u as any} x={x} y={y} r={8} />;
      })}
    </svg>
  );
}
