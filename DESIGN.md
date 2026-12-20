# Azadiad — Game Design Document

> **Status:** Design Draft v1.1 (Mechanics & Systems Only — No Technical/Implementation Details)  
> **Target Scope:** Playable web prototype focused strictly on **1v1 (1 Player vs. 1 Heuristic AI)** for the beta product. Designed to eventually scale to **4–6 Player Free-For-All (FFA)** once the core 1v1 game works.

---

## 1. Origin & Core Design Hooks

### Inspiration
This game is inspired by **Azad**, the fictional mega-game from Iain M. Banks's *The Player of Games*. Rather than attempting to adapt the novel's lore, terminology, or explicit ideological themes, this design distills the structural hooks that make Azad compelling as a playable strategy game:

1. **Emergent Asymmetry from RNG Tools:** Players do not pick pre-baked factions or ideological classes. Instead, distinct playstyles emerge organically as players adapt to what the draft pool and procedural map offer each match.
2. **Interconnected Sub-Games:** Victory requires navigating multiple distinct mechanical spaces—card drafting, hex-map positioning, real-time-style physical autobattles, pooled dice-duel mental battles, and stat-based objective contests—where tools drafted for one sub-game ripple into the others.
3. **Three-Board Escalation (`Assembly → Field → Culmination`):** Play escalates across three distinct boards. Most effects flow forward from **Assembly → Field → Culmination**, while rarer, high-impact effects flow backward from **Field → Assembly** *(with `Culmination → Field` effects deferred to future iterations if Culmination expands into a multi-round format such as Best-of-3)*.

---

## 2. High-Level Game Structure

A match is played across three separate boards:

| Board | Role | Core Loop |
| :--- | :--- | :--- |
| **1. Assembly** | Toolkit Construction | Inis-style card drafting of Units, Spells, and Passives. |
| **2. Field** | Territory, Battles & Ascension | Hex-map Orders and Resolution; fighting Battles and winning Contests to earn XP and Ascend Units. |
| **3. Culmination** | Final Showdown | A single climactic hybrid Physical + Mental battle among all Ascended Units that decides the winner. |

### Match Pacing
- The game begins with an **Assembly** phase, followed by the first **Field** phase, and then **Assembly happens after each Field phase** throughout the match.
- After **13 Field phases**, the game transitions into the **Culmination** phase, which resolves the winner of the match.

### Backward-Flowing Effects (`Field → Assembly`)
While most mechanics flow forward (`Assembly → Field → Culmination`), select Field outcomes reach backward to warp future Assembly drafts. Core examples include:
- **Draft-Retention Objective:** An ongoing Field Objective that allows the controlling player to keep all **4 cards** in Assembly (skipping the final facedown discard).
- **Scavenging Ascension:** A Unit that, upon Ascending on the Field, draws a random card from the pile of previously discarded Assembly cards.

*(Note: There are currently no `Culmination → Field` effects because Culmination triggers only once per match in the beta; multi-round Culminations such as Best-of-3 are planned for later iterations.)*

---

## 3. Board 1: Assembly

Assembly is the drafting board where players build their asymmetric toolkits for the Field.

### Drafting Procedure (Inis-Style Draft)
Each Assembly phase uses a 4-round pass-and-keep draft:
1. **Round 1:** Each player is dealt **4 cards**, keeps **1**, and passes the remaining **3** clockwise.
2. **Round 2:** Players pick up the 3 passed cards (holding 4 total), choose **2** to keep *(they are not locked into keeping the card from Round 1)*, and pass **2** clockwise.
3. **Round 3:** Players pick up the 2 passed cards (holding 4 total), choose **3** to keep, and pass **1** clockwise.
4. **Round 4:** Players pick up the final passed card (holding 4 total), choose **1 card to discard facedown**, and keep the remaining **3 cards**.

The **3 kept cards** immediately activate on the Field.

> **Scaling Note (1v1 Beta vs. Future FFA):** The beta product targets **1v1** only, where passing alternates between the two players (allowing deliberate counter-drafting while still hiding the final facedown discard). In future 4–6p FFA iterations, clockwise passing expands this into table-reading and hate-drafting.

