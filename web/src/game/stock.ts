/**
 * New puzzles, made in the background and kept in the browser until they are played. The search
 * for a hard or expert puzzle takes too long to wait for, but not longer than a game.
 */
import type { FreshPuzzle } from '../engine/choose';
import { LEVELS, rate } from '../engine/difficulty';
import { parseGrid } from '../engine/grid';
import { randomSeed } from '../engine/random';
import type { SearchedLevel } from '../engine/search';

const KEY = 'neuraldoku-stock';

/** The levels that need a search; easy and Easy+ puzzles are made on the spot. */
export const STOCKED: readonly SearchedLevel[] = ['medium', 'hard', 'expert'];

/** Puzzles kept per level: as many as the model compares when it picks the next round. */
export const STOCK_SIZE = 3;

function isFresh(item: unknown): item is FreshPuzzle {
  if (typeof item !== 'object' || item === null) return false;
  const { level, seed, givens } = item as Partial<FreshPuzzle>;
  return (
    LEVELS.includes(level!) &&
    typeof seed === 'number' &&
    typeof givens === 'string' &&
    /^[1-9.]{81}$/.test(givens)
  );
}

export function loadStock(): FreshPuzzle[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(saved) ? saved.filter(isFresh) : [];
  } catch {
    return [];
  }
}

/** False if the browser does not allow saving. */
function saveStock(stock: readonly FreshPuzzle[]): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(stock));
    return true;
  } catch {
    return false;
  }
}

/** Takes a puzzle out, so that it is not played twice. */
export const removeFromStock = (used: string) =>
  saveStock(loadStock().filter(({ givens }) => givens !== used));

/** The level with the fewest puzzles, the quicker one on a tie; null if nothing is missing. */
export function nextMissing(stock: readonly FreshPuzzle[]): SearchedLevel | null {
  const sizeOf = (level: SearchedLevel) => stock.filter((p) => p.level === level).length;
  const level = STOCKED.reduce((a, b) => (sizeOf(b) < sizeOf(a) ? b : a));
  return sizeOf(level) < STOCK_SIZE ? level : null;
}

let searching = false;

/** Drops puzzles that an earlier version saved and that no longer fit their level. */
const pruneStock = () =>
  saveStock(loadStock().filter(({ level, givens }) => rate(parseGrid(givens))?.level === level));

/** Fills the stock one puzzle at a time in a worker, which stops when nothing is missing. */
export function fillStock() {
  if (searching) return;
  pruneStock();
  const first = nextMissing(loadStock());
  if (!first) return;
  let worker: Worker;
  try {
    worker = new Worker(new URL('../engine/search.worker.ts', import.meta.url), {
      type: 'module',
    });
  } catch {
    return; // Without a worker the game plays from the bank.
  }
  searching = true;
  const ask = (level: SearchedLevel) => worker.postMessage({ level, seed: randomSeed() });
  const stop = () => {
    worker.terminate();
    searching = false;
  };
  worker.onerror = stop;
  worker.onmessage = ({ data }: MessageEvent<FreshPuzzle>) => {
    const stock = [...loadStock(), data];
    const next = nextMissing(stock);
    if (saveStock(stock) && next) ask(next);
    else stop();
  };
  ask(first);
}

/** So long (ms) the search waits after a page has opened. */
const REST = 8000;

let waiting: ReturnType<typeof setTimeout> | undefined;

/**
 * Fills the stock once the page has come to rest. The search keeps a processor busy, and a slow
 * phone needs it for the motion.
 */
export function fillStockSoon() {
  clearTimeout(waiting);
  waiting = setTimeout(fillStock, REST);
}
