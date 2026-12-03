import { crossingTable, incidentTable } from './geometry';
import type { AtomsBoard, AtomsPuzzle } from './types';

export function degreeOf(puzzle: AtomsPuzzle, bridges: ArrayLike<number>, atomIndex: number): number {
  let degree = 0;
  for (let c = 0; c < puzzle.corridors.length; c++) {
    const corridor = puzzle.corridors[c]!;
    if (corridor.a === atomIndex || corridor.b === atomIndex) degree += bridges[c] as number;
  }
  return degree;
}

export function isConnected(puzzle: AtomsPuzzle, bridges: ArrayLike<number>): boolean {
  const atomCount = puzzle.atoms.length;
  if (atomCount <= 1) return true;
  const seen = new Uint8Array(atomCount);
  const stack = [0];
  seen[0] = 1;
  let found = 1;
  while (stack.length > 0) {
    const atom = stack.pop()!;
    for (let c = 0; c < puzzle.corridors.length; c++) {
      if ((bridges[c] as number) <= 0) continue;
      const corridor = puzzle.corridors[c]!;
      const other = corridor.a === atom ? corridor.b : corridor.b === atom ? corridor.a : -1;
      if (other < 0 || seen[other]) continue;
      seen[other] = 1;
      found++;
      stack.push(other);
    }
  }
  return found === atomCount;
}

export function satisfiesRules(puzzle: AtomsPuzzle, bridges: ArrayLike<number>): boolean {
  if (bridges.length !== puzzle.corridors.length) return false;
  for (let c = 0; c < bridges.length; c++) {
    const value = bridges[c] as number;
    if (value < 0 || value > 2) return false;
  }
  const crossings = crossingTable(puzzle.corridors);
  for (let c = 0; c < bridges.length; c++) {
    if ((bridges[c] as number) <= 0) continue;
    for (const other of crossings[c]!) if ((bridges[other] as number) > 0) return false;
  }
  for (let a = 0; a < puzzle.atoms.length; a++) {
    if (degreeOf(puzzle, bridges, a) !== puzzle.atoms[a]!.need) return false;
  }
  return isConnected(puzzle, bridges);
}

export const isSolved = (puzzle: AtomsPuzzle, board: AtomsBoard): boolean => satisfiesRules(puzzle, board.bridges);

/** Hint targets: corridor ids are offset by atomCount so cells and corridors share one id space. */
export function corridorHintId(puzzle: AtomsPuzzle, corridor: number): number {
  return puzzle.atoms.length + corridor;
}

export function findConflicts(puzzle: AtomsPuzzle, board: AtomsBoard): number[] {
  const bad = new Set<number>();
  const crossings = crossingTable(puzzle.corridors);
  for (let c = 0; c < board.bridges.length; c++) {
    if ((board.bridges[c] as number) <= 0) continue;
    for (const other of crossings[c]!) {
      if ((board.bridges[other] as number) > 0) {
        bad.add(corridorHintId(puzzle, c));
        bad.add(corridorHintId(puzzle, other));
      }
    }
  }
  for (let a = 0; a < puzzle.atoms.length; a++) {
    if (degreeOf(puzzle, board.bridges, a) > puzzle.atoms[a]!.need) bad.add(a);
  }
  return Array.from(bad).sort((x, y) => x - y);
}

export function findWrongCells(puzzle: AtomsPuzzle, board: AtomsBoard): number[] {
  const wrong: number[] = [];
  for (let c = 0; c < board.bridges.length; c++) {
    const value = board.bridges[c] as number;
    if (value !== 0 && value !== (puzzle.solution[c] as number)) wrong.push(corridorHintId(puzzle, c));
  }
  return wrong;
}

export function hasProgress(_puzzle: AtomsPuzzle, board: AtomsBoard): boolean {
  return board.bridges.some((value) => value !== 0);
}

export { incidentTable };
