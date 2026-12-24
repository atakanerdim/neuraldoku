import { producePuzzle } from '../engine/choose';
import type { PuzzleRequest } from '../engine/choose';
import type { Puzzle } from '../engine/generator';
import { formatGrid } from '../engine/grid';
import { fillStockSoon, loadStock, removeFromStock } from './stock';

/** The generator that has done its work and waits for more: a slow phone takes long to start one. */
const idle: Worker[] = [];

/** Generates in a worker so the screen does not freeze; if that cannot start, generates here. */
export async function newPuzzle(request: PuzzleRequest): Promise<Puzzle> {
  let worker = idle.pop();
  try {
    worker ??= new Worker(new URL('../engine/generator.worker.ts', import.meta.url), {
      type: 'module',
    });
    const asked = worker;
    const puzzle = await new Promise<Puzzle>((resolve, reject) => {
      asked.onmessage = ({ data }: MessageEvent<Puzzle>) => resolve(data);
      asked.onerror = () => reject(new Error('Could not start the generator'));
      asked.postMessage(request);
    });
    // Two can have worked at the same time. It is enough to keep one.
    if (idle.length > 0) asked.terminate();
    else idle.push(asked);
    return puzzle;
  } catch {
    worker?.terminate();
    return producePuzzle(request);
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
  fillStockSoon();
}
