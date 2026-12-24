import { digitsIn } from '../engine/grid';
import type { Candidates, Unit } from '../engine/grid';
import type { Step } from '../engine/techniques';
import type { HintStage } from '../game/events';
import { cellName } from './labels';
import { missingFrom, unitOf } from './reasons';
import type { Reasons } from './reasons';

export type HintView = { step: number; stage: HintStage };

/** The screens of a hint, in order. Only the last step places a digit. */
export const hintViews = (steps: readonly Step[]): HintView[] =>
  steps.flatMap(({ placement }, step) =>
    (placement ? (['where', 'why', 'digit'] as const) : (['where', 'why'] as const)).map(
      (stage) => ({ step, stage }),
    ),
  );

const NUMBERS = ['zero', 'one', 'two', 'three'];

const list = (items: readonly (string | number)[]) =>
  items.length < 2 ? items.join() : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;

/** What else a cell of such a unit lies in. */
const CROSSING = { box: 'row or column', row: 'column or box', column: 'row or box' };

const at = (cell: number) => cellName(cell).toLowerCase();
const nameOf = ({ kind, index }: Unit) => `${kind} ${index + 1}`;
/** Units of the same kind: "rows 2 and 7". */
const namesOf = (units: readonly Unit[]) =>
  `${units[0]!.kind}s ${list(units.map((u) => u.index + 1))}`;

/** A fish lists its base lines first, then the lines that cross them. */
const linesOf = ({ units }: Step) => ({
  base: units.filter((u) => u.kind === units[0]!.kind),
  cover: units.filter((u) => u.kind !== units[0]!.kind),
});

export function whereText(step: Step): string {
  const { cells, units } = step;
  switch (step.technique) {
    case 'hidden-single':
      return `It is at ${at(cells[0]!)}. Look at all of ${nameOf(units[0]!)}.`;
    case 'naked-single':
      return `It is at ${at(cells[0]!)}. Look at its row, its column and its box.`;
    case 'locked-candidates':
      return `It is in the marked cells, where ${nameOf(units[0]!)} meets ${nameOf(units[1]!)}.`;
    case 'naked-pair':
    case 'hidden-pair':
    case 'naked-triple':
    case 'hidden-triple':
      return `It is in the ${NUMBERS[cells.length]} marked cells of ${nameOf(units[0]!)}.`;
    case 'x-wing':
    case 'swordfish':
      return `It is in the marked cells of ${namesOf(linesOf(step).base)}.`;
    case 'xy-wing':
      return `Its middle is ${at(cells[0]!)}. The other two marked cells are its wings.`;
  }
}

/**
 * Why the step holds. For a placement the digit is not given away.
 * `candidates`: the candidates before the step. `first`: no elimination came before it.
 */
export function whyText(step: Step, candidates: Candidates, first: boolean): string {
  const { cells, digits, units } = step;
  const size = NUMBERS[cells.length];
  switch (step.technique) {
    case 'hidden-single': {
      const name = nameOf(units[0]!);
      const unit = unitOf(step);
      if (unit.every((cell) => cell === cells[0] || !candidates[cell]))
        return `Every other cell of ${name} has a digit. The one that is missing goes here.`;
      const missing = missingFrom(unit, candidates);
      const needed = missing.length === 9 ? 'every digit' : list(missing);
      const lost = first ? '' : ', or lost it in the steps before';
      return `${name[0]!.toUpperCase()}${name.slice(1)} still needs ${needed}. One of them fits only here: every crossed-out cell already has it in its ${CROSSING[units[0]!.kind]}${lost}.`;
    }
    case 'naked-single':
      return first
        ? 'The orange cells in its row, column and box hold eight different digits. Only one is left for this cell.'
        : 'The orange cells in its row, column and box, together with the steps before, rule out eight digits. Only one is left for this cell.';
    case 'locked-candidates': {
      const [home, other] = units.map(nameOf);
      return `In ${home}, the digit ${digits[0]} fits only in the marked cells, and they all lie in ${other} too. One of them must be ${digits[0]}, so nothing else in ${other} can be.`;
    }
    case 'naked-pair':
    case 'naked-triple':
      return `The ${size} marked cells have only ${list(digits)} between them, so those digits go there. No other cell in ${nameOf(units[0]!)} can take them.`;
    case 'hidden-pair':
    case 'hidden-triple':
      return `In ${nameOf(units[0]!)}, the digits ${list(digits)} fit only in the ${size} marked cells. They fill those cells, so nothing else fits there.`;
    case 'x-wing':
    case 'swordfish': {
      const { base, cover } = linesOf(step);
      return `In ${namesOf(base)}, the digit ${digits[0]} fits only where they cross ${namesOf(cover)}. Each of these ${base[0]!.kind}s needs its own ${digits[0]}, so together they use up those ${cover[0]!.kind}s. No other cell in them can be ${digits[0]}.`;
    }
    case 'xy-wing': {
      const [pivot, ...wings] = cells;
      const shared = step.eliminations[0]!.digit;
      const [first, second] = digitsIn(candidates[pivot!]!).map((digit) => {
        const wing = wings.find((w) => digitsIn(candidates[w]!).includes(digit))!;
        return `If the middle is ${digit}, the wing at ${at(wing)} is ${shared}.`;
      });
      return `${first} ${second} One wing is always ${shared}, so a cell that shares a row, column or box with each of them cannot be ${shared}.`;
    }
  }
}

/** `reasons`: what the board shows with it. `first`: no elimination came before it. */
export function digitText(
  { cells, digits, units, technique }: Step,
  { crossed, because }: Reasons,
  first: boolean,
): string {
  const [digit] = digits;
  const place = `${cellName(cells[0]!)} is ${digit}`;
  if (technique !== 'hidden-single')
    return `${place}. The orange cells ${first ? 'hold' : 'and the steps before rule out'} every other digit.`;
  const name = nameOf(units[0]!);
  if (crossed.length === 0) return `${place}: the only digit missing from ${name}.`;
  const orange = `The orange ${digit}${because.length === 1 ? '' : 's'}`;
  const why =
    because.length === 0
      ? 'The steps before rule out'
      : first
        ? `${orange} ${because.length === 1 ? 'blocks' : 'block'}`
        : `${orange} and the steps before rule out`;
  return `${place}. ${why} every other empty cell of ${name}.`;
}
