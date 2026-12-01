# INKFLOW: research notes and reproduction plan

Everything needed to rebuild Inkflow from this file alone: the rules, how puzzles are made and
graded, how hints work, how the endless Ribbon is built and saved, how daily puzzles and the
other modes work, and what was measured.

## 0. Scope and honesty about "the original"

Inkflow is an original game inspired by a family of iPhone puzzles in which you pour ink into a
grid so that it forms one connected shape and numbers count what is around them. The brief was a
game "like Inkjoin" with these modes: a single puzzle with a difficulty choice, an endless
**Ribbon**, one-colour and multi-colour variants of both, hints and a daily puzzle.

What is known about the original comes only from the brief and from the way such puzzles are
generally built; the app's internals are not public and were not available while writing this.
So nothing here claims to reproduce the original's puzzles, numbers or generator. Where the
original's behaviour is unknown, this file says what was **designed** here instead and why. The
game has its own name and its own rule set for the "Two inks" mode (the brief asked for it to be
designed).

## 1. Rules

The board is an `n x n` grid. The player marks cells as **ink**, **empty** (a small dot) or leaves
them blank. A puzzle is solved when the ink obeys all of these:

1. **One shape.** All ink cells form a single group connected through shared sides.
2. **Numbers count groups.** A number is printed in a cell. A numbered cell is never inked. The
   number is how many separate groups of ink there are among its eight surrounding cells
   (corners included). Walking around the ring of eight cells, a group is a run of consecutive
   inked cells, and the run that wraps around the ring counts once. A 0 means no ink at all around
   it.
3. **No blocks.** No 2 x 2 square is entirely ink.
4. **Given ink.** Some cells start inked and are fixed. They are there to make the solution
   unique and are removed by the generator whenever the puzzle stays solvable without them.

### Two inks (designed here)

Two inks, A and B, are drawn together. Rules 2 and 3 stay the same, counting ink of either colour
as ink. Rule 1 becomes:

- **Each ink forms one shape.** The A cells are connected and the B cells are connected.
- **The inks never touch along a side.** An A cell and a B cell are never side neighbours. (They
  may touch at a corner.)
- At least one ink is given. Without a given ink the puzzle could never decide which colour is
  which, so every solution would have a twin with the colours swapped.

Why these rules: they keep the one-colour logic intact (connectivity and the no-block rule), add a
real interaction between the shapes (they must route around each other and cannot cross), and
stay easy to explain in one sentence: "two shapes, two colours, never side by side."

### A structural fact that makes everything cheap

A numbered cell is empty by definition, so each number is a **constraint on a fixed ring of
eight cells**, and "number of runs in a ring" depends only on which of the eight cells are inked.
That is a function of 8 bits, so it is precomputed as a table of 256 entries (`RUNS[mask]`,
`src/inkflow/engine/geometry.ts`). Every clue test is then one array lookup.

## 2. Questions the brief implies

### 2.1 How are puzzles generated?

`src/inkflow/engine/generator.ts`, driven entirely by the seed (see 2.6).

1. **Grow a solution.** A random shape (two for two inks) is grown cell by cell under the rules,
   so a valid solution always exists.
2. **Print every number.** A number goes on every empty cell, which is the most information a
   puzzle can have.
3. **Make it unique.** The solver counts solutions up to two. If the puzzle is not unique, given
   inks taken from the solution are added until it is.
4. **Remove information.** Numbers and given inks are removed in random order. A removal is kept
   only while the puzzle stays unique **and** solvable by the techniques allowed for the tier.
5. **Grade and accept.** The finished puzzle is graded; it is accepted only if its grade is
   exactly the requested difficulty. Otherwise another attempt is made.

### 2.2 How is solvability determined?

Exhaustive search with propagation (`solver.ts`). Each cell's domain is a bitmask
(`E=1, A=2, B=4`). Rules propagate; when none can act, the solver branches on a cell. It counts
solutions and stops at two, so uniqueness is proven, not assumed.

### 2.3 How are solutions validated?

`validate.ts` checks a full board against the rules from scratch: connectivity (a flood fill per
ink), the no-2x2 test, the no-side-contact test, every clue's run count. It is the single source
of truth: `isSolved`, `findConflicts` (rules visibly broken right now) and `findWrongCells` (cells that
differ from the unique solution, used only by "Warn wrong moves") are all built on the same
geometry.

