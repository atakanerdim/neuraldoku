import { LEVELS } from '../engine/difficulty';
import type { Level } from '../engine/difficulty';
import { generate } from '../engine/generator';
import { parseGrid } from '../engine/grid';
import type { Grid } from '../engine/grid';
import extreme from './extreme.json';

/** The game's levels, and puzzles from a research benchmark (source in extreme.json). */
export type PuzzleSet = Level | 'extreme';
export const PUZZLE_SETS: readonly PuzzleSet[] = [...LEVELS, 'extreme'];
export const EXTREME: readonly string[] = extreme.puzzles;

/** The same puzzles on every run: seeds 1, 2, 3 … of the game's own generator. */
export const puzzlesOf = (set: PuzzleSet, count = EXTREME.length): Grid[] =>
  EXTREME.slice(0, count).map((extreme, i) =>
    set === 'extreme' ? parseGrid(extreme) : generate(set, i + 1).givens,
  );
