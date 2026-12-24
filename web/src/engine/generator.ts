import bank from './bank.json' with { type: 'json' };
import { rate } from './difficulty';
import type { Level, Rating } from './difficulty';
import { dig, fullGrid } from './dig';
import { CELLS, DIGITS, parseGrid } from './grid';
import type { Grid } from './grid';
import { seededRandom, shuffled } from './random';
import type { Random } from './random';
import rare from './rare.json' with { type: 'json' };
import { solveUnique } from './solver';
import type { Technique } from './techniques';

export type Puzzle = { givens: Grid; solution: Grid; rating: Rating; seed: number };

/** Fewest clues left in easy puzzles. */
const EASY_CLUES = 36;

/**
 * The same puzzle in disguise: digits renamed, rows and columns moved within and between their
 * bands, sometimes mirrored along the diagonal. The logic it needs stays the same.
 */
export function disguise(grid: Grid, random: Random): Grid {
  const names = [0, ...shuffled(DIGITS, random)];
  const lines = () =>
    shuffled([0, 1, 2], random).flatMap((band) =>
      shuffled([0, 1, 2], random).map((line) => band * 3 + line),
    );
  const [rows, columns] = [lines(), lines()];
  const mirrored = random() < 0.5;
  return CELLS.map((cell) => {
    const [row, column] = [rows[Math.floor(cell / 9)]!, columns[cell % 9]!];
    return names[grid[mirrored ? column * 9 + row : row * 9 + column]!]!;
  });
}

const fromList = (puzzles: readonly string[], random: Random) =>
  disguise(parseGrid(puzzles[Math.floor(random() * puzzles.length)]!), random);

function candidate(level: Level, random: Random): Grid {
  if (level === 'easy') return dig(fullGrid(random), EASY_CLUES, random);
  if (level === 'easy-plus') return dig(fullGrid(random), 0, random);
  return fromList(bank[level], random);
}

/** The same level and seed give the same puzzle. */
export function generate(level: Level, seed: number): Puzzle {
  const random = seededRandom(seed);
  for (;;) {
    const givens = candidate(level, random);
    const rating = rate(givens);
    if (rating?.level === level) return { givens, solution: solveUnique(givens)!, rating, seed };
  }
}

/** The techniques that few puzzles of `generate` need. */
export type RareTechnique = keyof typeof rare;
export const isRare = (technique: Technique): technique is RareTechnique => technique in rare;

/** A puzzle whose hardest technique is the given one. The same seed gives the same puzzle. */
export function generateRare(technique: RareTechnique, seed: number): Puzzle {
  const givens = fromList(rare[technique], seededRandom(seed));
  return { givens, solution: solveUnique(givens)!, rating: rate(givens)!, seed };
}
