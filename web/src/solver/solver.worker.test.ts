import { expect, test, vi } from 'vitest';
import type { SolverMessage, SolverRequest } from './solver.worker';

const EMPTY = Array<number>(81).fill(0);

const STATE = new Float32Array(81 * 128);

/** Stands in for the network: never finds the answer, and counts the steps running at once. */
const network = vi.hoisted(() => ({ running: 0, mostAtOnce: 0 }));
vi.mock('./network', () => ({
  openNetwork: () =>
    Promise.resolve({
      start: () => async () => {
        network.mostAtOnce = Math.max(network.mostAtOnce, ++network.running);
        await new Promise((resolve) => setTimeout(resolve, 5));
        network.running--;
        return { scores: new Float32Array(81 * 9), y: STATE, z: STATE };
      },
    }),
}));

test('a new puzzle waits for the step in progress, then takes over', async () => {
  const messages: SolverMessage[] = [];
  vi.stubGlobal('postMessage', (message: SolverMessage) => messages.push(message));
  await import('./solver.worker');
  const ask = (data: SolverRequest) => void self.onmessage!(new MessageEvent('message', { data }));
  const thoughts = (run: number) => messages.filter((m) => m.type === 'thought' && m.run === run);

  ask({ run: 1, givens: EMPTY, name: 'first' });
  await new Promise((resolve) => setTimeout(resolve));
  expect(network.running).toBe(1);
  ask({ run: 2, givens: EMPTY, name: 'first' });
  await vi.waitFor(() => expect(thoughts(2).at(-1)).toMatchObject({ last: true }));

  expect(network.mostAtOnce).toBe(1);
  expect(thoughts(1)).toHaveLength(1);
});
