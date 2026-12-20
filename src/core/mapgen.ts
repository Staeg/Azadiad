import { getData, type ObjectiveDef } from '../data/schema';
import { allHexes, distK, key, mirrorK, type HexKey } from './hex';
import { int, pick, weighted, type RngHolder } from './rng';
import type { GameState, ObjectiveState } from './types';

export function hqs(radius: number): [HexKey, HexKey] {
  return [key({ q: -radius, r: 0 }), key({ q: radius, r: 0 })];
}

const spawnable = (): ObjectiveDef[] => Object.values(getData().objectives).filter((o) => !o.centralOnly && o.weight > 0);

/**
 * Objective types are unique on the board: a type's Contest (and its ongoing
 * benefit) must never be decided twice in one phase. Picks a weighted type
 * that isn't already present, or null if every type is in use.
 */
function freeType(rng: RngHolder, onBoard: ObjectiveState[]): ObjectiveDef | null {
  const used = new Set(onBoard.map((o) => o.typeId));
  const free = spawnable().filter((t) => !used.has(t.id));
  return free.length ? weighted(rng, free, (o) => o.weight) : null;
}

/** Initial board: central objective + point-symmetric pairs of positions, every Objective a different type. */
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
  for (let i = 0; i < map.initialPairs; i++) {
    const cands = allHexes(map.radius).filter(ok);
    if (!cands.length) break;
    const h = pick(rng, cands);
    for (const pos of [h, mirrorK(h)]) {
      const t = freeType(rng, out);
      if (t) out.push({ oid: nextId(), typeId: t.id, pos });
    }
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
 * to the unoccupied hex closest to the mirror of the previous spawn. The type is
 * always one not already on the board.
 */
export function spawnObjective(s: GameState, nextId: () => string): { obj: ObjectiveState; mirrored: boolean } | null {
  const free = unoccupied(s);
  const type = freeType(s.rng.map, s.objectives);
  if (!free.length || !type) return null;
  s.spawnCount += 1;
  const even = s.spawnCount % 2 === 0 && s.lastSpawn;
  let pos: HexKey;
  const typeId = type.id;
  if (even && s.lastSpawn) {
    const target = mirrorK(s.lastSpawn.pos);
    const best = Math.min(...free.map((h) => distK(h, target)));
    const closest = free.filter((h) => distK(h, target) === best).sort();
    pos = closest[int(s.rng.map, closest.length)];
  } else {
    pos = pick(s.rng.map, free);
  }
  const obj = { oid: nextId(), typeId, pos };
  s.objectives.push(obj);
  s.lastSpawn = { pos, typeId };
  return { obj, mirrored: !!even };
}
