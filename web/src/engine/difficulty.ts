import { bit, candidatesOf } from './grid';
import type { Candidates, Grid } from './grid';
import { boardOf, place } from './solver';
import { deduceNext, easiestSteps, eliminate, hardestOf, TECHNIQUES } from './techniques';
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
 * How often the player runs out of singles in a puzzle of each level and has to eliminate
 * candidates to go on. The bands do not overlap, so a level also differs from its neighbor in how
 * often it gets difficult. The limits are an assumption.
 */
export const ADVANCED_MOVES: Record<Level, { min: number; max: number }> = {
  easy: { min: 0, max: 0 },
  'easy-plus': { min: 0, max: 0 },
  medium: { min: 2, max: 3 },
  hard: { min: 4, max: 6 },
  expert: { min: 7, max: Infinity },
};

export type Rating = {
  level: Level;
  hardest: Technique;
  /** How often there is no single left, and a digit appears only after eliminations. */
  advanced: number;
  /**
   * How often each technique is needed; easiest first, only the ones needed. A single gives one
   * digit; the eliminations of an advanced technique can give several at once and count once.
   */
  uses: { technique: Technique; count: number }[];
};

/** Digits that can be placed at the same time, and the hardest technique they need. */
type Wave = { technique: Technique; digits: number };

/**
 * The easiest way through a puzzle: place every digit that is ready, then look again. Everything
 * the easiest technique finds counts at once, so the order of the search does not matter: the
 * same puzzle with other digits, or turned, gives the same waves. Null if the listed techniques
 * cannot solve the puzzle.
 */
export function wavesOf(grid: Grid): Wave[] | null {
  const board = boardOf(grid);
  const waves: Wave[] = [];
  while (board.values.includes(0)) {
    let candidates: Candidates = [...board.masks];
    let steps = easiestSteps(candidates);
    let technique = steps[0]?.technique;
    while (steps.length > 0 && !steps[0]!.placement) {
      candidates = eliminate(
        candidates,
        steps.flatMap(({ eliminations }) => eliminations),
      );
      steps = easiestSteps(candidates);
      if (steps.length > 0) technique = hardestOf([technique!, steps[0]!.technique]);
    }
    if (steps.length === 0) return null;
    let digits = 0;
    for (const { placement } of steps) {
      const { cell, digit } = placement!;
      // Found twice if the digit has one place left in two units.
      if (board.values[cell] !== 0) continue;
      place(board, cell, bit(digit));
      digits++;
    }
    waves.push({ technique: technique!, digits });
  }
  return waves;
}

/**
 * The hardest technique each move needs for a player who always places the first of the easiest
 * digits and then looks again, as for `technique` in the event log. Which digit comes first
 * depends on how the puzzle is turned, so levels come from `wavesOf`. Null as there.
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

const isAdvanced = (technique: Technique) => !technique.endsWith('-single');

export function demandOf(waves: readonly Wave[]) {
  const hardest = hardestOf(waves.map(({ technique }) => technique));
  const advanced = waves.filter(({ technique }) => isAdvanced(technique)).length;
  return { hardest, level: LEVEL_OF[hardest], advanced };
}

/**
 * What any puzzle demands, with the level of its hardest technique. Null if the listed techniques
 * cannot solve the puzzle, or if it is already full.
 */
export function describe(grid: Grid): Rating | null {
  const waves = wavesOf(grid);
  if (!waves || waves.length === 0) return null;
  const { hardest, level, advanced } = demandOf(waves);
  const uses = TECHNIQUES.map(({ id }) => ({
    technique: id,
    count: waves
      .filter(({ technique }) => technique === id)
      .reduce((sum, { digits }) => sum + (isAdvanced(id) ? 1 : digits), 0),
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
