import { expect, test } from 'vitest';
import { generate } from '../engine/generator';
import type { GameEvent, GameRecord } from './events';
import { filledAt, leadOf, progressOf } from './race';
import { newRecord } from './state';

const puzzle = generate('easy', 4);
const [a, b] = puzzle.givens.flatMap((d, c) => (d === 0 ? [c] : [])) as [number, number];
const record = newRecord(puzzle, { id: 'game', player: 'player', startedAt: new Date(0) });
const place = (t: number, cell: number, digit = puzzle.solution[cell]!): GameEvent => ({
  t,
  type: 'place',
  cell,
  digit,
  correct: digit === puzzle.solution[cell],
  technique: 'hidden-single',
});

test('progress counts wrong digits, not corrections, and goes back on undo', () => {
  const wrong = (puzzle.solution[a]! % 9) + 1;
  const progress = progressOf(record, [
    place(1000, a, wrong),
    place(2000, a),
    place(3000, b),
    { t: 4000, type: 'undo' },
  ]);
  expect(progress).toEqual([
    { t: 0, filled: 0 },
    { t: 1000, filled: 1 },
    { t: 3000, filled: 2 },
    { t: 4000, filled: 1 },
  ]);
  expect([999, 1000, 3500, 9999].map((t) => filledAt(progress, t))).toEqual([0, 1, 2, 1]);
});

test('the lead is known only once the player has finished', () => {
  const race = { model: 'test', slowness: 1, moves: 0, ghost: [{ t: 5000, type: 'complete' }] };
  const game = (events: GameEvent[]) => ({ ...record, race, events }) as GameRecord;
  expect(leadOf(game([]))).toBeNull();
  expect(leadOf(game([{ t: 3000, type: 'complete' }]))).toBe(2000);
  expect(leadOf(game([{ t: 6000, type: 'complete' }]))).toBe(-1000);
  expect(leadOf({ ...record, events: [{ t: 3000, type: 'complete' }] })).toBeNull();
});
