import type { Grid } from '../engine/grid';
import type { Network } from './network';
import { brokenCells, MAX_STEPS, readThought } from './thought';
import type { Thought } from './thought';

export type ThinkingStep = {
  thought: Thought;
  /** The answer follows the rules. */
  solved: boolean;
  /** No more steps will come. */
  last: boolean;
};

/** Lets the network think until its answer follows the rules or its steps run out. */
export async function* think(network: Network, givens: Grid): AsyncGenerator<ThinkingStep> {
  const next = network.start(givens);
  for (let step = 1; step <= MAX_STEPS; step++) {
    const thought = readThought(await next());
    const solved = brokenCells(givens, thought.digits).size === 0;
    const last = solved || step === MAX_STEPS;
    yield { thought, solved, last };
    if (last) return;
  }
}
