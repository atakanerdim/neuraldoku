import { CELLS } from './grid';
import type { Grid } from './grid';
import { shuffled } from './random';
import type { Random } from './random';
import { findSolutions, staysUnique } from './solver';

const EMPTY: Grid = CELLS.map(() => 0);

/** One cell of each pair of opposite cells; the center is its own opposite. */
export const HALF = CELLS.slice(0, 41);

/** The grid without the digits of a cell and the opposite one. */
const without = (grid: Grid, cell: number): Grid =>
  grid.map((d, c) => (c === cell || c === 80 - cell ? 0 : d));

const cluesIn = (grid: Grid) => grid.filter((d) => d !== 0).length;

export const fullGrid = (random: Random): Grid => findSolutions(EMPTY, 1, random)[0]!;

/** Clears opposite cells in pairs, for as long as the solution stays unique. */
export function dig(full: Grid, minClues: number, random: Random): Grid {
  let grid = full;
  for (const cell of shuffled(HALF, random)) {
    if (grid[cell] === 0) continue;
    const next = without(grid, cell);
    if (cluesIn(next) >= minClues && staysUnique(next, full, [cell, 80 - cell])) grid = next;
  }
  return grid;
}
