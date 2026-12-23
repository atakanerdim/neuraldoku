/** Picks a puzzle: by level, or by the player's chance of success with each technique. */
import type { Level } from './difficulty';
import { LEVELS, movesOf, rate } from './difficulty';
import { generate } from './generator';
import type { Puzzle } from './generator';
import { parseGrid } from './grid';
import type { Grid } from './grid';
import { seededRandom } from './random';
import { solveUnique } from './solver';
import type { Technique } from './techniques';

/** The player's chance, per technique, of being right on the first try without a hint. */
export type Chances = Record<Technique, number>;

/** A puzzle that `search` found earlier for this level with this seed. */
export type FreshPuzzle = { level: Level; seed: number; givens: string };

/** Without `fresh` the same request always gives the same puzzle. */
export type PuzzleRequest = { seed: number; fresh?: readonly FreshPuzzle[] } & (
  { level: Level } | { chances: Chances; target: number }
);

/** How many candidate puzzles to generate and compare per level. */
export const CANDIDATES_PER_LEVEL = 3;

/** The techniques a puzzle demands when placing digits. */
export function demandsOf(givens: Grid): Set<Technique> {
  const moves = movesOf(givens);
  if (!moves) throw new Error('The known techniques do not solve this puzzle');
  return new Set(moves);
}

type Demands = Iterable<Technique>;

/** The demanded technique with which the player is least likely to succeed. */
const weakestOf = (demands: Demands, chances: Chances) =>
  [...demands]
    .map((technique) => ({ technique, chance: chances[technique] }))
    .reduce((a, b) => (b.chance < a.chance ? b : a));

export const weakestDemand = (givens: Grid, chances: Chances) =>
  weakestOf(demandsOf(givens), chances);

/**
 * The picking rule. A puzzle is as hard as the player's weakest link: an average would let dozens
 * of easy moves hide the few that make the puzzle hard. On a tie, the first candidate wins.
 */
export function closestToTarget<Candidate extends { demands: Demands }>(
  candidates: readonly Candidate[],
  chances: Chances,
  target: number,
) {
  return candidates
    .map((candidate) => ({ candidate, weakest: weakestOf(candidate.demands, chances) }))
    .reduce((a, b) =>
      Math.abs(b.weakest.chance - target) < Math.abs(a.weakest.chance - target) ? b : a,
    );
}

/** The stock was saved by an earlier visit, so its puzzles are checked against today's rules. */
function freshPuzzles(level: Level, fresh: readonly FreshPuzzle[] = []): Puzzle[] {
  return fresh
    .filter((f) => f.level === level)
    .flatMap(({ givens: text, seed }) => {
      const givens = parseGrid(text);
      const solution = solveUnique(givens);
      const rating = solution && rate(givens);
      return rating?.level === level ? [{ givens, solution: solution!, rating, seed }] : [];
    });
}

/** Candidates of every level, easiest first, so that a tie goes to the easier level. */
function pickFor({
  chances,
  target,
  seed,
  fresh,
}: Extract<PuzzleRequest, { chances: Chances }>): Puzzle {
  const random = seededRandom(seed);
  const candidates = LEVELS.flatMap((level) => {
    const seeds = Array.from({ length: CANDIDATES_PER_LEVEL }, () =>
      Math.floor(random() * 2 ** 32),
    );
    const found = freshPuzzles(level, fresh);
    return found.length > 0 ? found : seeds.map((s) => generate(level, s));
  }).map((puzzle) => ({ puzzle, demands: demandsOf(puzzle.givens) }));
  return closestToTarget(candidates, chances, target).candidate.puzzle;
}

export const producePuzzle = (request: PuzzleRequest): Puzzle =>
  'level' in request
    ? (freshPuzzles(request.level, request.fresh)[0] ?? generate(request.level, request.seed))
    : pickFor(request);
