import {
  ALL,
  bit,
  boxOf,
  candidatesOf,
  CELLS,
  colOf,
  conflictsIn,
  count,
  digitOf,
  digitsIn,
  PEERS,
  rowOf,
  UNITS,
} from './grid';
import type { Grid } from './grid';
import { shuffled } from './random';
import type { Random } from './random';

/**
 * Backtracking that branches on the cell with the fewest candidates.
 * Returns at most `limit` solutions; limit = 2 is enough to check uniqueness.
 * `onPlace` is called for every digit it tries, right or wrong.
 */
export function findSolutions(
  grid: Grid,
  limit: number,
  random?: Random,
  onPlace?: () => void,
): Grid[] {
  if (conflictsIn(grid).size > 0) return [];

  const values = [...grid];
  const rows = Array<number>(9).fill(0);
  const cols = Array<number>(9).fill(0);
  const boxes = Array<number>(9).fill(0);
  const toggle = (cell: number, mask: number) => {
    rows[rowOf(cell)]! ^= mask;
    cols[colOf(cell)]! ^= mask;
    boxes[boxOf(cell)]! ^= mask;
  };
  for (const cell of CELLS) if (values[cell]) toggle(cell, bit(values[cell]));

  const solutions: Grid[] = [];

  const search = () => {
    let best = -1;
    let bestMask = 0;
    let bestCount = 10;
    for (let cell = 0; cell < 81; cell++) {
      if (values[cell] !== 0) continue;
      const mask = ALL & ~(rows[rowOf(cell)]! | cols[colOf(cell)]! | boxes[boxOf(cell)]!);
      const n = count(mask);
      if (n < bestCount) {
        best = cell;
        bestMask = mask;
        bestCount = n;
        if (n <= 1) break;
      }
    }
    if (best === -1) {
      solutions.push([...values]);
      return;
    }
    const digits = bestCount === 1 ? [digitOf(bestMask)] : digitsIn(bestMask);
    for (const digit of random ? shuffled(digits, random) : digits) {
      onPlace?.();
      values[best] = digit;
      toggle(best, bit(digit));
      search();
      toggle(best, bit(digit));
      values[best] = 0;
      if (solutions.length >= limit) return;
    }
  };

  search();
  return solutions;
}

/**
 * Whether there is any solution. Quicker than `findSolutions` because it also looks for digits
 * that fit only one cell of a unit, but it does not give the solutions in a random order.
 */
function hasSolution(candidates: number[]): boolean {
  for (;;) {
    let cell = -1;
    let mask = 0;
    let fewest = 10;
    for (let c = 0; c < 81; c++) {
      if (candidates[c] === 0) continue;
      const n = count(candidates[c]!);
      if (n < fewest) [cell, mask, fewest] = [c, candidates[c]!, n];
    }
    if (cell === -1) return true;
    if (fewest > 1) {
      const hidden = hiddenSingle(candidates);
      if (hidden) [cell, mask, fewest] = [hidden.cell, hidden.mask, 1];
    }
    if (fewest === 1) {
      if (!place(candidates, cell, mask)) return false;
      continue;
    }
    return digitsIn(mask).some((digit) => {
      const next = [...candidates];
      return place(next, cell, bit(digit)) && hasSolution(next);
    });
  }
}

/** Fills the cell; false if that leaves another empty cell without candidates. */
function place(candidates: number[], cell: number, mask: number): boolean {
  candidates[cell] = 0;
  for (const peer of PEERS[cell]!) {
    if (candidates[peer] === mask) return false;
    candidates[peer]! &= ~mask;
  }
  return true;
}

function hiddenSingle(candidates: readonly number[]) {
  for (const { cells } of UNITS) {
    let once = 0;
    let twice = 0;
    for (const c of cells) {
      twice |= once & candidates[c]!;
      once |= candidates[c]!;
    }
    const single = once & ~twice;
    if (single === 0) continue;
    const mask = single & -single;
    return { cell: cells.find((c) => candidates[c]! & mask)!, mask };
  }
  return null;
}

/**
 * Whether clearing `cells` of a puzzle leaves its solution `full` the only one. Another solution
 * would differ in a cleared cell, so only those are tried; that is much quicker than solving anew.
 */
export function staysUnique(cleared: Grid, full: Grid, cells: readonly number[]): boolean {
  const candidates = candidatesOf(cleared);
  return cells.every((cell) => {
    const others = candidates[cell]! & ~bit(full[cell]!);
    if (others === 0) return true;
    const next = [...candidates];
    next[cell] = others;
    return !hasSolution(next);
  });
}

/** The solution if there is exactly one; null if there is none or more than one. */
export function solveUnique(grid: Grid): Grid | null {
  const solutions = findSolutions(grid, 2);
  return solutions.length === 1 ? solutions[0]! : null;
}
