# Mambo

Mambo is this site's two-colour Takuzu / Binairo. The name, look and code are original; only the classic rules are shared. This file records everything needed to rebuild the game.

## 1. The puzzle

An even n×n board. Every cell is one of **two colours** (never shown as 0/1).

* Each row and each column has exactly **n/2** of each colour.
* No three identical colours sit in a line horizontally or vertically.
* All rows are unique; all columns are unique.
* There is exactly one way to finish the board. Some cells start coloured (given).

## 2. Modes

* **Levels:** Easy 6×6, Medium 8×8, Hard 10×10, Expert 12×12.
* **Daily:** one puzzle per difficulty per day (seeded from the date).
* **Settings:** Appearance, Colours (four palettes), Hints, Playing, Help, Data.

## 3. Representation

* Cell value: `0` blank, `1` colour A, `2` colour B.
* Puzzle: `{ n, given[], solution[], score }`.
* Domains: bit 1 = A, bit 2 = B, `3` = either.

## 4. Rules (engine)

| Rule | What it concludes |
| --- | --- |
| `three` | Two equal colours force the third cell of a triple window to the other colour; three already equal is a contradiction. |
| `balance` | A line with n/2 of one colour forces the rest to the other. |
| `unique` | Completed lines must differ; a near-complete line cannot copy another completed line. |

## 5. Difficulty

| Difficulty | Size | Needs |
| --- | --- | --- |
| Easy | 6×6 | stage 0 only |
| Medium | 8×8 | stage 1 (uniqueness) |
| Hard | 10×10 | stage 2 probes |
| Expert | 12×12 | deeper probing |

Generation: seeded full valid board → strip givens while the tier still solves → certify uniqueness.

## 6. Interface

Tap cycles blank → A → B → blank. Drag paints. Four colour pairs (Ember, Tide, Orchid, Mono), each tuned for dark and light themes.
