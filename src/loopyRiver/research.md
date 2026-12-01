# Loopy River

Loopy River is this site's version of the "draw one loop through every cell" family of puzzles, in the style of the Loopy River game on inkwellgames.com: a grid with walls and blocked cells, one closed loop, one hint button. The name, look and code are original. This file records everything needed to build the game again from scratch.

## 1. The puzzle

An n x n board. Some cells are **blocked**; the rest are **open**. Between some pairs of neighbouring open cells there is a **wall**.

* Draw a **single closed loop** that passes through **every open cell exactly once**.
* The loop moves between neighbouring cells, centre to centre (up, down, left, right).
* It never enters a blocked cell and never crosses a wall.
* There is exactly one such loop.

That is a Hamiltonian cycle on the graph whose vertices are the open cells and whose edges are the neighbouring pairs without a wall. The puzzle is the graph; there are no numbers.

Facts that drive generation and solving:

* A grid is bipartite (colour the cells like a chessboard). A cycle alternates colours, so the open cells must contain as many cells of each colour. On an odd board, one more cell of the corner colour must be blocked than of the other colour. Generation uses this to choose blocked cells.
* Every open cell needs at least two usable edges, so a blocked cell can never leave a neighbour with fewer than two open neighbours.
* The graph of possible edges must stay connected, and no single cell may be the only link between two parts of it (a cycle through all cells cannot have such a cut cell).

## 2. Modes on this site

* **Levels:** endless. Pick a difficulty (Easy 5x5, Medium 6x6, Hard 8x8, Expert 10x10). Each level is a seed; "Next puzzle" draws a fresh seed.
* **Daily:** one puzzle per difficulty per day, seeded by a hash of the date, the game and the difficulty. Each daily keeps its own board, its own stopwatch (saved while you play and across restarts) and its own result.
* **Hint, Reveal, Warn on wrong, Cross finished cells:** see section 6.
* **Settings:** the same set as Kings (Appearance, game style, Hints, Playing, Help, Data), plus a River group (four river colours, and a switch for the dots in the middle of cells).

## 3. Representation

* Cells are numbered row by row. Edges are numbered **horizontal first** (row by row, between a cell and the one on its right: `r*(n-1)+c`), then **vertical** (between a cell and the one below: `n*(n-1) + r*n + c`). There are `2n(n-1)` edges.
* A puzzle is `{ n, blocked[], walls[], solution[] }`; `blocked` has one entry per cell, `walls` and `solution` one per edge. Walls are never stored next to blocked cells.
* A board is one value per edge: blank, line, cross. A cross says "the loop does not use this edge" and is purely the player's note.
* A solver state has one value per edge: ON, OFF, UNKNOWN. Walls and edges next to blocked cells start OFF.
* Hints and conflict markers point at cells and edges with one number: ids below `n*n` are cells, ids from `n*n` up are edges (id - n*n).

## 4. Solving rules (the engine)

All rules narrow edges and say why. They live in `src/loopyRiver/engine/rules.ts`.

| Rule | What it concludes |
| --- | --- |
| `full` | A cell that already has two lines: every other edge around it is OFF. |
| `forced` | A cell whose lines plus open edges number exactly two: all its open edges are ON. (Fewer than two is a contradiction, more than two lines too.) |
| `loop` | The two ends of a path may not be joined by an edge while there are cells outside the path: that would close a small loop. The edge is OFF. A closed circuit that does not cover every cell is a contradiction. |
| `connect` | (contradiction test) the cells must stay connected through the edges that are not OFF. |
| `cut` | (contradiction test, deeper) no single cell may be the only link between two parts of the board: the loop could not pass through it twice. |

Engineering points that mattered:

1. **Rules work from a snapshot.** A rule reports everything it finds, and `applyRule` applies it all at once. Applying changes while a rule is still scanning corrupts what it computed first. (The same lesson as in Fields.)
2. **Contradictions are first-class.** `propagate` returns false when any rule or test finds a contradiction; "what if" depends on that.

## 5. Difficulty (grading) and generation

The grader (`grader.ts`) counts which techniques a puzzle needs:

* **Stage 0:** `full`, `forced`, `loop` and the connectivity test.
* **Stage 1:** "what if": try an edge as a line or as a cross, run the rules, and if they break, it is the other value. The number of edges settled this way is the *probe count*.
* **Stage 2:** the same with the deeper cut-cell test.
* **Stage 3:** a probe inside a probe.

Measured fact: puzzles of this kind are almost never helped by stages 2 and 3 once stage 1 is allowed, so difficulty is set by **size** and by **how many edges need a probe**:

| Difficulty | Size | Blocked cells | Made so that |
| --- | --- | --- | --- |
| Easy | 5x5 | 1 to 3 | stage 0 only (no probing) |
| Medium | 6x6 | 1 to 4 | needs probing, at most 16 probed edges |
| Hard | 8x8 | 0 to 3 | 20 to 59 probed edges |
| Expert | 10x10 | 0 to 4 | 55 or more probed edges |

