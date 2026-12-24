import type { Level } from '../engine/difficulty';
import { colOf, rowOf } from '../engine/grid';
import type { Technique } from '../engine/techniques';
import type { GameRecord } from '../game/events';
import { plural } from './words';

export const LEVEL_NAMES: Record<Level, string> = {
  easy: 'Easy',
  'easy-plus': 'Easy+',
  medium: 'Medium',
  hard: 'Hard',
  expert: 'Expert',
};

export function gameName({ daily, broke, race, puzzle }: GameRecord): string {
  const level = LEVEL_NAMES[puzzle.level];
  if (daily) return `Daily ${level.toLowerCase()}`;
  if (race) return `Race, ${level.toLowerCase()}`;
  return broke ? `Broke the AI, ${level.toLowerCase()}` : level;
}

export const LEVEL_NOTES: Record<Level, string> = {
  easy: 'There is always a digit with only one spot left.',
  'easy-plus': 'Once or twice, you have to see that a cell can take only one digit.',
  medium: 'A few moves need pencil notes.',
  hard: 'More moves need notes, and trickier ones.',
  expert: 'Notes and patterns, again and again.',
};

export const TECHNIQUE_NAMES: Record<Technique, string> = {
  'hidden-single': 'Hidden single',
  'naked-single': 'Naked single',
  'locked-candidates': 'Locked candidates',
  'naked-pair': 'Naked pair',
  'hidden-pair': 'Hidden pair',
  'naked-triple': 'Naked triple',
  'hidden-triple': 'Hidden triple',
  'x-wing': 'X-wing',
  'xy-wing': 'XY-wing',
  swordfish: 'Swordfish',
};

export const namesOf = (techniques: readonly Technique[]) =>
  techniques.map((technique) => TECHNIQUE_NAMES[technique]).join(', ');

export const TECHNIQUE_NOTES: Record<Technique, string> = {
  'hidden-single': 'The only spot a digit fits',
  'naked-single': 'The only digit a cell can take',
  'locked-candidates': 'A digit confined to where a box and a line meet',
  'naked-pair': 'Two cells, same two candidates',
  'hidden-pair': 'Two digits, same two cells',
  'naked-triple': 'Three cells, three candidates in all',
  'hidden-triple': 'Three digits, same three cells',
  'x-wing': 'A digit in the same two columns of two rows',
  'xy-wing': 'Three linked cells with two candidates each',
  swordfish: 'An X-wing across three rows',
};

/** The row and column step of each arrow key. */
export const ARROWS: Record<string, [number, number]> = {
  ArrowUp: [-1, 0],
  ArrowDown: [1, 0],
  ArrowLeft: [0, -1],
  ArrowRight: [0, 1],
};

export const cellName = (cell: number) => `Row ${rowOf(cell) + 1}, column ${colOf(cell) + 1}`;

export const formatPercent = (chance: number) => `${Math.round(chance * 100)}%`;

/** "8 to 23%", or "97%" if whole percents show no difference between the two. */
export function formatSpan(low: number, high: number): string {
  const [from, to] = [formatPercent(low), formatPercent(high)];
  return from === to ? to : `${from.slice(0, -1)} to ${to}`;
}

/** Whole minutes, in words: "14 min", "1 h 5 min". */
export function formatMinutes(ms: number): string {
  const total = Math.round(ms / 60_000);
  if (total < 60) return `${total} min`;
  return `${Math.floor(total / 60)} h` + (total % 60 > 0 ? ` ${total % 60} min` : '');
}

/** "18 to 41 min"; the unit is said once if both ends are under an hour. */
export function formatRange(low: number, high: number): string {
  if (low === 0) return `under ${formatMinutes(high)}`;
  return `${high < 3_600_000 ? low / 60_000 : formatMinutes(low)} to ${formatMinutes(high)}`;
}

/** A lead, in one unit: "40 seconds", "3 minutes". */
export function formatGap(ms: number): string {
  const seconds = Math.max(1, Math.round(ms / 1000));
  return seconds < 90 ? plural(seconds, 'second') : plural(Math.round(seconds / 60), 'minute');
}

export function formatTime(ms: number): string {
  const total = Math.floor(ms / 1000);
  const two = (n: number) => String(n).padStart(2, '0');
  const hours = Math.floor(total / 3600);
  const rest = `${two(Math.floor(total / 60) % 60)}:${two(total % 60)}`;
  return hours > 0 ? `${hours}:${rest}` : rest;
}
