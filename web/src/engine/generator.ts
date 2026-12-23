import bank from './bank.json' with { type: 'json' };
import { rate } from './difficulty';
import type { Level, Rating } from './difficulty';
import { dig, fullGrid } from './dig';
import { CELLS, DIGITS, parseGrid } from './grid';
import type { Grid } from './grid';
import { seededRandom, shuffled } from './random';
import type { Random } from './random';
import { solveUnique } from './solver';

export type Puzzle = { givens: Grid; solution: Grid; rating: Rating; seed: number };

/** Fewest clues left in easy puzzles. */
const EASY_CLUES = 36;

/**
 * The same puzzle in disguise: digits renamed, rows and columns moved within and between their
 * bands, sometimes mirrored along the diagonal. The logic it needs stays the same.
 */
function disguise(grid: Grid, random: Random): Grid {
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

function candidate(level: Level, random: Random): Grid {
  if (level === 'easy') return dig(fullGrid(random), EASY_CLUES, random);
  if (level === 'easy-plus') return dig(fullGrid(random), 0, random);
  const puzzles = bank[level];
  return disguise(parseGrid(puzzles[Math.floor(random() * puzzles.length)]!), random);
}

/** The same level and seed give the same puzzle. */
export function generate(level: Level, seed: number): Puzzle {
  const random = seededRandom(seed);
  for (;;) {
    const givens = candidate(level, random);
    // In a disguise the engine can meet the steps in another order and count differently.
    const rating = rate(givens);
    if (rating?.level === level) return { givens, solution: solveUnique(givens)!, rating, seed };
  }
}
