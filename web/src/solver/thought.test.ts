import { expect, test } from 'vitest';
import { parseGrid } from '../engine/grid';
import { brokenCells, changedCells, readThought } from './thought';

const GIVENS = parseGrid(
  '.9...12...3..284.6.6.....8..7....14..2..5.7....3.....2.1.9........7.5....872.6..4',
);
const ANSWER = parseGrid(
  '598461273731528496264397581879632145426159738153874962615943827342785619987216354',
);

test('reads digits and probabilities from scores', () => {
  const logits = new Float32Array(81 * 9);
  logits[6] = Math.log(8); // first cell: 7 is 8 times as likely as any other digit
  const thought = readThought(logits);
  expect(thought.digits[0]).toBe(7);
  expect(thought.probabilities[0]![6]).toBeCloseTo(8 / 16);
  expect(thought.probabilities[0]![0]).toBeCloseTo(1 / 16);
  expect(thought.probabilities[80]!.reduce((a, b) => a + b)).toBeCloseTo(1);
});

test('a correct answer has no broken cells', () => {
  expect(brokenCells(GIVENS, ANSWER).size).toBe(0);
});

test('catches a repeated digit and a changed clue', () => {
  const repeated = ANSWER.with(0, ANSWER[1]!);
  expect(brokenCells(GIVENS, repeated)).toContain(0);

  // Swapping 1 and 2 everywhere keeps the rules but breaks the clues.
  const swapped = ANSWER.map((d) => (d === 1 ? 2 : d === 2 ? 1 : d));
  const givenOnesAndTwos = GIVENS.flatMap((d, cell) => (d === 1 || d === 2 ? [cell] : []));
  expect([...brokenCells(GIVENS, swapped)]).toEqual(givenOnesAndTwos);
});

test('finds the cells that changed between two drafts', () => {
  expect(changedCells(ANSWER, ANSWER.with(5, 9).with(80, 1))).toEqual([5, 80]);
});
