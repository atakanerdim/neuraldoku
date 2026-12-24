import { expect, test } from 'vitest';
import { LEVELS } from '../engine/difficulty';
import { generate } from '../engine/generator';
import { ALL, bit, candidatesOf } from '../engine/grid';
import { applyStep, deduceNext, findSteps } from '../engine/techniques';
import type { Step, Technique } from '../engine/techniques';
import { digitText, hintViews, whereText, whyText } from './hintText';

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
    'One digit missing from row 1 fits only here. Any other empty cell there already has that digit in its row, column or box.',
  ]);
  expect(explain(hidden, 'hidden-single', false)[1]).toContain('lost it in the steps before');
  expect(digitText(findSteps(hidden, 'hidden-single')[0]!)).toBe(
    'Row 1, column 4 is 7: the only place for 7 in row 1.',
  );

  const naked = board({ [at(3, 5)]: mask(6) });
  expect(explain(naked, 'naked-single')[0]).toContain('row 3, column 5');
  expect(digitText(findSteps(naked, 'naked-single')[0]!)).toBe(
    'Row 3, column 5 is 6: the only digit it can take.',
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
      values[last.placement!.cell] = last.placement!.digit;
    }
  }
});
