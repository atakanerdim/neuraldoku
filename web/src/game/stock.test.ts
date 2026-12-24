import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { producePuzzle } from '../engine/choose';
import type { FreshPuzzle } from '../engine/choose';
import type { Level } from '../engine/difficulty';
import { rate } from '../engine/difficulty';
import { generate } from '../engine/generator';
import { formatGrid, parseGrid } from '../engine/grid';
import { search } from '../engine/search';
import { findSolutions } from '../engine/solver';
import { freshPuzzle } from './newPuzzle';
import { fillStock, fillStockSoon, loadStock, nextMissing, STOCK_SIZE, STOCKED } from './stock';

const KEY = 'neuraldoku-stock';
const save = (stock: unknown) => localStorage.setItem(KEY, JSON.stringify(stock));
const fresh = (level: Level, seed: number): FreshPuzzle => ({
  level,
  seed,
  givens: formatGrid(generate(level, seed).givens),
});

beforeEach(() => localStorage.clear());
afterEach(() => vi.unstubAllGlobals());

test('the search finds a puzzle of the level with one solution, the same for a seed', () => {
  const givens = search('medium', 1);
  expect(findSolutions(parseGrid(givens), 2)).toHaveLength(1);
  expect(rate(parseGrid(givens))?.level).toBe('medium');
  expect(search('medium', 1)).toBe(givens);
}, 30_000);

test('a puzzle in stock is played once, then the bank takes over', async () => {
  const [one, other] = [fresh('hard', 1), fresh('medium', 2)];
  save([one, other]);
  const request = { level: 'hard', seed: 5 } as const;
  const first = await freshPuzzle(request);
  expect(formatGrid(first.givens)).toBe(one.givens);
  expect(first.seed).toBe(1);
  expect(loadStock()).toEqual([other]);
  expect(await freshPuzzle(request)).toEqual(generate('hard', 5));
});

test('a puzzle that no longer fits its level is not played', () => {
  const stock = [{ ...fresh('medium', 1), level: 'expert' as const }];
  const request = { level: 'expert', seed: 3 } as const;
  expect(producePuzzle({ ...request, fresh: stock })).toEqual(generate('expert', 3));
});

test('puzzles that no longer fit their level make room for new ones', () => {
  vi.stubGlobal('Worker', undefined);
  const good = fresh('hard', 1);
  save([{ ...fresh('medium', 1), level: 'expert' }, good]);
  fillStock();
  expect(loadStock()).toEqual([good]);
});

test('damaged data in the browser is ignored', () => {
  localStorage.setItem(KEY, 'not a list');
  expect(loadStock()).toEqual([]);
  const good = fresh('medium', 1);
  save([null, { level: 'medium', seed: 1, givens: '12' }, { ...good, level: 'x' }, good]);
  expect(loadStock()).toEqual([good]);
});

test('the worker is asked until every level is full, then stops', () => {
  const asked: Level[] = [];
  const terminate = vi.fn();
  let answer = () => {};
  class SearchWorker {
    onmessage?: (event: { data: FreshPuzzle }) => void;
    terminate = terminate;
    postMessage({ level, seed }: { level: Level; seed: number }) {
      asked.push(level);
      answer = () => this.onmessage?.({ data: { ...fresh(level, asked.length), seed } });
    }
  }
  vi.stubGlobal('Worker', SearchWorker);

  fillStock();
  fillStock(); // Already searching.
  expect(asked).toEqual(['medium']);
  while (terminate.mock.calls.length === 0) answer();
  expect(asked.slice(0, 4)).toEqual(['medium', 'hard', 'expert', 'medium']);
  expect(loadStock()).toHaveLength(STOCKED.length * STOCK_SIZE);
  expect(nextMissing(loadStock())).toBeNull();

  fillStock();
  expect(asked).toHaveLength(STOCKED.length * STOCK_SIZE);
});

test('the search does not start while a page opens', () => {
  vi.useFakeTimers();
  const started = vi.fn();
  vi.stubGlobal(
    'Worker',
    class {
      constructor() {
        started();
        throw new Error('Not in this test');
      }
    },
  );
  fillStockSoon();
  vi.advanceTimersByTime(3000);
  // A game opens: its page needs the processor, too.
  fillStockSoon();
  vi.advanceTimersByTime(5000);
  expect(started).not.toHaveBeenCalled();
  vi.advanceTimersByTime(5000);
  expect(started).toHaveBeenCalledOnce();
  vi.useRealTimers();
});
