# Puzzles

An offline site of daily and endless logic puzzles. Every puzzle is generated in your browser, so
there is no puzzle database, no server, no account and no tracking.

| Game | What you do | Notes |
| ---- | ----------- | ----- |
| **Kings** | One king in every row, column and colour region; kings never touch, not even diagonally | Custom sizes 5 to 15 |
| **Fields** | Colour every cell light or shadow so each field (a group of same-coloured cells) has exactly one number, equal to its size | Hints that explain the rule; four colour palettes; four sizes from 5x5 to 9x9 |
| **Loopy River** | Draw one closed loop that passes through every open cell, around walls and blocked cells | Hints that explain the rule; four river palettes; sizes from 5x5 to 10x10 |
| **Inkflow** | Ink some cells so the ink forms one flowing shape and every number counts the groups of ink around it | One ink or two; **Ribbon** is an endless chain of linked boards; a gallery of your drawings |

Every game has the same things:

* **Infinite levels** at four difficulties (Easy, Medium, Hard, Expert). Each difficulty keeps its
  own level counter.
* **A daily puzzle** for each difficulty (four a day; Inkflow has a separate set for each ink).
  Everyone gets the same puzzles on the same day, with no server: the day is the seed. Each daily
  keeps its own board **and its own stopwatch**, saved as you play, so you can close the browser and
  come back.
* **A hint system** that explains a real deduction (never a guess), plus a **Reveal** button. Both
  can be switched off. "Warn wrong moves" checks your moves against the one solution and counts as
  help.
* **Undo and redo**, **statistics** per difficulty (completed, completed without help, best time),
  dark and light themes, and a **Settings** screen laid out the same way in every game
  (Appearance, the game's own look, Hints, Playing, Help, Data).
* **Delete all data**, per game, after asking.
* A short **research file** in `research/` that holds everything needed to rebuild the game.

## How the site is built

```
site/index.html ── src/main.ts ── hash router (#/kings, #/inkflow …) ── hub (src/shell)
                                               │
                    each game is a lazily loaded module with mount(host, shell)
                         │                                       │
              src/games/kings                       src/games/inkflow  (+ fields, loopy)
              (its own app)                         built on src/kit
```

* `src/shared/` is used by every game: seeded random numbers, the daily-seed scheme, theme,
  storage with validation, the Settings screen, bottom sheets and other small components.
* `src/kit/` is a ready-made game shell for new games. A game supplies a **pure** description
  (`GameDef`: generate a puzzle from a seed, check a board, hint, reveal) and a board view; the kit
  supplies the session (undo, redo, stopwatch), saving, statistics, daily puzzles, the worker pool
  that generates puzzles off the main thread, and the Home, Daily, Game, Statistics, Rules and
  Settings screens.
* Kings predates the kit and keeps its own app; its saved data keeps its original key
  (`kings.save.v1`) so nobody loses progress.

## Project layout

| Path | What is in it |
| ---- | ------------- |
| `site/` | The Vite entry page (`index.html`, icons) |
| `src/shell/` | The hub, the hash router and the game registry |
| `src/shared/` | Code every game uses (see above) |
| `src/kit/` | The shared game shell (session, store, worker pool, screens) |
| `src/games/kings/` | Kings: engine, state, theme, UI, generator worker |
| `src/games/inkflow/` | Inkflow: engine, ribbon, UI |
| `src/games/fields/` | Fields: engine, rules, grader, UI |
| `src/games/loopy/` | Loopy River: engine, rules, grader, UI |
| `research/` | One research file per game: rules, generation, grading, hints, measurements |
| `tests/` | Vitest suites for every game and the kit |
| `scripts/` | Benchmarks, the icon generator, the Pages sync, and the browser QA suites (`scripts/qa`) |
| `index.html`, `assets/`, `glyphs/`, … | **Generated** site, committed so GitHub Pages can serve the repository root |

## Commands

```powershell
npm install
npm run dev            # develop in a browser (http://127.0.0.1:5173)
npm run build          # type-check and build into dist/
npm run pages          # build, then copy the site into the repository root
npm run serve          # build, then serve the production site on your network
npm test               # the whole Vitest suite

npm run bench          # Kings tier distribution and generation timings
npm run check:palette  # Kings colour accessibility report

# browser QA (needs `npm run dev` running)
node scripts/qa/e2e.mjs        # Kings gameplay end to end
node scripts/qa/inkflow.mjs    # Inkflow end to end (levels, dailies, ribbon, gallery, settings)
node scripts/qa/fields.mjs     # Fields end to end (levels, hints, dailies, settings)
node scripts/qa/loopy.mjs      # Loopy River end to end (swipes, taps, hints, dailies, settings)
node scripts/qa/layout.mjs     # layout on phone and desktop sizes x themes
node scripts/qa/perf.mjs       # startup, tap latency and generation time

# the same browser suites on WebKit instead of Edge
$env:QA_ENGINE='webkit'; node scripts/qa/e2e.mjs
```

## Deploy

The site is served **from the repository root**, not from `docs/`.

1. Run `npm run pages`. It type-checks, builds into `dist/`, and copies the result into the root
   (`index.html`, `assets/`, `glyphs/`, the icons and `.nojekyll`). Do not edit those files by hand:
   the source is `site/` and `src/`.
2. Commit and push to `main`.
3. In the repository's **Settings → Pages**, choose **Deploy from a branch**, branch `main`, folder
   `/ (root)`.

Any other static host works too: serve the contents of `dist/` after `npm run build`.

## Saved data

Everything is stored in the browser (localStorage) for that address, one document per game
(`kings.save.v1`, `inkflow.save.v1`, `fields.save.v1`, `loopy.save.v1`) plus the theme (`puzzles.theme`). Browsers may clear site data
after a long time unused, so do not treat one browser profile as the only copy of long-term progress.
