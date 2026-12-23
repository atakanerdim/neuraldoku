/** For tests only. */
import { act } from '@testing-library/react';
import type { Candidates, Grid } from '../engine/grid';
import type { SolverMessage, SolverRequest } from './solver.worker';

/** Stands in for the network: keeps the requests, and the test supplies the answers. */
export class FakeWorker {
  static last: FakeWorker;
  onmessage: ((event: { data: SolverMessage }) => void) | null = null;
  requests: SolverRequest[] = [];
  terminated = false;
  constructor() {
    FakeWorker.last = this;
  }
  postMessage(request: SolverRequest) {
    this.requests.push(request);
  }
  terminate() {
    this.terminated = true;
  }
  download(percent: number) {
    act(() => this.onmessage?.({ data: { type: 'download', percent } }));
  }
  answer(
    digits: Grid,
    end: { solved: boolean; last: boolean },
    sureness = 1,
    mind: Candidates = digits.map(() => 0),
  ) {
    const probabilities = digits.map((digit) =>
      Array.from({ length: 9 }, (_, i) =>
        i === digit - 1 ? sureness : i === digit % 9 ? 1 - sureness : 0,
      ),
    );
    const { run } = this.requests.at(-1)!;
    const thought = { digits, probabilities };
    act(() => this.onmessage?.({ data: { type: 'thought', run, thought, mind, ...end } }));
  }
}
