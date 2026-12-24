import type { Level } from '../../web/src/engine/difficulty';
import { generate } from '../../web/src/engine/generator';
import { formatGrid, parseGrid } from '../../web/src/engine/grid';
import { randomSeed } from '../../web/src/engine/random';
import { search } from '../../web/src/engine/search';
import { solveUnique } from '../../web/src/engine/solver';
import { LEVELS } from '../../web/src/league/rules';
import { WEEK } from '../src/season';
import { measuresOf } from './measures';

/**
 * A puzzle that is not in the game: medium ones are searched for, because `generate` takes them
 * from the bank that comes with the game. The random seeds are not kept.
 */
const newPuzzle = (level: Level): string =>
  level === 'medium'
    ? search(level, randomSeed())
    : formatGrid(generate(level, randomSeed()).givens);

/** The SQL that adds a season with its puzzles. */
export function seasonSql(
  id: number,
  startsAt: number,
  weeks: number,
  puzzle: (level: Level) => string = newPuzzle,
): string {
  const statements = [`INSERT INTO season VALUES (${id}, ${startsAt}, ${weeks});`];
  for (let week = 1; week <= weeks; week++) {
    for (const [slot, level] of LEVELS.entries()) {
      const givens = puzzle(level);
      const solution = formatGrid(solveUnique(parseGrid(givens))!);
      const measures = JSON.stringify(measuresOf(parseGrid(givens)));
      statements.push(
        `INSERT INTO puzzle VALUES (${id}, ${week}, ${slot}, '${level}', '${givens}', '${solution}', '${measures}');`,
      );
    }
  }
  return statements.join('\n') + '\n';
}

/** Seasons that follow each other without a break, so that the league goes on by itself. */
export function seasonsSql(
  id: number,
  startsAt: number,
  weeks: number,
  seasons: number,
  puzzle?: (level: Level) => string,
) {
  const lasts = weeks * WEEK;
  const sql = Array.from({ length: seasons }, (_, i) =>
    seasonSql(id + i, startsAt + i * lasts, weeks, puzzle),
  ).join('');
  return { sql, endsAt: startsAt + seasons * lasts };
}
