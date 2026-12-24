import { candidatesOf, formatGrid, parseGrid } from '../../web/src/engine/grid';
import type { Grid } from '../../web/src/engine/grid';
import { deduceNext, easiestMove } from '../../web/src/engine/techniques';
import { MOVE_SECONDS } from '../../web/src/predict/stuck';
import { inVersion, versionFor } from '../src/board';
import type { Measures } from '../src/board';

/** The puzzle solved move by move, always with the easiest move, at a practiced player's pace. */
export function standardPath(givens: Grid) {
  const board = [...givens];
  const path = [];
  while (board.includes(0)) {
    const candidates = candidatesOf(board);
    const kind = easiestMove(candidates);
    const { cell, digit } = deduceNext(candidates)!.at(-1)!.placement!;
    path.push({ cell, digit, kind, seconds: MOVE_SECONDS[kind] });
    board[cell] = digit;
  }
  return path;
}

/**
 * Where a puzzle is hard depends on the order in which it is solved, and that differs between the
 * versions players see. So the measures are the average over this many versions.
 */
const VERSIONS = 40;

export function measuresOf(givens: Grid): Measures {
  const measures: Measures = { whole: 0, hard: {} };
  for (let seed = 0; seed < VERSIONS; seed++) {
    const version = versionFor(seed);
    for (const move of standardPath(parseGrid(inVersion(formatGrid(givens), version)))) {
      const share = move.seconds / VERSIONS;
      measures.whole += share;
      if (move.kind !== 'naked-single' && move.kind !== 'advanced') continue;
      const cell = version.from[move.cell]!;
      measures.hard[cell] = (measures.hard[cell] ?? 0) + share;
    }
  }
  return measures;
}
