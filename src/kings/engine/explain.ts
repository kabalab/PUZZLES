/**
 * Turns a structured deduction into plain-language text.
 *
 * Every sentence is generated from the fields of the deduction that was actually found, so
 * an explanation cannot say something the logic did not establish. Nothing here picks cells or
 * makes decisions; it only describes.
 */
import type { Deduction } from './deduction';
import type { UnitRef } from './unitGeometry';

export interface NameContext {
  size: number;
  /** Display name of each region, e.g. its colour: "Blue". */
  regionNames: readonly string[];
}

export const cap = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

export function listText(items: readonly (string | number)[]): string {
  const parts = items.map(String);
  if (parts.length <= 1) return parts.join('');
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}

/** "row 3", "column 5" or "the Blue region". */
export function unitName(unit: UnitRef, naming: NameContext): string {
  if (unit.kind === 'row') return `row ${unit.index + 1}`;
  if (unit.kind === 'col') return `column ${unit.index + 1}`;
  return `the ${naming.regionNames[unit.index]} region`;
}

/** "rows 2 and 3", "columns 1, 4 and 6" or "the Red and Blue regions". */
export function unitsName(units: readonly UnitRef[], naming: NameContext): string {
  const first = units[0] as UnitRef;
  if (first.kind === 'region') {
    const names = units.map((unit) => naming.regionNames[unit.index] as string);
    return `the ${listText(names)} region${units.length > 1 ? 's' : ''}`;
  }
  const word = first.kind === 'row' ? 'row' : 'column';
  return `${word}${units.length > 1 ? 's' : ''} ${listText(units.map((unit) => unit.index + 1))}`;
}

export function cellName(size: number, cell: number): string {
  return `row ${Math.floor(cell / size) + 1}, column ${(cell % size) + 1}`;
}

const NUMBER_WORDS = ['zero', 'one', 'two', 'three', 'four', 'five'];

function cantHold(targetCount: number): string {
  return targetCount === 1 ? "This cell can't hold a king." : "None of the highlighted cells can hold a king.";
}

function chainStep(deduction: Deduction, naming: NameContext): string {
  switch (deduction.technique) {
    case 'single':
      return `${unitName(deduction.unit as UnitRef, naming)} would be down to a single cell`;
    case 'regionInLine':
      return `${unitName(deduction.unit as UnitRef, naming)} would be squeezed into ${unitName(deduction.host as UnitRef, naming)}`;
    case 'lineInRegion':
      return `${unitName(deduction.unit as UnitRef, naming)} would have to use ${unitName(deduction.host as UnitRef, naming)}`;
    case 'regionSet':
      return `${unitsName(deduction.units as UnitRef[], naming)} would be squeezed into ${unitsName(deduction.hostUnits as UnitRef[], naming)}`;
    case 'lineSet':
      return `${unitsName(deduction.units as UnitRef[], naming)} would have to use ${unitsName(deduction.hostUnits as UnitRef[], naming)}`;
    case 'blockAll':
      return `some cells would be ruled out because a king there would leave ${unitName(deduction.unit as UnitRef, naming)} with no spot`;
    default:
      return 'more cells would be ruled out';
  }
}

/**
 * Explain an elimination (a cell that cannot hold a king).
 * `chain` is only used for assumption-based deductions.
 */
export function explainElimination(
  deduction: Deduction,
  targetCount: number,
  naming: NameContext,
  contradiction?: { chain: Deduction[]; emptied: UnitRef },
): string {
  const verdict = cantHold(targetCount);
  switch (deduction.technique) {
    case 'regionInLine': {
      const region = unitName(deduction.unit as UnitRef, naming);
      const line = unitName(deduction.host as UnitRef, naming);
      return (
        `${cap(region)} can only put its king in ${line}, since every cell it can still use is there. ` +
        `No other region can have a king in ${line}. ${verdict}`
      );
    }
    case 'lineInRegion': {
      const line = unitName(deduction.unit as UnitRef, naming);
      const region = unitName(deduction.host as UnitRef, naming);
      return (
        `Every cell still open in ${line} is in ${region}, so ${line}'s king will be ${region}'s king too. ` +
        `${cap(region)} can't have a king anywhere else. ${verdict}`
      );
    }
    case 'blockAll': {
      const unit = unitName(deduction.unit as UnitRef, naming);
      const subject = targetCount === 1 ? 'A king here' : 'A king in any highlighted cell';
      return (
        `${subject} would leave ${unit} with no spot: every cell it could still use shares a row, column ` +
        `or region with that king, or touches it. So ${targetCount === 1 ? 'this cell' : 'those cells'} can't hold a king.`
      );
    }
    case 'regionSet': {
      const regions = unitsName(deduction.units as UnitRef[], naming);
      const lines = unitsName(deduction.hostUnits as UnitRef[], naming);
      const unitCount = deduction.unitCount as number;
      const all = unitCount === 2 ? 'both' : `all ${NUMBER_WORDS[unitCount] ?? unitCount}`;
      return (
        `${cap(regions)} can only place their kings in ${lines}. ` +
        `Between them they need ${all} of those ${(deduction.hostUnits as UnitRef[])[0]?.kind === 'row' ? 'rows' : 'columns'}, so no other region can have a king there. ${verdict}`
      );
    }
    case 'lineSet': {
      const lines = unitsName(deduction.units as UnitRef[], naming);
      const regions = unitsName(deduction.hostUnits as UnitRef[], naming);
      const unitCount = deduction.unitCount as number;
      const all = unitCount === 2 ? 'both' : `all ${NUMBER_WORDS[unitCount] ?? unitCount}`;
      return (
        `${cap(lines)} can only place their kings in ${regions}. ` +
        `They use up ${all} of those regions' kings, so those regions have no king left for any other cell. ${verdict}`
      );
    }
    case 'contradiction': {
      const emptied = contradiction?.emptied ?? (deduction.emptied as UnitRef);
      const chain = contradiction?.chain ?? [];
      const what = targetCount === 1 ? 'a king were placed here' : 'a king were placed in one of the highlighted cells';
      const emptiedName = unitName(emptied, naming);
      if (chain.length === 0) {
        return `Suppose ${what}. ${cap(emptiedName)} would have no spot left for its king, which is impossible. ${verdict}`;
      }
      const shown = chain.slice(0, 2).map((step) => chainStep(step, naming));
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
export function explainPointer(unit: UnitRef, naming: NameContext, cells = 2): string {
  if (unit.kind === 'region' && cells === 1) {
    return `${cap(unitName(unit, naming))} is a single cell, so a king has to go in it. Take another look at it.`;
  }
  return `${cap(unitName(unit, naming))} has only one cell left where a king can still go. Take another look at it.`;
}

export function explainDeadEnd(unit: UnitRef, naming: NameContext): string {
  return (
    `With the kings you've placed, ${unitName(unit, naming)} has no cell left where a king could go. ` +
    `At least one of your kings must be in the wrong place.`
  );
}

export function explainTouch(size: number, kingA: number, kingB: number): string {
  return `The kings at ${cellName(size, kingA)} and ${cellName(size, kingB)} touch each other. Kings can't touch, not even diagonally.`;
}

export function explainTooMany(unit: UnitRef, count: number, naming: NameContext): string {
  return `${cap(unitName(unit, naming))} has ${count} kings, but it needs exactly one.`;
}