### 2.4 How is difficulty determined?

By the **cheapest technique set that solves the puzzle without guessing** (`grader.ts`):

| Stage | Techniques allowed | Used for |
| --- | --- | --- |
| 0 | single-clue rules, no-block, adjacency between inks, connectivity (cut points and reachability) | Easy |
| 1 | stage 0 plus *pair* reasoning: two clues considered together (at most 12 open cells) | Medium |
| 2 | stage 1 plus a "what if" probe: assume a cell and follow the consequences to a contradiction | Hard |
| 3 | probes inside probes | counted into Expert |

A puzzle is Easy only if stage 0 solves it; Medium only if stage 1 is needed and enough; Hard if a
probe is needed. Expert is a stage 2 puzzle that also needs at least 12 points of probe work
(each probe is 1 point, each nested probe 3). Board size grows with difficulty too: 5, 6, 7 and 8
cells a side. Ribbon boards are always 6 x 6; their difficulty only changes how much is given.

### 2.5 How do the rules engine and the solver share code?

One set of rule objects (`rules.ts`): `block`, `adjacent`, `clue`, `link`, `pair`. Each takes the
domains and narrows them, reporting a contradiction when a domain empties. The grader runs them in
stages (cheap ones first), the hint engine reads which rule made progress, and the solver runs the
cheap ones between branches. That is why a hint can always name a real deduction: it is the same
deduction the grader used to rate the puzzle.

### 2.6 Seeds, determinism and daily puzzles

`generateInkPuzzle(difficulty, seed, variant)` is a pure function of its arguments. The daily
seed is `dailySeed('inkflow', difficulty, date, variantKey)`, a hash of the game, difficulty, ISO
date and ink variant, so everyone gets the same puzzle on the same day, with no server. The first
variant (one ink) is stored with an empty variant key so the hub's daily badge can count it; the
other ink is a separate daily with its own seed.

### 2.7 How are wrong moves detected?

Two separate things, as in Kings:

- **Conflicts** are always shown: a broken rule among the marks on the board (a 2x2 block, two
  inks touching, a number that is already over its count).
- **Wrong cells** (a mark that disagrees with the unique solution) are shown only when the player
  turns on "Warn wrong moves", and that counts as using help.

### 2.8 How does the hint system work?

`hints.ts`, in this order:

1. If something is wrong or in conflict, say so first (tone "warn") and point at it.
2. Otherwise the simplest rule that makes progress: no-block, then adjacency, then a single clue,
   then connectivity, then a pair of clues. The text names the clue or cells and the rule.
3. Otherwise a "what if" probe, explained as "if this cell were ink, then ... which breaks
   the number at ...".
4. Otherwise a generic fallback that points at a cell that is certain.

Every hint carries the cell and value it recommends (`answer`), and the tests check that against
the stored solution, so a hint can never recommend a wrong move. **Reveal** fixes wrong marks first,
then fills one correct cell and locks it. Using either one means the puzzle is recorded as solved
"with a little help".

The optional **assist** ("Mark empty cells") fills in the dots for cells that the no-block and
single-clue rules have already ruled out, inside the same stroke so Undo takes it back with it.

## 3. The modes

- **Puzzle.** Pick one ink or two, pick a difficulty, press Play. Levels are endless: each win
  moves to the next level of that ink and difficulty. A level in hand is saved and restored.
- **Daily.** Four puzzles a day (Easy, Medium, Hard, Expert) for each ink. Each has its own saved
  board, undo history is not kept, and the stopwatch is saved, so closing the browser mid-puzzle
  loses nothing. A solved daily reopens read-only with its time. Solving a daily does not touch
  the level statistics.
- **Ribbon.** See 4.
- **Drawings.** Every solved puzzle or ribbon board leaves its ink shape in a gallery (the latest
  120). Tap one to see it large, or remove it.

## 4. The Ribbon

An endless column of 6 x 6 boards that flow into one another.

**Linking.** The bottom row of board `k` is the top row of board `k+1`: the same ink in the same
columns, so the shape visibly continues. Which cells of that shared row are inked depends only on
the ribbon seed and `k` (`ribbon.ts`, `portRow`):

