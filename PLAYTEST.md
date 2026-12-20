# Playtest notes — 2026-12-20

How this was tested:
- **Match vs the AI (seed `lcjus3`):** I played Field phases 1–4 by hand, with real mouse drags, spell casts and drafting. Phases 5–8 were played with the AI controlling my side, at 4× speed.
- **Balance simulation:** a 60-match AI-vs-AI run (`npm run sim`, seed prefix `pt`).
- **Focused analysis:** a 15-match run counting Contest types, spawn locations and ongoing-holder changes.

## Fixed during this pass (clear mistakes)

| Issue | Fix |
| :-- | :-- |
| The Assembly text said kept cards "take effect immediately", but the engine only activates them after round 4. | Text corrected. |
| Each draft round made you re-click the cards you had already kept. | Last round's keeps are now pre-selected and marked "Kept last round". Stale selections can no longer carry into the next Assembly. |
| The collapsed log line revealed Contest and Battle results before their animations played. | The result line is now logged after the animation. |
| "AI now holds Monastery: +2 pooled WP in **your** Mental Battles" read as if it helped you. | Now reads "(ongoing for its holder: …)". |
| Unit cards showed raw ability ids ("loses bloodthirsty"). | Now uses the ability's display name. |
| Duplicate Passives (e.g. two War Drums) showed as separate, identical chips. | Grouped as "War Drums ×2"; the tooltip notes that effects stack. |
| The ongoing-holder dot on Objectives overlapped the Objective name. | Moved to the top of the hex. |
| An overlay with no pending playback couldn't be closed. | Close now always clears it. |

## Suspicious — plausibly unintentional, worth a design decision

1. ~~**Ongoing holds depend on resolution order.**~~ **Fixed (bug).** Mirrored pairs used to share a type, so both players could win the same type in one Contest step, and the later one kept the ongoing benefit (about 6.6 times per match). Now no two Objectives on the board share a type: initial pairs mirror positions only, and every spawn picks a type that isn't already present. Each type has exactly one Contest per phase, with both sides rolling if both are present.
2. **Contests are almost never two-sided.** 0–1% of Contests had rolls from both players, so Objectives are effectively solo puzzles. Rival Units on the same hex battle first (Battles come before Contests), and the AI avoids shared Objectives. The "highest total wins" rule almost never matters.
3. **Contest thresholds look too easy.** 86–96% of attempts succeed, Nexus included (15 of 15 attempts, ≥40). Ascension is close to guaranteed: about 10 Ascended Units per player, averaging Field phase 8.8. Mirroring and spawn rules can hand out free XP.
4. **Respawns ignore `minHqDistance`.** That rule only applies to the initial layout. About 6% of spawns land next to an HQ (seen in play: Monastery and Forge appeared next to my HQ). The mirrored copy only appears when that Objective is won, so for a phase or more one side has a free Objective at home.
5. **Field phase 1 is usually pure positioning.** Initial Objectives sit at least `minHqDistance` (3) hexes from each HQ, and most starting Units have DEX 1–3. In seed `lcjus3` every Objective was 4+ hexes away, so nothing could be contested in phase 1.
6. **The Mental phase of the Culmination may decide too much.** In 80% of Culminations a Mental round emptied one side's dice before the physical fight ended. Worth checking whether Mental is overpowering the Physical side of the Culmination.
7. **Card-presence outliers (60 games, noisy).** Skirmisher shows a 61% win rate; Acolyte and Swift Boots about 56–57%. DEX and movement may be undercosted, consistent with Contests being uncontested races. Colossus (46%) and Purify (47%) are at the bottom.
8. **Seat 1 won 55%** (33–27), and **58%** (35–25) on the same seeds after the unique-types fix. Mirrored positions now hold different types, so each match's board is slightly asymmetric. That's random per seed, but worth re-checking seat balance with a larger run (200+ matches).
9. **The draft pool is small.** Each Assembly only circulates 8 cards between the two players, so you keep seeing your own passed cards come back. That fits the Inis-style rules, but it limits choice. Duplicate Spells and Passives are common, and the Archive (keep all 4) adds more.

## UX notes (not bugs; candidates for the next polish pass)

- Late game, the side columns get long (6+ Spells and 6+ Passives) and need scrolling at 1024 px height. Consider compact icon-only chips once there are more than ~5 entries.
- A drag that moves less than 5 px counts as a click, which opens the Unit sheet. To Hold, drop the Unit on its own hex from further away, or use the Hold button in the sheet.
- The phase label in the top bar already reads "Assembly → Field N+1" while the previous phase's resolution is still playing back.
- The Spell cooldown display ("ready in 2") updates as soon as Resolve is pressed, before the cast plays back.
- While the browser tab is hidden, playback pauses because animations run on `requestAnimationFrame`. That's acceptable for a game, but a long Resolution only finishes while the page is visible.
- Dev-only: hot-reloading `controller.ts` leaves stale module instances (missing "!" marks, Orders not registering). A full page reload fixes it.
