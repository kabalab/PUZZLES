# Puzzles

An offline site of daily and endless logic puzzles. Every puzzle is generated in your browser, so
there is no puzzle database, no server, no account and no tracking.

| Game | What you do | Notes |
| ---- | ----------- | ----- |
| **Kings** | One king in every row, column and colour region; kings never touch, not even diagonally | Custom sizes 5 to 15 |
| **Fields** | Colour every cell light or shadow so each field (a group of same-coloured cells) has exactly one number, equal to its size | Hints that explain the rule; four colour palettes; four sizes from 5x5 to 9x9 |
| **Loopy River** | Draw one closed loop that passes through every open cell, around walls and blocked cells | Hints that explain the rule; four river palettes; sizes from 5x5 to 10x10 |
| **Inkflow** | Ink some cells so the ink forms one flowing shape, with no 2x2 block, and every number lists the runs of ink around it (Tapa rules: "3 1" is a run of three and a single cell) | One ink or two (with two, each number shows its runs per colour); optional Auto-X; **Ribbon** is an endless, seamless strip of boards with the next one previewed; a gallery of your drawings |
| **Mambo** | Fill an even grid with two colours: half of each per row and column, no three in a line, unique rows and columns (Takuzu) | Four colour-pair palettes; sizes 6×6 to 12×12 |
| **Atoms** | Link numbered atoms with one or two bridges into a single network; bridges never cross (Hashi) | Four atom palettes; lattice dots; sizes 6×6 to 12×12 |

Every game has the same things:

* **Infinite levels** at four difficulties (Easy, Medium, Hard, Expert). Each difficulty keeps its
  own level counter.
* **A daily puzzle** for each difficulty (four a day; Inkflow has a separate set for each ink).
  Everyone gets the same puzzles on the same day, with no server: the day is the seed. Each daily
  keeps its own board **and its own stopwatch**, saved as you play, so you can close the browser and
  come back.
* **A daily streak** per game: a day counts when all four of that day's dailies are solved. The
  streak shows on the game's Home and Daily screens and on the hub, with the best streak kept too.
* **A hands-on tutorial** that opens on the first visit and stays on Home: small boards that teach
  one rule each, checked as you play, with Back, Next and Skip.
* **A hint system** that explains a real deduction (never a guess) and why it works, and says first
  what is wrong when something is; plus a **Reveal** button. Both can be switched off. "Warn wrong
  moves" checks your moves against the one solution and counts as help.
* **Undo and redo**, **statistics** per difficulty (completed, completed without help, best time),
  dark and light themes, and a **Settings** screen laid out the same way in every game
  (Appearance, the game's own look, Hints, Playing, Help, Data).
* **Delete all data**, per game, after asking.
* A short **research file** (`research.md` in the game's folder) that holds everything needed to
  rebuild the game.

## How the site is built

```
site/index.html ── src/main.ts ── hash router (#/kings, #/inkflow …) ── hub (src/common/hub)
                                               │
                    each game is a lazily loaded module with mount(host, shell)
                         │                                       │
                    src/kings                       src/inkflow  (+ src/fields, src/loopyRiver)
                    (its own app)                   built on src/common/gameKit
```

* `src/common/` is used by every game: seeded random numbers, the daily-seed scheme, theme,
  storage with validation, the Settings screen, bottom sheets and other small components.
* `src/common/gameKit/` is a ready-made game shell. A game supplies a **pure** description
  (`GameDefinition`: generate a puzzle from a seed, check a board, hint, reveal) and a board view;
  the kit supplies the session (undo, redo, stopwatch), saving, statistics, daily puzzles, the
  worker pool that generates puzzles off the main thread, daily streaks, and the Home, Daily, Game,
  Statistics, Rules, Tutorial and Settings screens. A game's tutorial is a list of steps, each a
  small puzzle and a goal (`src/common/gameKit/ui/tutorialScreen.ts`, on the shared
  `src/common/tutorial/`, which Kings uses too).
* Kings predates the kit and keeps its own app; its saved data keeps its original key
  (`kings.save.v1`) so nobody loses progress.

## Project layout

Every game folder has the same shape: `engine/` (pure puzzle logic: rules, generator, solver or
grader, hints), `ui/` (screens and the board view), `worker/` (puzzle generation off the main
thread), `gameDefinition.ts` or Kings' `state/`, `index.ts` (the `mount` entry the hub loads) and
`research.md`.

| Path | What is in it |
| ---- | ------------- |
| `site/` | The Vite entry page (`index.html`) |
| `public/` | Icons and king glyphs, copied into the build as they are |
| `src/common/hub/` | The hub, the hash router and the game registry |
| `src/common/gameKit/` | The shared game shell (session, store, worker pool, screens) |
| `src/common/ui/`, `src/common/utils/` | Components, theme, storage, random numbers, daily seeds, streaks |
| `src/common/tutorial/` | The step-by-step tutorial screen every game uses |
| `src/kings/` | Kings: engine, state, UI, generator worker |
| `src/inkflow/` | Inkflow: engine, UI (including the ribbon and the gallery), save data |
| `src/fields/` | Fields: engine, UI |
| `src/loopyRiver/` | Loopy River: engine, UI |
| `src/mambo/` | Mambo: engine, UI |
| `src/atoms/` | Atoms: engine, UI |
| `tests/` | Vitest suites, one folder per game plus `tests/common` |
| `scripts/sync-pages.mjs` | Copies the build into the repository root for GitHub Pages |
| `index.html`, `assets/`, `glyphs/`, … | **Generated** site, committed so GitHub Pages can serve the repository root |

## Commands

```powershell
npm install
npm run dev            # develop in a browser (http://127.0.0.1:5173)
npm run build          # type-check and build into dist/
npm run pages          # build, then copy the site into the repository root
npm run serve          # build, then serve the production site on your network
npm test               # the whole Vitest suite
npm run typecheck      # type-check only
```

## Deploy

The site is served **from the repository root**, not from `docs/`.

1. Run `npm run pages`. It type-checks, builds into `dist/`, and copies the result into the root
   (`index.html`, `assets/`, `glyphs/`, the icons and `.nojekyll`). Do not edit those files by hand:
   the source is `site/`, `public/` and `src/`.
2. Commit and push to `main`.
3. In the repository's **Settings → Pages**, choose **Deploy from a branch**, branch `main`, folder
   `/ (root)`.

Any other static host works too: serve the contents of `dist/` after `npm run build`.

## Saved data

Everything is stored in the browser (localStorage) for that address, one document per game
(`kings.save.v1`, `inkflow.save.v1`, `fields.save.v1`, `loopy.save.v1`, `mambo.save.v1`, `atoms.save.v1`) plus the theme (`puzzles.theme`). Browsers may clear site data
after a long time unused, so do not treat one browser profile as the only copy of long-term progress.
