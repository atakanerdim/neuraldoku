import { expect, test } from 'vitest';
import { formatGrid, parseGrid } from '../engine/grid';
import { seededRandom } from '../engine/random';
import { solveUnique } from '../engine/solver';
import { checkPuzzle, countDigits, takeAway, takeSomeAway } from './puzzle';

const PUZZLE = '.9...12...3..284.6.6.....8..7....14..2..5.7....3.....2.1.9........7.5....872.6..4';
const ANSWER = '598461273731528496264397581879632145426159738153874962615943827342785619987216354';

test('a digit goes only while the answer stays the only one', () => {
  const full = parseGrid(ANSWER);
  expect(formatGrid(takeAway(full, 0)!)).toBe('.' + ANSWER.slice(1));

  // With every digit that can go gone, each one left has to stay.
  const minimal = takeSomeAway(full, 81, seededRandom(1));
  expect(solveUnique(minimal)).toEqual(full);
  minimal.forEach((digit, cell) => {
    if (digit !== 0) expect(takeAway(minimal, cell)).toBeNull();
  });
});

test('takes away as many digits as asked', () => {
  expect(countDigits(takeSomeAway(parseGrid(ANSWER), 3, seededRandom(1)))).toBe(78);
});

test('accepts a puzzle with one answer, also when drawn with lines and zeros', () => {
  const rows = PUZZLE.replaceAll('.', '0').match(/.{9}/g)!;
  const drawn = rows.map((row) => row.match(/.{3}/g)!.join(' | ')).join('\n----+-----+----\n');
  for (const text of [PUZZLE, drawn])
    expect(checkPuzzle(text)).toEqual({
      givens: parseGrid(PUZZLE),
      solution: parseGrid(ANSWER),
    });
});

test.each([
  ['a letter', 'x' + PUZZLE.slice(1), /only digits/],
  ['a missing cell', PUZZLE.slice(1), /81 cells, but this has 80/],
  ['a repeated digit', '9' + PUZZLE.slice(1), /repeats/],
  ['too few digits', '1' + '.'.repeat(80), /fewer than 17/],
  ['no answer', '1' + PUZZLE.slice(1), /has no answer/],
  ['a second answer', PUZZLE.replace('9', '.').replace('3', '.'), /more than one answer/],
])('refuses a puzzle with %s', (_, text, problem) => {
  expect(checkPuzzle(text)).toEqual({ problem: expect.stringMatching(problem) as string });
});
