import type { Grid } from '../engine/grid';
import type { Random } from '../engine/random';
import type { Network, NetworkStep } from './network';
import { brokenCells, MAX_STEPS, readThought } from './thought';
import type { Thought } from './thought';

export type ThinkingStep = {
  thought: Thought;
  /** What the network's own numbers were at this step. */
  network: NetworkStep;
  /** The answer follows the rules. */
  solved: boolean;
  /** No more steps will come. */
  last: boolean;
};

/** Lets the network think until its answer follows the rules or its steps run out. */
export async function* think(
  network: Network,
  givens: Grid,
  random?: Random,
): AsyncGenerator<ThinkingStep> {
  const next = network.start(givens, random);
  for (let step = 1; step <= MAX_STEPS; step++) {
    const numbers = await next();
    const thought = readThought(numbers.scores);
    const solved = brokenCells(givens, thought.digits).size === 0;
    const last = solved || step === MAX_STEPS;
    yield { thought, network: numbers, solved, last };
    if (last) return;
  }
}
