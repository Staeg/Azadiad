import { PCOLOR } from '../theme';

/**
 * Placeholder unit sprites: one small silhouette per Unit card, drawn on a 32×32
 * grid in a light ink (L) with dark details (D). Tokens put them on a team disc.
 */
const L = '#fffdf6';
const D = '#2a2723';
const RAW: Record<string, string> = {
  militia: `
    <polygon points="10,6 11,2 12,6 12,11 10,11" fill="L"/><polygon points="15,6 16,2 17,6 17,11 15,11" fill="L"/>
    <polygon points="20,6 21,2 22,6 22,11 20,11" fill="L"/><rect x="10" y="9.5" width="12" height="2.6" rx="1" fill="L"/>
    <rect x="15" y="11" width="2.2" height="19" rx="1" fill="L"/><rect x="14" y="18" width="4" height="2" fill="D" opacity=".6"/>`,
  pikeguard: `
    <rect x="23" y="7" width="2" height="23" fill="L"/><polygon points="24,1 26.8,7.5 24,9.5 21.2,7.5" fill="L"/>
    <path d="M4 10h14v8c0 6-7 10-7 10s-7-4-7-10z" fill="L"/><path d="M11 11v15M5 16h12" stroke="D" stroke-width="2" opacity=".55"/>`,
  skirmisher: `
    <g transform="rotate(40 16 16)"><rect x="15" y="5" width="2" height="25" fill="L"/><polygon points="16,0 18.8,7 13.2,7" fill="L"/></g>
    <g transform="rotate(-40 16 16)"><rect x="15" y="5" width="2" height="25" fill="L"/><polygon points="16,0 18.8,7 13.2,7" fill="L"/></g>
    <circle cx="16" cy="16" r="2.2" fill="D" opacity=".6"/>`,
  archer: `
    <path d="M9 3Q27 16 9 29" stroke="L" stroke-width="3" fill="none" stroke-linecap="round"/>
    <line x1="9" y1="3" x2="9" y2="29" stroke="L" stroke-width="1"/>
    <line x1="5" y1="16" x2="25" y2="16" stroke="L" stroke-width="2"/><polygon points="29,16 23,12.5 23,19.5" fill="L"/>
    <polygon points="3,13 7,16 3,19 6,16" fill="D" opacity=".6"/>`,
  scout: `
    <path d="M8 5h7v12l9 4.5V27H8z" fill="L"/><rect x="8" y="24" width="16" height="3" fill="D" opacity=".5"/>
    <path d="M15 9c5-5 10-6 15-5-2 2-5 3-8 3 3 0 5 1 7 2-3 1.5-8 1.5-14 0z" fill="L"/>`,
  duelist: `
    <polygon points="15.2,21 16,1.5 16.8,21" fill="L"/><rect x="9.5" y="20.5" width="13" height="2.2" rx="1" fill="L"/>
    <path d="M10 22Q16 29 22 22" stroke="L" stroke-width="1.6" fill="none"/>
    <rect x="15" y="22.5" width="2" height="6" fill="D" opacity=".6"/><circle cx="16" cy="29.5" r="1.8" fill="L"/>`,
  brute: `
    <path d="M8 27.5l4.5 2.5L24 9c2-4-2-7.5-5.5-5.5C16 5 14.5 9 8 27.5z" fill="L"/>
    <circle cx="20" cy="7" r="1.2" fill="D" opacity=".6"/><circle cx="18" cy="11" r="1.2" fill="D" opacity=".6"/>
    <circle cx="22.5" cy="11" r="1.2" fill="D" opacity=".6"/><circle cx="16.5" cy="15" r="1.2" fill="D" opacity=".6"/>`,
  berserker: `
    <rect x="15" y="3" width="2.2" height="27" rx="1" fill="L"/>
    <path d="M17 5c8-2 12 4 10.5 11.5C24.5 13.5 21 13.5 17 14.5z" fill="L"/>
    <path d="M15 5c-8-2-12 4-10.5 11.5C7.5 13.5 11 13.5 15 14.5z" fill="L"/>
    <path d="M7 9.5h18" stroke="D" stroke-width="1.2" opacity=".5"/>`,
  siege: `
    <rect x="5" y="19" width="22" height="3" fill="L"/><polygon points="12.5,20 16,11 19.5,20" fill="L"/>
    <line x1="9" y1="21" x2="25" y2="5.5" stroke="L" stroke-width="2.6" stroke-linecap="round"/><circle cx="25.5" cy="5" r="3" fill="L"/>
    <circle cx="9" cy="25" r="4.2" fill="L"/><circle cx="23" cy="25" r="4.2" fill="L"/>
    <circle cx="9" cy="25" r="1.5" fill="D" opacity=".6"/><circle cx="23" cy="25" r="1.5" fill="D" opacity=".6"/>`,
  colossus: `
    <rect x="6" y="5" width="20" height="23" rx="3" fill="L"/><rect x="8" y="9" width="16" height="2" fill="D" opacity=".55"/>
    <rect x="10" y="13" width="4.2" height="3.5" fill="D" opacity=".75"/><rect x="17.8" y="13" width="4.2" height="3.5" fill="D" opacity=".75"/>
    <rect x="11" y="21" width="10" height="2.4" fill="D" opacity=".6"/><rect x="3" y="12" width="3" height="8" rx="1" fill="L"/><rect x="26" y="12" width="3" height="8" rx="1" fill="L"/>`,
  warden: `
    <path d="M7 3h18v14c0 8-9 12-9 12s-9-4-9-12z" fill="L"/>
    <rect x="15" y="6.5" width="2.2" height="18" fill="D" opacity=".55"/><rect x="10" y="11" width="12" height="2.2" fill="D" opacity=".55"/>`,
  sage: `
    <path d="M2.5 8C8 6 13 7 16 10v17c-3-3-8-4-13.5-2z" fill="L"/><path d="M29.5 8C24 6 19 7 16 10v17c3-3 8-4 13.5-2z" fill="L"/>
    <path d="M5.5 12.5c3-.8 5.5-.3 8 1M5.5 16.5c3-.8 5.5-.3 8 1M18.5 13.5c2.5-1.3 5-1.8 8-1M18.5 17.5c2.5-1.3 5-1.8 8-1" stroke="D" stroke-width="1" fill="none" opacity=".55"/>`,
  mystic: `
    <circle cx="16" cy="13" r="9.5" fill="L"/><path d="M16 7.5l1.4 4.1 4.1 1.4-4.1 1.4L16 18.5l-1.4-4.1-4.1-1.4 4.1-1.4z" fill="D" opacity=".55"/>
    <path d="M8.5 24h15l-2.5 5.5h-10z" fill="L"/><rect x="8.5" y="23" width="15" height="1.6" fill="D" opacity=".45"/>`,
  oracle: `
    <path d="M2.5 17Q16 5 29.5 17Q16 29 2.5 17z" fill="L"/><circle cx="16" cy="17" r="5" fill="D" opacity=".75"/><circle cx="16" cy="17" r="1.9" fill="L"/>
    <path d="M16 2v4M8 4.5l2 3.2M24 4.5l-2 3.2" stroke="L" stroke-width="2" stroke-linecap="round"/>`,
  inquisitor: `
    <polygon points="13.5,30 18.5,30 17.6,17 14.4,17" fill="L"/><rect x="11.5" y="14.5" width="9" height="3" rx="1" fill="L"/>
    <path d="M16 1.5c6.5 5 6.5 10.5 0 12.5-6.5-2-6.5-7.5 0-12.5z" fill="L"/><path d="M16 6.5c3 2.5 3 5 0 6-3-1-3-3.5 0-6z" fill="D" opacity=".55"/>`,
  tactician: `
    <rect x="6.5" y="2.5" width="2.4" height="27.5" rx="1" fill="L"/><path d="M9 4h18l-4.5 6 4.5 6H9z" fill="L"/>
    <path d="M13 13l3-6 3 6" stroke="D" stroke-width="1.8" fill="none" opacity=".6"/><circle cx="7.7" cy="2.5" r="1.8" fill="L"/>`,
  acolyte: `
    <rect x="12" y="12" width="8" height="16" rx="1" fill="L"/><rect x="8.5" y="27" width="15" height="3" rx="1" fill="L"/>
    <path d="M16 2.5c3.3 3.2 3.3 6.5 0 8.2-3.3-1.7-3.3-5 0-8.2z" fill="L"/><line x1="16" y1="10.5" x2="16" y2="12.5" stroke="D" stroke-width="1"/>
    <path d="M14 12v4.5a1 1 0 0 0 2 0V12" fill="D" opacity=".35"/>`,
  scavenger: `
    <path d="M10.5 12.5C4 18.5 5 29.5 16 29.5S28 18.5 21.5 12.5z" fill="L"/><polygon points="12,10 9.5,4 16,7.2 22.5,4 20,10" fill="L"/>
    <rect x="11.5" y="9.6" width="9" height="2.8" rx="1" fill="D" opacity=".55"/><circle cx="16" cy="21" r="3.4" fill="D" opacity=".45"/>`,
};

