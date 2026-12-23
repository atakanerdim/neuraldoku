import type { Candidates, Grid } from '../engine/grid';
import { readMind } from './mind';
import { openNetwork } from './network';
import type { Network } from './network';
import { think } from './think';
import type { ThinkingStep } from './think';

export type SolverRequest = { run: number; givens: Grid };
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

async function solve({ run, givens }: SolverRequest): Promise<void> {
  try {
    network ??= openNetwork({ onPercent: (percent) => send({ type: 'download', percent }) });
    if (run !== current) return;
    for await (const { network: numbers, ...step } of think(await network, givens)) {
      send({ type: 'thought', run, mind: readMind(givens, numbers), ...step });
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
