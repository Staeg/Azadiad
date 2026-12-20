import { useEffect, useState } from 'preact/hooks';
import { askAI } from '../ai/client';
import { decide } from '../ai/index';
import { keepCount } from '../core/assembly';
import { applyAction, newMatch } from '../core/game';
import { label, type HexKey } from '../core/hex';
import { validateOrders } from '../core/orders';
import { snapshot } from '../core/state';
import { objDef, tuning, unitCard } from '../core/stats';
import type { BoardSnap, GameEvent, GameState, Orders, PlayerId } from '../core/types';
import { playerView } from '../core/view';

export type Overlay =
  | { kind: 'physical' | 'mental'; ev: Extract<GameEvent, { t: 'battle' }> }
  | { kind: 'culmination'; ev: Extract<GameEvent, { t: 'culmination' }> }
  | { kind: 'contest'; ev: Extract<GameEvent, { t: 'contest' }> };

export interface Targeting { sid: string; unit?: string }
export interface LogLine { text: string; player?: PlayerId; kind?: string; phase: number }

export interface UI {
  screen: 'title' | 'game' | 'results';
  mode: 'human' | 'spectate';
  state: GameState | null;
  /** Board being shown during playback (null = show the live state). */
  display: BoardSnap | null;
  moveAnim: { moves: { uid: string; from: HexKey; to: HexKey }[]; start: number; dur: number } | null;
  step: { n: number; name: string } | null;
  overlay: Overlay | null;
  banner: { text: string; player?: PlayerId | null; hex?: HexKey } | null;
  flashHex: HexKey | null;
  log: LogLine[];
  thinking: boolean;
  playing: boolean;
  speed: number;
  orders: Orders;
  selectedHex: HexKey | null;
  selectedUnit: string | null;
  targeting: Targeting | null;
  error: string | null;
  draftSel: string[];
  progress: string | null;
  showRules: boolean;
  names: [string, string];
  /** Popup next to a hex: hex summary, or a Unit's full sheet. */
  popup: { kind: 'hex'; hex: HexKey } | { kind: 'unit'; uid: string } | null;
  /** Units explicitly ordered to hold position this phase. */
  holds: string[];
  logOpen: boolean;
  /** Spectate: skip playback until the Culmination. */
  ffwd: boolean;
}

const SAVE_KEY = 'azadiad-save-v1';
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

class Controller {
  ui: UI = {
    screen: 'title', mode: 'human', state: null, display: null, moveAnim: null, step: null, overlay: null, banner: null,
    flashHex: null, log: [], thinking: false, playing: false, speed: 1, orders: { moves: {}, spells: [] },
    selectedHex: null, selectedUnit: null, targeting: null, error: null, draftSel: [], progress: null, showRules: false,
    names: ['You', 'AI'], popup: null, holds: [], logOpen: false, ffwd: false,
  };
  private subs = new Set<() => void>();
  private overlayDone: (() => void) | null = null;
  private skipping = false;

  subscribe(f: () => void) { this.subs.add(f); return () => this.subs.delete(f); }
  set(patch: Partial<UI>) { this.ui = { ...this.ui, ...patch }; for (const f of this.subs) f(); }

  // ---------------------------------------------------------------- lifecycle
  hasSave() { try { return !!localStorage.getItem(SAVE_KEY); } catch { return false; } }
  private save() {
    try {
      const s = this.ui.state;
      if (this.ui.mode !== 'human' || !s || s.phase === 'over') localStorage.removeItem(SAVE_KEY);
      else localStorage.setItem(SAVE_KEY, JSON.stringify({ state: s, log: this.ui.log.slice(-300) }));
    } catch { /* storage full or unavailable: ignore */ }
  }

  newGame(seed?: string) {
    seed = seed?.trim() || Math.random().toString(36).slice(2, 8);
    const url = new URL(location.href); url.searchParams.set('seed', seed); history.replaceState(null, '', url);
    const s = newMatch(seed);
    this.set({ ...this.resetUI(), screen: 'game', mode: 'human', state: s, names: ['You', 'AI'],
      log: [{ text: `New match (seed "${seed}"). Draft your first toolkit.`, phase: 1 }] });
    this.save();
    void this.aiTurn();
  }