const FALLBACK = `<circle cx="16" cy="16" r="9" fill="L"/>`;
const ink = (s: string) => s.replace(/"L"/g, `"${L}"`).replace(/"D"/g, `"${D}"`);
const MARKUP: Record<string, string> = Object.fromEntries(Object.entries(RAW).map(([k, v]) => [k, ink(v)]));
export const spriteMarkup = (cardId: string) => MARKUP[cardId] ?? ink(FALLBACK);

/** A sprite placed inside an existing <svg>, centred at 0,0 with radius r. */
export function SpriteG({ cardId, r }: { cardId: string; r: number }) {
  const k = (2 * r * 0.78) / 32;
  return <g transform={`scale(${k.toFixed(3)}) translate(-16,-16)`} pointer-events="none" dangerouslySetInnerHTML={{ __html: spriteMarkup(cardId) }} />;
}

export function discColor(owner: number, exhausted?: boolean) { return exhausted ? '#9a9a9a' : PCOLOR[owner]; }

/** Stand-alone HTML icon of a Unit (team disc + sprite). */
export function UnitIcon({ cardId, owner, size = 22, exhausted, title }: { cardId: string; owner: number; size?: number; exhausted?: boolean; title?: string }) {
  return (
    <svg class="unit-icon" width={size} height={size} viewBox="-17 -17 34 34">
      {title && <title>{title}</title>}
      <circle r="16" fill={discColor(owner, exhausted)} stroke="#fff" stroke-width="1.5" />
      <SpriteG cardId={cardId} r={16} />
    </svg>
  );
}

// --- Canvas images (Arena) -----------------------------------------------------
const imgCache = new Map<string, HTMLImageElement>();
export function spriteImage(cardId: string, color: string): HTMLImageElement {
  const key = cardId + color;
  let img = imgCache.get(key);
  if (!img) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="-17 -17 34 34"><circle r="16" fill="${color}" stroke="#fff" stroke-width="1.5"/><g transform="scale(0.78) translate(-16,-16)">${spriteMarkup(cardId)}</g></svg>`;
    img = new Image();
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    imgCache.set(key, img);
  }
  return img;
}
