/**
 * Looks for puzzles in which singles run out often. They are too rare to find while the player
 * waits, so the app runs this in the background (`game/stock.ts`). `scripts/make-bank.mjs` fills
 * the bank with it, which serves the daily puzzle and the first games.
 */
import { diggerFor, fullGrid, HALF } from './dig';
import { ADVANCED_MOVES, demandOf, LEVELS, rate, wavesOf } from './difficulty';
import type { Level } from './difficulty';
import { formatGrid } from './grid';
import type { Grid } from './grid';
import { seededRandom, shuffled } from './random';

/** After this many changes in a row without progress, the search starts from a new grid. */
const PATIENCE = 400;
/** How many pairs of clues are put back before digging again. */
const PUT_BACK = 4;

/** Running out of singles more often is better; techniques above the level, or no solution, is useless. */
function scoreFor(level: Level, grid: Grid): number {
  const waves = wavesOf(grid);
  if (!waves) return -1;
  const demand = demandOf(waves);
  if (LEVELS.indexOf(demand.level) > LEVELS.indexOf(level)) return -1;
  if (demand.advanced > ADVANCED_MOVES[level].max) return -1;
  return demand.advanced + (demand.level === level ? 0.5 : 0);
}

/** The levels whose puzzles are too rare to be made on the spot. */
export type SearchedLevel = Exclude<Level, 'easy' | 'easy-plus'>;

/** Hill climbing: puts a few clues back, digs in another order and keeps what is not worse. */
export function search(level: SearchedLevel, seed: number): string {
  const random = seededRandom(seed);
  for (;;) {
    const full = fullGrid(random);
    const dig = diggerFor(full);
    const scores = new Map<string, number>();
    let best = full;
    let score = -1;
    let candidate = dig(full, 0, random);
    for (let stale = 0; stale < PATIENCE; stale++) {
      // Digging often ends at a puzzle seen before.
      const key = candidate.join('');
      const found = scores.get(key) ?? scoreFor(level, candidate);
      scores.set(key, found);
      if (found >= score) {
        if (found > score) stale = 0;
        best = candidate;
        score = found;
        if (rate(best)?.level === level) return formatGrid(best);
      }
      const cleared = HALF.filter((cell) => best[cell] === 0);
      const back = new Set(shuffled(cleared, random).slice(0, PUT_BACK));
      const refilled = best.map((d, c) => (back.has(c) || back.has(80 - c) ? full[c]! : d));
      candidate = dig(refilled, 0, random);
    }
  }
}