  continueGame() {
    try {
      const { state, log } = JSON.parse(localStorage.getItem(SAVE_KEY)!);
      this.set({ ...this.resetUI(), screen: 'game', mode: 'human', state, log, names: ['You', 'AI'] });
      void this.aiTurn();
    } catch { this.set({ error: 'Could not load the saved match.' }); }
  }

  toTitle() { this.skipping = true; this.overlayDone?.(); this.set({ ...this.resetUI(), screen: 'title', state: null }); }

  private resetUI(): Partial<UI> {
    return { display: null, moveAnim: null, step: null, overlay: null, banner: null, flashHex: null, log: [], thinking: false,
      playing: false, orders: { moves: {}, spells: [] }, selectedHex: null, selectedUnit: null, targeting: null, error: null,
      draftSel: [], progress: null, popup: null, holds: [], logOpen: false, ffwd: false };
  }

  /** Watch AI vs AI: every phase is played back like a normal match. */
  async spectate(seed?: string) {
    seed = seed?.trim() || Math.random().toString(36).slice(2, 8);
    const s0 = newMatch(seed);
    const run = ++this.spectateRun;
    this.set({ ...this.resetUI(), screen: 'game', mode: 'spectate', state: s0, names: ['Teal', 'Orange'],
      log: [{ text: `AI vs AI (seed "${seed}").`, phase: 1 }] });
    this.skipping = false;
    const live = () => this.ui.screen === 'game' && this.ui.mode === 'spectate' && this.spectateRun === run;
    while (live() && this.ui.state!.phase !== 'over') {
      let acted = false;
      for (const p of [0, 1] as PlayerId[]) {
        const s = this.ui.state!;
        const a = decide(playerView(s, p), p);
        if (!a) continue;
        acted = true;
        await this.apply(a);
        if (!live()) return;
        if ((this.ui.state!.phase as string) === 'over') break;
      }
      if (!acted) break;
      const s = this.ui.state!;
      this.set({ progress: this.ui.ffwd && s.phase !== 'over' ? `Fast-forwarding: Field phase ${Math.min(s.fieldPhase, tuning().fieldPhases)} / ${tuning().fieldPhases}…` : null });
      await this.pause(s.phase === 'orders' ? 700 : 250);
    }
    this.set({ progress: null });
  }
  private spectateRun = 0;
  fastForward() { this.set({ ffwd: true }); this.skipPlayback(); }

  // ----------------------------------------------------------------- actions
  private async apply(a: Parameters<typeof applyAction>[1]) {
    const before = this.ui.state!;
    const r = applyAction(before, a);
    this.set({ state: r.state });
    if (r.events.length) await this.play(r.events, before);
  }

  /** Let the AI act whenever it has something to do. */
  private async aiTurn() {
    const s = this.ui.state;
    if (!s || this.ui.mode !== 'human' || s.phase === 'over') return;
    const need = (s.phase === 'assembly' && s.draft && !s.draft.choices[1]) || (s.phase === 'orders' && !s.orders[1]);
    if (!need) return;
    this.set({ thinking: true });
    const a = await askAI(s, 1);
    if (this.ui.state !== s) return; // match changed meanwhile
    this.set({ thinking: false });
    if (a) await this.apply(a);
    this.save();
    void this.aiTurn();
  }

  toggleDraft(iid: string) {
    const s = this.ui.state!;
    const k = keepCount(s.draft!.round, s.draft!.retention[0]);
    const inHand = (x: string) => s.draft!.hands[0].some((c) => c.iid === x);
    let sel = this.ui.draftSel.filter(inHand).includes(iid) ? this.ui.draftSel.filter((x) => inHand(x) && x !== iid) : [...this.ui.draftSel.filter(inHand), iid];
    if (sel.length > k) sel = sel.slice(sel.length - k);
    this.set({ draftSel: sel });
  }
  async confirmDraft() {
    const s = this.ui.state!;
    const round = s.draft!.round;
    const keep = this.ui.draftSel.filter((x) => s.draft!.hands[0].some((c) => c.iid === x));
    this.set({ draftSel: [] });
    await this.apply({ type: 'draftPick', player: 0, keep });
    // Carry this round's keeps forward as the next round's pre-selection.
    if (this.ui.state?.draft) this.set({ draftSel: keep });
    const after = this.ui.state!;
    if (after.phase === 'orders' && round === 4) this.addLog({ text: `Field phase ${after.fieldPhase} — issue Orders.`, kind: 'phase', phase: after.fieldPhase });
    this.save();
    await this.aiTurn();
  }
  async confirmDraftWith(keep: string[]) { this.set({ draftSel: keep }); await this.confirmDraft(); }

