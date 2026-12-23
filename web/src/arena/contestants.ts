/** The solvers that meet in the arena. The page and the measurement both run them through here. */
import { candidatesOf } from '../engine/grid';
import type { Grid } from '../engine/grid';
import { findSolutions } from '../engine/solver';
import { solveLogically } from '../engine/techniques';
import type { Network } from '../solver/network';
import { think } from '../solver/think';
import { brokenCells } from '../solver/thought';

export const CONTESTANTS = ['search', 'techniques', 'network'] as const;
export type Contestant = (typeof CONTESTANTS)[number];

export type Attempt = {
  /** The final board; 0 where the solver left a cell empty. */
  grid: Grid;
  solved: boolean;
  /**
   * How hard the solver worked, in its own unit: wrong digits taken back (search), steps of
   * reasoning (techniques), rounds of thinking (network). Not comparable between solvers.
   */
  effort: number;
  ms: number;
};

/** The same judge for everyone: a full board that keeps the clues and breaks no rule. */
export const isSolution = (givens: Grid, grid: Grid) =>
  !grid.includes(0) && brokenCells(givens, grid).size === 0;

type Answer = Pick<Attempt, 'grid' | 'effort'>;

function search(givens: Grid): Answer {
  let placed = 0;
  const [solution] = findSolutions(givens, 1, undefined, () => placed++);
  const empty = givens.filter((digit) => digit === 0).length;
  return { grid: solution ?? givens, effort: solution ? placed - empty : placed };
}

function techniques(givens: Grid): Answer {
  const { grid, steps } = solveLogically(givens, candidatesOf(givens));
  return { grid, effort: steps.length };
}

async function network(givens: Grid, net: Network): Promise<Answer> {
  let answer: Answer = { grid: givens, effort: 0 };
  for await (const { thought } of think(net, givens))
    answer = { grid: thought.digits, effort: answer.effort + 1 };
  return answer;
}

/** `net` is needed only for the network; opening it does not count as solving time. */
export async function attempt(
  who: Contestant,
  givens: Grid,
  net: Network | null,
): Promise<Attempt> {
  if (who === 'network' && !net) throw new Error('The network is not open');
  const start = performance.now();
  const answer =
    who === 'network'
      ? await network(givens, net!)
      : who === 'search'
        ? search(givens)
        : techniques(givens);
  const ms = performance.now() - start;
  return { ...answer, ms, solved: isSolution(givens, answer.grid) };
}
