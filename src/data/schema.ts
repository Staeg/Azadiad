import { z } from 'zod';
import unitsJson from '../../data/cards/units.json';
import spellsJson from '../../data/cards/spells.json';
import passivesJson from '../../data/cards/passives.json';
import objectivesJson from '../../data/objectives.json';
import mapJson from '../../data/map.json';
import tuningJson from '../../data/tuning.json';

export const PRIMARY = ['CON', 'STR', 'DEX', 'WP', 'INT', 'INI'] as const;
export const SECONDARY = ['RA', 'AR'] as const;
export const ALL_STATS = [...PRIMARY, ...SECONDARY] as const;
export type Stat = (typeof ALL_STATS)[number];
export type PrimaryStat = (typeof PRIMARY)[number];
export type Stats = Record<Stat, number>;

const statEnum = z.enum(ALL_STATS);
const primaryEnum = z.enum(PRIMARY);
const n = z.number().int().min(0);

export const ABILITY_IDS = [
  'initiatePhysical', 'initiateMental', 'barrage', 'shatter', 'intimidate', 'followup', 'bloodthirsty', 'mastermind',
] as const;
export type AbilityId = (typeof ABILITY_IDS)[number];

const abilityRef = z.union([
  z.enum(ABILITY_IDS),
  z.object({ id: z.enum(ABILITY_IDS), x: z.number().int().min(0).optional() }),
]);
export type AbilityRefRaw = z.infer<typeof abilityRef>;
export interface Ability { id: AbilityId; x: number }

const unitSchema = z.object({
  id: z.string(),
  name: z.string(),
  stats: z.object({
    CON: n, STR: n, DEX: n, WP: n, INT: n, INI: n, RA: n.optional(), AR: n.optional(),
  }),
  xpToAscend: z.number().int().min(1),
  abilities: z.array(abilityRef),
  aiValue: z.number().default(5),
  tags: z.array(z.string()).default([]),
  ascend: z
    .object({
      addAbilities: z.array(abilityRef).default([]),
      removeAbilities: z.array(z.enum(ABILITY_IDS)).default([]),
      statMods: z.partialRecord(statEnum, z.number()).default({}),
      scavenge: z.boolean().default(false),
    })
    .optional(),
});

export const SPELL_WINDOWS = ['preMovement', 'preBattle', 'preContest'] as const;
export type SpellWindow = (typeof SPELL_WINDOWS)[number];
export const SPELL_TARGETS = ['ownUnit', 'ownUnitThenHex', 'hex', 'objective', 'ownExhaustedUnit'] as const;
export type SpellTarget = (typeof SPELL_TARGETS)[number];
export const SPELL_EFFECTS = ['addStat', 'recall', 'blink', 'provoke', 'truce', 'hexOwnStat', 'purify', 'sabotage', 'blessing'] as const;

const spellSchema = z
  .object({
    id: z.string(),
    name: z.string(),
    window: z.enum(SPELL_WINDOWS),
    cooldown: z.number().int().min(0).optional(),
    uses: z.number().int().min(1).optional(),
    target: z.enum(SPELL_TARGETS),
    effect: z.enum(SPELL_EFFECTS),
    params: z.record(z.string(), z.any()).default({}),
    // Design principle (PLAN §3.1): effects in one window must commute.
    nature: z.enum(['additive', 'flag', 'ownUnitsOnly']),
    aiValue: z.number().default(5),
    text: z.string(),
  })
  .refine((s) => s.cooldown !== undefined || s.uses !== undefined, { message: 'needs a cooldown or a number of uses' });

const passiveSchema = z.object({
  id: z.string(),
  name: z.string(),
  effect: z.enum(['statAll', 'contestXp', 'vengeance', 'secondWind']),
  params: z.record(z.string(), z.any()).default({}),
  aiValue: z.number().default(5),
  unique: z.boolean().default(false),
  text: z.string(),
});

const objectiveSchema = z.object({
  id: z.string(),
  name: z.string(),
  stats: z.partialRecord(primaryEnum, z.number().int().min(2)),
  threshold: z.number().int().min(0),
  xp: z.number().int().min(0),
  weight: z.number().min(0).default(1),
  centralOnly: z.boolean().default(false),
  ongoing: z
    .object({
      effect: z.enum(['statAll', 'mentalWp', 'draftRetention']),
      params: z.record(z.string(), z.any()).default({}),
      text: z.string(),
    })
    .optional(),
});

const mapSchema = z.object({
  radius: z.number().int().min(3),
  initialPairs: z.number().int().min(0),
  centralObjective: z.string().optional(),
  minObjectiveSpacing: z.number().int().min(1),
  minHqDistance: z.number().int().min(1),
});

