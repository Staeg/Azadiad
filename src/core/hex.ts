// Axial hex coordinates, pointy-top. Keys are "q,r" strings so they serialize cleanly.
export type HexKey = string;
export interface Hex { q: number; r: number }

export const key = (h: Hex): HexKey => `${h.q},${h.r}`;
export function parse(k: HexKey): Hex { const [q, r] = k.split(',').map(Number); return { q, r }; }
export function dist(a: Hex, b: Hex): number {
  return (Math.abs(a.q - b.q) + Math.abs(a.r - b.r) + Math.abs(a.q + a.r - b.q - b.r)) / 2;
}
export const distK = (a: HexKey, b: HexKey) => dist(parse(a), parse(b));
export const mirror = (h: Hex): Hex => ({ q: -h.q || 0, r: -h.r || 0 });
export const mirrorK = (k: HexKey) => key(mirror(parse(k)));
export function allHexes(radius: number): HexKey[] {
  const out: HexKey[] = [];
  for (let q = -radius; q <= radius; q++)
    for (let r = Math.max(-radius, -q - radius); r <= Math.min(radius, -q + radius); r++) out.push(key({ q, r }));
  return out;
}
export function inRange(center: HexKey, range: number, radius: number): HexKey[] {
  const c = parse(center);
  return allHexes(radius).filter((k) => dist(parse(k), c) <= range);
}
export function toPixel(h: Hex, size: number) {
  return { x: size * Math.sqrt(3) * (h.q + h.r / 2), y: size * 1.5 * h.r };
}
/** Human-friendly label, e.g. for logs. */
export function label(k: HexKey): string { const h = parse(k); return `(${h.q},${h.r})`; }
/** Inverse of toPixel, rounded to the nearest hex. */
export function fromPixel(x: number, y: number, size: number): HexKey {
  const q = ((Math.sqrt(3) / 3) * x - y / 3) / size;
  const r = ((2 / 3) * y) / size;
  let rx = Math.round(q), rz = Math.round(r), ry = Math.round(-q - r);
  const dx = Math.abs(rx - q), dz = Math.abs(rz - r), dy = Math.abs(ry + q + r);
  if (dx > dy && dx > dz) rx = -ry - rz;
  else if (dy <= dz) rz = -rx - ry;
  return key({ q: rx || 0, r: rz || 0 });
}
