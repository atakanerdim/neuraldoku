import { LEVEL_NAMES } from '../ui/labels';
import type { Contestant } from './contestants';
import type { PuzzleSet } from './puzzleSets';

export const NAMES: Record<Contestant, string> = {
  search: 'Search',
  techniques: 'Techniques',
  network: 'Network',
};

export const SET_NAMES: Record<PuzzleSet, string> = { ...LEVEL_NAMES, extreme: 'Sudoku-Extreme' };

export function formatDuration(ms: number): string {
  // Browsers round their clock to 0.1 ms.
  if (ms < 0.1) return 'under 0.1 ms';
  if (ms < 1000) return `${Number(ms.toPrecision(2))} ms`;
  return `${(ms / 1000).toFixed(1)} s`;
}
