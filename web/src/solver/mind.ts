import { bit, candidatesOf, CELLS, count, DIGITS } from '../engine/grid';
import type { Candidates, Grid } from '../engine/grid';
import type { NetworkName, NetworkStep } from './network';
import first from './probe.json';
import trained from './probe-trained.json';

const PROBES = { first, trained };

/**
 * Reads the digits that the network counts as possible in each empty cell from its inner state.
 *
 * Every number of the state has a weight for each digit; a sum above 0 means "possible". The
 * weights come from ml/src/sudoku_ml/solver/probe.py, which also tests how far to trust them; each
 * network has its own.
 */
export function readMind(
  givens: Grid,
  { y, z }: Pick<NetworkStep, 'y' | 'z'>,
  name: NetworkName,
): Candidates {
  const { bias, weights } = PROBES[name];
  const width = y.length / CELLS.length;
  return CELLS.map((cell) => {
    if (givens[cell] !== 0) return 0;
    const sums = [...bias];
    weights.forEach((row, i) => {
      const value = i < width ? y[cell * width + i]! : z[cell * width + i - width]!;
      for (let d = 0; d < 9; d++) sums[d]! += value * row[d]!;
    });
    return DIGITS.reduce<number>(
      (mask, digit) => (sums[digit - 1]! > 0 ? mask | bit(digit) : mask),
      0,
    );
  });
}

export type MindCheck = {
  /** Digits the network counts as possible, and that are. */
  known: Candidates;
  /** Digits it counts as possible although a clue rules them out. */
  wrong: Candidates;
  /** Digits it has dropped although the clues still allow them. */
  dropped: Candidates;
  /** Digits in empty cells that were read right, out of `total`. */
  right: number;
  total: number;
};

/** Compares the network's list with the clues: a digit is out if its row, column or box has it. */
export function checkMind(givens: Grid, mind: Candidates): MindCheck {
  const possible = candidatesOf(givens);
  const wrong = CELLS.map((cell) => mind[cell]! & ~possible[cell]!);
  const dropped = CELLS.map((cell) => possible[cell]! & ~mind[cell]!);
  const total = 9 * givens.filter((digit) => digit === 0).length;
  const mistakes = [...wrong, ...dropped].reduce((sum, mask) => sum + count(mask), 0);
  return {
    known: CELLS.map((cell) => mind[cell]! & possible[cell]!),
    wrong,
    dropped,
    right: total - mistakes,
    total,
  };
}
