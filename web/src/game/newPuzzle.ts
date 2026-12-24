import { producePuzzle } from '../engine/choose';
import type { PuzzleRequest } from '../engine/choose';
import type { Puzzle } from '../engine/generator';
import { formatGrid } from '../engine/grid';
import { fillStock, loadStock, removeFromStock } from './stock';

/** Generates in a worker so the screen does not freeze; if that cannot start, generates here. */
export async function newPuzzle(request: PuzzleRequest): Promise<Puzzle> {
  let worker: Worker | undefined;
  try {
    worker = new Worker(new URL('../engine/generator.worker.ts', import.meta.url), {
      type: 'module',
    });
    const started = worker;
    return await new Promise<Puzzle>((resolve, reject) => {
      started.onmessage = ({ data }: MessageEvent<Puzzle>) => resolve(data);
      started.onerror = () => reject(new Error('Could not start the generator'));
      started.postMessage(request);
    });
  } catch {
    return producePuzzle(request);
  } finally {
    worker?.terminate();
  }
}

/**
 * A puzzle nobody has seen, if one of the right level is in stock; otherwise one from the bank.
 * Not for the daily puzzle, which must be the same in every browser.
 */
export async function freshPuzzle(request: PuzzleRequest): Promise<Puzzle> {
  const puzzle = await newPuzzle({ ...request, fresh: loadStock() });
  takeFromStock(puzzle);
  return puzzle;
}

/** The puzzle is about to be played; another one takes its place in the background. */
export function takeFromStock(puzzle: Puzzle) {
  removeFromStock(formatGrid(puzzle.givens));
  fillStock();
}
