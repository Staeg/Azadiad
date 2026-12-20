import type { Ability } from '../data/schema';
import { tuning } from './stats';
import type { Combatant, PhysFrame, PhysicalReplay, PlayerId } from './types';

interface SimUnit {
  c: Combatant;
  side: PlayerId;
  x: number;
  y: number;
  hp: number;
  ar: number;
  abilities: Ability[];
  lock: number; // locked target index, -1 if none
  cd: number;
  interval: number;
  speed: number;
  reach: number;
  alive: boolean;
}

/**
 * Deterministic tick-based autobattler (PLAN §3 Battles). Damage within a tick is
 * applied simultaneously, so iteration order never decides who lands a blow.
 */
export class PhysicalSim {
  units: SimUnit[];
  t = 0;
  frames: PhysFrame[] = [];
  exhaustAt: { t: number; uid: string }[] = [];
  readonly cfg = tuning().arena;

  constructor(public combatants: Combatant[], public record = false, public frameEvery = 2) {
    const a = this.cfg;
    this.units = combatants.map((c) => {
      const dex = Math.max(c.stats.DEX, 0.5);
      const interval = Math.ceil(a.attackBase / dex);
      return {
        c, side: c.side, x: 0, y: 0, hp: c.stats.CON, ar: c.stats.AR, abilities: c.abilities,
        lock: -1, cd: Math.ceil(interval / 2), interval,
        speed: a.moveSpeedBase * (1 + a.moveSpeedPerDex * (c.stats.DEX - 1)),
        reach: a.meleeReach + c.stats.RA * a.reachPerRange + 2 * a.unitRadius,
        alive: c.stats.CON > 0,
      };
    });
    // Formation: each side near its own edge, low-RA Units in front, columns of 5.
    for (const side of [0, 1] as PlayerId[]) {
      const mine = this.units.filter((u) => u.side === side).sort((p, q) => p.c.stats.RA - q.c.stats.RA || (p.c.uid < q.c.uid ? -1 : 1));
      const perCol = 5;
      mine.forEach((u, i) => {
        const col = Math.floor(i / perCol);
        const inCol = Math.min(perCol, mine.length - col * perCol);
        const row = i % perCol;
        const x = Math.max(0.4, 2.6 - col * 0.9);
        u.x = side === 0 ? x : a.width - x;
        u.y = (a.height * (row + 1)) / (inCol + 1);
      });
    }
    if (record) this.snap([]);
  }

  private snap(hits: [number, number, number][]) {
    this.frames.push({ t: this.t, u: this.units.map((u) => [round2(u.x), round2(u.y), u.hp]), hits });
  }

  alive(side: PlayerId) { return this.units.some((u) => u.side === side && u.alive); }
  done() { return !this.alive(0) || !this.alive(1); }

  exhaust(uid: string) {
    for (const u of this.units) if (u.c.uid === uid && u.abilities.length) { u.abilities = []; this.exhaustAt.push({ t: this.t, uid }); }
  }

  private has(u: SimUnit, id: string) { return u.abilities.find((a) => a.id === id); }

  step() {
    this.t++;
    const r = this.cfg.unitRadius;
    const attacks: [number, number[]][] = [];
    this.units.forEach((u, i) => {
      if (!u.alive) return;
      if (u.cd > 0) u.cd--;
      if (u.lock >= 0 && !this.units[u.lock].alive) u.lock = -1;
      let target = u.lock;
      if (target < 0) {
        let best = Infinity;
        this.units.forEach((e, j) => {
          if (!e.alive || e.side === u.side) return;
          const d = dist(u, e);
          if (d < best - 1e-9) { best = d; target = j; }
        });
        if (target < 0) return;
        if (best <= u.reach) u.lock = target; // first enemy to enter range: lock on
      }
      const tgt = this.units[target];
      const d = dist(u, tgt);
      if (d > u.reach) {
        const stepLen = Math.min(u.speed, d - u.reach + 0.01);
        u.x += ((tgt.x - u.x) / d) * stepLen;
        u.y += ((tgt.y - u.y) / d) * stepLen;
        return;
      }
      if (u.cd <= 0) {
        u.cd = u.interval;
        const victims = this.has(u, 'barrage')
          ? this.units.map((e, j) => (e.alive && e.side !== u.side && dist(u, e) <= u.reach ? j : -1)).filter((j) => j >= 0)
          : [target];
        attacks.push([i, victims]);
      }
    });
    // Apply all damage simultaneously, then Shatter.
    const hits: [number, number, number][] = [];
    const shatter: [number, number][] = [];
    for (const [i, victims] of attacks) {
      const u = this.units[i];
      const sh = this.has(u, 'shatter');
      for (const j of victims) {
        const e = this.units[j];
        const dmg = Math.max(1, u.c.stats.STR - e.ar);
        e.hp = Math.max(0, e.hp - dmg);
        hits.push([i, j, dmg]);
        if (sh) shatter.push([j, sh.x]);
      }
    }
    for (const [j, x] of shatter) this.units[j].ar = Math.max(0, this.units[j].ar - x);
    for (const u of this.units) if (u.alive && u.hp <= 0) u.alive = false;
    // Light separation so allies don't stack on one spot.
    const W = this.cfg.width, H = this.cfg.height;
    for (let i = 0; i < this.units.length; i++) {
      const a = this.units[i];
      if (!a.alive) continue;
      for (let j = i + 1; j < this.units.length; j++) {
        const b = this.units[j];
        if (!b.alive) continue;
        const d = dist(a, b);
        if (d < 2 * r && d > 1e-6) {
          const push = (2 * r - d) / 2;
          const nx = (b.x - a.x) / d, ny = (b.y - a.y) / d;
          a.x -= nx * push; a.y -= ny * push; b.x += nx * push; b.y += ny * push;
        } else if (d <= 1e-6) { b.y += 0.05; }
      }
    }
    for (const u of this.units) { u.x = clamp(u.x, r, W - r); u.y = clamp(u.y, r, H - r); }
    if (this.record && (hits.length || this.t % this.frameEvery === 0)) this.snap(hits);
  }

  winner(): PlayerId | null {
    const a = this.alive(0), b = this.alive(1);
    return a && !b ? 0 : b && !a ? 1 : null;
  }
  hpFraction(side: PlayerId) {
    const mine = this.units.filter((u) => u.side === side);
    const max = mine.reduce((s, u) => s + u.c.stats.CON, 0);
    return max ? mine.reduce((s, u) => s + u.hp, 0) / max : 0;
  }
  dead() { return this.units.filter((u) => !u.alive).map((u) => u.c.uid); }

  replay(): PhysicalReplay {
    if (this.record && this.frames[this.frames.length - 1]?.t !== this.t) this.snap([]);
    return { combatants: this.combatants, frames: this.frames, frameEvery: this.frameEvery, winner: this.winner(), dead: this.dead(), ticks: this.t, exhaustAt: this.exhaustAt };
  }
}

/** Run a hex Physical Battle to completion. */
export function runPhysical(combatants: Combatant[], record: boolean): PhysicalReplay {
  const sim = new PhysicalSim(combatants, record);
  const max = tuning().arena.maxTicks;
  while (!sim.done() && sim.t < max) sim.step();
  return sim.replay();
}

const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const round2 = (v: number) => Math.round(v * 100) / 100;
