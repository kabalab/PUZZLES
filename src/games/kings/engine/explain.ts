/**
 * Turns a structured deduction into plain-language text.
 *
 * Every sentence is generated from the fields of the deduction that was actually found, so
 * an explanation cannot say something the logic did not establish. Nothing here picks cells or
 * makes decisions; it only describes.
 */
import type { Deduction, UnitRef } from './logic';

export interface NameContext {
  n: number;
  /** Display name of each region, e.g. its colour: "Blue". */
  regionNames: readonly string[];
}

export const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

export function listText(items: readonly (string | number)[]): string {
  const parts = items.map(String);
  if (parts.length <= 1) return parts.join('');
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}

/** "row 3", "column 5" or "the Blue region". */
export function unitName(u: UnitRef, ctx: NameContext): string {
  if (u.kind === 'row') return `row ${u.index + 1}`;
  if (u.kind === 'col') return `column ${u.index + 1}`;
  return `the ${ctx.regionNames[u.index]} region`;
}

/** "rows 2 and 3", "columns 1, 4 and 6" or "the Red and Blue regions". */
export function unitsName(units: readonly UnitRef[], ctx: NameContext): string {
  const first = units[0] as UnitRef;
  if (first.kind === 'region') {
    const names = units.map((u) => ctx.regionNames[u.index] as string);
    return `the ${listText(names)} region${units.length > 1 ? 's' : ''}`;
  }
  const word = first.kind === 'row' ? 'row' : 'column';
  return `${word}${units.length > 1 ? 's' : ''} ${listText(units.map((u) => u.index + 1))}`;
}

export function cellName(n: number, cell: number): string {
  return `row ${Math.floor(cell / n) + 1}, column ${(cell % n) + 1}`;
}

const NUMBER_WORDS = ['zero', 'one', 'two', 'three', 'four', 'five'];

function cantHold(targetCount: number): string {
  return targetCount === 1 ? "This cell can't hold a king." : "None of the highlighted cells can hold a king.";
}

function chainStep(d: Deduction, ctx: NameContext): string {
  switch (d.tech) {
    case 'single':
      return `${unitName(d.unit as UnitRef, ctx)} would be down to a single cell`;
    case 'regionInLine':
      return `${unitName(d.unit as UnitRef, ctx)} would be squeezed into ${unitName(d.host as UnitRef, ctx)}`;
    case 'lineInRegion':
      return `${unitName(d.unit as UnitRef, ctx)} would have to use ${unitName(d.host as UnitRef, ctx)}`;
    case 'regionSet':
      return `${unitsName(d.units as UnitRef[], ctx)} would be squeezed into ${unitsName(d.others as UnitRef[], ctx)}`;
    case 'lineSet':
      return `${unitsName(d.units as UnitRef[], ctx)} would have to use ${unitsName(d.others as UnitRef[], ctx)}`;
    case 'blockAll':
      return `some cells would be ruled out because a king there would leave ${unitName(d.unit as UnitRef, ctx)} with no spot`;
    default:
      return 'more cells would be ruled out';
  }
}

/**
 * Explain an elimination (a cell that cannot hold a king).
 * `chain` is only used for assumption-based deductions.
 */
export function explainElimination(
  d: Deduction,
  targetCount: number,
  ctx: NameContext,
  contradiction?: { chain: Deduction[]; emptied: UnitRef },
): string {
  const verdict = cantHold(targetCount);
  switch (d.tech) {
    case 'regionInLine': {
      const region = unitName(d.unit as UnitRef, ctx);
      const line = unitName(d.host as UnitRef, ctx);
      return (
        `${cap(region)} can only put its king in ${line}, since every cell it can still use is there. ` +
        `No other region can have a king in ${line}. ${verdict}`
      );
    }
    case 'lineInRegion': {
      const line = unitName(d.unit as UnitRef, ctx);
      const region = unitName(d.host as UnitRef, ctx);
      return (
        `Every cell still open in ${line} is in ${region}, so ${line}'s king will be ${region}'s king too. ` +
        `${cap(region)} can't have a king anywhere else. ${verdict}`
      );
    }
    case 'blockAll': {
      const unit = unitName(d.unit as UnitRef, ctx);
      const subject = targetCount === 1 ? 'A king here' : 'A king in any highlighted cell';
      return (
        `${subject} would leave ${unit} with no spot: every cell it could still use shares a row, column ` +
        `or region with that king, or touches it. So ${targetCount === 1 ? 'this cell' : 'those cells'} can't hold a king.`
      );
    }
    case 'regionSet': {
      const regions = unitsName(d.units as UnitRef[], ctx);
      const lines = unitsName(d.others as UnitRef[], ctx);
      const k = d.k as number;
      const all = k === 2 ? 'both' : `all ${NUMBER_WORDS[k] ?? k}`;
      return (
        `${cap(regions)} can only place their kings in ${lines}. ` +
        `Between them they need ${all} of those ${(d.others as UnitRef[])[0]?.kind === 'row' ? 'rows' : 'columns'}, so no other region can have a king there. ${verdict}`
      );
    }
    case 'lineSet': {
      const lines = unitsName(d.units as UnitRef[], ctx);
      const regions = unitsName(d.others as UnitRef[], ctx);
      const k = d.k as number;
      const all = k === 2 ? 'both' : `all ${NUMBER_WORDS[k] ?? k}`;
      return (
        `${cap(lines)} can only place their kings in ${regions}. ` +
        `They use up ${all} of those regions' kings, so those regions have no king left for any other cell. ${verdict}`
      );
    }
    case 'contradiction': {
      const emptied = contradiction?.emptied ?? (d.emptied as UnitRef);
      const chain = contradiction?.chain ?? [];
      const what = targetCount === 1 ? 'a king were placed here' : 'a king were placed in one of the highlighted cells';
      const emptiedName = unitName(emptied, ctx);
      if (chain.length === 0) {
        return `Suppose ${what}. ${cap(emptiedName)} would have no spot left for its king, which is impossible. ${verdict}`;
      }
      const shown = chain.slice(0, 2).map((c) => chainStep(c, ctx));
      const more = chain.length > 2 ? ', and more steps like these would follow' : '';
      return (
        `Suppose ${what}. ${cap(shown.join(', then '))}${more}. ` +
        `In the end, ${emptiedName} would have no spot left for its king, which is impossible. ${verdict}`
      );
    }
    default:
      return verdict;
  }
}

/** `cells` is how many cells the unit has in total (not how many are open). */
export function explainPointer(unit: UnitRef, ctx: NameContext, cells = 2): string {
  if (unit.kind === 'region' && cells === 1) {
    return `${cap(unitName(unit, ctx))} is a single cell, so a king has to go in it. Take another look at it.`;
  }
  return `${cap(unitName(unit, ctx))} has only one cell left where a king can still go. Take another look at it.`;
}

export function explainDeadEnd(unit: UnitRef, ctx: NameContext): string {
  return (
    `With the kings you've placed, ${unitName(unit, ctx)} has no cell left where a king could go. ` +
    `At least one of your kings must be in the wrong place.`
  );
}

export function explainTouch(n: number, a: number, b: number): string {
  return `The kings at ${cellName(n, a)} and ${cellName(n, b)} touch each other. Kings can't touch, not even diagonally.`;
}

export function explainTooMany(unit: UnitRef, count: number, ctx: NameContext): string {
  return `${cap(unitName(unit, ctx))} has ${count} kings, but it needs exactly one.`;
}
