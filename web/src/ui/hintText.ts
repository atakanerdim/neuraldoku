import { digitsIn } from '../engine/grid';
import type { Candidates, Unit } from '../engine/grid';
import type { Step } from '../engine/techniques';
import type { HintStage } from '../game/events';
import { cellName } from './labels';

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
      const lost = first ? '' : ', or lost it in the steps before';
      return `One digit missing from ${nameOf(units[0]!)} fits only here. Any other empty cell there already has that digit in its row, column or box${lost}.`;
    }
    case 'naked-single':
      return first
        ? 'Its row, column and box already hold eight different digits. Only one is left for this cell.'
        : 'Its row, column and box, together with the steps before, rule out eight digits. Only one is left for this cell.';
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

export function digitText({ cells, digits, units, technique }: Step): string {
  const place = `${cellName(cells[0]!)} is ${digits[0]}`;
  return technique === 'hidden-single'
    ? `${place}: the only place for ${digits[0]} in ${nameOf(units[0]!)}.`
    : `${place}: the only digit it can take.`;
}
