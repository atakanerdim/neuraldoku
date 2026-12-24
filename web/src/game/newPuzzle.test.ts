import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { producePuzzle } from '../engine/choose';
import type { PuzzleRequest } from '../engine/choose';
import type * as Module from './newPuzzle';

const easy = (seed: number): PuzzleRequest => ({ level: 'easy', seed });

const started = vi.fn();
const ended = vi.fn();
let broken = false;
let newPuzzle: (typeof Module)['newPuzzle'];

class Generator {
  onmessage?: (event: { data: unknown }) => void;
  onerror?: () => void;
  terminate = ended;
  constructor() {
    started();
  }
  postMessage(request: PuzzleRequest) {
    setTimeout(() => {
      if (broken) this.onerror?.();
      else this.onmessage?.({ data: producePuzzle(request) });
    });
  }
}

beforeEach(async () => {
  vi.clearAllMocks();
  vi.resetModules();
  broken = false;
  vi.stubGlobal('Worker', Generator);
  ({ newPuzzle } = await import('./newPuzzle'));
});
afterEach(() => vi.unstubAllGlobals());

test('one generator makes one puzzle after the other', async () => {
  for (const seed of [1, 2, 3])
    expect(await newPuzzle(easy(seed))).toEqual(producePuzzle(easy(seed)));
  expect(started).toHaveBeenCalledOnce();
  expect(ended).not.toHaveBeenCalled();
});

test('two puzzles at the same time do not get mixed up, and one generator stays', async () => {
  const both = await Promise.all([newPuzzle(easy(1)), newPuzzle(easy(2))]);
  expect(both).toEqual([producePuzzle(easy(1)), producePuzzle(easy(2))]);
  expect(started).toHaveBeenCalledTimes(2);
  expect(ended).toHaveBeenCalledOnce();
  await newPuzzle(easy(3));
  expect(started).toHaveBeenCalledTimes(2);
});

test('a generator that fails is not asked again, and the puzzle comes all the same', async () => {
  broken = true;
  expect(await newPuzzle(easy(1))).toEqual(producePuzzle(easy(1)));
  expect(ended).toHaveBeenCalledOnce();
  broken = false;
  await newPuzzle(easy(2));
  expect(started).toHaveBeenCalledTimes(2);
});
