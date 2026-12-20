# Azadiad — prototype

A 1-player-vs-AI web prototype of the design in [DESIGN.md](DESIGN.md), built per [PLAN.md](PLAN.md).

## Play locally

```
npm install
npm run dev
```

Then open the printed `localhost` URL. Add `?seed=anything` to replay the same match.

## Tune the game (no code needed)

Everything balance-related lives in `data/`. With `npm run dev` running, saving a file reloads the game.

| File | What's in it |
| :-- | :-- |
| `data/cards/units.json` | Unit stats, XP to Ascend, abilities, Ascension changes, AI value |
| `data/cards/spells.json` | Spell window, cooldown/uses, targeting, effect parameters |
| `data/cards/passives.json` | Passive effects |
| `data/objectives.json` | Contest stats → die size, threshold, XP, ongoing benefit, spawn weight |
| `data/map.json` | Map radius, initial objective pairs, spacing |
| `data/tuning.json` | Phase count, copies per card, arena speeds, Culmination cadence, AI weights |

A typo shows a readable error naming the file and card. To see how a change plays out, run AI-vs-AI matches and read `sim-report.md`:

```
npm run sim -- --games 200
```

## Tests

```
npm test
```

## Deploy to GitHub Pages

`.github/workflows/deploy.yml` runs the tests, builds, and deploys on every push to `main` or `master`.

One-time setup: in the repository on GitHub, go to **Settings → Pages → Build and deployment → Source** and choose **GitHub Actions**.
