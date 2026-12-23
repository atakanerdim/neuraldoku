import { expect, test } from 'vitest';
import { producePuzzle } from '../engine/choose';
import { formatGrid } from '../engine/grid';
import type { GameEvent } from '../game/events';
import { newRecord } from '../game/state';
import { dailyLevel, dailyRequest, dateKey, formatDay } from './daily';
import { outcomesOf, shareText, summarize } from './summary';
import type { DailyGame } from './summary';

const DAY = '2026-12-21';

test('the date is the one on the player’s own calendar', () => {
  expect(dateKey(new Date(2026, 0, 5, 0, 0))).toBe('2026-01-05');
  expect(dateKey(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
  expect(formatDay(DAY)).toBe('21 December 2026');
});

test('the week starts easy and ends with an expert puzzle', () => {
  const week = [21, 22, 23, 24, 25, 26, 27].map((d) => dailyLevel(`2026-12-${d}`));
  expect(week).toEqual(['easy', 'easy-plus', 'medium', 'medium', 'hard', 'hard', 'expert']);
});

/**
 * Players compare results, so a date must keep its puzzle. If this fails, the generator now gives
 * every date another puzzle: refresh it with -u only if that is intended.
 */
test('a date always gives the same puzzle', () => {
  const givens = (day: string) => formatGrid(producePuzzle(dailyRequest(day)).givens);
  expect(['2026-12-21', '2026-12-23', '2026-12-25', '2026-12-27'].map(givens))
    .toMatchInlineSnapshot(`
      [
        "....1..6.2...463...469.8.5.382.54.7...4...2...7.36.845.2.7.541...549...3.1..2....",
        "...4.3.9..91...2...6...183.9....25.....5...2...2..46.8.3.6...82..9...7...8..7..1.",
        "6.4..8.......1..5....9.47.......2..851.....9....3..41..972..3............834..9..",
        "...89....5..36..89....1.4.38.74...963.6........9...81...3...1.5....3.26.1..7...38",
      ]
    `);
});

function game(startedAt: string, play: (empty: number[], solution: string) => GameEvent[]) {
  const puzzle = producePuzzle(dailyRequest(DAY));
  const record = newRecord(puzzle, {
    id: startedAt,
    player: 'p',
    startedAt: new Date(startedAt),
    daily: DAY,
  });
  const empty = puzzle.givens.flatMap((d, c) => (d === 0 ? [c] : []));
  return { ...record, events: play(empty, record.puzzle.solution) } as DailyGame;
}

const finished = (startedAt: string) =>
  game(startedAt, (empty, solution) => {
    const place = (cell: number, correct = true): GameEvent => {
      const digit = Number(solution[cell]);
      return {
        t: 1000,
        type: 'place',
        cell,
        digit: correct ? digit : (digit % 9) + 1,
        correct,
        technique: 'hidden-single',
      };
    };
    const [helped, slipped] = [empty[0]!, empty.at(-1)!];
    return [
      { t: 10, type: 'hint', techniques: ['hidden-single'], cell: helped, digit: 1 },
      place(slipped, false),
      ...empty.map((cell) => place(cell)),
      { t: 754_000, type: 'complete' },
    ];
  });

test('the first digit or hint decides the color of a cell', () => {
  const record = finished('2026-12-21T10:00:00Z');
  const outcomes = outcomesOf(record);
  const empty = [...record.puzzle.givens].filter((c) => c === '.').length;
  const count = (o: string) => outcomes.filter((x) => x === o).length;
  expect([count('hint'), count('mistake'), count('unaided')]).toEqual([1, 1, empty - 2]);
  expect(outcomes[record.puzzle.givens.indexOf('.')]).toBe('hint');
  expect(count('given')).toBe(81 - empty);
});

test('the text gives the result, not the solution, and counts attempts', () => {
  const record = finished('2026-12-21T10:00:00Z');
  const moves = [...record.puzzle.givens].filter((c) => c === '.').length;
  const lines = shareText(summarize(record, [record])).split('\n');
  expect(lines.slice(0, 2)).toEqual([
    'Neuraldoku, daily puzzle, 21 December 2026',
    'Easy: 12:34, 1 hint, 1 mistake',
  ]);
  expect(lines[2]).toMatch(/^🟨/u);
  expect(lines[4]).toMatch(/🟥$/u);
  expect(lines[5]).toContain(`I got ${moves - 2} of ${moves} moves right unaided.`);

  const left = game('2026-12-21T09:00:00Z', () => [{ t: 5, type: 'abandon' }]);
  expect(shareText(summarize(record, [left, record]))).toContain('1 mistake, attempt 2');
});

test('what the model expected comes only from the games before this one', () => {
  const record = finished('2026-12-21T10:00:00Z');
  const before = finished('2026-12-20T10:00:00Z');
  const after = finished('2026-12-22T10:00:00Z');
  const expected = (games: DailyGame[]) => summarize(record, games).model!.expected;
  expect(expected([record, after])).toBe(expected([]));
  expect(expected([before, record])).toBeGreaterThan(expected([]));
});
