import type { HintInfo } from '../../common/gameKit/gameDefinition';
import { atomName, cellName } from './geometry';
import { applyRule, propagate, ruleCross, ruleDegree, ruleForce, STAGE_1_RULES, stateFromBoard, type Change, type Rule, type State } from './rules';
import type { AtomsBoard, AtomsPuzzle } from './types';
import { corridorHintId, findConflicts, findWrongCells } from './validate';

interface Deduction {
  corridor: number;
  value: number;
  change: Change;
}

function settledValue(domain: number): number | null {
  if (domain === 1) return 0;
  if (domain === 2) return 1;
  if (domain === 4) return 2;
  return null;
}

function deductionsBy(rule: Rule, state: State, board: AtomsBoard): Deduction[] {
  const deductions: Deduction[] = [];
  const fresh = state.clone();
  rule(fresh, (change) => {
    const value = settledValue(change.domain);
    if (value === null) return;
    if (board.bridges[change.corridor] === value) return;
    if (board.bridges[change.corridor]! > 0 && value === 0) return;
    deductions.push({ corridor: change.corridor, value, change });
  });
  void applyRule;
  deductions.sort((a, b) => a.corridor - b.corridor);
  return deductions;
}

function explain(puzzle: AtomsPuzzle, deduction: Deduction): string {
  const corridor = puzzle.corridors[deduction.corridor]!;
  const from = atomName(corridor.a);
  const to = atomName(corridor.b);
  switch (deduction.change.rule) {
    case 'cross':
      return `Bridges may not cross. A bridge is required on another path that crosses the link between ${from} and ${to}, so that link must stay empty.`;
    case 'degree':
    case 'force': {
      const atom = deduction.change.reasonAtoms[0];
      const label = atom !== undefined ? `${atomName(atom)} (needs ${puzzle.atoms[atom]!.need})` : 'an atom';
      return deduction.value === 0
        ? `${label} cannot spare any more bridges on the link between ${from} and ${to}, so that link stays empty.`
        : `${label} forces ${deduction.value} bridge${deduction.value === 1 ? '' : 's'} between ${from} and ${to}.`;
    }
    default:
      return `Set ${deduction.value} bridge${deduction.value === 1 ? '' : 's'} between ${from} and ${to}.`;
  }
}

export function atomsHint(puzzle: AtomsPuzzle, board: AtomsBoard): HintInfo | null {
  const conflicts = findConflicts(puzzle, board);
  if (conflicts.length > 0) {
    return {
      text: 'Something already breaks a rule: a bridge crosses another, or an atom has more bridges than its number. Fix the marked parts first.',
      tone: 'warn',
      targets: conflicts.slice(0, 6),
      related: conflicts.slice(6),
    };
  }
  const wrong = findWrongCells(puzzle, board);
  if (wrong.length > 0) {
    return {
      text: 'A bridge does not match the solution. Clear it or change its count.',
      tone: 'warn',
      targets: [wrong[0]!],
      related: [],
    };
  }

  const state = stateFromBoard(puzzle, board.bridges);
  for (const rule of [ruleForce, ruleDegree, ruleCross] as Rule[]) {
    const deductions = deductionsBy(rule, state, board);
    const useful = deductions.find((d) => d.value > 0 || board.bridges[d.corridor] === 0);
    // prefer setting a positive bridge
    const pick = deductions.find((d) => d.value > 0) ?? useful ?? deductions[0];
    if (pick && pick.value > 0) {
      return {
        text: explain(puzzle, pick),
        tone: 'info',
        targets: [corridorHintId(puzzle, pick.corridor)],
        related: pick.change.reasonAtoms,
        answer: { cell: corridorHintId(puzzle, pick.corridor), value: 'ink' },
      };
    }
  }

  for (const corridor of state.undecided()) {
    for (const value of [0, 1, 2]) {
      if ((((state.domains[corridor] as number) >> value) & 1) === 0) continue;
      const trial = state.clone();
      trial.domains[corridor] = 1 << value;
      if (!propagate(trial, STAGE_1_RULES)) {
        const forced = value === 0 ? 1 : 0;
        // find any other allowed value that works — prefer solution
        const answer = puzzle.solution[corridor]!;
        return {
          text: `If the link between ${atomName(puzzle.corridors[corridor]!.a)} and ${atomName(puzzle.corridors[corridor]!.b)} were ${value}, a rule would break. It must be ${answer}.`,
          tone: 'info',
          targets: [corridorHintId(puzzle, corridor)],
          related: trial.failure?.cells.slice(0, 4) ?? [],
          answer: { cell: corridorHintId(puzzle, corridor), value: 'ink' },
        };
        void forced;
      }
    }
  }

  const open = board.bridges.findIndex((value, i) => value !== puzzle.solution[i]);
  if (open < 0) return null;
  const corridor = puzzle.corridors[open]!;
  return {
    text: `Look at the link between ${atomName(corridor.a)} at ${cellName(puzzle.atoms[corridor.a]!.cell, puzzle.n)} and ${atomName(corridor.b)}. It needs a longer chain of thought.`,
    tone: 'info',
    targets: [corridorHintId(puzzle, open)],
    related: [corridor.a, corridor.b],
  };
}

export function atomsReveal(puzzle: AtomsPuzzle, board: AtomsBoard): { board: AtomsBoard; cells: number[] } | null {
  for (let c = 0; c < board.bridges.length; c++) {
    if (board.bridges[c]! !== 0 && board.bridges[c] !== puzzle.solution[c]) {
      const bridges = board.bridges.slice();
      bridges[c] = puzzle.solution[c]!;
      return { board: { bridges }, cells: [corridorHintId(puzzle, c)] };
    }
  }
  for (let c = 0; c < board.bridges.length; c++) {
    if (board.bridges[c] !== puzzle.solution[c]) {
      const bridges = board.bridges.slice();
      bridges[c] = puzzle.solution[c]!;
      return { board: { bridges }, cells: [corridorHintId(puzzle, c)] };
    }
  }
  return null;
}
