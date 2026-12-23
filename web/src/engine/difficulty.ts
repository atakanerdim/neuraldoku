import { candidatesOf } from './grid';
import type { Grid } from './grid';
import { deduceNext, hardestOf, solveLogically, TECHNIQUES } from './techniques';
import type { Technique } from './techniques';

export type Level = 'easy' | 'easy-plus' | 'medium' | 'hard' | 'expert';
export const LEVELS: readonly Level[] = ['easy', 'easy-plus', 'medium', 'hard', 'expert'];

/**
 * The level a technique belongs to. That a naked single makes a puzzle clearly slower was
 * measured on people; the order of the advanced techniques is an assumption.
 */
const LEVEL_OF: Record<Technique, Level> = {
  'hidden-single': 'easy',
  'naked-single': 'easy-plus',
  'locked-candidates': 'medium',
  'naked-pair': 'medium',
  'hidden-pair': 'hard',
  'naked-triple': 'hard',
  'hidden-triple': 'hard',
  'x-wing': 'hard',
  'xy-wing': 'expert',
  swordfish: 'expert',
};

/**
 * How many advanced moves a puzzle of each level has. The bands do not overlap, so a level also
 * differs from its neighbor in how often it gets difficult. The limits are an
 * assumption.
 */
export const ADVANCED_MOVES: Record<Level, { min: number; max: number }> = {
  easy: { min: 0, max: 0 },
  'easy-plus': { min: 0, max: 0 },
  medium: { min: 3, max: 4 },
  hard: { min: 5, max: 7 },
  expert: { min: 8, max: Infinity },
};

export type Rating = {
  level: Level;
  hardest: Technique;
  /** How many moves need more than a single: the digit appears only after eliminations. */
  advanced: number;
  /** How many steps each technique takes; easiest first, only the ones used. */
  uses: { technique: Technique; count: number }[];
};

/**
 * The hardest technique each move needs when the easiest next digit is always placed, as for
 * `technique` in the event log. Null if the listed techniques cannot solve the puzzle.
 */
export function movesOf(grid: Grid): Technique[] | null {
  const values = [...grid];
  const moves: Technique[] = [];
  while (values.includes(0)) {
    const steps = deduceNext(candidatesOf(values));
    if (!steps) return null;
    const { cell, digit } = steps.at(-1)!.placement!;
    values[cell] = digit;
    moves.push(hardestOf(steps.map(({ technique }) => technique)));
  }
  return moves;
}

export function demandOf(moves: readonly Technique[]) {
  const hardest = hardestOf(moves);
  const advanced = moves.filter((technique) => !technique.endsWith('-single')).length;
  return { hardest, level: LEVEL_OF[hardest], advanced };
}

/**
 * What any puzzle demands, with the level of its hardest technique. Null if the listed techniques
 * cannot solve the puzzle, or if it is already full.
 */
export function describe(grid: Grid): Rating | null {
  // Checked first because it is quicker than finding the moves.
  const { solved, steps } = solveLogically(grid, candidatesOf(grid));
  const moves = solved && movesOf(grid);
  if (!moves || moves.length === 0) return null;
  const { hardest, level, advanced } = demandOf(moves);
  const uses = TECHNIQUES.map(({ id }) => ({
    technique: id,
    count: steps.filter((s) => s.technique === id).length,
  })).filter((u) => u.count > 0);
  return { level, hardest, advanced, uses };
}

/** As `describe`, but null unless the number of advanced moves fits the level too. */
export function rate(grid: Grid): Rating | null {
  const rating = describe(grid);
  if (!rating) return null;
  const { min, max } = ADVANCED_MOVES[rating.level];
  return rating.advanced < min || rating.advanced > max ? null : rating;
}
