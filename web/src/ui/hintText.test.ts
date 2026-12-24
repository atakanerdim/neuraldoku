import { expect, test } from 'vitest';
import { LEVELS } from '../engine/difficulty';
import { generate } from '../engine/generator';
import { ALL, bit, candidatesOf, parseGrid, sees } from '../engine/grid';
import { applyStep, deduceNext, findSteps } from '../engine/techniques';
import type { Step, Technique } from '../engine/techniques';
import { digitText, hintViews, whereText, whyText } from './hintText';
import { reasonsFor } from './reasons';

const at = (row: number, column: number) => (row - 1) * 9 + column - 1;
const mask = (...digits: number[]) => digits.reduce((m, d) => m | bit(d), 0);
const board = (cells: Record<number, number>) =>
  Array.from({ length: 81 }, (_, c) => cells[c] ?? ALL);

/** Leaves `digit` in row `r` only in the `keep` columns. */
function onlyIn(candidates: number[], r: number, digit: number, keep: number[]) {
  for (let c = 1; c <= 9; c++) if (!keep.includes(c)) candidates[at(r, c)]! &= ~bit(digit);
}

const explain = (candidates: number[], technique: Technique, first = true) => {
  const step = findSteps(candidates, technique)[0]!;
  return [whereText(step), whyText(step, candidates, first)];
};

test('singles: the place and the reason, without the digit', () => {
  const hidden = board({});
  onlyIn(hidden, 1, 7, [4]);
  expect(explain(hidden, 'hidden-single')).toEqual([
    'It is at row 1, column 4. Look at all of row 1.',
    'Row 1 still needs every digit. One of them fits only here: every crossed-out cell already has it in its column or box.',
  ]);
  expect(explain(hidden, 'hidden-single', false)[1]).toContain('lost it in the steps before');

  const naked = board({ [at(3, 5)]: mask(6) });
  expect(explain(naked, 'naked-single')[0]).toContain('row 3, column 5');
});

/** The 4 of box 3 goes to row 3, column 9: the 4s around the box block its other empty cells. */
const PUZZLE = parseGrid(`
  .1.64.5..
  .4......8
  6..3.....
  38..164..
  .........
  ..643..15
  .....9..1
  7......3.
  ..2.73.4.
`);

test('the last screen names the digit and points at what blocks the other cells', () => {
  const candidates = candidatesOf(PUZZLE);
  const step = findSteps(candidates, 'hidden-single')[0]!;
  expect(whyText(step, candidates, true)).toBe(
    'Box 3 still needs 1, 2, 3, 4, 6, 7 and 9. One of them fits only here: every crossed-out cell already has it in its row or column.',
  );
  const crossed = [at(1, 8), at(1, 9), at(2, 7), at(2, 8), at(3, 7), at(3, 8)];
  expect(reasonsFor(step, 'where', PUZZLE).crossed).toEqual([]);
  expect(reasonsFor(step, 'why', PUZZLE)).toEqual({ crossed, because: [], beams: [] });

  const reasons = reasonsFor(step, 'digit', PUZZLE);
  expect(reasons.crossed).toEqual(crossed);
  expect(reasons.because).toEqual([at(9, 8), at(4, 7), at(1, 5)]);
  // One line in each direction, as far as the last cell it blocks.
  expect(reasons.beams).toEqual([
    { from: at(9, 8), to: at(1, 8) },
    { from: at(4, 7), to: at(2, 7) },
    { from: at(1, 5), to: at(1, 9) },
  ]);
  expect(digitText(step, reasons, true)).toBe(
    'Row 3, column 9 is 4. The orange 4s block every other empty cell of box 3.',
  );
  expect(digitText(step, reasons, false)).toContain('The orange 4s and the steps before rule out');
  const none = { ...reasons, because: [] };
  expect(digitText(step, none, false)).toContain('4. The steps before rule out every other');
});

