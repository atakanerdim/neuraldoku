import { describe, expect, test } from 'vitest';
import { generate } from '../engine/generator';
import { bit, PEERS } from '../engine/grid';
import type { GameRecord } from './events';
import { apply, eventsFor, newRecord, replay } from './state';
import type { Action } from './state';

const puzzle = generate('medium', 3);
const empty = puzzle.givens.flatMap((d, c) => (d === 0 ? [c] : []));
const wrongDigit = (cell: number) => (puzzle.solution[cell]! % 9) + 1;

function play(actions: Action[]) {
  const record: GameRecord = newRecord(puzzle, {
    id: 'game',
    player: 'player',
    startedAt: new Date('2026-12-23T12:00:00Z'),
  });
  let state = replay(record);
  actions.forEach((action, i) => {
    for (const event of eventsFor(state, action, (i + 1) * 1000)) {
      record.events.push(event);
      state = apply(state, event);
    }
  });
  return { record, state };
}

test('replaying the log reaches the same state', () => {
  const [a, b] = empty as [number, number];
  const { record, state } = play([
    { type: 'note', cell: b, digit: 1 },
    { type: 'digit', cell: a, digit: puzzle.solution[a]! },
    { type: 'digit', cell: b, digit: wrongDigit(b) },
    { type: 'undo' },
    { type: 'erase', cell: a },
  ]);
  const stored = JSON.parse(JSON.stringify(record)) as GameRecord;
  expect(replay(stored)).toEqual(state);
  expect(state.elapsed).toBe(5000);
});

test('the game ends when every cell is right, and accepts no moves after that', () => {
  const { record, state } = play(
    empty.map((cell) => ({ type: 'digit', cell, digit: puzzle.solution[cell]! })),
  );
  expect(state.status).toBe('completed');
  expect(state.mistakes).toBe(0);
  expect(record.events.at(-1)?.type).toBe('complete');
  expect(record.events.filter((e) => e.type === 'complete')).toHaveLength(1);
  expect(eventsFor(state, { type: 'erase', cell: empty[0]! }, 0)).toEqual([]);
});

test('a wrong digit is counted but does not end the game or distort technique labels', () => {
  const cell = empty[0]!;
  const other = empty[1]!;
  const clean = play([{ type: 'digit', cell: other, digit: puzzle.solution[other]! }]);
  const { record, state } = play([
    { type: 'digit', cell, digit: wrongDigit(cell) },
    { type: 'digit', cell: other, digit: puzzle.solution[other]! },
  ]);
  expect(state.mistakes).toBe(1);
  expect(record.events[0]).toMatchObject({ type: 'place', correct: false });
  expect(record.events[1]).toMatchObject({
    correct: true,
    technique: (clean.record.events[0] as { technique: string }).technique,
  });
});

describe('notes', () => {
  test('placing a digit clears that note from its peers; undo brings it back', () => {
    const cell = empty[0]!;
    const digit = puzzle.solution[cell]!;
    const peer = PEERS[cell]!.find((p) => puzzle.givens[p] === 0)!;
    const actions: Action[] = [
      { type: 'note', cell: peer, digit },
      { type: 'digit', cell, digit },
    ];
    expect(play(actions).state.notes[peer]).toBe(0);
    expect(play([...actions, { type: 'undo' }]).state.notes[peer]).toBe(bit(digit));
  });

  test('entering a note twice removes it', () => {
    const note: Action = { type: 'note', cell: empty[0]!, digit: 4 };
    expect(play([note, note]).state.notes[empty[0]!]).toBe(0);
  });
});

test('given digits never change, and moves without effect are not logged', () => {
  const given = puzzle.givens.findIndex((d) => d !== 0);
  const { record } = play([
    { type: 'digit', cell: given, digit: 1 },
    { type: 'erase', cell: given },
    { type: 'erase', cell: empty[0]! },
    { type: 'undo' },
  ]);
  expect(record.events).toEqual([]);
});

test('entering the same digit in a filled cell erases it', () => {
  const cell = empty[0]!;
  const digit = puzzle.solution[cell]!;
  const { state } = play([
    { type: 'digit', cell, digit },
    { type: 'digit', cell, digit },
  ]);
  expect(state.values[cell]).toBe(0);
});
