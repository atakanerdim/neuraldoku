/**
 * Looks for puzzles that need many advanced moves. They are too rare to find while the player
 * waits, so the app runs this in the background (`game/stock.ts`). `scripts/make-bank.mjs` fills
 * the bank with it, which serves the daily puzzle and the first games.
 */
import { dig, fullGrid, HALF } from './dig';
import { ADVANCED_MOVES, demandOf, LEVELS, rate } from './difficulty';
import type { Level } from './difficulty';
import { candidatesOf, formatGrid } from './grid';
import type { Candidates, Grid } from './grid';
import { seededRandom, shuffled } from './random';
import { applyStep, hardestOf, nextStep } from './techniques';
import type { Technique } from './techniques';

/** After this many changes in a row without progress, the search starts from a new grid. */
const PATIENCE = 400;
/** How many pairs of clues are put back before digging again. */
const PUT_BACK = 4;

/**
 * `demandOf(movesOf(grid))` without finding out which steps each move could do without: many
 * times quicker, and the level can only come out too high. Null if the techniques get stuck.
 */
function quickDemand(grid: Grid) {
  const values = [...grid];
  const moves: Technique[] = [];
  for (let left = values.filter((d) => d === 0).length; left > 0; left--) {
    let candidates: Candidates = candidatesOf(values);
    let hardest: Technique | undefined;
    for (;;) {
      const step = nextStep(candidates);
      if (!step) return null;
      hardest = hardestOf(hardest ? [hardest, step.technique] : [step.technique]);
      if (step.placement) {
        values[step.placement.cell] = step.placement.digit;
        break;
      }
      candidates = applyStep(candidates, step);
    }
    moves.push(hardest);
  }
  return demandOf(moves);
}

/** More advanced moves is better; techniques above the level, or no solution, is useless. */
function scoreFor(level: Level, grid: Grid): number {
  const demand = quickDemand(grid);
  if (!demand || LEVELS.indexOf(demand.level) > LEVELS.indexOf(level)) return -1;
  if (demand.advanced > ADVANCED_MOVES[level].max) return -1;
  return demand.advanced + (demand.level === level ? 0.5 : 0);
}

/** Hill climbing: puts a few clues back, digs in another order and keeps what is not worse. */
export function search(level: Level, seed: number): string {
  const random = seededRandom(seed);
  for (;;) {
    const full = fullGrid(random);
    let best = full;
    let score = -1;
    let candidate = dig(full, 0, random);
    for (let stale = 0; stale < PATIENCE; stale++) {
      const found = scoreFor(level, candidate);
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
