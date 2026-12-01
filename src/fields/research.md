# Fields

Fields is this site's version of the two-colour region puzzle sold in the App Store as *Light & Shadow*. The name, the look and all the code are original; only the idea of the puzzle (which is a close cousin of several classic pencil puzzles, see below) is shared. This file records everything needed to build the game again from scratch.

## 1. The puzzle

A square board. Every cell is either **light** or **shadow**. Cells of the same colour that touch along a side form a **field**.

* Every field contains exactly **one number**, and the number is the **size of the field** (how many cells it has).
* A number's cell always starts coloured (the number tells you its colour). A few plain cells may start coloured as well.
* There is exactly one way to finish the board.

Consequences that drive all of the solving:

* Two fields of the same colour never share a side (they would be one field). Around a field, along its whole edge, there are cells of the other colour or the border of the board.
* Light numbers add up to the number of light cells; shadow numbers add up to the number of shadow cells.
* A coloured cell that belongs to no numbered field yet must still reach one: a group without a number is not allowed to stay that way.

Related puzzles (for context, none are copied): Nurikabe (one connected sea, islands with one number), LITS, Fillomino (regions the size of a number, but with many colours), Statue Park. Fields is closest to Fillomino reduced to two colours with one number per region.

## 2. Modes on this site

* **Levels:** endless. Pick a difficulty (Easy 5x5, Medium 6x6, Hard 8x8, Expert 9x9). Each level is a seed; "Next puzzle" draws a fresh seed.
* **Daily:** one puzzle per difficulty per day. The seed is a hash of the date, the game and the difficulty, so everyone gets the same puzzle. Each daily keeps its own board, its own stopwatch (time spent, saved while you play and across restarts) and its own result.
* **Hints / Reveal / Warn on wrong / Surround finished fields:** see section 6.
* **Settings:** the same set as Kings (Appearance, game style, Hints, Playing, Help, Data), plus a Colours group (four palettes, and "Fade finished fields").

## 3. Representation

* Cell value on a board: `0` blank, `1` light, `2` shadow.
* A **domain** per cell is a bit set where each colour is its own bit: `1` light, `2` shadow, `3` either. A cell with domain `1` or `2` is decided.
* A puzzle is `{ n, clues[], given[], solution[] }`. `clues[i]` is the field size when cell `i` has a number (else `-1`); `given[i]` is the starting colour (`0` for none). Every numbered cell is given. `solution` is stored in the puzzle so a daily can be shown again and hints can be checked.

## 4. Solving rules (the engine)

All rules narrow domains and say why. They live in `src/fields/engine/rules.ts`.

| Rule | What it concludes |
| --- | --- |
| `done` | A known field with exactly its number's worth of cells is finished: every open cell next to it is the other colour. (Too many cells, or two numbers, is a contradiction.) |
| `merge` | An open cell that would join two numbered fields, or join a field to enough cells to exceed its number, cannot have that colour. |
| `extend` | A field that is short of cells and has exactly one open neighbour must grow into it. A group without a number whose only way out is one cell must go through it. |
| `reach` | A cell that no numbered field of a colour can reach (counting how far its number lets it grow, and refusing to pass next to a different number) cannot be that colour. |
| `count` | The numbers of a colour add up to its cell count. When the cells already that colour reach the total, all others are the other colour; when only that many cells can still be that colour, all of them are. |
| `cut` | If excluding a cell leaves a field unable to reach its size, the cell belongs to that field. |

Two engineering points that matter (both found by tests, see section 8):

1. **Rules work from a snapshot.** A rule looks at the board as it was when it started, reports everything it found, and the changes are applied together (`applyRule`). Applying one change while the rule is still scanning corrupts the field lists it computed first, and produced false contradictions.
2. **Soundness over cleverness.** Reach and cut use lower bounds (distance counts one per cell), so they can only fail to conclude, never conclude wrongly.

## 5. Difficulty (grading) and generation

Grading counts which techniques a puzzle needs, with a human-style solver in `grader.ts`:

* **Stage 0:** `done`, `merge`, `extend`, `reach`.
* **Stage 1:** adds `count` and `cut`.
* **Stage 2:** "what if": tentatively colour one open cell, run stage 1, and if it breaks, the cell is the other colour. The number of such probes is recorded.
* **Stage 3:** a probe inside a probe.

