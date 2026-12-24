import type { Candidates, Grid } from '../engine/grid';
import { seededRandom } from '../engine/random';
import { readMind } from './mind';
import { openNetwork } from './network';
import type { Network, NetworkName } from './network';
import { think } from './think';
import type { ThinkingStep } from './think';

/** All requests to one worker name the same network. */
export type SolverRequest = {
  run: number;
  givens: Grid;
  name: NetworkName;
  /** Start from the random draft with this number, not from the usual one. */
  draft?: number;
};
export type SolverMessage =
  | ({ type: 'thought'; run: number; mind: Candidates } & Omit<ThinkingStep, 'network'>)
  | { type: 'download'; percent: number }
  | { type: 'error' };

const send = (message: SolverMessage) => self.postMessage(message);

let network: Promise<Network> | undefined;
let current = 0;
let queue = Promise.resolve();

/**
 * Runs wait for each other: on a GPU the network never answers if a step starts while another is
 * still going. A new puzzle ends the current run, so it waits for one step at most.
 */
self.onmessage = ({ data }: MessageEvent<SolverRequest>) => {
  current = data.run;
  queue = queue.then(() => solve(data));
};

async function solve({ run, givens, name, draft }: SolverRequest): Promise<void> {
  try {
    network ??= openNetwork({
      name,
      onPercent: (percent) => send({ type: 'download', percent }),
    });
    if (run !== current) return;
    const random = draft === undefined ? undefined : seededRandom(draft);
    for await (const { network: numbers, ...step } of think(await network, givens, random)) {
      send({ type: 'thought', run, mind: readMind(givens, numbers, name), ...step });
      // Let the next message (a new puzzle) in.
      await new Promise((resolve) => setTimeout(resolve));
      if (run !== current) return;
    }
  } catch (error) {
    console.warn(error);
    network = undefined;
    if (run === current) send({ type: 'error' });
  }
}
