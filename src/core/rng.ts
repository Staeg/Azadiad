// Seeded, serializable RNG (mulberry32). Each stream's state is a plain number
// stored in GameState, so a match is fully reproducible from its seed.
export interface RngHolder { s: number }

export function next(h: RngHolder): number {
  h.s = (h.s + 0x6d2b79f5) | 0;
  let t = h.s;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
export const int = (h: RngHolder, maxExclusive: number) => Math.floor(next(h) * maxExclusive);
export const die = (h: RngHolder, sides: number) => 1 + int(h, sides);
export function pick<T>(h: RngHolder, arr: T[]): T { return arr[int(h, arr.length)]; }
export function shuffle<T>(h: RngHolder, arr: T[]): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = int(h, i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}
export function weighted<T>(h: RngHolder, items: T[], weight: (t: T) => number): T {
  const total = items.reduce((a, t) => a + weight(t), 0);
  let r = next(h) * total;
  for (const t of items) { r -= weight(t); if (r < 0) return t; }
  return items[items.length - 1];
}
/** Hash a string seed to a 32-bit int. */
export function hashSeed(seed: string): number {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) {
    h = Math.imul(h ^ seed.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  h = Math.imul(h ^ (h >>> 16), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return (h ^= h >>> 16) >>> 0;
}
export function makeStreams(seed: string) {
  const base = hashSeed(seed);
  const mk = (salt: number) => ({ s: (base ^ Math.imul(salt, 0x9e3779b1)) | 0 });
  return { map: mk(1), deck: mk(2), dice: mk(3), contest: mk(4), misc: mk(5) };
}