test('the last empty cell of a box and a cell with one digit left', () => {
  const full = parseGrid('123......456......78.......'.padEnd(81, '.'));
  const last = findSteps(candidatesOf(full), 'hidden-single')[0]!;
  expect(whyText(last, candidatesOf(full), true)).toBe(
    'Every other cell of box 1 has a digit. The one that is missing goes here.',
  );
  expect(digitText(last, reasonsFor(last, 'digit', full), true)).toBe(
    'Row 3, column 3 is 9: the only digit missing from box 1.',
  );

  // Row, column and box of the first cell hold 1 to 8, the 1 even twice.
  const seen = parseGrid(
    '.123...... 1....... 4........ 5........ 6........ 7........ 8........'
      .replaceAll(' ', '')
      .padEnd(81, '.'),
  );
  const single = findSteps(candidatesOf(seen), 'naked-single').find(({ cells }) => cells[0] === 0)!;
  const { because, crossed } = reasonsFor(single, 'why', seen);
  expect(because.map((cell) => seen[cell]).sort()).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  expect(crossed).toEqual([]);
  expect(digitText(single, reasonsFor(single, 'digit', seen), true)).toBe(
    'Row 1, column 1 is 9. The orange cells hold every other digit.',
  );
});

test('patterns: the reason names the digits and the units', () => {
  const locked = board({});
  for (const r of [2, 3]) for (const c of [1, 2, 3]) locked[at(r, c)]! &= ~bit(5);
  expect(explain(locked, 'locked-candidates')).toEqual([
    'It is in the marked cells, where box 1 meets row 1.',
    'In box 1, the digit 5 fits only in the marked cells, and they all lie in row 1 too. One of them must be 5, so nothing else in row 1 can be.',
  ]);

  const pair = board({ [at(1, 1)]: mask(1, 2), [at(1, 9)]: mask(1, 2) });
  expect(explain(pair, 'naked-pair')).toEqual([
    'It is in the two marked cells of row 1.',
    'The two marked cells have only 1 and 2 between them, so those digits go there. No other cell in row 1 can take them.',
  ]);

  const triple = board({});
  for (const d of [1, 2, 3]) onlyIn(triple, 1, d, [1, 5, 9]);
  expect(explain(triple, 'hidden-triple')[1]).toBe(
    'In row 1, the digits 1, 2 and 3 fit only in the three marked cells. They fill those cells, so nothing else fits there.',
  );

  const wing = board({});
  for (const r of [2, 7]) onlyIn(wing, r, 4, [3, 8]);
  expect(explain(wing, 'x-wing')).toEqual([
    'It is in the marked cells of rows 2 and 7.',
    'In rows 2 and 7, the digit 4 fits only where they cross columns 3 and 8. Each of these rows needs its own 4, so together they use up those columns. No other cell in them can be 4.',
  ]);

  const xy = board({ [at(1, 1)]: mask(1, 2), [at(1, 5)]: mask(1, 3), [at(5, 1)]: mask(2, 3) });
  expect(explain(xy, 'xy-wing')).toEqual([
    'Its middle is row 1, column 1. The other two marked cells are its wings.',
    'If the middle is 1, the wing at row 1, column 5 is 3. If the middle is 2, the wing at row 5, column 1 is 3. One wing is always 3, so a cell that shares a row, column or box with each of them cannot be 3.',
  ]);
});

test('on generated puzzles the digit comes only in the last view and the text never hints at it', () => {
  const withDigit = (step: Step, digit: number): Step => ({
    ...step,
    digits: [digit],
    placement: { ...step.placement!, digit },
  });
  for (const { givens } of LEVELS.map((level) => generate(level, 1))) {
    const values = [...givens];
    while (values.includes(0)) {
      const start = candidatesOf(values);
      const steps = deduceNext(start)!;
      const views = hintViews(steps);
      expect(views.map((v) => v.stage).indexOf('digit')).toBe(views.length - 1);

      const last = steps.at(-1)!;
      const before = steps.slice(0, -1).reduce(applyStep, start);
      const texts = [1, 2, 3, 4, 5, 6, 7, 8, 9].map((digit) => {
        const step = withDigit(last, digit);
        return whereText(step) + whyText(step, before, steps.length === 1);
      });
      expect(new Set(texts).size).toBe(1);
      // Neither do the marks on the board: they never include the digit itself.
      const { because } = reasonsFor(last, 'why', values);
      expect(because.map((cell) => values[cell])).not.toContain(last.placement!.digit);
      const all = reasonsFor(last, 'digit', values);
      if (steps.length === 1 && last.technique === 'hidden-single')
        for (const cell of all.crossed)
          expect(all.because.some((from) => sees(from, cell))).toBe(true);
      values[last.placement!.cell] = last.placement!.digit;
    }
  }
});