Generation (`generator.ts`), all driven by one seeded RNG so a seed always gives the same puzzle:

1. **Blocked cells** are chosen by chessboard colour so that a loop can exist (section 1), with retries if a cell would be left with fewer than two open neighbours.
2. **A random loop** through every open cell is found with the exact solver using random choices (about a millisecond for 5x5, 6 ms for 10x10).
3. **Walls everywhere the loop does not go.** The puzzle is then certainly unique.
4. **Thin the walls.** In random order, take each wall away and keep the removal only if the puzzle is still solved by the techniques of the tier (so thinner walls make harder puzzles, monotonically, and one pass is enough).
5. A few walls are put back if fewer than `n` remain, so a puzzle never looks empty (more walls never make a puzzle harder).
6. **Accept** only if the grade matches the tier, then **certify uniqueness** with the exhaustive search (at most two loops are looked for).

Measured on the development machine: Easy takes a couple of milliseconds, Medium about 0.1 s, Hard about 0.05 s and Expert about 0.35 s on average. Generation runs in a Web Worker, with a main-thread fallback; the next level is prepared in the background.

## 6. Hints

A hint is always a real deduction made by the same rules the grader uses, so it is never a guess and it names exactly one edge.

1. If a cell has three lines, a closed loop leaves cells out, or a cell can no longer get two lines, warn, say what is wrong and which rule it breaks ("Every cell has exactly two pipes, one in and one out, but the cell at row 2, column 3 has three. Remove one of them."), and highlight the cells.
2. If a line or cross disagrees with the solution, warn about that edge.
3. Otherwise find a **pipe** to draw rather than a cross: the crosses that follow from the board (a full cell, a loop that would close too soon) are worked out quietly, without being placed, until some cell is left with exactly the sides it needs. The hint names that pipe and says why each other side of the cell is closed ("above it is the edge of the board, to its left is a wall, the side below it is crossed out..."). The pipe it names is drawn faintly on the board (a ghost pipe) along with the pulse, the cells that explain it are ringed, and everything else dims.
4. If no pipe follows that way, "what if": leave an edge out, follow the rules, and explain where it breaks ("some cells would be cut off from the rest of the board").
5. Only then a cross that a rule gives directly (`full`, `forced`, `loop`), then "what if" either way.
6. Failing that, name an edge and say it needs a longer chain.

**Reveal** fixes the first wrong edge (a wrong line becomes a cross, a wrong cross becomes a line), otherwise sets the edge the hint names. Using a hint or reveal means the puzzle is recorded as solved with help.

**Cross finished cells** (optional): after each stroke, every open side of a cell that already has two lines is crossed. One look, no chains.

## 7. Interface

* The board is one SVG. The loop is drawn as a river (a thick stroke with a light streak). Walls are thick bars on the cell borders, blocked cells are dark with a small mark, open cells carry a small dot (optional).
* **Drag** from cell to cell to draw. The finger's path is sampled so a quick swipe still visits every cell. A swipe that starts on an existing line erases lines instead. Dragging back over the edge just drawn takes it away. One stroke is one undo step. A swipe through a wall or a blocked cell draws nothing there.
* **Tap** beside a cell (outside the middle fifth) to put a cross on that edge; tap again to clear it. A tap in the middle does nothing.
* Keyboard: arrows move, Shift+arrow draws or erases the line to that neighbour, Alt+arrow crosses it.
* Four river palettes (Stream, Jade, Sunset, Violet), each tuned for dark and light themes, applied as CSS variables so the Home tile and the completion card follow the choice. The completion card shows the finished loop.

## 8. Verification

* **Brute-force oracle** (`tests/loopyRiver/engine.test.ts`): on random 4x4 and 5x5 boards with random walls and blocked cells, a plain search enumerates every loop; the exact solver must find exactly those; no rule (alone, or all together with and without the deep test, from any partly-known state taken from a real loop) may contradict a real loop; a puzzle the grader solves must have exactly one loop.
* **Generation** (`tests/loopyRiver/game.test.ts`): per difficulty, puzzles parse, are unique, have the right size and grade, have walls only between open cells, give every open cell exactly two loop edges, and are deterministic for a seed.
* **Hints:** for every difficulty a puzzle is solved using nothing but hints; each hint's answer is checked against the solution; a wrong mark is warned about before anything else; nothing is offered on a solved board.
* **Kit behaviour:** levels, stats, undo of a stroke, save and restore, one daily per difficulty with board and time kept, solved dailies counted on the hub.
* **Browser** (checked by hand during development; the browser test scripts are no longer kept in the repository): swipes, undo and redo of a stroke, dragging back, taps for crosses, hint card, warnings, solving, daily, settings, reload and delete on a phone-sized browser.
