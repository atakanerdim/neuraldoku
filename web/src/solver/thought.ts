import { CELLS, conflictsIn } from '../engine/grid';
import type { Grid } from '../engine/grid';

/** Number of thinking steps the network was trained with (ml/src/sudoku_ml/solver/model.py, MAX_STEPS). */
export const MAX_STEPS = 16;

export type Thought = {
  /** The most likely digit in every cell. */
  digits: Grid;
  /** 9 probabilities per cell: `probabilities[cell][digit - 1]`. */
  probabilities: readonly (readonly number[])[];
};

/** Turns the network's raw scores for 9 digits per cell (81 × 9) into probabilities (softmax). */
export function readThought(logits: Float32Array): Thought {
  const digits: number[] = [];
  const probabilities = CELLS.map((cell) => {
    const scores = Array.from(logits.subarray(cell * 9, (cell + 1) * 9));
    const highest = Math.max(...scores);
    digits.push(scores.indexOf(highest) + 1);
    const weights = scores.map((score) => Math.exp(score - highest));
    const total = weights.reduce((a, b) => a + b);
    return weights.map((weight) => weight / total);
  });
  return { digits, probabilities };
}

/** Cells of the answer that break the rules: a repeated digit or a changed clue. */
export function brokenCells(givens: Grid, digits: Grid): Set<number> {
  const conflicts = conflictsIn(digits);
  return new Set(
    CELLS.filter((c) => conflicts.has(c) || (givens[c] !== 0 && givens[c] !== digits[c])),
  );
}

export const changedCells = (before: Grid, after: Grid) =>
  CELLS.filter((cell) => before[cell] !== after[cell]);
