/**
 * The daily puzzle: the date alone decides the level and the seed, and the generator turns those
 * into the same puzzle in every browser. No server is involved.
 */
import type { PuzzleRequest } from '../engine/choose';
import type { Level } from '../engine/difficulty';

/** From Sunday to Saturday: starts the week easy and is hardest on Sunday. */
const LEVEL_OF_WEEKDAY: readonly Level[] = [
  'expert',
  'easy',
  'easy-plus',
  'medium',
  'medium',
  'hard',
  'hard',
];

/** The player's own calendar date as YYYY-MM-DD, so the puzzle changes at local midnight. */
export function dateKey(date: Date): string {
  const two = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

/** Midnight UTC: the weekday and the text of a date must not depend on the time zone. */
const asUtc = (day: string) => new Date(`${day}T00:00:00Z`);

export const dailyLevel = (day: string): Level => LEVEL_OF_WEEKDAY[asUtc(day).getUTCDay()]!;

export const dailyRequest = (day: string): PuzzleRequest & { level: Level } => ({
  level: dailyLevel(day),
  seed: Number(day.replaceAll('-', '')),
});

const dayFormat = new Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeZone: 'UTC' });
export const formatDay = (day: string) => dayFormat.format(asUtc(day));

/** The seven days of its week, Monday first. */
export function weekOf(day: string): string[] {
  const monday = asUtc(day);
  monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
  return Array.from({ length: 7 }, (_, i) => {
    const date = new Date(monday);
    date.setUTCDate(monday.getUTCDate() + i);
    return date.toISOString().slice(0, 10);
  });
}

const partFormat = (part: 'weekday' | 'month') => {
  const format = new Intl.DateTimeFormat('en-GB', { [part]: 'short', timeZone: 'UTC' });
  return (day: string) => format.format(asUtc(day));
};
export const weekdayOf = partFormat('weekday');
export const monthOf = partFormat('month');