Tiers:

| Difficulty | Size | Made so that it needs |
| --- | --- | --- |
| Easy | 5x5 | stage 0 only |
| Medium | 6x6 | stage 1 |
| Hard | 8x8 | stage 2, fewer than 30 probes |
| Expert | 9x9 | stage 2 with 30 or more probes |

Generation (`generator.ts`), all driven by one seeded RNG so a seed always gives the same puzzle:

1. **Board.** Random noise, then a local search flips cells (mostly inside fields that are too large or one-cell fields) until every field is within the tier's size cap and there are enough fields and few enough one-cell fields. Plain smoothing was tried first and failed: random boards of this size percolate into one huge field, so almost every board broke the caps.
2. **Numbers.** One number per field at a random cell of it, equal to the field's size.
3. **Repair.** If the grader cannot finish the puzzle with the techniques the tier allows, colour a plain undecided cell (taken from the solution) and try again.
4. **Reduce.** Take those extra coloured cells away again in random order, keeping each removal only while the puzzle is still solvable with the tier's techniques.
5. **Accept** only if the grade matches the tier, then **certify uniqueness** with an exhaustive depth-first solver (`solver.ts`) that finds at most two solutions. Rejected boards are counted (`attemptStats`) so tuning is measurable.

Measured on the development machine: Easy and Medium take a few milliseconds, Hard around 0.4 s on average and Expert around 1 s (worst cases about 2 s). Generation runs in a Web Worker, with a main-thread fallback, and the next level is prepared in the background.

## 6. Hints

A hint is always a real deduction made by the same rules the grader uses, so it is never a guess and it names exactly one cell.

1. If a field already breaks a rule (too many cells, two numbers, shut in too small), warn, say which rule it breaks and why, and highlight it.
2. If a coloured cell disagrees with the solution, warn about that cell.
3. Otherwise report the simplest rule that settles a cell the player has not coloured, in order `done`, `merge`, `extend`, `reach`, `count`, `cut`. The sentence states the rule behind the step before applying it ("A field is exactly as big as its number. The 1 at row 2, column 3 already has all 1 cell, so its field is finished and cannot grow: every cell touching it ... must be the other colour"), so the player learns the technique and not only the move. The target is outlined, the cells that explain it are lightly marked and everything else dims.
4. If no rule applies, "what if": try a cell one way, follow the rules, and explain where it breaks.
5. Failing that, name a cell and say it needs a longer chain.

**Reveal** fixes the first wrong cell, otherwise colours the cell the hint names. Using a hint or reveal means the puzzle is recorded as solved with help.

**Surround finished fields** (optional): after each move, every open cell touching a field that already has its number of cells is coloured the other colour. One look, no chains.

## 7. Interface

* Tap a cell: blank, light, shadow, blank. Drag: the first cell's new value paints across blank cells (or clears if the stroke started by clearing); one stroke is one undo step.
* Numbered and given cells are locked (given cells show a small pin).
* A field that has exactly its number of cells fades its number ("Fade finished fields").
* Four palettes (Dusk, Meadow, Rose, Mono), each tuned for both the dark and the light page theme, applied as CSS variables so the Home tile and the completion card follow the choice. The completion card shows the finished board as a picture.
* Keyboard: arrows move, Enter or Space cycles, Backspace clears.

## 8. Verification

* **Brute-force oracle** (`tests/fields/engine.test.ts`): on random 4x4 puzzles every colouring is enumerated; no rule (alone, or all together, from any partly-known state taken from a real solution) may remove a colour a valid solution uses; the exact solver must find exactly the brute-force solutions; a puzzle the grader calls solved must have exactly one solution. This caught the snapshot bug in section 4.
* **Generation** (`tests/fields/game.test.ts`): per difficulty, puzzles parse, are unique, have the right size and grade, put one number in every field, and are deterministic for a seed.
* **Hints:** for every difficulty a puzzle is solved using nothing but hints; each hint's answer is checked against the solution and a hint always settles a blank cell.
* **Kit behaviour:** levels, stats, undo of a stroke, save and restore, one daily per difficulty with board and time kept, solved dailies counted on the hub.
* **Browser** (checked by hand during development; the browser test scripts are no longer kept in the repository): taps, drags, undo, hint card, warnings, solving, daily, settings, reload and delete on a phone-sized browser.
