import { describe } from '../engine/difficulty';
import { CELLS, conflictsIn, parseGrid } from '../engine/grid';
import type { Grid } from '../engine/grid';
import { shuffled } from '../engine/random';
import type { Random } from '../engine/random';
import { findSolutions, solveUnique } from '../engine/solver';

/** No puzzle with fewer clues has a single solution (McGuire et al. 2012, arXiv 1201.0749). */
const FEWEST_CLUES = 17;

export const countDigits = (grid: Grid) => grid.filter((digit) => digit !== 0).length;

/** The puzzle without the digit in `cell`; null if it would then have more than one solution. */
export function takeAway(givens: Grid, cell: number): Grid | null {
  const next = givens.with(cell, 0);
  return solveUnique(next) ? next : null;
}

/** Takes up to `count` digits away at random; fewer if no more can go. */
export function takeSomeAway(givens: Grid, count: number, random: Random): Grid {
  let grid = givens;
  const goal = countDigits(givens) - count;
  for (const cell of shuffled(CELLS, random)) {
    if (countDigits(grid) <= goal) break;
    if (grid[cell] !== 0) grid = takeAway(grid, cell) ?? grid;
  }
  return grid;
}

/**
 * The puzzle with one digit put back, in every way that lets the game explain it; the ones with
 * the fewest advanced moves first.
 */
export const playableWithOneMore = (givens: Grid, solution: Grid): Grid[] =>
  CELLS.filter((cell) => givens[cell] === 0)
    .map((cell) => givens.with(cell, solution[cell]!))
    .flatMap((grid) => {
      const rating = describe(grid);
      return rating ? [{ grid, moves: rating.advanced }] : [];
    })
    .sort((a, b) => a.moves - b.moves)
    .map(({ grid }) => grid);

export type Checked = { givens: Grid; solution: Grid } | { problem: string };

/** Checks a puzzle the visitor brought. Can take very long, so it runs in `check.worker.ts`. */
export function checkPuzzle(text: string): Checked {
  // Lines drawn between the boxes are common in puzzles copied from elsewhere.
  const cells = text.replace(/[\s|+-]/g, '');
  if (/[^0-9.]/.test(cells)) return { problem: 'Use only digits, with 0 or a dot for empty.' };
  if (cells.length !== 81)
    return { problem: `A puzzle has 81 cells, but this has ${cells.length}.` };
  const givens = parseGrid(cells);
  if (conflictsIn(givens).size > 0)
    return { problem: 'A digit repeats in a row, column or box, so this puzzle has no answer.' };
  if (countDigits(givens) < FEWEST_CLUES)
    return { problem: `With fewer than ${FEWEST_CLUES} digits there is always a second answer.` };
  const [solution, second] = findSolutions(givens, 2);
  if (!solution) return { problem: 'This puzzle has no answer.' };
  if (second) return { problem: 'This puzzle has more than one answer. It needs exactly one.' };
  return { givens, solution };
}
