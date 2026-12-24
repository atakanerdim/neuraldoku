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

const PEER_TABLE = Uint8Array.from(PEERS.flat());
const PEER_COUNT = 20;
const UNIT_TABLE = Uint8Array.from(UNITS.flatMap(({ cells }) => cells));

/** A board that is being filled. `masks`: the candidates of each empty cell, 0 if filled. */
export type Board = { masks: Uint16Array; values: Uint8Array };

/** Fills the cell; false if that leaves another empty cell without candidates. */
export function place({ masks, values }: Board, cell: number, mask: number): boolean {
  values[cell] = digitOf(mask);
  masks[cell] = 0;
  for (let i = cell * PEER_COUNT; i < (cell + 1) * PEER_COUNT; i++) {
    const peer = PEER_TABLE[i]!;
    if (masks[peer] === mask) return false;
    masks[peer]! &= ~mask;
  }
  return true;
}

/** Fills cells while a cell has one candidate or a digit one cell; false on a contradiction. */
export function fillSingles(board: Board): boolean {
  const { masks } = board;
  for (let changed = true; changed;) {
    changed = false;
    for (let cell = 0; cell < 81; cell++) {
      const mask = masks[cell]!;
      if (mask === 0 || (mask & (mask - 1)) !== 0) continue;
      if (!place(board, cell, mask)) return false;
      changed = true;
    }
    for (let from = 0; from < UNIT_TABLE.length; from += 9) {
      let once = 0;
      let twice = 0;
      for (let i = from; i < from + 9; i++) {
        const mask = masks[UNIT_TABLE[i]!]!;
        twice |= once & mask;
        once |= mask;
      }
      const singles = once & ~twice;
      if (singles === 0) continue;
      for (let i = from; i < from + 9; i++) {
        const cell = UNIT_TABLE[i]!;
        const mask = masks[cell]! & singles;
        if (mask === 0) continue;
        // Two digits that both fit only this cell.
        if ((mask & (mask - 1)) !== 0) return false;
        if (!place(board, cell, mask)) return false;
        changed = true;
      }
    }
  }
  return true;
}

export const boardOf = (puzzle: Grid): Board => ({
  masks: Uint16Array.from(candidatesOf(puzzle)),
  values: Uint8Array.from(puzzle),
});

/** Any solution of the board, trying the digits of `near` first; null if there is none. */
function complete(board: Board, near: Grid): Uint8Array | null {
  if (!fillSingles(board)) return null;
  const { masks, values } = board;
  let best = -1;
  let fewest = 10;
  for (let cell = 0; cell < 81 && fewest > 2; cell++) {
    if (masks[cell] === 0) continue;
    const n = count(masks[cell]!);
    if (n < fewest) [best, fewest] = [cell, n];
  }
  if (best === -1) return values;
  const usual = masks[best]! & bit(near[best]!);
  for (let left = masks[best]!; left !== 0;) {
    const mask = left & usual || left & -left;
    left &= ~mask;
    const next = { masks: masks.slice(), values: values.slice() };
    const found = place(next, best, mask) ? complete(next, near) : null;
    if (found) return found;
  }
  return null;
}

/**
 * Another solution of a puzzle than `solution`, or null if that is the only one. `cells` are the
 * clues that were cleared last, while the puzzle had one solution: another one has to differ in
 * one of them, so only those are tried. That is much quicker than solving anew.
 */
export function otherSolution(
  puzzle: Grid,
  solution: Grid,
  cells: readonly number[],
): Uint8Array | null {
  const { masks, values } = boardOf(puzzle);
  for (const cell of cells) {
    const others = masks[cell]! & ~bit(solution[cell]!);
    if (others === 0) continue;
    const board = { masks: masks.slice(), values: values.slice() };
    board.masks[cell] = others;
    const found = complete(board, solution);
    if (found) return found;
  }
  return null;
}

/** The solution if there is exactly one; null if there is none or more than one. */
export function solveUnique(grid: Grid): Grid | null {
  const solutions = findSolutions(grid, 2);
  return solutions.length === 1 ? solutions[0]! : null;
}
