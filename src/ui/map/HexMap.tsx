import { useEffect, useRef, useState } from 'preact/hooks';
import { getData, type Stat } from '../../data/schema';
import { allHexes, fromPixel, parse, toPixel, type HexKey } from '../../core/hex';
import { legalDestinations, projectMove } from '../../core/orders';
import { objDef, spellCard, unitCard } from '../../core/stats';
import type { UnitSnap } from '../../core/types';
import { StatIconSvg } from '../components/Icons';
import { SpellIconSvg } from '../components/CardIcons';
import { discColor, SpriteG } from '../components/sprites';
import { ctl, type UI } from '../controller';
import { canOrder, clickHex, clickUnit, contestPreviews, dropUnit, needsOrder, targetHexes } from '../ordersUI';
import { PCOLOR, PLIGHT } from '../theme';

export { PCOLOR, PLIGHT };
export const SIZE = 30;

function hexPoints(cx: number, cy: number, r: number) {
  const pts: string[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 180) * (60 * i - 30);
    pts.push(`${(cx + r * Math.cos(a)).toFixed(1)},${(cy + r * Math.sin(a)).toFixed(1)}`);
  }
  return pts.join(' ');
}
export const center = (h: HexKey) => toPixel(parse(h), SIZE);

const CLUSTER: [number, number][][] = [
  [[0, 0]],
  [[-8, 0], [8, 0]],
  [[-8, 5], [8, 5], [0, -8]],
  [[-8, -7], [8, -7], [-8, 7], [8, 7]],
  [[0, 0], [-11, -7], [11, -7], [-11, 7], [11, 7]],
  [[-12, -6], [0, -6], [12, -6], [-12, 7], [0, 7], [12, 7]],
];

// The live <svg>, so popups can be placed next to a hex in screen space.
let svgEl: SVGSVGElement | null = null;
/** Hex centre (and hex radius) in client pixels. */
export function hexClient(h: HexKey) {
  if (!svgEl) return null;
  const m = svgEl.getScreenCTM();
  if (!m) return null;
  const { x, y } = center(h);
  return { x: m.a * x + m.e, y: m.d * y + m.f, r: SIZE * m.a };
}
function toSvg(cx: number, cy: number) {
  const m = svgEl?.getScreenCTM();
  if (!m) return { x: 0, y: 0 };
  return { x: (cx - m.e) / m.a, y: (cy - m.f) / m.d };
}

type TokUnit = UnitSnap & { owner: 0 | 1; cardId: string };

function Token({ u, x, y, r, selected, ghost, alert, onPointerDown, onClick, targetable, dragging }: {
  u: TokUnit; x: number; y: number; r: number; selected?: boolean; ghost?: boolean; alert?: boolean; targetable?: boolean; dragging?: boolean;
  onPointerDown?: (e: PointerEvent) => void; onClick?: (e: MouseEvent) => void;
}) {
  const c = unitCard(u.cardId);
  const frac = Math.min(1, u.xp / c.xpToAscend);
  const circ = 2 * Math.PI * (r + 2);
  const clickable = !!(onClick || onPointerDown);
  return (
    <g class={'token' + (ghost ? ' ghost' : '') + (clickable ? ' clickable' : '') + (dragging ? ' dragging' : '')} transform={`translate(${x},${y})`}
      onPointerDown={onPointerDown} onClick={onClick}>
      {!ghost && <title>{`${c.name} (${ctl.ui.names[u.owner]}) — XP ${u.xp}/${c.xpToAscend}${u.exhausted ? ' — EXHAUSTED' : ''}${onPointerDown ? ' · drag to move, click for details' : ''}`}</title>}
      {targetable && <circle r={r + 5} class="target-ring" />}
      {selected && <circle r={r + 4.5} class="sel-ring" />}
      {!ghost && <circle r={r + 2} fill="none" stroke="#0003" stroke-width="2" />}
      {!ghost && frac > 0 && (
        <circle r={r + 2} fill="none" stroke="#f5c518" stroke-width="2.2" stroke-dasharray={`${circ * frac} ${circ}`} transform="rotate(-90)" />
      )}
      <circle r={r} fill={discColor(u.owner, u.exhausted)} stroke={u.exhausted ? '#555' : '#fff'} stroke-width="1.2" stroke-dasharray={u.exhausted ? '2 1.5' : undefined} />
      <SpriteG cardId={u.cardId} r={r} />
      {!ghost && u.exhausted && <text class="zz" x={r - 1} y={-r + 2} font-size="6">zz</text>}
      {!ghost && !u.exhausted && c.abilities.some((a) => a.id === 'initiatePhysical') && <text class="ini-badge" x={-r - 1} y={-r + 3} font-size="6">⚔</text>}
      {!ghost && !u.exhausted && c.abilities.some((a) => a.id === 'initiateMental') && <text class="ini-badge" x={-r - 1} y={-r + 3} font-size="6">✦</text>}
      {alert && (
        <g class="alert" transform={`translate(${r * 0.8},${-r * 0.8})`}>
          <title>No Orders yet: drag it to a hex, or onto its own hex to Hold.</title>
          <circle r="4.2" />
          <text y="2.4" font-size="6.5">!</text>
        </g>
      )}
    </g>
  );
}

