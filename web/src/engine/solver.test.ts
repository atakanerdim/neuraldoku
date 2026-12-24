import { expect, test } from 'vitest';
import { candidatesOf, CELLS, conflictsIn, formatGrid, parseGrid } from './grid';
import { findSolutions, otherSolution, solveUnique } from './solver';
import { generate } from './generator';
import { rate } from './difficulty';

// Two puzzles with published answers: Wikipedia's "Sudoku" article and Arto Inkala (2012).
const WIKIPEDIA =
  '530070000600195000098000060800060003400803001700020006060000280000419005000080079';
const WIKIPEDIA_SOLUTION =
  '534678912672195348198342567859761423426853791713924856961537284287419635345286179';
const INKALA = '8..........36......7..9.2...5...7.......457.....1...3...1....68..85...1..9....4..';
const INKALA_SOLUTION =
  '812753649943682175675491283154237896369845721287169534521974368438526917796318452';

test('solves known puzzles to their known answers', () => {
  expect(formatGrid(solveUnique(parseGrid(WIKIPEDIA))!)).toBe(WIKIPEDIA_SOLUTION);
  expect(formatGrid(solveUnique(parseGrid(INKALA))!)).toBe(INKALA_SOLUTION);
});

test('rejects a puzzle with more than one solution', () => {
  const empty = parseGrid('.'.repeat(81));
  expect(findSolutions(empty, 2)).toHaveLength(2);
  expect(solveUnique(empty)).toBeNull();
});

test('a puzzle that breaks the rules has no solution', () => {
  expect(findSolutions(parseGrid('11' + '.'.repeat(79)), 2)).toEqual([]);
});

test('a puzzle can be unsolvable without breaking the rules', () => {
  // The first cell cannot hold 1–8 because of its row, nor 9 because of its column.
  const grid = parseGrid('.12345678' + '.'.repeat(27) + '9' + '.'.repeat(44));
  expect(candidatesOf(grid)[0]).toBe(0);
  expect(findSolutions(grid, 2)).toEqual([]);
});

test('gives no rating to a puzzle beyond the known techniques', () => {
  expect(rate(parseGrid(WIKIPEDIA))?.level).toBe('easy');
  expect(rate(parseGrid(INKALA))).toBeNull();
});

test('rejects malformed text', () => {
  expect(() => parseGrid('123')).toThrow();
});

test('the quick search for another solution agrees with solving the whole puzzle', () => {
  const answers = [1, 2, 3].flatMap((seed) => {
    const { givens, solution } = generate('easy', seed);
    return CELLS.filter((cell) => givens[cell] !== 0).map((cell) => {
      const cells = [cell, 80 - cell, (cell * 7) % 81, (cell * 5 + 3) % 81];
      const cleared = givens.map((d, c) => (cells.includes(c) ? 0 : d));
      const unique = findSolutions(cleared, 2).length === 1;
      const other = otherSolution(cleared, solution, cells);
      if (unique) expect(other).toBeNull();
      else {
        const found = [...other!];
        expect(found).not.toEqual(solution);
        expect(found.includes(0)).toBe(false);
        expect(conflictsIn(found).size).toBe(0);
        expect(cleared.every((d, c) => d === 0 || d === found[c])).toBe(true);
      }
      return unique;
    });
  });
  // Both answers must have come up, or the comparison says little.
  expect(new Set(answers).size).toBe(2);
});