const tuningSchema = z.object({
  fieldPhases: z.number().int().min(1),
  copiesPerCard: z.number().int().min(1),
  bloodthirstyXp: z.number().int(),
  mastermindXp: z.number().int(),
  mirrorSpawnType: z.boolean(),
  arena: z.object({
    width: z.number(), height: z.number(), ticksPerSecond: z.number(), attackBase: z.number(),
    meleeReach: z.number(), reachPerRange: z.number(), moveSpeedBase: z.number(), moveSpeedPerDex: z.number(),
    maxTicks: z.number().int(), unitRadius: z.number(),
  }),
  culmination: z.object({ mentalEveryTicks: z.number().int().min(1), maxTicks: z.number().int() }),
  mentalMaxRounds: z.number().int(),
  ai: z.object({
    mentalSamples: z.number().int(), exhaustionCost: z.number(), banishCost: z.number(),
    denialWeight: z.number(), spellThreshold: z.number(),
  }),
});

export type UnitCardRaw = z.infer<typeof unitSchema>;
export interface UnitCard extends Omit<UnitCardRaw, 'stats' | 'abilities' | 'ascend'> {
  kind: 'unit';
  stats: Stats;
  abilities: Ability[];
  ascend?: { addAbilities: Ability[]; removeAbilities: AbilityId[]; statMods: Partial<Stats>; scavenge: boolean };
}
export type SpellCard = z.infer<typeof spellSchema> & { kind: 'spell' };
export type PassiveCard = z.infer<typeof passiveSchema> & { kind: 'passive' };
export type Card = UnitCard | SpellCard | PassiveCard;
export type ObjectiveDef = z.infer<typeof objectiveSchema>;
export type MapConfig = z.infer<typeof mapSchema>;
export type Tuning = z.infer<typeof tuningSchema>;

export function normAbility(a: AbilityRefRaw): Ability {
  return typeof a === 'string' ? { id: a, x: 1 } : { id: a.id, x: a.x ?? 1 };
}

export interface GameData {
  cards: Record<string, Card>;
  cardIds: string[];
  objectives: Record<string, ObjectiveDef>;
  map: MapConfig;
  tuning: Tuning;
}

export class DataError extends Error {}

function parse<T>(schema: z.ZodType<T>, value: unknown, file: string): T {
  const r = schema.safeParse(value);
  if (!r.success) {
    const msgs = r.error.issues.map((i) => {
      const path = i.path.map(String);
      // Name the card/objective id when an array entry fails.
      let where = path.join('.');
      if (Array.isArray(value) && typeof i.path[0] === 'number') {
        const item = (value as any[])[i.path[0] as number];
        where = `\`${item?.id ?? '#' + i.path[0]}\`` + (path.length > 1 ? ': ' + path.slice(1).join('.') : '');
      }
      return `${file} → ${where}: ${i.message}`;
    });
    throw new DataError(msgs.join('\n'));
  }
  return r.data;
}

export function loadData(raw = { unitsJson, spellsJson, passivesJson, objectivesJson, mapJson, tuningJson }): GameData {
  const units = parse(z.array(unitSchema), raw.unitsJson, 'data/cards/units.json');
  const spells = parse(z.array(spellSchema), raw.spellsJson, 'data/cards/spells.json');
  const passives = parse(z.array(passiveSchema), raw.passivesJson, 'data/cards/passives.json');
  const objectives = parse(z.array(objectiveSchema), raw.objectivesJson, 'data/objectives.json');
  const map = parse(mapSchema, raw.mapJson, 'data/map.json');
  const tuning = parse(tuningSchema, raw.tuningJson, 'data/tuning.json');

  const cards: Record<string, Card> = {};
  const add = (c: Card) => {
    if (cards[c.id]) throw new DataError(`Duplicate card id \`${c.id}\``);
    cards[c.id] = c;
  };
  for (const u of units) {
    add({
      ...u,
      kind: 'unit',
      stats: { RA: 0, AR: 0, ...u.stats } as Stats,
      abilities: u.abilities.map(normAbility),
      ascend: u.ascend
        ? { ...u.ascend, addAbilities: u.ascend.addAbilities.map(normAbility), statMods: u.ascend.statMods as Partial<Stats> }
        : undefined,
    });
  }
  for (const s of spells) add({ ...s, kind: 'spell' });
  for (const p of passives) add({ ...p, kind: 'passive' });

  const objMap: Record<string, ObjectiveDef> = {};
  for (const o of objectives) objMap[o.id] = o;
  if (map.centralObjective && !objMap[map.centralObjective])
    throw new DataError(`data/map.json → centralObjective \`${map.centralObjective}\` is not in objectives.json`);
  if (!objectives.some((o) => !o.centralOnly && o.weight > 0))
    throw new DataError('data/objectives.json needs at least one non-central objective with weight > 0');

  return { cards, cardIds: Object.keys(cards), objectives: objMap, map, tuning };
}

let cached: GameData | null = null;
export function getData(): GameData {
  if (!cached) cached = loadData();
  return cached;
}