### Card Categories
All Assembly cards fall into one of three categories:

- **Units:** Deploy immediately at the owning player's **HQ** on the Field.
- **Spells:** Retained by the player and queued manually during Field Orders. Spells have either a **cooldown** (in Field phases) or a **limited number of uses**.
- **Passives:** Either take effect immediately or activate upon meeting a specific condition. Once in play, Passives persist **permanently** unless disabled by another effect. They typically grant positive modifiers to the owning player's Units or Spells.

---

## 4. Units, Stats & Iconography

### Primary Stats
Every Unit has **6 primary stats**. In-game, all stats are represented by **icons** rather than text abbreviations (abbreviations below are for design reference):

| Stat | Abbrev. | Role in Gameplay |
| :--- | :---: | :--- |
| **Constitution** | `HP` (`CON`) | Starting health pool in Physical Battles (`starting HP = CON`). |
| **Strength** | `STR` | Damage dealt per attack in Physical Battles; also checked by abilities (e.g., *Intimidate*) and Contests. |
| **Dexterity** | `DEX` | Maximum hex movement distance per Field phase **and** action frequency (attack speed) in Physical Battles. |
| **Willpower** | `WP` | Pooled hit buffer in Mental Battles before a side begins losing dice. |
| **Intelligence** | `INT` | Number of 6-sided dice contributed to the side's pool in Mental Battles. |
| **Initiative** | `INI` | Determines which Battle type triggers when rival Initiating Units share a hex (highest `INI` wins; Mental wins ties). |

### Secondary Stats
Secondary stats default to **`0`** unless specified on a Unit or modified by an effect. Additional secondary stats may be added in future expansions.
- **Range (`RA`):** Attack reach in Physical Battles.
- **Armor (`AR`):** Damage mitigation in Physical Battles.

### Unit Abilities
Units may carry unique abilities that apply during Physical Battles, Mental Battles, Field movement/contests, or across boards. Illustrative examples:
- **Initiate (Physical / Mental):** Allows the Unit to trigger a Battle of the corresponding type when sharing a hex with enemy Units.
- **Barrage:** Attacks hit *every* enemy Unit within `RA` instead of a single target.
- **Shatter X:** Reduces the target's `AR` by `X` with each attack.
- **Intimidate X:** Reduces the `INT` of all enemy Units on the same hex with lower `STR` by `X`.
- **Followup:** Forces a Physical Battle to occur immediately after a Mental Battle if this Unit is involved.
- **Bloodthirsty:** Grants XP upon winning a Physical Battle.
- **Mastermind:** Grants XP upon winning a Mental Battle.

---

## 5. Board 2: The Field

The Field is a **hex-based map** containing each player's **HQ** and a procedural arrangement of **Objectives**.

### Field Phase Structure
Every Field phase consists of two sub-phases:

#### 1. Orders Sub-Phase
Orders are **simultaneous and blind** at all player counts:
- Players issue movement orders to Units (each Unit may move up to its **`DEX`** value in hexes) and queue any **Spells** they wish to cast (respecting cooldowns and remaining uses).
- **Order Preview UX:** Before clicking **Resolve**, each player sees **ghost silhouettes** on the map representing the movement and orders they have already queued for their own Units.
- Once all players click **Resolve**, orders lock in and reveal simultaneously.

#### 2. Resolution Sub-Phase
Actions resolve in a strict pipeline, with Spells slotting into their designated timing windows:
1. **Pre-Movement Spells**
2. **Movement**
3. **Pre-Battle Spells**
4. **Battles**
5. **Pre-Contest Spells**
6. **Contests (for Objectives)**

---

### Battles

#### Battle Trigger & Type Selection
A Battle occurs on a hex if **all** of the following are true after Movement and Pre-Battle Spells resolve:
1. Units belonging to **more than one player** occupy the same hex.
2. At least one Unit on the hex possesses an **Initiate** ability.
3. No special effect prevents a Battle from occurring.