const CH = 4.7; // approx. glyph width at the 8px label font
/** Objective label: name above, "[icon]dN … ≥T" below, centred and scaled to stay inside the hex. */
function ObjLabel({ typeId, x, y }: { typeId: string; x: number; y: number }) {
  const def = objDef(typeId);
  const entries = Object.entries(def.stats) as [Stat, number][];
  const many = entries.length > 2;
  const sides = [...new Set(entries.map(([, v]) => v))];
  const thr = `≥${def.threshold}`;
  // Lay out items left→right with measured widths, then centre the row.
  const items: { w: number; el: (x0: number) => preact.JSX.Element }[] = [];
  if (many) {
    const t = `all d${sides.join('/')}`;
    items.push({ w: t.length * CH, el: (x0) => <text class="obj-glyph" x={x0} y={2.6}>{t}</text> });
  } else {
    for (const [st, v] of entries) {
      const t = `d${v}`;
      items.push({ w: 9 + t.length * CH, el: (x0) => (
        <g key={st}><StatIconSvg stat={st} x={x0 + 4.2} y={-0.2} size={8.5} /><text class="obj-glyph" x={x0 + 9} y={2.6}>{t}</text></g>
      ) });
    }
  }
  items.push({ w: thr.length * CH + 1, el: (x0) => <text class="obj-thr" x={x0} y={2.6}>{thr}</text> });
  const gap = 3;
  const total = items.reduce((a, it) => a + it.w, 0) + gap * (items.length - 1);
  const maxW = SIZE * 1.45; // usable width at this height inside a pointy-top hex
  const k = Math.min(1, maxW / total);
  let cx = -total / 2;
  const nodes = items.map((it) => { const n = it.el(cx); cx += it.w + gap; return n; });
  const name = def.name.split(' ')[0];
  const nk = Math.min(1, maxW / (name.length * 4.4));
  return (
    <g>
      <text class="obj-name" x={x} y={y - SIZE * 0.42} transform={nk < 1 ? `translate(${x * (1 - nk)},0) scale(${nk},1)` : undefined}>{name}</text>
      <g transform={`translate(${x},${y + SIZE * 0.5}) scale(${k})`}>{nodes}</g>
    </g>
  );
}

interface Drag { uid: string; sx: number; sy: number; x: number; y: number; moved: boolean }

