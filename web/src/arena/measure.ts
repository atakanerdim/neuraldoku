/** Measures every contestant on the same puzzles. `scripts/measure-arena.mjs` runs it. */
import { formatGrid } from '../engine/grid';
import type { Grid } from '../engine/grid';
import { PUZZLE_SETS, puzzlesOf } from './puzzleSets';
import { solveUnique } from '../engine/solver';
import type { Network } from '../solver/network';
import { attempt, isSolution } from './contestants';
import type { Contestant } from './contestants';

export { openNetwork } from '../solver/network';
export { PUZZLE_SETS, puzzlesOf } from './puzzleSets';
export { CONTESTANTS } from './contestants';

export type Measurement = {
  solved: number;
  /** Middle solving time over all puzzles of the set, solved or not. */
  medianMs: number;
};

/**
 * Positive and negative control of the judge: it must accept the only solution of a puzzle and
 * reject an empty cell, two swapped digits and the right solution of another puzzle.
 */
export function checkJudge(puzzles: readonly Grid[]) {
  puzzles.forEach((givens, i) => {
    const solution = solveUnique(givens);
    if (!solution) throw new Error(`Puzzle ${i} does not have exactly one solution`);
    const cell = givens.indexOf(0);
    const other = givens.findIndex((d, c) => d === 0 && solution[c] !== solution[cell]);
    const swapped = solution.with(cell, solution[other]!).with(other, solution[cell]!);
    const foreign = solution.map((digit) => (digit % 9) + 1);
    if (!isSolution(givens, solution)) throw new Error(`Judge rejects the solution of ${i}`);
    for (const wrong of [givens, solution.with(cell, 0), swapped, foreign])
      if (isSolution(givens, wrong)) throw new Error(`Judge accepts a wrong answer to ${i}`);
  });
}

/** SHA-256 in hexadecimal: tells whether what was measured has changed since. */
export async function fingerprint(content: Uint8Array<ArrayBuffer>): Promise<string> {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', content));
  return Array.from(hash, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** Of the first 10 puzzles of every set: generating all of them is too slow for a test. */
export const puzzleFingerprint = () =>
  fingerprint(
    new TextEncoder().encode(
      PUZZLE_SETS.flatMap((set) => puzzlesOf(set, 10))
        .map(formatGrid)
        .join('\n'),
    ),
  );

const median = (values: number[]) => values.sort((a, b) => a - b)[Math.floor(values.length / 2)]!;

/** One after another, so that they do not slow each other down. */
export async function measure(who: Contestant, puzzles: readonly Grid[], net: Network | null) {
  const times: number[] = [];
  let solved = 0;
  for (const givens of puzzles) {
    const result = await attempt(who, givens, net);
    times.push(result.ms);
    if (result.solved) solved++;
  }
  return { solved, medianMs: Number(median(times).toPrecision(2)) } satisfies Measurement;
}