  setOrders(o: Orders) {
    this.set({ orders: o, error: validateOrders(this.ui.state!, 0, o) });
  }
  async resolve() {
    const err = validateOrders(this.ui.state!, 0, this.ui.orders);
    if (err) { this.set({ error: err }); return; }
    const o = this.ui.orders;
    this.set({ orders: { moves: {}, spells: [] }, holds: [], selectedUnit: null, targeting: null, error: null, popup: null });
    await this.apply({ type: 'submitOrders', player: 0, orders: o });
    this.save();
    await this.aiTurn();
  }

  // ---------------------------------------------------------------- playback
  setSpeed(speed: number) { this.set({ speed }); }
  skipPlayback() { this.skipping = true; this.overlayDone?.(); }
  closeOverlay() { if (this.overlayDone) this.overlayDone(); else this.set({ overlay: null }); }

  private ms(base: number) { return this.skipping || this.ui.ffwd ? 0 : base / this.ui.speed; }
  private pause(base: number) { const ms = this.ms(base); return ms > 0 ? wait(ms) : Promise.resolve(); }

  private addLog(l: LogLine) {
    if (this.ui.mode === 'spectate') l = { ...l, text: spectateText(l.text) };
    this.set({ log: [...this.ui.log, l].slice(-400) });
  }

