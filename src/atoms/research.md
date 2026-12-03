# Atoms

Atoms is this site's Hashiwokakero (Bridges) puzzle. The name, look and code are original. This file records everything needed to rebuild the game.

## 1. The puzzle

Atoms sit on an n×n lattice. Empty cells are open space.

* Draw **1 or 2 bridges** between orthogonally aligned atoms with a clear straight path.
* Bridges never cross.
* Each atom’s number equals the number of bridge ends that touch it.
* The graph of atoms and bridges is **one connected network**.
* There is exactly one solution.

## 2. Modes

* **Levels:** Easy 6×6, Medium 8×8, Hard 10×10, Expert 12×12 (atom counts scale with difficulty).
* **Daily:** one puzzle per difficulty per day.
* **Settings:** Appearance, Atoms colours (four palettes), lattice dots, Hints, Playing, Help, Data.

## 3. Representation

* `atoms[]`: `{ cell, need }`
* `corridors[]`: `{ a, b, dir, path[] }` candidate links
* Board / solution: bridge multiplicity 0–2 per corridor

## 4. Rules

| Rule | Effect |
| --- | --- |
| `cross` | A required bridge forces every crossing corridor to 0 |
| `degree` | Incident domains stay compatible with each atom’s need |
| `force` | When max (or min) remaining equals the need, force those values |

## 5. Generation

Place atoms → non-crossing spanning tree (+ optional extras) → numbers from degrees → certify uniqueness with DFS → grade by probe depth. Generator version 3: layouts must span at least 3 rows and 3 columns (no vertical/horizontal line puzzles); hard/expert use a 2D lattice fallback.