**Determining Battle Type:**
- Among all Units on the hex with an **Initiate** ability, the Unit with the highest **`INI`** determines whether the Battle is **Physical** or **Mental**.
- **Tie-breaker:** **Mental** wins ties.
- By default, only **one** type of Battle occurs per hex (unless overridden by an ability such as *Followup*).

---

#### Physical Battles (Autobattler Sub-Game)
Inspired by *Mechabellum*-style tactical autobattles:
- **Presentation & Engine:** Appears to unfold in real time, driven by a fully deterministic turn/tick-based simulation under the hood.
- **Core Behavior:**
  - Units begin with `HP = CON`.
  - Units move toward the nearest enemy Unit.
  - A Unit attacks the first enemy Unit that enters its **`RA`**, acting at a cadence determined by its **`DEX`** and dealing damage based on **`STR`** (mitigated by target **`AR`**).
  - By default, Units remain locked onto their current target until that target dies.
- **End Condition:** Continues until one side has no Units with `HP > 0` remaining (by default).

---

#### Mental Battles (Pooled Dice-Roller Sub-Game)
A turn-based, animated dice duel where forces pool their strength, while individual dice remain tied to their source Units:
- **Stat Pooling & Die Ownership:** All participating Units on a side pool their stats:
  - Total **`WP`** = side's hit buffer.
  - Total **`INT`** = number of 6-sided dice (`d6`) in the side's pool.
  - **Unit Attachment:** Despite being pooled together, **every die remains attached to the specific Unit that contributed it.**
- **Round Resolution:**
  1. Both sides roll all their remaining `d6` dice and sort them in **descending order**.
  2. Dice are compared **pairwise**: highest vs. highest, second-highest vs. second-highest, and so on.
  3. **Pair Outcome:**
     - Higher number scores **1 hit** against the lower number's side.
     - A tie scores **1 hit against BOTH sides**.
     - Unpaired excess dice on the side with more dice grant **no extra benefit** by default.
- **Applying Hits & Immediate Exhaustion:**
  - Hits deplete pooled **`WP`** first.
  - Once a side's `WP` reaches `0`, each subsequent hit permanently removes **1 die** from that side's pool for the remainder of the Mental Battle.
  - **Immediate Exhaustion:** The moment all dice belonging to a specific Unit are gone from the Mental Battle, **that Unit immediately becomes Exhausted** (losing all of its abilities right away—even mid-battle).
- **End Condition:** Continues until one side has **0 dice** left (by default).

---

#### Post-Battle Consequences: Banishment & Exhaustion
- **Banished (0 `HP` after a Battle):**
  - Removed from the Field immediately.
  - Unavailable for the **next** Field phase.
  - Returns to the owning player's **HQ** at the start of the Field phase *after* that (missing one full Field phase).
  - **Cleanse Effect:** Being Banished clears **Exhaustion** and removes **all** other positive and negative status effects from the Unit.
