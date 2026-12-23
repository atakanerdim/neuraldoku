import type { Grid } from '../engine/grid';
import { openNetwork } from '../solver/network';
import type { Network } from '../solver/network';
import { attempt, CONTESTANTS } from './contestants';
import type { Attempt, Contestant } from './contestants';

export type MatchRequest = { run: number; givens: Grid };
/** `attempt` is null if the contestant could not take part (the network did not open). */
export type MatchMessage = { run: number; who: Contestant; attempt: Attempt | null };
/** How much of the network has been downloaded. */
export type DownloadMessage = { percent: number };

const onPercent = (percent: number) => self.postMessage({ percent } satisfies DownloadMessage);

let network: Promise<Network> | undefined;
let last: Promise<void> = Promise.resolve();

async function match({ run, givens }: MatchRequest) {
  // One after another: at the same time they would slow each other down.
  for (const who of CONTESTANTS) {
    let result: Attempt | null = null;
    try {
      const net = who === 'network' ? await (network ??= openNetwork({ onPercent })) : null;
      result = await attempt(who, givens, net);
    } catch (error) {
      console.warn(error);
      network = undefined;
    }
    self.postMessage({ run, who, attempt: result } satisfies MatchMessage);
  }
}

self.onmessage = ({ data }: MessageEvent<MatchRequest>) => {
  last = last.then(() => match(data));
};
