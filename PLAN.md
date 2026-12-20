# Azadiad — Prototype Implementation Plan

> Companion to `DESIGN.md` (v1.1). Target: a 1v1 (human vs. heuristic AI) browser prototype, playable as a static site on GitHub Pages, with placeholder visuals that make every rule legible.
> Drafted 2026-12-20.
>
> **Implementation status (2026-12-20):** M0–M10 are built and tested, and M11 is partly done (the rules panel and in-panel help exist; keyboard shortcuts and a guided tutorial don't). Changes from this plan found during the build:
> - Nexus threshold raised 18 → **40**: any single Unit could clear it on turn 1.
> - Culmination Mental cadence `X` lowered 90 → **20** ticks: Culmination fights end in about 90–120 ticks, so at 90 the Mental layer barely fired.
> - The Mental duel overlay is DOM, not canvas.
> - Spells that move a Unit (Recall/Blink) can't both target the same Unit in one phase (it would be order-dependent).

---

## 1. Decisions Locked In

These were decided with the designer before planning.

| Topic | Decision |
| :--- | :--- |
| Card pool | I write a starter set of ~36 cards (Appendix A), kept in editable data files. |
| Movement | **Paths are ignored.** Only final positions matter: a Unit may end on any hex within `DEX` hex-distance of its start. Units pass through each other freely. |
| Mental die removal | Once `WP` is 0, **the die that lost the pair is removed**. On a tie, both tied dice are removed (once each side's `WP` is 0). |
| Physical battle presentation | **Arena overlay** over the map: a continuous 2D mini-arena with tokens and HP bars, which you can speed up or skip. Culmination reuses it. |
| Culmination coupling | A Unit that reaches 0 HP in the Physical layer **loses its remaining dice from the Mental pool immediately**. |
| Edge-case wins | Zero Ascended Units at Culmination = automatic loss. Both sides wiped out, or both with zero Ascended → the player with more **total XP earned** wins; if XP is also tied → draw. |
| Match length | A full match is always 13 Field phases. A **"Watch AI vs AI"** mode simulates both sides with the AI, fast-forwards to Culmination and plays it out on screen (for testing Culmination and balance). |
| Your role | You'll mostly edit **data and tuning**, so every card, objective, map setting and balance number lives in data files, not code. |
| Objective respawn | When any Objective's Contest is won, the Objective is removed and a new one spawns on a random unoccupied hex. **Every even-numbered spawn** goes on the unoccupied hex closest to the point-mirror of the previous spawn's location. **No two Objectives on the board ever share a type**, so each type has exactly one Contest per phase. |
| Movement range | Movement range takes into account the player's own **Pre-Movement Spells** that change `DEX` (or the Unit's starting hex). The order UI, order validation and the AI all use the same projection. |
| Spell timing | Spells in the same timing window resolve **simultaneously**. **Design principle:** no two Spells in the same window may interfere with each other's effects in an order-dependent way. Every card must keep to this (see §3.1). |
| Arena size | **12 × 6**, so fast Units don't run far ahead of their side and die alone. |
| Banishment | Any Unit at 0 HP when a Physical Battle ends is Banished, **whatever the outcome** (including a stalemate and Units on the winning side). |
| 0-INT Units | **Participate in Mental Battles** (their `WP` is pooled) and **can be affected** by them: they become Exhausted when their side loses the Mental Battle. |

---

## 2. Architecture

### 2.1 Stack

| Layer | Choice | Why |
| :--- | :--- | :--- |
| Language | **TypeScript** | The game has many interlocking rules; types catch rule-plumbing bugs early. |
| Build | **Vite** | Zero-config static build, fast hot-reload (you see data edits instantly), and the output is plain files for GitHub Pages. |
| UI shell | **Preact** (~4 KB) + CSS | Draft screen, HUD, tooltips and logs are ordinary UI work. A component library fits this better than a game engine. |
| Field map | **SVG** | It's a hex board game, not a scrolling action game. SVG gives crisp hexes, built-in click/hover per hex and easy tooltips. |
| Arena + dice | **Canvas 2D** | Many tokens moving every tick; canvas is simpler and faster for that. |
| Tests | **Vitest** | Rule tests, AI "no blunder" scenario tests, determinism tests. |
| Data validation | **Zod** schemas | Data files are checked at load. A typo in a card shows a readable error ("card `brute`: `STR` must be a number") instead of a silent bug. |
| Deploy | **GitHub Actions → GitHub Pages** | Builds and deploys on every push to `main`. |

**Not using a game engine (Phaser, etc.):** most of the game is menus, cards, a static board and turn-based resolution. An engine would add weight and fight the UI-heavy parts. The one real-time-looking piece (the arena) is a ~300-line canvas renderer replaying a deterministic sim.

### 2.2 Core principle: pure rules engine, replayed by the UI

```
┌───────────────────────────── src/core (pure TS, no DOM) ──────────────────────────────┐
│  GameState (serializable)  ──applyAction(state, action)──►  { newState, events[] }     │
│  Seeded RNG streams · Hex math · Draft · Orders · Resolution pipeline · Battles · XP   │
└────────────────────────────────────────────────────────────────────────────────────────┘
          ▲ actions                                           │ events (timeline)
          │                                                   ▼
┌─────────┴──────────┐   PlayerView(state, AI)    ┌──────────────────────────────────────┐
│  AI (Web Worker)   │◄───────────────────────────│  UI (Preact + SVG + Canvas)          │
│  heuristics only   │────── actions ────────────►│  animates the event timeline,        │
└────────────────────┘                            │  collects human input                │
                                                  └──────────────────────────────────────┘
```

- **The engine resolves instantly and emits an event timeline**, for example `UnitMoved`, `BattleStarted`, `PhysicalTick[]`, `DiceRolled`, `DieRemoved`, `UnitExhausted`, `ContestRolled`, `XPGained` and `UnitAscended`. The UI just plays these back with animation. So:
  - Animations can be sped up or skipped without changing outcomes.
  - The headless balance simulator runs the exact same code with no UI.
  - Bugs reproduce exactly from a seed plus an action log.
- **Determinism:** each match has a seed (shown in the UI and shareable as `?seed=…`). The engine uses separate RNG streams for map generation, deck shuffle, mental dice, contest dice and AI tie-breaks, so changing AI behavior doesn't reshuffle the deck.
- **Hidden information is enforced structurally.** The AI runs in a Web Worker and receives only `PlayerView(state, player)`: the opponent's queued orders and facedown discards are removed. It cannot cheat even by accident. The worker also keeps the UI smooth while the AI thinks.
- **Save/resume:** `GameState` is plain JSON, autosaved to `localStorage` at every phase boundary.

### 2.3 Rules extensibility: hooks + ability registry

Abilities, spells, passives and objectives are **declared in data** and **implemented in a code registry keyed by id**:

```jsonc
// data/cards/units.json (excerpt)
{ "id": "brute", "name": "Brute", "type": "unit",
  "stats": { "CON": 16, "STR": 5, "DEX": 1, "WP": 0, "INT": 1, "INI": 3, "RA": 0, "AR": 1 },
  "xpToAscend": 10,
  "abilities": ["initiatePhysical", { "id": "intimidate", "x": 1 }, "bloodthirsty"] }
```

The engine fires **hooks** at fixed points: `onDraftEnd`, `preMovement`, `postMovement`, `preBattle`, `battleStart`, `onAttack`, `onMentalRound`, `onDieRemoved`, `onExhausted`, `onBanished`, `battleEnd`, `preContest`, `onContestWon`, `onXPGained`, `onAscend`, `statModifiers`.

Each ability implementation subscribes to the hooks it needs. Most new cards are then pure data (new numbers, or a combination of existing abilities). Only a genuinely new mechanic needs a new registry entry. An **Exhausted** Unit's abilities are simply not consulted, so the "loses all abilities" rule is enforced in one place.

**Stat modifiers** (from passives, spells and objectives) are computed through a single `effectiveStats(unit, context)` function. The UI shows base stats plus colored deltas, so the player always sees *why* a number changed.

### 2.4 Folder layout

```
/data                    ← you edit these
  cards/units.json  cards/spells.json  cards/passives.json
  objectives.json        map.json         tuning.json
/src
  core/                  ← rules engine (pure, fully unit-tested)
    state.ts  rng.ts  hex.ts  mapgen.ts  deck.ts
    assembly.ts          (draft state machine)
    orders.ts            (validation of moves/spells)
    resolution.ts        (6-step pipeline)
    physical/sim.ts      (deterministic tick sim)
    mental/duel.ts       (dice duel)
    contests.ts  xp.ts  culmination.ts
    abilities/           (registry: one file per ability/spell/passive family)
    view.ts              (PlayerView projection)
  ai/                    ← runs in a Web Worker
    worker.ts  draft.ts  orders.ts  spells.ts  evaluate.ts  predict.ts
  ui/
    app.tsx  screens/{Title,Assembly,Field,Culmination,Results}.tsx
    map/ (SVG hex board, tokens, ghosts)  arena/ (canvas)  dice/ (canvas)
    components/ (Card, StatBar, Tooltip, Log, RulesPanel)
    playback.ts          (event-timeline animator with speed controls)
  data/schema.ts         (Zod schemas + loader)
/tools
  simulate.ts            (headless AI-vs-AI batch runner → balance report)
/tests
.github/workflows/deploy.yml
```

---

## 3. Rules Defaults (not specified in DESIGN.md)

Everything in this table is a number in `tuning.json` or a small, isolated rule, and is easy to change. **Please skim these and flag any you disagree with.**

### Assembly
| Rule | Default |
| :--- | :--- |
| Deck | One shared deck: **3 copies of each card** (~108 cards), shuffled per match. 13 Assemblies × 8 cards = 104 dealt. |
| 1v1 passing | "Clockwise" means "to the opponent." The UI shows which cards you passed, since in 1v1 you know what they got. |
| Visibility | Kept cards are public, so both toolkits can be inspected. Only the facedown discard and queued orders are hidden. |
| Discard pile | Facedown discards form the **Scavenge pile** (used by the Scavenger Unit). Unused cards are not reshuffled. |
| Draft-Retention Objective | Its holder skips the Round 4 discard and keeps all 4. |
| Duplicate passives | They stack unless marked `"unique": true`. |
| Unit cap | None by default (`tuning.maxUnitsOnField`, initially off). Ascension naturally thins the board; revisit after playtesting. |

### Field
| Rule | Default |
| :--- | :--- |
| Map | Hex grid with **radius 5** (91 hexes). Pointy-top hexes, axial coordinates. HQs at the far left and far right corners. |
| Objectives | **7 at the start:** the Nexus at the center, plus 3 point-symmetric pairs of positions. Every Objective on the board is a different type. |
| Objective respawn | When an Objective is won it is removed (after all Contests that phase). Spawn #1, #3, #5… go on a random unoccupied hex (no Units, no Objective, not an HQ) with a type chosen by spawn weight. Spawn #2, #4, #6… go on the unoccupied hex closest to the mirror of the previous spawn. Every spawn's type is drawn by weight from the types **not already on the board**, so a type is never duplicated (and its ongoing benefit is decided by a single Contest). |
| Ongoing benefits | They belong to the **Objective type**. A player holds one until the other player wins that type's Objective. Because types are unique on the board, at most one Contest per phase can change a holder. |
| Terrain | None (not in the design). The hex data model leaves room for it. |
| Movement | Destination must be within *projected* `DEX` hex-distance of the *projected* origin, after your own Pre-Movement Spells (Haste, Blink, Recall). No path, no blocking (per decision). Stacking is unlimited. |
| HQs | Enemies may enter an HQ. HQs have no special rules beyond being the deploy and return point. |
| Spell ordering | **Simultaneous** within a window: every effect is computed from the same before-the-window snapshot and then applied together. Effects are additive or idempotent flags. |
| Spells per phase | Each spell card can be cast at most once per phase (subject to cooldown and uses). |
| Cooldown N | After casting, the spell can't be cast for the next N Field phases. |

### 3.1 Spell design principle (simultaneous windows)
Within one window, a spell may only:
- add **additive** modifiers (+X stat, +X dice, +X threshold); or
- set **idempotent** flags (casting it twice is the same as casting it once); or
- affect **only its caster's own Units**, when it changes a position.

Two spells whose effects would cancel each other (for example "force a battle" and "prevent a battle") must sit in **different** windows, so the pipeline order decides which wins. In the starter set, *Provoke* is therefore **Pre-Movement** and *Truce* is **Pre-Battle**: Truce always wins. A data-validation check flags any spell in a window whose effect isn't marked `additive`, `flag` or `ownUnitsOnly`.

### Battles
| Rule | Default |
| :--- | :--- |
| Participants | **All** Units of both sides on the hex take part, whether or not they have Initiate. |
| HP | Resets to `CON` at the start of every Physical Battle (per the design, `starting HP = CON`). |
| Arena layout | **12 × 6 units.** Each side lines up near its own edge, with low-`RA` Units in front. Melee (`RA 0`) reach is 0.9 units. Each point of `RA` adds 1 unit of reach. |
| Physical cadence | Attack interval = `ceil(tuning.attackBase / DEX)` ticks (default `attackBase = 60`, 30 ticks/s). Damage within a tick is applied simultaneously. |
| Arena move speed | `moveSpeedBase × (1 + moveSpeedPerDex × (DEX − 1))` per tick. Defaults are `0.05` and `0.1`, so fast Units are only somewhat quicker. |
| Damage | `max(1, STR − AR)` per hit. |
| Physical stalemate | After **1800 ticks** (60 s of sim time) the battle ends with no winner and no XP. Units at 0 HP are still Banished. |
| Banishment | Every Unit at 0 HP when the battle ends is Banished, on either side, whatever the outcome. |
| Mental: 0-INT Units | They participate (their `WP` joins the pool) and are **Exhausted when their side loses** the Mental Battle. |
| Mental: side starts with 0 dice | That side loses immediately, so all its Units are Exhausted. |
| Mental: losers | Units that lose all their dice are Exhausted immediately, mid-battle. When a side reaches 0 dice it loses, and its remaining Units (the 0-INT ones) are Exhausted too. If both sides reach 0 dice in the same round, both lose. |
| Followup | Fires only if the Followup Unit is **not Exhausted** when the Mental Battle ends. A nice interaction: Exhausting the Followup carrier cancels the Physical Battle. |
| Repeat battles | Rival Units still sharing a hex next phase battle again if a non-Exhausted Initiator is present. |

### Contests & XP
| Rule | Default |
| :--- | :--- |
| Contest roll | For each player: total the relevant stat(s) across their eligible Units on the hex, roll that many `dN` (die size per stat, per objective) and sum. |
| Threshold | You must reach the threshold even when uncontested. |
| Ties | Tied top rolls → nobody claims the reward. An existing ongoing holder keeps it. |
| XP split | Split evenly among the winner's participating Units. Any remainder goes to the Units that contributed the most of the stat. |
| Ascension timing | Checked after all XP from a step is distributed. Ascended Units leave the map immediately. |
| Ongoing benefits | Held per Objective type until the other player wins that type. Shown in the HUD as a colored badge. |

### Culmination
| Rule | Default |
| :--- | :--- |
| Mental cadence `X` | A Mental round fires every **90 ticks** (3 s), with the first at tick 90. Tunable, and the balance sim will report how often a Mental sweep happens before the Physical layer resolves. |
| End | Ends when one side has no Units with HP > 0, or at the stalemate cap. At the cap, the side with more total remaining HP% wins. |
| Physical dies → Mental | Dice drop out (per decision). |

---

## 4. Placeholder Visual Language

The goal is that **every rule is visible**. No art is needed for this, just a consistent visual system.

| Element | Placeholder |
| :--- | :--- |
| Players | Human = **teal**, AI = **orange**, used everywhere (tokens, card borders, dice, banners). |
| Hexes | Light neutral fill. HQ = hex in the player's color with a flag glyph. Objectives = hex with an icon of their stat(s) and a threshold badge, plus a banner in the holder's color if an ongoing benefit is held. |
| Unit tokens | Circles in the owner's color with a 2–3 letter monogram (BRU, SAG). An XP ring fills around the edge toward Ascension. Small corner badges show Initiate type (⚔ or ✦). Several Units on one hex fan out into a cluster with a count. |
| Status | **Exhausted**: the token is desaturated, gets a dashed outline and a "zz" badge, and its ability badges are struck through. **Banished**: shown in the HQ tray as a greyed token reading "returns in N". **Ascended**: moves to a "Culmination Pool" shelf at the edge of the screen with a glow. |
| Stat icons | A small SVG icon set (Lucide, ISC license): `CON` heart · `STR` sword · `DEX` footprints · `WP` brain-shield · `INT` die · `INI` lightning · `RA` crosshair · `AR` shield. Every icon has a tooltip with the stat's name and rule. |
| Cards | A rectangle with a category color band (Unit gold, Spell violet, Passive green), the name, a stat row with icons, and ability keywords (hover for rules text). Spells show their timing window as a chip ("PRE-BATTLE") plus cooldown/uses pips. |
| Orders | **Ghost silhouettes**: a translucent token at the destination with a dashed arrow from the origin. Reachable hexes are highlighted when a Unit is selected. Queued spells appear as chips in an "Orders" tray, sorted by timing window. |
| Resolution | A step indicator across the top lights up 1–6 as resolution proceeds. A narrated event log on the side ("Brute (AI) moves to C4", "Battle at C4: Mental (Sage INI 4 vs Brute INI 3)"). Speed: 1× / 2× / 4× / Skip. |
| Physical arena | Canvas overlay. Tokens with HP bars, thin lines to their locked target, small hit flashes and floating damage numbers. Barrage hits show a ring and Shatter shows an "AR −1" popup. |
| Mental duel | DOM/SVG overlay (not canvas, since it's turn-based). Two rows of dice, color-tinted by the **owning Unit** (each Unit gets a hue shade plus its monogram on the die). Sorted pairs are connected by lines. A losing die cracks and fades. `WP` is shown as a draining bar. When a Unit's last die is gone, the "EXHAUSTED" stamp hits its token. |
| Contests | Dice tumble for each player, sums appear next to the threshold line, and the winner's color floods the objective. XP particles fly to the participating Units. |

Accessibility: player colors are teal/orange (colorblind-safe), and every color cue is paired with a shape or text cue.

---

## 5. AI Design (heuristic, no cheating)

Guiding test from DESIGN.md §7: *no action should look obviously dumb*. The AI uses **one-ply lookahead with real rule simulation**. It predicts battle outcomes with the same deterministic engine the game uses.

### 5.1 Draft
- **Card value** = base rating (authored in data as `aiValue`, plus computed stat efficiency) + **needs** + **synergy** + **denial**.
  - *Needs:* early on, strongly prefer Units (an empty board can't score). Prefer spells and passives that modify Units it already has. Avoid a 4th copy of a narrow effect.
  - *Synergy:* tags in data (e.g. `mental`, `physical`, `contest-STR`, `fast`) score against the AI's current Units and the objectives on this map.
  - *Denial (1v1 counter-draft):* in rounds 2–4, a card's value to the opponent's toolkit is weighed in when deciding what to pass.
- **Sanity rules:** never finishes a draft with a non-functional hand (for example spells and no Units, or a passive that buffs a stat it has no Units for), as long as an alternative exists.

### 5.2 Orders
1. **Enumerate candidate destinations** for each Unit: hexes within `DEX`, pruned to objectives, HQ, hexes adjacent to enemies, and "stay".
2. **Predict the opponent:** for each enemy Unit, the set of hexes it could reach. The AI estimates *threat* per hex (which enemies can arrive there) without seeing their orders.
3. **Score each (Unit, hex)**:
   - **Contest EV** = P(win contest) × (XP value + ongoing benefit value). Win probability comes from a fast analytic/Monte-Carlo estimate of dice sums against the threshold and against plausible enemy arrivals.
   - **Battle EV** for likely enemy arrivals = (P(win) × gains) − (P(lose) × costs). Gains are XP from Bloodthirsty/Mastermind and denying an enemy objective. Costs are a Banish tempo loss, or Exhaustion (weighted heavily, because it is permanent). Uses `predict.ts`: the deterministic Physical sim and a 200-sample Mental Monte-Carlo.
   - **Ascension pressure:** close to the threshold → seek safe XP. A late-game Unit near Ascension is worth a lot.
   - **Exhaustion washing:** an Exhausted Unit with high value positively seeks a Physical death to reset itself.
4. **Coordinate** with a greedy assignment over the Unit × hex score matrix. It accounts for stacking: adding a Unit to a hex re-scores that hex's contest and battle odds. It avoids sending 4 Units to an objective that only needs 1 when another free objective is open.
5. **Spells:** each spell's registry entry provides an `aiEvaluate(view, plannedMoves)` that returns a target and value. The AI casts when value > threshold (higher for limited-use spells, which it saves for decisive moments).

### 5.3 Blunder guards (regression test suite)
Scenario tests in `tests/ai/` assert the AI **never**:
- leaves a free, uncontested, clearable objective unclaimed when it has an idle Unit that can reach it;
- walks a lone Unit into a hex where every reachable enemy combination beats it, unless that is a deliberate Exhaustion wash;
- casts a spell with no legal effect (e.g. Truce on a hex with no possible battle);
- drafts a final hand with no Units on turn 1;
- ascends nothing all game when it could have.

New "that looked dumb" reports from playtesting become new scenario tests. This is how the AI improves iteratively.

---

## 6. Milestones

Each milestone ends with something playable or testable and deployed to GitHub Pages.

| # | Milestone | Contents | Done when |
| :-- | :--- | :--- | :--- |
| **M0** | Skeleton & deploy | Vite + TS + Preact + Vitest scaffold. Pages workflow (`base: './'`, so it works under `/<repo>/`). Data loader with Zod. Title screen. | Live Pages URL shows the title screen, and a bad data file shows a readable error. |
| **M1** | Core state & map | Seeded RNG streams, hex math, symmetric map generator, deck builder, `GameState`, `PlayerView`, event log, save/load. | Map renders in SVG from a seed; `?seed=` reproduces it. |
| **M2** | Assembly | 4-round draft state machine (with Draft-Retention), draft UI, card component, basic AI draft (value + needs). Units deploy to the HQ. | A human can draft against the AI and see the resulting toolkits. |
| **M3** | Orders & movement | Unit selection, reachable-hex highlight, ghost silhouettes, Resolve button, simultaneous reveal, movement playback. Basic AI movement (goes for objectives). | Units move around the map over repeated phases. |
| **M4** | Contests, XP, Ascension | Contest dice, thresholds, ongoing benefits, XP split, Ascension (incl. transformations and Scavenging), Culmination Pool shelf, 13-phase loop. | A full match runs (no battles yet) and ends at a stub Culmination. |
| **M5** | Mental Battles | Battle trigger and type selection, pooled dice duel with die ownership, die removal per decision, immediate Exhaustion, Intimidate, Mastermind, and the dice canvas view. | Mental battles play out on screen and Exhaustion visibly strips abilities. |
| **M6** | Physical Battles | Deterministic tick sim (targeting, lock-on, `RA`, `DEX` cadence, `AR`, Barrage, Shatter, Bloodthirsty), arena overlay, Banishment and return timing, Followup chaining. | Physical battles play out, and Banish → return two phases later works. |
| **M7** | Spells & Passives | Timing windows, cooldowns/uses, targeting UI, Priority token, passive hooks and stat-modifier display. All Appendix A cards implemented. | Every starter card works and has a rule test. |
| **M8** | Culmination | Hybrid arena: Physical sim with Mental rounds every `X` ticks, dice dropping out on death, Exhaustion mid-fight, win/tiebreak logic, results screen with match summary. | A complete match is playable start to finish. |
| **M9** | AI hardening | Prediction module, full scoring, coordination, spell evaluation, blunder scenario suite, Web Worker. | The blunder suite passes and the AI beats a "random legal moves" bot ~95% of the time. |
| **M10** | Balance tooling & spectate | `tools/simulate.ts` (N AI-vs-AI matches → CSV/Markdown report: win rate by seat, card pick rate vs. win rate, Ascension timing, Mental-sweep frequency in Culmination). In-game **Watch AI vs AI** mode. | `npm run sim -- --games 500` produces a report; spectate mode works on Pages. |
| **M11** | Polish | Rules reference panel, first-match tooltips/tutorial hints, event-log filtering, speed controls everywhere, keyboard shortcuts, end-of-match summary. | An outside playtester can learn the game from the UI alone. |

Rough critical path: M0 → M1 → M2 → M3 → M4 gives a full (battle-less) loop early, so pacing problems (13 phases, unit counts, XP thresholds) show up before the expensive battle work.

---

## 7. Testing Strategy

- **Rule unit tests** for every pipeline step and ability. Battles are tested with fixed seeds and hand-built rosters.
- **Determinism test:** the same seed and action log give the same final state hash, run in CI.
- **Property tests** (fast-check) on the Mental duel: dice never go negative, the battle always terminates, and Exhaustion fires exactly when a Unit's dice reach zero.
- **AI blunder scenarios** (§5.3).
- **Smoke test in CI:** 20 seeded AI-vs-AI full matches complete without exceptions.
- CI runs on every push. Deploy happens only if tests pass.

---

## 8. Data Files You'll Tune

| File | Contents |
| :--- | :--- |
| `data/cards/units.json` | Stats, XP threshold, abilities, Ascension transformation, AI value and tags. |
| `data/cards/spells.json` | Timing window, cooldown or uses, targeting, effect id plus parameters. |
| `data/cards/passives.json` | Trigger condition, effect, `unique` flag. |
| `data/objectives.json` | Stats, die size per stat, threshold, XP reward, ongoing benefit, spawn weight. |
| `data/map.json` | Radius, objective count, HQ placement, symmetry mode. |
| `data/tuning.json` | Copies per card, phase count (13), arena size, tick rate, attack base, move speed, stalemate cap, Culmination cadence `X`, AI weights. |

With `npm run dev`, editing any of these hot-reloads the game. The balance simulator reads the same files.

---

## 9. Open Questions (none block starting M0–M4)

1. ~~Objective respawn~~ *(resolved: Objectives respawn on completion, see §1 and §3).*
2. **Unit accumulation:** ~1.5 Units per Assembly × 13 ≈ 20 Units per player over a match. Is a soft cap or upkeep wanted, or should Ascension pacing handle it? *Default: no cap, revisit after M4 pacing tests.*
3. **Should the opponent's drafted Spells be hidden?** *Default: public, like all kept cards.*
4. **AI difficulty levels:** one level for the beta, or Easy/Normal? *Default: one level; the AI weights in `tuning.json` make it easy to add more later.*

---

## Appendix A — Starter Card Pool (first-pass numbers, expect heavy tuning)

**Stat ranges:** `CON` 4–24 · `STR` 0–6 · `DEX` 1–5 · `WP` 0–5 · `INT` 0–5 · `INI` 1–6 · `RA` 0–5 · `AR` 0–3. XP threshold 3–15.
**Initiate:** `P` = Initiate (Physical), `M` = Initiate (Mental).

### Units (18)
| Name | CON | STR | DEX | WP | INT | INI | RA | AR | XP | Abilities / Ascension |
| :--- | --: | --: | --: | --: | --: | --: | --: | --: | --: | :--- |
| Militia | 8 | 2 | 2 | 1 | 1 | 2 | 0 | 0 | 4 | P |
| Pikeguard | 12 | 3 | 1 | 1 | 1 | 3 | 1 | 1 | 8 | P |
| Skirmisher | 6 | 2 | 4 | 1 | 1 | 4 | 3 | 0 | 5 | — |
| Archer | 6 | 3 | 2 | 1 | 1 | 2 | 4 | 0 | 6 | P |
| Scout | 4 | 1 | 5 | 1 | 1 | 1 | 1 | 0 | 3 | — (fast contest runner) |
| Duelist | 8 | 4 | 3 | 1 | 2 | 5 | 0 | 0 | 6 | P, Shatter 1, Bloodthirsty |
| Brute | 16 | 5 | 1 | 0 | 1 | 3 | 0 | 1 | 10 | P, Intimidate 1, Bloodthirsty |
| Berserker | 10 | 5 | 3 | 0 | 0 | 4 | 0 | 0 | 8 | P, Bloodthirsty · *Ascend: loses Bloodthirsty, gains Shatter 2* |
| Siege Engine | 14 | 4 | 1 | 0 | 0 | 1 | 5 | 2 | 12 | Barrage, Shatter 1 |
| Colossus | 24 | 6 | 1 | 2 | 2 | 1 | 1 | 3 | 15 | P, Barrage |
| Warden | 14 | 2 | 2 | 4 | 2 | 4 | 0 | 2 | 8 | M |
| Sage | 4 | 1 | 2 | 3 | 4 | 4 | 0 | 0 | 6 | M, Mastermind |
| Mystic | 5 | 1 | 2 | 4 | 3 | 5 | 1 | 0 | 7 | M |
| Oracle | 4 | 0 | 1 | 5 | 5 | 3 | 0 | 0 | 10 | Mastermind |
| Inquisitor | 8 | 3 | 2 | 2 | 3 | 6 | 0 | 1 | 9 | M, Followup |
| Tactician | 6 | 2 | 2 | 3 | 3 | 6 | 0 | 0 | 7 | M, Followup |
| Acolyte | 5 | 1 | 2 | 2 | 2 | 2 | 0 | 0 | 3 | — · *Ascend: gains Initiate (M) and +2 INT* |
| Scavenger | 6 | 2 | 3 | 1 | 1 | 3 | 0 | 0 | 4 | — · *Ascend: draws a random card from the Scavenge pile* |

### Spells (10)
| Name | Window | Limit | Effect |
| :--- | :--- | :--- | :--- |
| Haste | Pre-Movement | CD 2 | One of your Units gets +2 `DEX` this phase. |
| Recall | Pre-Movement | CD 3 | Return one of your Units to your HQ (it can still move from there). |
| Blink | Pre-Movement | 2 uses | Move one of your Units to any hex within 6 (it can still move afterwards). |
| Provoke | Pre-Movement | CD 3 | A Battle occurs on the target hex this phase even without Initiate. The type is chosen normally if any Initiator is present; otherwise it's Physical. |
| Truce | Pre-Battle | CD 3 | No Battle occurs on the target hex this phase (overrides Provoke). |
| Inspire | Pre-Battle | CD 2 | Your Units on the target hex get +2 `INT` this phase. |
| Fortify | Pre-Battle | CD 2 | Your Units on the target hex get +2 `AR` this phase. |
| Purify | Pre-Battle | 1 use | Remove Exhaustion from one of your Units. |
| Sabotage | Pre-Contest | CD 3 | The opponent's threshold on the target Objective is +4 this phase. |
| Blessing | Pre-Contest | CD 2 | +2 dice to your roll on the target Objective this phase. |

### Passives (8)
| Name | Trigger | Effect |
| :--- | :--- | :--- |
| War Drums | Immediate | Your Units have +1 `STR`. |
| Scholars' Guild | Immediate | Your Units with `INT` ≥ 1 have +1 `INT`. |
| Swift Boots | Immediate | Your Units have +1 `DEX`. |
| Iron Discipline | Immediate | Your Units have +1 `AR`. |
| Stoic Order | Immediate | Your Units have +1 `WP`. |
| Mentorship | On Contest win | +1 bonus XP to each participating Unit. |
| Vengeance | When one of your Units is Banished | Each of your other Units on the Field gains 1 XP. |
| Second Wind | The first time each of your Units becomes Exhausted | It immediately regains 1 die (Mental Battle only). |

### Objectives pool (Nexus at the center plus 3 mirrored position pairs at the start, all different types; respawns draw from the types not on the board)
| Name | Stats → die | Threshold | Reward |
| :--- | :--- | --: | :--- |
| Training Grounds | `STR` → d4 | 6 | 4 XP |
| Library | `INT` → d6 | 7 | 4 XP |
| Proving Course | `DEX` → d4 | 6 | 3 XP |
| Forge | `CON` → d2 | 12 | 2 XP + ongoing: your Units have +1 `AR` |
| Monastery | `WP` → d4 | 6 | 3 XP + ongoing: +2 pooled `WP` in your Mental Battles |
| Watchtower | `INI` → d6 | 8 | 2 XP + ongoing: your Units have +1 `DEX` |
| Archive *(Draft-Retention)* | `INT` + `WP` → d4 | 10 | 2 XP + ongoing: skip the final discard in Assembly |
| Nexus *(always central)* | all six primary stats → d2 | 18 | 8 XP |
