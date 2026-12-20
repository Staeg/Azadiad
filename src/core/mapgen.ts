import { getData, type ObjectiveDef } from '../data/schema';
import { allHexes, distK, key, mirrorK, type HexKey } from './hex';
import { int, pick, weighted, type RngHolder } from './rng';
import type { GameState, ObjectiveState } from './types';

export function hqs(radius: number): [HexKey, HexKey] {
  return [key({ q: -radius, r: 0 }), key({ q: radius, r: 0 })];
}

const spawnable = (): ObjectiveDef[] => Object.values(getData().objectives).filter((o) => !o.centralOnly && o.weight > 0);

/** Initial board: central objective + point-symmetric pairs (same type per pair). */
export function initialObjectives(rng: RngHolder, nextId: () => string): ObjectiveState[] {
  const { map } = getData();
  const [hq0, hq1] = hqs(map.radius);
  const out: ObjectiveState[] = [];
  const center = key({ q: 0, r: 0 });
  if (map.centralObjective) out.push({ oid: nextId(), typeId: map.centralObjective, pos: center });
  const ok = (h: HexKey) =>
    h !== center &&
    distK(h, hq0) >= map.minHqDistance && distK(h, hq1) >= map.minHqDistance &&
    distK(h, mirrorK(h)) >= map.minObjectiveSpacing &&
    out.every((o) => distK(o.pos, h) >= map.minObjectiveSpacing && distK(o.pos, mirrorK(h)) >= map.minObjectiveSpacing);
  // Prefer a varied set of types for the initial pairs.
  const types = spawnable();
  const used = new Set<string>();
  for (let i = 0; i < map.initialPairs; i++) {
    const cands = allHexes(map.radius).filter(ok);
    if (!cands.length) break;
    const h = pick(rng, cands);
    const fresh = types.filter((t) => !used.has(t.id));
    const t = weighted(rng, fresh.length ? fresh : types, (o) => o.weight);
    used.add(t.id);
    out.push({ oid: nextId(), typeId: t.id, pos: h });
    out.push({ oid: nextId(), typeId: t.id, pos: mirrorK(h) });
  }
  return out;
}

/** Hexes with no Units, no Objective and no HQ. */
export function unoccupied(s: GameState): HexKey[] {
  const taken = new Set<HexKey>([...s.hq, ...s.objectives.map((o) => o.pos)]);
  for (const u of s.units) if (u.status === 'field' && u.pos) taken.add(u.pos);
  return allHexes(getData().map.radius).filter((h) => !taken.has(h));
}

/**
 * Spawn a replacement objective (PLAN §1): odd spawns are random; even spawns go
 * to the unoccupied hex closest to the mirror of the previous spawn.
 */
export function spawnObjective(s: GameState, nextId: () => string): { obj: ObjectiveState; mirrored: boolean } | null {
  const free = unoccupied(s);
  if (!free.length) return null;
  s.spawnCount += 1;
  const even = s.spawnCount % 2 === 0 && s.lastSpawn;
  let pos: HexKey;
  let typeId: string;
  if (even && s.lastSpawn) {
    const target = mirrorK(s.lastSpawn.pos);
    const best = Math.min(...free.map((h) => distK(h, target)));
    const closest = free.filter((h) => distK(h, target) === best).sort();
    pos = closest[int(s.rng.map, closest.length)];
    typeId = getData().tuning.mirrorSpawnType ? s.lastSpawn.typeId : weighted(s.rng.map, spawnable(), (o) => o.weight).id;
  } else {
    pos = pick(s.rng.map, free);
    typeId = weighted(s.rng.map, spawnable(), (o) => o.weight).id;
  }
  const obj = { oid: nextId(), typeId, pos };
  s.objectives.push(obj);
  s.lastSpawn = { pos, typeId };
  return { obj, mirrored: !!even };
}
