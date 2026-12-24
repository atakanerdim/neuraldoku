import { CELLS } from './grid';
import type { Grid } from './grid';
import { shuffled } from './random';
import type { Random } from './random';
import { findSolutions, otherSolution } from './solver';

const EMPTY: Grid = CELLS.map(() => 0);

/** One cell of each pair of opposite cells; the center is its own opposite. */
export const HALF = CELLS.slice(0, 41);

/** The grid without the digits of a cell and the opposite one. */
const without = (grid: Grid, cell: number): Grid =>
  grid.map((d, c) => (c === cell || c === 80 - cell ? 0 : d));

const cluesIn = (grid: Grid) => grid.filter((d) => d !== 0).length;

export const fullGrid = (random: Random): Grid => findSolutions(EMPTY, 1, random)[0]!;

/** A set of pairs of opposite cells, as bits: pairs 0–20 and pairs 21–40. */
type Pairs = readonly [low: number, high: number];

function pairsWhere(wanted: (cell: number) => boolean): Pairs {
  let [low, high] = [0, 0];
  for (const cell of HALF) {
    if (!wanted(cell) && !wanted(80 - cell)) continue;
    if (cell < 21) low |= 1 << cell;
    else high |= 1 << (cell - 21);
  }
  return [low, high];
}

const isWithin = (a: Pairs, b: Pairs) => (a[0] & ~b[0]) === 0 && (a[1] & ~b[1]) === 0;

/**
 * Digs puzzles out of one full grid. It remembers what it learned about the grid, so digging many
 * times gets quicker: most cells it tries then need no search for another solution.
 */
export function diggerFor(full: Grid) {
  /** Where another solution differs from the full grid: with all of these empty, both fit. */
  const swaps: Pairs[] = [];
  /** The empty cells of puzzles with one solution: with fewer empty there is still only one. */
  const unique: Pairs[] = [];

  function staysUnique(puzzle: Grid, cell: number): boolean {
    const empty = pairsWhere((c) => puzzle[c] === 0);
    if (swaps.some((swap) => isWithin(swap, empty))) return false;
    if (unique.some((known) => isWithin(empty, known))) return true;
    const other = otherSolution(puzzle, full, [cell, 80 - cell]);
    if (other) swaps.push(pairsWhere((c) => other[c] !== full[c]));
    return !other;
  }

  /**
   * Clears opposite cells in pairs, for as long as the solution stays unique. `start` is the full
   * grid or a puzzle made from it.
   */
  return (start: Grid, minClues: number, random: Random): Grid => {
    let grid = start;
    for (const cell of shuffled(HALF, random)) {
      if (grid[cell] === 0) continue;
      const next = without(grid, cell);
      if (cluesIn(next) >= minClues && staysUnique(next, cell)) grid = next;
    }
    unique.push(pairsWhere((c) => grid[c] === 0));
    return grid;
  };
}

/** One puzzle from a full grid. */
export const dig = (full: Grid, minClues: number, random: Random): Grid =>
  diggerFor(full)(full, minClues, random);