export function HexMap({ ui }: { ui: UI }) {
  const s = ui.state!;
  const { map } = getData();
  const [, tick] = useState(0);
  const [drag, setDrag] = useState<Drag | null>(null);
  const dragRef = useRef<Drag | null>(null);
  const ref = useRef<SVGSVGElement>(null);
  useEffect(() => { svgEl = ref.current; return () => { svgEl = null; }; }, []);

  // Re-render every frame while a move animation is running.
  useEffect(() => {
    if (!ui.moveAnim) return;
    let raf = 0;
    const loop = () => { tick((x) => x + 1); if (performance.now() < ui.moveAnim!.start + ui.moveAnim!.dur) raf = requestAnimationFrame(loop); };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [ui.moveAnim]);

  // Drag-and-drop for Movement orders.
  useEffect(() => {
    if (!drag) return;
    const move = (e: PointerEvent) => {
      const d = dragRef.current!;
      const moved = d.moved || Math.hypot(e.clientX - d.sx, e.clientY - d.sy) > 5;
      const p = toSvg(e.clientX, e.clientY);
      dragRef.current = { ...d, x: p.x, y: p.y, moved };
      if (moved && !d.moved) ctl.set({ popup: null, error: null });
      setDrag(dragRef.current);
    };
    const up = (e: PointerEvent) => {
      const d = dragRef.current!;
      dragRef.current = null;
      setDrag(null);
      if (!d.moved) { clickUnit(d.uid); return; }
      const p = toSvg(e.clientX, e.clientY);
      dropUnit(d.uid, fromPixel(p.x, p.y, SIZE));
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up, { once: true });
    return () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
  }, [!!drag]);

  const startDrag = (uid: string) => (e: PointerEvent) => {
    e.stopPropagation();
    e.preventDefault();
    const p = toSvg(e.clientX, e.clientY);
    dragRef.current = { uid, sx: e.clientX, sy: e.clientY, x: p.x, y: p.y, moved: false };
    setDrag(dragRef.current);
  };

  const board = ui.display ?? { units: s.units, objectives: s.objectives, ongoing: s.ongoing };
  const info = new Map(s.units.map((u) => [u.uid, u]));
  const units: TokUnit[] = board.units
    .filter((u) => u.status === 'field' && u.pos)
    .map((u) => ({ ...u, owner: info.get(u.uid)!.owner, cardId: info.get(u.uid)!.cardId }));
  const moving = new Map((ui.moveAnim?.moves ?? []).map((m) => [m.uid, m]));
  const byHex = new Map<HexKey, TokUnit[]>();
  for (const u of units) {
    if (moving.has(u.uid)) continue;
    const arr = byHex.get(u.pos!) ?? [];
    arr.push(u);
    byHex.set(u.pos!, arr);
  }
  for (const arr of byHex.values()) arr.sort((a, b) => a.owner - b.owner || (a.uid < b.uid ? -1 : 1));

  const ordering = canOrder();
  const dragging = drag?.moved ? drag : null;
  const reach = dragging ? new Set(legalDestinations(s, 0, ui.orders.spells, dragging.uid)) : null;
  const dropHex = dragging ? fromPixel(dragging.x, dragging.y, SIZE) : null;
  const dragOrigin = dragging ? projectMove(s, 0, ui.orders.spells, dragging.uid)?.origin : null;
  const targets = targetHexes();
  const objByHex = new Map(board.objectives.map((o) => [o.pos, o]));
  const showGhosts = ordering;
  const previews = showGhosts ? contestPreviews() : [];
  const HW = (map.radius + 0.5) * SIZE * Math.sqrt(3) + 6;
  const HH = (map.radius * 1.5 + 1) * SIZE + 6;

  // Group queued moves by destination so stacked arrivals are all visible.
  const arrivals = new Map<HexKey, string[]>();
  if (showGhosts) for (const [uid, dest] of Object.entries(ui.orders.moves)) arrivals.set(dest, [...(arrivals.get(dest) ?? []), uid]);

  const animPos = (m: { from: HexKey; to: HexKey }) => {
    const a = center(m.from), b = center(m.to);
    const t = ui.moveAnim ? Math.min(1, (performance.now() - ui.moveAnim.start) / Math.max(1, ui.moveAnim.dur)) : 1;
    const e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
    return { x: a.x + (b.x - a.x) * e, y: a.y + (b.y - a.y) * e };
  };
  const n3 = (n: number) => (n > 3 ? 5 : 6.5);
  const ghostAt = (dest: HexKey, i: number, n: number) => {
    const b = center(dest);
    const gap = n > 3 ? 10 : 15;
    return { x: b.x + (i - (n - 1) / 2) * gap, y: b.y + 16 };
  };

  return (
    <svg ref={ref} class={'hexmap' + (dragging ? ' is-dragging' : '')} viewBox={`${-HW} ${-HH} ${2 * HW} ${2 * HH}`}>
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
          dragging && dropHex === h ? (reach?.has(h) ? 'drop' : 'nodrop') : '',
          dragging && dragOrigin === h ? 'origin' : '',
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
        return (
          <g key={o.oid} class="objective" pointer-events="none">
            <ObjLabel typeId={o.typeId} x={x} y={y} />
            {def.ongoing && <circle cx={x} cy={y - SIZE * 0.72} r="3.4" fill={holder === undefined ? '#fff' : PCOLOR[holder]} stroke="#333" stroke-width="0.7" />}
          </g>
        );
      })}
      {/* Ghost silhouettes for your queued Orders, one slot per arriving Unit */}
      {[...arrivals.entries()].map(([dest, uids]) =>
        uids.map((uid, i) => {
          const u = s.units.find((x) => x.uid === uid);
          const pm = projectMove(s, 0, ui.orders.spells, uid);
          if (!u || !pm) return null;
          const a = center(u.pos!), o = center(pm.origin);
          const g = ghostAt(dest, i, uids.length);
          return (
            <g key={'g' + uid} pointer-events="none">
              {pm.origin !== u.pos && <line class="ghost-line spell" x1={a.x} y1={a.y} x2={o.x} y2={o.y} />}
              <line class="ghost-line" x1={o.x} y1={o.y} x2={g.x} y2={g.y - n3(uids.length) + 1} marker-end="url(#arrow)" />
              <Token u={{ ...u, owner: 0 }} x={g.x} y={g.y} r={n3(uids.length)} ghost />
            </g>
          );
        }),
      )}
      {[...arrivals.entries()].filter(([, u]) => u.length > 1).map(([dest, uids]) => {
        const g = ghostAt(dest, uids.length - 1, uids.length);
        return <text key={'n' + dest} class="arrive-count" x={g.x + 9} y={g.y + 2.5} pointer-events="none">×{uids.length}</text>;
      })}
      {showGhosts &&
        ui.orders.spells.map((c, i) => {
          const h = c.hex ?? s.units.find((u) => u.uid === c.unit)?.pos;
          if (!h) return null;
          const { x, y } = center(h);
          const cardId = s.spells.find((x) => x.sid === c.sid)!.cardId;
          const n = ui.orders.spells.slice(0, i).filter((o) => (o.hex ?? s.units.find((u) => u.uid === o.unit)?.pos) === h).length;
          return <g key={'sp' + i}><title>{spellCard(cardId).name}</title><SpellIconSvg id={cardId} x={x + SIZE * 0.6} y={y - SIZE * 0.05 + n * 11} size={9} /></g>;
        })}
      {[...byHex.entries()].map(([h, arr]) => {
        const { x, y } = center(h);
        const shown = arr.slice(0, 6);
        const layout = CLUSTER[shown.length - 1];
        const r = shown.length === 1 ? 10 : 7;
        return (
          <g key={'u' + h}>
            {shown.map((u, i) => {
              const draggable = ordering && !ui.targeting && u.owner === 0;
              const isDragged = drag?.uid === u.uid && drag.moved;
              return (
                <Token key={u.uid} u={u} x={x + layout[i][0]} y={y + layout[i][1]} r={r}
                  selected={ui.popup?.kind === 'unit' && ui.popup.uid === u.uid}
                  alert={u.owner === 0 && needsOrder(u.uid)}
                  dragging={isDragged}
                  targetable={!!ui.targeting && targets?.has(h) && u.owner === 0}
                  onPointerDown={draggable ? startDrag(u.uid) : undefined}
                  onClick={draggable ? (e) => e.stopPropagation() : (e) => { e.stopPropagation(); clickUnit(u.uid); }} />
              );
            })}
            {arr.length > 6 && <text class="more" x={x + SIZE * 0.55} y={y + SIZE * 0.62}>+{arr.length - 6}</text>}
          </g>
        );
      })}
      {previews.map((pv) => {
        const { x, y } = center(pv.hex);
        const ok = pv.mean >= pv.threshold;
        return (
          <g key={'pv' + pv.oid} class={'preview ' + (ok ? 'ok' : 'low')} transform={`translate(${x - SIZE * 0.92},${y - SIZE * 0.2})`} pointer-events="none">
            <rect x="-1" y="-6" width="21" height="11" rx="3" />
            <text x="9.5" y="2">≈{pv.mean.toFixed(0)}</text>
          </g>
        );
      })}
      {[...moving.values()].map((m) => {
        const u = units.find((x) => x.uid === m.uid) ?? { ...s.units.find((x) => x.uid === m.uid)!, pos: m.to };
        const { x, y } = animPos(m);
        return <Token key={'m' + m.uid} u={u as TokUnit} x={x} y={y} r={8} />;
      })}
      {dragging && (() => {
        const u = units.find((x) => x.uid === dragging.uid);
        return u ? <g pointer-events="none" opacity="0.9"><Token u={u} x={dragging.x} y={dragging.y} r={10} /></g> : null;
      })()}
    </svg>
  );
}
