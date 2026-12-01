# KINGS: research notes and reproduction plan

Written before any code, then extended with measured results once the engine existed
(see "Measured results" at the end).

## 0. Scope and honesty about "the original"

"KINGS" is not one single product. It is the **one-star variant of Star Battle**, the same
puzzle family as LinkedIn *Queens*. At least five App Store titles implement it with identical
rules (Amaze Kings, Crux "Kings", Crown Rush, King's Crown, Crowns).

I found **no public source code and no public description of the level generator of any one
"original" KINGS app**. Where an app publishes anything (Amaze Kings advertises solver-verified
levels and a "Zen mode" that deals fresh boards), it does not publish how. So this document
does not claim to describe a specific original's internals. It records:

* what the rules are, verified across independent sources;
* the generation and grading methods that *are* publicly documented for this puzzle family
  (CrownGrid, a Queens-generator write-up, PencilGrid and Solvedle's grading docs, several
  open-source clones);
* the design I derived from them, and where I deliberately do better than the clones.

No code, assets, names or artwork were copied. The implementation is original.

## 1. Rules (verified, not assumed)

Checked against App Store listings (Crown Rush, King's Crown, Crowns), the Amaze Kings site,
Crux, and PencilGrid's Star Battle reference:

1. Exactly one king in every row.
2. Exactly one king in every column.
3. Exactly one king in every coloured region.
4. No two kings touch, **including diagonally** (all 8 neighbours are blocked).

Additional facts confirmed along the way:

* An N x N board has exactly **N regions** (PencilGrid: "An N x N grid always has N regions").
  So regions, rows and columns are three equally sized sets of "units" that each need one king.
* Regions are orthogonally connected blobs.
* Well-made puzzles have **exactly one solution** and can be solved by **pure logic, no guessing**
  (Crown Rush, King's Crown, Amaze Kings, Crowns all state this).
* There are **no timers and no lives** in the better apps. Tapping cycles
  empty -> note/mark -> king (Amaze Kings, Crux).

### A structural fact that makes everything cheap

With exactly one king per row and per column, a solution is a permutation `p` of the columns.
Two kings can only touch if they are in **consecutive rows**, and then only if their columns
differ by at most 1. So the "no touching" rule collapses to: `|p[r] - p[r+1]| >= 2`.
This is Hertzsprung's problem (OEIS A002464: 14, 90, 646, 5242, 47622, 479306 permutations for
n = 5..10). The whole search space for n = 10 is under half a million permutations *before* the
region constraint prunes it, which is why an exact solver is fast enough to run on a phone at
every size. (The unit tests verify these counts against an independent brute force.)

## 2. The nine research questions

### 2.1 How does the original generate its levels?

Not published for any specific KINGS app. For the puzzle family, the documented pipeline is the
same everywhere (CrownGrid's `puzzle-generation.md`, Tony Wu's "Designing an n-Queens Puzzle
Game", the `linkedin-queens-game` and `leaves` clones, a Hacker News description of an APL
solver/generator):

1. Generate a random valid king placement with randomised backtracking.
2. Seed one region at each king.
3. Grow the regions outwards through orthogonal neighbours until the board is covered.
4. Count solutions with a backtracking solver and keep the board only if the count is 1.

### 2.2 How are the coloured regions created and arranged?

Multi-source random growth from the king cells. Variants: per-region random expansion
probability (Wu), random adjacency-list picks (HN), random-walk growth with fix-up of orphan
cells (`linkedin-queens-game`), and boundary recolouring to reduce the solution count
(CrownGrid). Every method keeps each region connected and gives each region exactly one seed
king, so the seeded placement is always a valid solution.

### 2.3 How does it determine whether a puzzle is solvable?

By construction: step 2 above makes the seeded placement a solution. An exact solver then
*confirms* it and counts alternatives.

### 2.4 How does it ensure valid solutions?

Two independent guarantees, and the second one is rarely done by the clones:

* **Uniqueness**: a solver that counts solutions and stops at 2. CrownGrid does this with a
  region-first DFS. `linkedin-queens-game` does it only for boards of size 8 or smaller and
  *skips the check above that*, so its larger boards are not guaranteed unique. I will verify
  uniqueness at every size.
* **Logical solvability**: unique is not the same as "solvable without guessing". PencilGrid
  states that if its technique ladder "runs out of moves before the last star, the generator
  discards that grid, since only a guess could finish it". I will do the same.

### 2.5 How is difficulty determined?

Not by board size alone. The two best-documented graders both rate a puzzle by the **hardest
deduction needed to solve it**, found by running a human-style solver that always applies the
easiest technique that makes progress:

* PencilGrid: a nine-rung ladder (star neighbours, unit complete, forced star, shared
  neighbours, region-in-line, line-in-region, region set, line set, contradiction). Six rungs
  are Easy, two are Medium, one is Hard.
* Solvedle: score = sum(steps x level weight) with levels single candidate (0), cell
  elimination (0.15), two-unit confinement (1), three-unit (2.5), four-unit (4). Tiers are
  assigned by *technique rules*, not score thresholds. Their published benchmark (12,000
  attempts) shows how rare hard puzzles are on small boards: at 6x6 about 0.6% of accepted
  puzzles are Hard and none Expert; at 8x8 about 17% Hard and 2.5% Expert; at 10x10 about 31%
  Hard and 16% Expert.

Consequence for this project: difficulty is a function of required techniques; board size is
only a lever that changes how often a given tier appears. Sizes overlap between tiers.

### 2.6 Predetermined puzzles, procedural generation, or both?

Both exist in the market: Amaze Kings ships 5,350 hand-curated, solver-verified levels *and* a
Zen mode that deals fresh boards. For this project: **fully procedural**, so levels are unlimited
and no database or network is needed.

### 2.7 How does it detect incorrect king placements?

The open-source clones validate **rule conflicts live** (duplicate in row, column or region, or
two kings touching), highlight them, and treat the puzzle as complete when all N kings are placed
with no conflicts (`leaves`, `linkedin-queens-game`, `zkhan04/queens`). They do not compare
against a stored answer. Because the puzzle has a unique solution, a rule-valid full board *is*
the answer. I do the same: conflicts are outlined the moment they happen and the puzzle
completes by itself, so there is no Check button (an earlier version of this project had one,
and it only repeated what the outlines already showed).

### 2.8 How does the hint system work?

The good implementations reuse the grading solver: the Hint button reports the **easiest
technique that makes progress from the current position** (PencilGrid), or gives step-by-step
explanations (Crowns). That is the design used here: the same ladder grades puzzles and
generates hints, so hints are real deductions rather than canned text.

### 2.9 Additional rules and mechanics

* Three-state cell: empty, note (mark), king. The reference apps cycle through the states on
  every tap, so a king takes two taps with an X flashing in between, and marking a row takes
  one tap per cell. This project changes that: a tap puts or clears an X, **two quick taps**
  make a king, and **press and drag** puts X on (or clears X from) a whole run of cells, the
  way touch puzzle apps usually let you. The one-tap-at-a-time cycle is kept only for the
  keyboard and for assistive technology, which cannot do a quick double tap or a drag.
* No timers, no lives, solve at your own pace.
* Some apps auto-mark cells eliminated by a placed king (`zkhan04/queens`). Not done here, to
  keep the interface minimal and keep the logical hint meaningful.

## 3. How this project reproduces the mechanics

```
seeded RNG
  -> random king permutation (|p[r]-p[r+1]| >= 2)
  -> grow connected regions from the kings (varied sizes and shapes)
  -> exact solver counts solutions (limit 2)
       more than one? recolour a boundary cell that kills the extra solution, retry
  -> logic ladder solves it from empty with no guessing? else discard
  -> grade = hardest technique used + how many times
  -> tier == requested difficulty? shape + duplicate filters -> ship
```

### The technique ladder (shared by the grader and the hint engine)

| Level | Technique | Meaning |
| ----- | --------- | ------- |
| 0 | Propagation | A king blocks its row, column, region and 8 neighbours (free) |
| 1 | Single | A unit has exactly one open cell left |
| 2 | Basic elimination | Region confined to a line, line confined to a region, or a king here would leave a unit with no open cell |
| 3 | 2-unit set | Two regions confined to two lines (or two lines to two regions) |
| 4 | 3-unit set | Same with three units |
| 5 | Contradiction | Assume a king here; singles and basic eliminations lead to a unit with no room |
| 6 | 4-unit set | Same with four units |
| 7 | Deep contradiction | Assume a king; the consequences use 2-unit sets before failing |

Tier boundaries are calibrated from measured data (section 5), not guessed.

### Which hint comes first (`src/kings/engine/hintChoice.ts`)

The ladder says what is *possible*; a hint has to pick one thing to say. The rule is "the most
obvious first", in this order:

1. **A mistake the logic can show**: a king the player placed that the ladder rules out.
2. **A forced king**: a unit with exactly one open cell left. The hint points at the unit and
   never at the cell. Smaller units first (a region before a row, a row before a column).
3. **The easiest basic elimination.** Within one rung the techniques are ordered by how much
   thinking they take: a region lying inside one line (seen at a glance), then a line whose open
   cells all sit in one region, then "a king here would leave that unit with no spot".
4. **Two-unit sets**, then the harder rungs of the ladder in their usual order.

Inside the same technique the deduction that involves the fewest cells goes first (a 2-cell
region before a 6-cell one; a cell the player has already crossed out counts for half, since
it takes mental subtraction), then the one that leads to a forced king, then the one that rules
out more cells.

Marks the player has already made are treated as known facts as soon as they are proven, even
when other deductions are still new, because a mark can leave a unit with one open cell, which
is exactly the next thing to point at. (Before this ordering, the engine chose the deduction
that cleared the most cells, and pointed at forced kings only once every easy elimination had
been marked.)

Measured once, with a throwaway script, on the first hint for an empty board in 160 puzzles
(40 per difficulty): the old order was not offering the simplest thing available in 54 of them
(Easy 32, Medium 8, Hard 8, Expert 6); the new order does so in 8 (3, 3, 2, 0). Those 8 are
cases where it chose a technique that reads at a glance over a smaller unit that needs more
thought, which is the rule above and not an accident. Of the 40 Easy puzzles, 21 have a region
that is a single cell; the new first hint points at it ("a single cell, so a king has to go in
it"), where before such a region was the last thing the engine would mention.

### Why my design is stricter than the clones

* Uniqueness is certified at all sizes, by an exact solver, and cross-checked in tests by a
  completely separate brute-force solver.
* A board must also be solvable by the ladder (no guessing) before it is shown.
* Hints come from the same ladder, so every explanation corresponds to a real, checkable
  deduction. Tests verify every claim in every hint against the true solution.

## 4. Sources

* Rules and apps:
  [Crown Rush](https://apps.apple.com/us/app/crown-rush-kings-puzzle/id6791301922),
  [King's Crown](https://apps.apple.com/us/app/kings-crown-logic-puzzle/id6758969771),
  [Crowns](https://apps.apple.com/us/app/crowns-logic-puzzle/id6823703275),
  [Amaze Kings](https://kings.amaze-apps.com/),
  [Crux Kings](https://crux.quest/games/kings/)
* Technique ladder and grading:
  [PencilGrid how to play](https://www.pencilgrid.com/star-battle/how-to-play),
  [PencilGrid techniques](https://www.pencilgrid.com/star-battle/techniques),
  [Solvedle difficulty grading](https://solvedle.com/research/puzzle-difficulty-grading),
  [Solvedle generation benchmark](https://solvedle.com/research/star-battle-generation),
  [Daily Logic Garden strategy](https://dailylogicgarden.com/guides/star-battle-strategy/)
* Generation:
  [CrownGrid puzzle-generation.md](https://github.com/kereszteszsolt/crown-grid/blob/master/docs/puzzle-generation.md),
  [Tony Wu, Designing an n-Queens Puzzle Game](https://tonywu.info/blogs/11/),
  [linkedin-queens-game](https://github.com/malik-sohaib-dev/linkedin-queens-game),
  [leaves](https://github.com/dubiels/leaves),
  [zkhan04/queens](https://github.com/zkhan04/queens),
  [HN: Solving LinkedIn Queens with APL](https://news.ycombinator.com/item?id=44275900)
* Tooling:
  [CapMac](https://github.com/dotnetdreamer/capmac) and its
  [no-Mac iOS doc](https://github.com/dotnetdreamer/capmac/blob/main/docs/wsl-ios.md)

## 5. Measured results

All numbers below were produced by the benchmark script (no longer in the repository) on the development PC (AMD Ryzen 5 3600,
Node 24, one thread). **They are desktop numbers. Timings on the iPhone have not been measured
yet** and are recorded separately once the app runs there.

### 5.1 What a random certified board looks like at each size

"Certified" means: exactly one solution (exact solver) **and** solvable by the ladder with no
guessing. 400 certified boards per size, generated with no tier target:

| Size | ms per attempt | Certified per attempt | Easy | Medium | Hard | Expert |
| ---- | -------------- | --------------------- | ---- | ------ | ---- | ------ |
| 5x5  | 0.15 | 84.9% | 92.3% | 5.5%  | 1.8%  | 0.5%  |
| 6x6  | 0.27 | 78.3% | 81.3% | 11.3% | 6.8%  | 0.8%  |
| 7x7  | 0.54 | 74.1% | 70.0% | 15.0% | 11.8% | 3.3%  |
| 8x8  | 0.89 | 67.1% | 60.5% | 18.8% | 14.0% | 6.8%  |
| 9x9  | 2.16 | 50.0% | 48.0% | 23.0% | 21.0% | 8.0%  |
| 10x10 | 5.21 | 35.1% | 36.5% | 23.0% | 27.5% | 13.0% |

Findings that shaped the design:

* **Naive random layouts are almost never unique.** Seeding kings and growing regions at random
  gave a unique board in only 35 of 1,500 tries at 6x6, 11 at 7x7, 1 at 8x8 and 0 at 9x9. That
  is why clones skip the uniqueness check on bigger boards, and why this generator has a repair
  step (move a king of the *second* solution into a neighbouring region, which invalidates it
  without touching the intended kings). With a repair budget of 200 moves the certified rate
  above is reached. A budget of 40 gave 7.9% at 10x10 instead of 35.1%.
* **Unique implied ladder-solvable in every sampled case.** Over thousands of unique boards,
  zero were rejected for needing a guess ("unsolved 0" in every row). The ladder's
  assumption-chain rung is strong enough that no extra rungs were needed.
* **The hardest rungs almost never fire.** 4-unit sets (level 6) appeared once in 400 10x10
  boards; deep assumption chains (level 7) never. Expert therefore comes from *repeated or
  long* assumption chains and several 3-unit sets, not from level 6/7.
* **Difficulty is not a function of size.** Every size from 5x5 to 10x10 produces every tier;
  larger boards just make the harder tiers more frequent and so cheaper to find.

### 5.2 Final tier rules (`src/kings/engine/grader.ts`)

| Tier | Rule |
| ---- | ---- |
| Easy | Only singles and basic eliminations (levels 1-2) |
| Medium | Needs 2-unit sets (level 3) and the score stays below 3.5 |
| Hard | 2-unit sets with score >= 3.5, or the hardest rung is level 4 or 5 and the score is below 8 |
| Expert | Hardest rung is level 4 or higher and the score is 8 or more |

Score = sum of level weights (0, 0.15, 1, 2.5, 3.5, 4, 6 for levels 1-7) plus 0.25 per
consequence step inside an assumption chain, so a long chain counts as harder than a short one.

### 5.3 Board sizes per difficulty (`src/kings/engine/generator.ts`)

| Difficulty | Sizes (relative weight) |
| ---------- | ----------------------- |
| Easy   | 5x5 (1), 6x6 (3), 7x7 (2) |
| Medium | 6x6 (1), 7x7 (3), 8x8 (3), 9x9 (1) |
| Hard   | 7x7 (1), 8x8 (3), 9x9 (3), 10x10 (1) |
| Expert | 8x8 (2), 9x9 (3), 10x10 (3) |

The ranges overlap deliberately, so a dense 8x8 Expert is possible and a sprawling 10x10 can
still be Hard.

### 5.4 End-to-end generation (300 puzzles per difficulty)

| Difficulty | ms p50 | ms p95 | ms max | Attempts per puzzle | Avg ladder steps | Avg score | Avg hardest level |
| ---------- | ------ | ------ | ------ | ------------------- | ---------------- | --------- | ----------------- |
| Easy   | 0  | 2   | 6   | 1.5  | 5.1  | 0.8  | 1.89 |
| Medium | 4  | 25  | 43  | 7.8  | 9.8  | 2.4  | 3.00 |
| Hard   | 10 | 67  | 435 | 10.0 | 12.6 | 5.0  | 3.94 |
| Expert | 42 | 240 | 519 | 24.8 | 16.0 | 15.3 | 4.98 |

Every column that measures puzzle complexity rises monotonically from Easy to Expert, which is
the evidence that the difficulty setting changes the solving process and not merely the size.
Expert is about three times as demanding as Hard by score.

### 5.5 Custom games: any difficulty at any size

The Custom game screen lets the player choose a difficulty and a board size from 5x5 to 15x15,
all 24 combinations. The generator is simply given the size explicitly; the tier rules in 5.2
do not change, so a difficulty always means the same *techniques* and only the board varies.
Easy on 10x10 is therefore a big board that still needs only basic eliminations, and Expert on
5x5 is a tiny board that still needs long what-if chains.

Measured on this PC, 12 puzzles per combination, on the main thread (no worker):

| | 5x5 | 6x6 | 7x7 | 8x8 | 9x9 | 10x10 |
| - | --- | --- | --- | --- | --- | ----- |
| Easy   | 0 / 3 | 1 / 4 | 1 / 3 | 1 / 4 | 5 / 16 | 6 / 36 |
| Medium | 1 / 6 | 3 / 13 | 3 / 15 | 4 / 19 | 16 / 50 | 25 / 174 |
| Hard   | 3 / 12 | 3 / 9 | 9 / 25 | 7 / 38 | 18 / 85 | 38 / 173 |
| Expert | 49 / 113 | 32 / 63 | 8 / 26 | 23 / 83 | 53 / 179 | 34 / 183 |

(Median / slowest, in milliseconds.) Every combination produced certified puzzles, and the
slowest single puzzle took 183 ms. A slower CPU would stretch these roughly in proportion, as
the throttled measurements in 6.4 show; custom boards were not separately measured throttled.
Small Expert boards are slow for a different reason than big ones: few small layouts are hard
enough. Averaged over 40 puzzles, a 5x5 Expert needed about 361 candidate layouts (309 of them
rejected as too easy), a 6x6 about 107, a 7x7 about 36 and a 10x10 about 25, but each attempt on
a small board is cheap, so the total stays around 50 ms.

### 5.6 Two bugs the tests caught while building this

* The grade was first computed *before* region ids were shuffled, but the ladder scans units
  in index order, so the stored grade could differ from the grade of the board actually
  delivered. The generator now relabels first and certifies the exact board that ships.
* A fast background job could finish synchronously inside the call, so a cancel issued a
  moment later found nothing to cancel. The async generator now always yields once before
  working.

## 6. Verification results

Everything in this section was run on the development PC. Nothing here has been run on an
iPhone yet (see docs/INSTALL.md for what remains).

### 6.1 Puzzle correctness (Vitest, `npm test`, plus the heavy run `KINGS_MASS=1000`)

* **1,000 generated puzzles per difficulty (4,000 total)**, each independently certified:
  the stated solution obeys all four rules; the exact solver **and** a separate brute-force
  solver (which checks all pairs of kings, not just consecutive rows) both find exactly one
  solution; the ladder solves it with no guessing; it grades into the requested tier; regions
  are connected, there are exactly N of them, no giant region, and the layout is not a
  rotation, reflection or relabelling of any other puzzle in the sample.
* **Custom games**: for all 24 combinations of difficulty and size 5-10 (and larger custom sizes up to 15) the generator produces
  puzzles that pass the same certification (unique solution, solvable by the ladder, graded
  into the requested tier), including a 5x5 Expert that really needs expert techniques; the
  same seed gives the same puzzle at a given size. The store tests cover every combination
  being startable, a custom game having no level number and never changing any statistic (with
  or without hints), the numbered levels on either side of a custom game being undisturbed,
  and a custom game resuming as a custom game, with its settings, after the app is reopened.
* The exact solver reproduces Hertzsprung's counts (2, 14, 90, 646, 5242, 47622, 479306
  for n = 4..10), matches the brute force on 1,500 random boards (zero, one and many
  solutions) and on larger 9x9 and 10x10 boards.
* Every technique in the ladder was checked for **soundness against every consistent
  solution** on random partial boards: no deduction at any level ever eliminated a cell that
  is part of a real solution.
* Hints: for correct partial boards at all four difficulties, every claim a hint makes is
  re-derived from the literal rules by an independent naive implementation, assumption chains
  are replayed step by step, and the highlighted cells never single out a king. Following the
  hints from an empty board always reaches the full solution, at every difficulty. With a
  wrong king on the board the hints stay sound and say so.
* **Hint order** (section 3): on correct partial boards a unit with a single open cell is
  pointed at before any elimination is offered (the open cells are found with the literal
  rules by the reference implementation in `tests/kings/helpers/naive.ts`, not with the engine's own
  bitmasks); the offered elimination is at the easiest rung that still has news for the player,
  and nothing more obvious at that rung was passed over; a one-cell region is pointed out in
  plain words without naming the cell. To check that these tests can fail, the ordering was
  broken on purpose twice (forced kings moved after the eliminations; "clears the most cells"
  ranked first): each broke the matching test and nothing else.
* **Touch rules** (`tests/kings/gesture.test.ts`, 27 tests, no browser needed): a tap, the exact
  double-tap window (inclusive at 350 ms, press to press), a quick second tap on another cell
  (not a double), a drag from an empty cell / an X / a king, locked kings in every case, a
  drag never being the first half of a double tap, a second finger, interruptions, and a king
  that is taken off only when the finger lifts. In the store: one save per gesture, no redraw
  for a drag that changes nothing, and puzzles solved by double taps completing exactly as
  before (statistics included, standard and custom).
* **Delete all data** (store tests): the stored copy is gone, a fresh launch finds defaults, a
  save that was still queued does not bring it back, a puzzle that was still being generated
  is thrown away instead of starting a game, and the app keeps working afterwards.
* Reveal King: always a correct, not-yet-placed king; never repeated; the chosen king's
  "unlock" gain equals the maximum over all candidates (recomputed independently); wrong
  kings are removed only when they really block it.

### 6.2 Interface (headless Edge driven through puppeteer-core, real touch taps)

The browser suites described in 6.2 to 6.4 (end to end, layout, colour report and performance)
were used during development and are no longer kept in the repository; their results are kept
here as a record.

* End-to-end suite: **137/137 checks** against the development server and **104/104**
  against the production build. Covers placing/removing/changing kings; rule conflicts (row,
  column, region, touching) outlined live with no Check button; completion; both hints
  (no hint area while idle, the hint card never moves the board or covers a cell, and can be
  dismissed three ways); the note Reveal King leaves when it takes a wrong king away; locked
  revealed kings; the Reveal setting; difficulty switching with and without progress;
  **per-difficulty counters** (shown separately, stored separately, kept after reopening);
  **custom games** (any size, no level number, no counter ever moves, resuming after the app
  is reopened, its menu, the confirmation before replacing a puzzle in progress, 10x10 and
  5x5 extremes); Restart keeping hint flags; and closing and reopening the app (reload).
* Layout suite: **1,352/1,352 checks** across iPhone SE, 12 mini, 15 and 16 Pro Max,
  both themes, three numbered levels plus custom 5x5 and 10x10 boards, each in three states
  (idle, hint showing, note showing), plus Home, Custom game, Statistics and Settings: no
  overflow, board square and centred with no hint area while idle, a hint never moving the
  board or covering a cell, every button at least 44x44 (switches get a 66x48 hit area), cells
  at least 30 px, rendered region colours all different and distinguishable for all vision
  types, crown contrast, text contrast, and the Custom game's Start button visible without
  scrolling even on an iPhone SE.
* The same flows were also exercised in the IDE browser itself. Its panel was only 74 px
  wide, too narrow for pixel screenshots, which is why the visual checks use headless Edge.
* **Two engines.** Everything above ran on Chromium (Edge) *and* on Playwright's **WebKit 27.2**,
  the engine iOS uses: gameplay 187/187
  (189/189 on Chromium, which can also drag with a real touch), production build 151/151
  (153/153) including the Web Worker and an offline run that generates every difficulty and a
  custom board, and layout 1,392/1,392 on both. WebKit on Windows is the same engine as the
  iPhone's but not the iPhone's app container, so what only the phone can confirm is: safe
  areas on a real notch, the Worker inside the app's custom `capacitor://` scheme, native
  storage (UserDefaults), launch behaviour, and how a real finger feels on the board (the
  drag, the double-tap timing and the slider).

  Two real bugs came out of the browser suites while the touch controls were being built, both
  invisible to the unit tests. (1) The completion card appears at the instant the last king goes
  down, so the click the browser sends when the finger lifts landed on the card and pressed
  *Next level* or *Home*; the board now swallows that one click, and a test puts the last king
  directly over each button. (2) WebKit delivered that same lift to the card rather than to the
  board, which left the board believing a finger was still down and deaf to every later touch;
  the board now hears the end of a touch on the whole document and recovers from a touch whose
  lift never arrives.

### 6.3 Colour accessibility

| Measure | Dark theme | Light theme |
| ------- | ---------- | ----------- |
| Smallest difference between any two of the 10 colours, normal vision (CIEDE2000) | 24.6 | 23.3 |
| Same, worst of protanopia / deuteranopia / tritanopia | 13.9 | 9.7 |
| Crown contrast on the worst region colour (better of its two tones) | 4.62 : 1 | 4.69 : 1 |
| Weakest region colour against the board background | 2.66 : 1 | 1.15 : 1 (pastels; thick borders separate them) |

CIEDE2000 above about 10 is "obviously different". On real puzzles the arrangement step keeps
**touching** regions at 12.7 or more in the worst case (mean 15 to 19), across both themes and
all colour-vision types. Text and button labels meet WCAG AA (4.5 : 1) in both themes.

### 6.4 Performance

| Measure | This PC | CPU slowed 4x |
| ------- | ------- | ------------- |
| Production bundle load | 50 ms | 128 ms |
| A touch on a 10x10 board (press, rules, redraw, lift) | 0.20 ms median (1.5 worst) | 1.9 ms median (4.8 worst) |
| Choosing a hint (a whole game's worth, up to 10x10) | 0.2-0.4 ms median, 3.4 ms worst | not measured |
| Generate Easy / Medium / Hard / Expert, median | 1 / 3 / 15 / 35 ms | 1 / 21 / 74 / 167 ms |
| Same, 95th percentile | 5 / 21 / 141 / 341 ms | 10 / 104 / 752 / 1,607 ms |
| Same, worst of 25 | 6 / 33 / 143 / 521 ms | 19 / 151 / 792 / 2,304 ms |

Generation runs in a background Web Worker and the next level is prepared while you play, so
these times are normally invisible; Play showed a board 57 to 208 ms after the tap in the
production build (median 65 ms over 10 runs) because the puzzle was already waiting. A custom
game is generated when you press Start (see 5.5 for those times). A 4x slowdown is a
deliberately pessimistic stand-in for slower hardware. The real phone figures are still to be
measured. The hint figure covers about 800 hints: an obedient player's entire game on six
puzzles at each difficulty, plus six 10x10 Hard and six 10x10 Expert puzzles.

The touch time is about ten times lower than in the first version of this table (1.9 ms). The
earlier interface rebuilt its always-present message card after every tap; the hint card is
not touched unless a hint is showing. The figure now measures the real touch path (pointer
down and up through the gesture rules and the redraw), over 60 single taps and 30 pairs of
quick taps with both taps of a pair counted.

### 6.5 Size and footprint

Web assets: 114.1 KB uncompressed (JavaScript 80.4 KB, of which about 29 KB gzipped, plus a
14.6 KB generator worker, 17.6 KB of CSS and 1.5 KB of HTML), plus a 13 KB touch icon that is
only used by the Safari web preview. Native images (icon, launch image): 367 KB. Storage: a new
install saves 296 bytes; the worst case (a 10x10 game with every cell touched, five-digit
counters, and the full list of 200 remembered layouts that keeps puzzles from repeating) is
2.8 KB, of which 1.9 KB is that list. No network requests,
no analytics, no third-party SDKs: the only runtime dependencies are Capacitor itself and two
first-party plugins (Preferences for storage, StatusBar for the status bar colour).