- **Exhausted (all of a Unit's dice removed in a Mental Battle):**
  - Triggers **immediately** as soon as the Unit's last die is removed during a Mental Battle.
  - The Unit remains on the Field, but **cannot participate in Contests** and **loses all of its abilities**.
  - **Persistence:** Exhaustion does **not** wear off on its own; it persists until the Unit is Banished (or cleared by a specific effect).

> **Strategic Tension:** Because Exhaustion cripples a Unit indefinitely while Banishment resets it after a 1-turn tempo loss, players may sometimes intentionally seek (or avoid) a Physical death to "wash" an Exhausted powerhouse.

---

### Contests (Objectives)
Objectives on the Field are contested during the final step of Resolution:
- Each Contest is associated with **one or more Primary Stats**.
- Eligible Units (present on the hex and not Exhausted) attempt to win the Contest.
- **Resolution:**
  - Contests typically have a **minimum threshold** to clear.
  - Among players who clear the threshold, the highest result claims the reward (if multiple players still have capable Units on the hex).
  - **Baseline Mechanic:** Roll N-sided dice based on the associated Stat(s) and sum the results (generally pairing smaller dice with Stats that Units tend to have in higher quantities to balance variance). More varied Contest mechanics are planned for future iterations.
- **Rewards:**
  - **Instant One-Offs:** Almost always include **XP**, which is shared among the winning player's participating Units.
  - **Ongoing Benefits:** Persistent advantages held until another player beats the Contest in a future Field phase.

---

### XP & Ascension
- Every Unit has an **XP threshold** required to **Ascend**. Thresholds vary dramatically across Units (e.g., cheap/fragile specialists that Ascend quickly vs. slow-scaling juggernauts).
- **Immediate Ascension:** The moment a Unit reaches its XP threshold, it **Ascends** and is **immediately removed from the Field**, entering the player's **Culmination pool**.
  - *Strategic Trade-off:* Ascending a strong Unit secures power for the Culmination endgame, but removes that Unit from the Field map right now.
- **Ascension Transformations:** Most Units enter Culmination unchanged, while certain Units **gain or even lose abilities** upon Ascending.
- **Alternative XP Paths:** While Contests are the primary XP source, some Units earn XP through alternative playstyles (e.g., *Bloodthirsty* for Physical Battle victories, *Mastermind* for Mental Battle victories).

---

## 6. Board 3: Culmination

After **13 Field phases**, the Field concludes and the **Culmination** phase begins.

### The Final Showdown
- Every player's **Ascended Units** enter one grand, decisive battle.
- **Simultaneous Hybrid Battle:** Both a **Physical Battle** and a **Mental Battle** occur **concurrently** in the same arena:
  - The Physical autobattle runs continuously on its tick/frame cadence.
  - Mental Battle dice-roll rounds fire periodically every **`X` ticks/frames** of the Physical battle.
- **Mental Battle Impact (No Instant Win):**
  - Winning the Mental Battle in Culmination does **not** outright win the game.
  - Because each die in the Mental pool is attached to an individual Ascended Unit, Units become **Exhausted immediately** as their dice are eliminated—stripping all of their abilities mid-fight while the Physical Battle continues.
  - Full Mental victory leaves the entire opposing Ascended army **Exhausted**, stripping every enemy ability and giving the victor a massive (but not automatic) swing in the Physical Battle.
- **Core Pacing & Balance Goal:**
  - The Mental cadence (`X`) must be tuned so that a Mental-dominant army cannot trivially strip all enemy abilities *before* the Physical battle meaningfully develops, **while** still giving Mental dominance enough impact to turn the tide of an otherwise losing Physical fight.

---

## 7. AI Design Principle (1v1 Beta)

- **Guiding Principle:** The beta AI does not need to play optimally, but a human player should **never look at an AI action and think *"that was obviously a dumb move."***
- Heuristic priorities will be refined iteratively during prototyping to avoid obvious blunders (e.g., walking into pointless suicide, ignoring uncontested free Objectives, or drafting completely non-functional hands).

---

## 8. Remaining Fine-Tuning & Post-Beta Roadmap

### Beta Tuning Details
1. **Die-Removal Priority in Mental Battles:** When a side takes a hit after `WP` hits `0`, how is the specific die (and therefore which Unit edges closer to Exhaustion) chosen? *(e.g., the Unit whose die lost the pairwise comparison, lowest/highest `INT` Unit first, or random?)*
2. **Physical-to-Mental Coupling in Culmination:** When an Ascended Unit dies (`0 HP`) in the Physical layer of Culmination, do its remaining dice immediately drop out of the Mental pool?
3. **Culmination Mental Cadence (`X`):** Exact tuning of how many Physical ticks elapse between Mental dice-roll rounds.

### Post-Beta / Future Iterations
1. **4–6 Player FFA Rules:** Resolving 3+ player hex collisions in both Physical (multi-faction targeting) and Mental (multi-way dice resolution) battles.
2. **Multi-Round Culmination (e.g., Best-of-3):** Introducing `Culmination → Field` backward-flowing effects once Culmination can occur more than once in a match.
3. **Expanded Contest Types & Secondary Stats:** Moving beyond baseline N-sided dice-sum Contests and adding new secondary stats beyond `RA` and `AR`.