  private async play(events: GameEvent[], before: GameState) {
    const after = this.ui.state!;
    const name = (uid: string) => { const u = after.units.find((x) => x.uid === uid); return u ? `${unitCard(u.cardId).name} (${this.ui.names[u.owner]})` : uid; };
    const ownerOf = (uid: string) => after.units.find((x) => x.uid === uid)?.owner;
    const phase = before.fieldPhase;
    const resolving = events.some((e) => e.t === 'step' || e.t === 'culmination');
    this.skipping = false;
    if (resolving) this.set({ playing: true, display: snapshot(before), popup: null });
    for (const e of events) {
      switch (e.t) {
        case 'step':
          this.set({ step: { n: e.n, name: e.name }, banner: null });
          await this.pause(700);
          break;
        case 'log':
          this.addLog({ text: e.text, player: e.player, phase });
          break;
        case 'spell':
          this.addLog({ text: e.text, player: e.player, kind: 'spell', phase });
          this.set({ banner: { text: e.text, player: e.player }, flashHex: e.hex ?? null });
          await this.pause(1400);
          this.set({ flashHex: null });
          break;
        case 'move':
          if (e.moves.length) {
            const dur = this.ms(1100);
            this.set({ moveAnim: { moves: e.moves, start: performance.now(), dur } });
            await wait(dur);
            this.set({ moveAnim: null });
          }
          break;
        case 'snapshot':
          this.set({ display: e.board });
          break;
        case 'battle': {
          const head = `Battle at ${label(e.hex)}: ${e.kind === 'physical' ? 'Physical ⚔' : 'Mental ✦'} — ${e.reason}.`;
          const res = e.winner === null ? 'No winner.' : `${this.ui.names[e.winner]} win${e.winner === 0 && this.ui.mode === 'human' ? '' : 's'}.`;
          this.set({ flashHex: e.hex });
          if (!this.skipping && !this.ui.ffwd) await this.showOverlay({ kind: e.kind, ev: e });
          this.addLog({ text: `${head} ${res}`, kind: 'battle', phase });
          this.set({ flashHex: null });
          break;
        }
        case 'banish': this.addLog({ text: `${name(e.uid)} is Banished (returns at the start of Field phase ${after.units.find((u) => u.uid === e.uid)?.returnPhase ?? phase + 2}).`, player: ownerOf(e.uid), kind: 'bad', phase }); break;
        case 'exhaust': this.addLog({ text: `${name(e.uid)} is Exhausted — it loses all abilities and can't contest.`, player: ownerOf(e.uid), kind: 'bad', phase }); break;
        case 'xp': this.addLog({ text: `${name(e.uid)} +${e.amount} XP (${e.reason}).`, player: ownerOf(e.uid), kind: 'xp', phase }); break;
        case 'ascend':
          this.addLog({ text: `★ ${name(e.uid)} Ascends to the Culmination pool${e.text ? ' — ' + e.text : ''}.`, player: ownerOf(e.uid), kind: 'ascend', phase });
          await this.pause(600);
          break;
        case 'contest': {
          const def = objDef(e.typeId);
          const parts = e.rolls.map((r) => `${this.ui.names[r.player]} ${r.sum}${r.sum >= r.threshold ? '✓' : '✗'} (need ${r.threshold})`);
          const text = `${def.name} ${label(e.hex)}: ${parts.join(' vs ')} → ${e.winner === null ? 'nobody claims it' : this.ui.names[e.winner] + ' claim' + (e.winner === 0 && this.ui.mode === 'human' ? '' : 's') + ` ${def.xp} XP`}.`;
          this.set({ banner: null, flashHex: e.hex });
          if (!this.skipping && !this.ui.ffwd) await this.showOverlay({ kind: 'contest', ev: e });
          this.addLog({ text, player: e.winner ?? undefined, kind: 'contest', phase });
          this.set({ flashHex: null });
          break;
        }
        case 'spawn':
          this.addLog({ text: `New Objective: ${objDef(e.obj.typeId).name} at ${label(e.obj.pos)}${e.mirrored ? ' (mirrors the previous spawn)' : ''}.`, kind: 'spawn', phase });
          break;
        case 'deploy': this.addLog({ text: `${name(e.uid)} deploys at HQ.`, player: ownerOf(e.uid), phase }); break;
        case 'return': this.addLog({ text: `${name(e.uid)} returns to HQ from Banishment.`, player: ownerOf(e.uid), phase }); break;
        case 'culmination':
          this.addLog({ text: '— CULMINATION — every Ascended Unit enters the final battle.', kind: 'phase', phase: 13 });
          this.skipping = false;
          this.set({ ffwd: false, progress: null, banner: null, step: null, flashHex: null });
          if (e.physical.combatants.length) await this.showOverlay({ kind: 'culmination', ev: e });
          this.addLog({ text: e.result.reason, kind: 'phase', phase: 13 });
          break;
      }
    }
    this.set({ playing: false, display: null, step: null, banner: null, moveAnim: null, flashHex: null });
    const s = this.ui.state!;
    if (resolving && s.phase === 'assembly') this.addLog({ text: `Assembly before Field phase ${s.fieldPhase}.`, kind: 'phase', phase: s.fieldPhase });
    if (s.phase === 'over') this.set({ screen: 'results' });
  }

  private showOverlay(o: Overlay) {
    return new Promise<void>((res) => {
      this.overlayDone = () => { this.overlayDone = null; this.set({ overlay: null }); res(); };
      this.set({ overlay: o });
    });
  }
}

export function spectateText(t: string) {
  return t
    .replace(/\bThe AI's\b/g, "Orange's").replace(/\bthe AI\b/g, 'Orange').replace(/\bThe AI\b/g, 'Orange')
    .replace(/\bAI\b/g, 'Orange').replace(/\bYour\b/g, "Teal's").replace(/\byou\b/g, 'Teal').replace(/\bYou\b/g, 'Teal')
    .replace(/\bTeal hold\b/g, 'Teal holds');
}

export const ctl = new Controller();

export function useUI(): UI {
  const [, force] = useState(0);
  useEffect(() => ctl.subscribe(() => force((x) => x + 1)), []);
  return ctl.ui;
}