- one ink: a run of one or two inked cells at a random place;
- two inks: one cell of each ink, ink A on one side of the row and ink B on the other with a gap
  between, so the two shapes never need to cross. Which side A is on is fixed for the whole ribbon.

The shared row is given (fixed) in both boards, and its other cells are fixed empty. Because a
board's top and bottom rows depend only on `(seed, k)`, **any board can be generated on its own**,
without generating the ones before it. That is what makes a ribbon scrollable to any depth and
rebuildable from a seed.

**Saving.** A ribbon is stored as `{ seed, difficulty, current, boards }`: the seed, the index of the
board being played, and per board the player's cells, whether help was used and the time. Board
`k`'s puzzle is never stored; it is rebuilt from `(seed, k)` when the board is shown. Loading
checks that every board before `current` is marked solved, and drops the ribbon if not.
Ribbons of the two inks are separate. Statistics for ribbons are kept apart from level statistics.

**Screen.** `ui/ribbon/ribbonScreen.ts` keeps only the boards near the viewport in the page and gives the
rest empty space of the right height, so a ribbon of thousands of boards scrolls smoothly. The
board being played is always the last. When it is solved, the next board is made at once and the
view eases down to it. A bar between two boards shows the ink that flows from one to the next.

## 5. Interface notes

- A tap cycles a cell: blank, ink (then the second ink), dot, blank. A drag paints the value the
  first cell would get on cells that are blank, and a drag that starts by clearing clears marked
  cells. One drag is one undo step.
- Neighbouring cells of the same ink are drawn as one shape (the "flowing ink" setting turns that
  off for anyone who prefers separate cells).
- Four ink palettes (Ocean, Violet, Forest, Graphite), each tuned for the dark and light themes.
  The palette colours the board, the ribbon links and the drawings alike.
- Keyboard: arrows move, Enter or Space cycles, Backspace clears.
- Settings follow the same layout as every game on the site (see `src/common/ui/settingsLayout.ts`):
  Appearance, Ink colours, Hints, Playing, Help, Data.

## 6. Code map

| Path | What it holds |
| --- | --- |
| `src/inkflow/engine/` | geometry, rules, solver, grader, generator, ribbon ports, validation, hints |
| `src/inkflow/gameDefinition.ts` | the game described to the shared kit (`GameDefinition`) |
| `src/inkflow/saveData.ts` | saved ribbons, ribbon stats, gallery |
| `src/inkflow/ui/ribbon/` | the ribbon controller (state, saves) and screen (virtual scroll) |
| `src/inkflow/ui/` | board view, palettes, drawings, gallery, the game's settings and Home entries |
| `src/common/gameKit/` | the engine-independent parts every new game shares: session, store, worker pool, screens |

## 7. Measured results

Generation runs in a Web Worker (with a main-thread fallback), and one puzzle per ink and
difficulty is prefetched in the background. Measured with a timing script (since removed) on the
development machine:

| Difficulty | Board | Typical generation |
| --- | --- | --- |
| Easy | 5 x 5 | under 10 ms |
| Medium | 6 x 6 | 7 to 35 ms |
| Hard | 7 x 7 | 15 to 50 ms |
| Expert | 8 x 8 | 20 to 90 ms |

The unit tests (`tests/inkflow/`, 40 tests) cover: the 256-entry run table; every rule against a
brute-force check; propagation soundness (it never removes a value that appears in a solution);
generation of certified puzzles at every difficulty for both inks (unique, graded at the requested
tier); determinism of seeds; ribbon boards linking at their shared rows; validation; hint answers
matching the solution; reveal; assist; the shared kit store (levels, undo of a stroke, saving and
restoring, daily boards and times, hints counting against "no hints", deleting data); saved-data
parsing against garbage; and the ribbon controller (progress, saving, rebuilding from the save,
hints, separate ribbons).

A browser test (no longer kept in the repository) drove a phone-sized page with real touch: tapping
and dragging cells, undo and redo, hints, solving, the completion card, dailies and their saved
state, ribbons of both inks, scrolling back through a ribbon, reloading in the middle of one, the
settings, the gallery and deleting all data (43 checks).
