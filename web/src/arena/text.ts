import { LEVEL_NAMES } from '../ui/labels';
import type { Contestant } from './contestants';
import type { PuzzleSet } from './puzzleSets';

export const NAMES: Record<Contestant, string> = {
  search: 'Brute force',
  techniques: 'Rulebook',
  network: 'Doku',
};

/** How each of them goes about it. */
export const WAYS: Record<Contestant, string> = {
  search: 'Tries digits one by one and takes them back at every dead end.',
  techniques: 'Reasons step by step like a person and never guesses. It also writes your hints.',
  network: 'A network that learned from solved examples. Nobody told it the rules.',
};

/** “Extreme” is short for Sudoku-Extreme, a research benchmark; the page says so. */
export const SET_NAMES: Record<PuzzleSet, string> = { ...LEVEL_NAMES, extreme: 'Extreme' };

export function formatDuration(ms: number): string {
  // Browsers round their clock to 0.1 ms.
  if (ms < 0.1) return 'under 0.1 ms';
  if (ms < 1000) return `${Number(ms.toPrecision(2))} ms`;
  return `${(ms / 1000).toFixed(1)} s`;
}
