/**
 * Looks for puzzles that need many advanced moves. They are too rare to find while the player
 * waits, so the app runs this in the background (`game/stock.ts`). `scripts/make-bank.mjs` fills
 * the bank with it, which serves the daily puzzle and the first games.
 */
import { diggerFor, fullGrid, HALF } from './dig';
import { ADVANCED_MOVES, demandOf, LEVELS, rate } from './difficulty';
import type { Level } from './difficulty';
import { bit, formatGrid } from './grid';
import type { Candidates, Grid } from './grid';
import { seededRandom, shuffled } from './random';
import { boardOf, fillSingles, place } from './solver';
import { applyStep, hardestOf, nextStep } from './techniques';
import type { Technique } from './techniques';

/** After this many changes in a row without progress, the search starts from a new grid. */
const PATIENCE = 400;
/** How many pairs of clues are put back before digging again. */
const PUT_BACK = 4;

/**
 * `demandOf(movesOf(grid))` without finding out which steps each move could do without: many
 * times quicker, and the level can only come out too high. Null if the techniques get stuck.
 * Singles are filled all at once, as they lead to the same board in any order, and all count as
 * naked ones: the searched levels do not tell them apart.
 */
function quickDemand(grid: Grid) {
  const board = boardOf(grid);
  const moves: Technique[] = ['naked-single'];
  for (;;) {
    fillSingles(board);
    if (!board.values.includes(0)) return demandOf(moves);
    let candidates: Candidates = [...board.masks];
    let hardest: Technique = 'naked-single';
    for (;;) {
      const step = nextStep(candidates);
      if (!step) return null;
      if (step.placement) {
        place(board, step.placement.cell, bit(step.placement.digit));
        break;
      }
      hardest = hardestOf([hardest, step.technique]);
      candidates = applyStep(candidates, step);
    }
    moves.push(hardest);
  }
}

type Demand = ReturnType<typeof quickDemand>;

/** More advanced moves is better; techniques above the level, or no solution, is useless. */
function scoreFor(level: Level, demand: Demand): number {
  if (!demand || LEVELS.indexOf(demand.level) > LEVELS.indexOf(level)) return -1;
  if (demand.advanced > ADVANCED_MOVES[level].max) return -1;
  return demand.advanced + (demand.level === level ? 0.5 : 0);
}

/** False only if `rate` would certainly not give the puzzle this level; it takes much longer. */
function mayFit(level: Level, demand: Demand): boolean {
  const { min, max } = ADVANCED_MOVES[level];
  return (
    demand !== null &&
    LEVELS.indexOf(demand.level) >= LEVELS.indexOf(level) &&
    demand.advanced >= min &&
    demand.advanced <= max
  );
}

/** The levels whose puzzles are too rare to be made on the spot. */
export type SearchedLevel = Exclude<Level, 'easy' | 'easy-plus'>;

/** Hill climbing: puts a few clues back, digs in another order and keeps what is not worse. */
export function search(level: SearchedLevel, seed: number): string {
  const random = seededRandom(seed);
  for (;;) {
    const full = fullGrid(random);
    const dig = diggerFor(full);
    const demands = new Map<string, Demand>();
    let best = full;
    let score = -1;
    let candidate = dig(full, 0, random);
    for (let stale = 0; stale < PATIENCE; stale++) {
      // Digging often ends at a puzzle seen before.
      const key = candidate.join('');
      const demand = demands.has(key) ? demands.get(key)! : quickDemand(candidate);
      demands.set(key, demand);
      const found = scoreFor(level, demand);
      if (found >= score) {
        if (found > score) stale = 0;
        best = candidate;
        score = found;
        if (mayFit(level, demand) && rate(best)?.level === level) return formatGrid(best);
      }
      const cleared = HALF.filter((cell) => best[cell] === 0);
      const back = new Set(shuffled(cleared, random).slice(0, PUT_BACK));
      const refilled = best.map((d, c) => (back.has(c) || back.has(80 - c) ? full[c]! : d));
      candidate = dig(refilled, 0, random);
    }
  }
}
