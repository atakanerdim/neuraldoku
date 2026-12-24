import { expect, test } from 'vitest';
import { generate } from '../engine/generator';
import { TECHNIQUES } from '../engine/techniques';
import type { Chances } from '../engine/choose';
import type { GameRecord } from '../game/events';
import { finishTime } from '../game/race';
import { newRecord } from '../game/state';
import { forecastTime } from './forecast';
import { playGhost, withGhost } from './ghost';
import { rivalProgress, rivalTime, roundsOf } from './rounds';

const puzzle = generate('medium', 4);
const start = newRecord(puzzle, { id: 'game', player: 'player', startedAt: new Date(0) });
const forecast = forecastTime({ givens: start.puzzle.givens, level: 'medium' }, [])!;
const level = {
  pace: { slowness: 2, moves: 0 },
  chances: Object.fromEntries(TECHNIQUES.map(({ id }) => [id, 0.9])) as Chances,
};
const cells = [...start.puzzle.givens].filter((digit) => digit === '.').length;

test('without a race, its side fills up digit by digit and ends at the forecast', () => {
  const progress = rivalProgress({ ...start, forecast })!;
  expect(progress.map(({ filled }) => filled)).toEqual(
    Array.from({ length: cells + 1 }, (_, i) => i),
  );
  expect(progress.map(({ t }) => t)).toEqual(progress.map(({ t }) => t).sort((a, b) => a - b));
  expect(progress.at(-1)!.t).toBeCloseTo(forecast.expected);
  expect(rivalTime({ ...start, forecast })).toBe(forecast.expected);
});

test('in a race, its side is the game of the ghost', () => {
  const race = withGhost({ ...start, forecast }, level, 1);
  expect(rivalProgress(race)!.at(-1)).toEqual({ t: rivalTime(race), filled: cells });
  expect(rivalTime(race)).toBe(finishTime(race.race!.ghost));
});

test('an older record without a forecast has no other side', () => {
  expect(rivalProgress(start)).toBeNull();
  expect(rivalTime(start)).toBeNull();
});

test('the score counts finished games, and a tie goes to the forecast', () => {
  const events = playGhost(start, level, 3);
  const time = finishTime(events)!;
  const played = (expected: number): GameRecord => ({
    ...start,
    events,
    forecast: { ...forecast, expected },
  });
  const unfinished = { ...start, forecast, events: events.slice(0, 3) };
  const rounds = roundsOf([
    played(time + 1),
    unfinished,
    played(time),
    { ...start, events },
    played(time - 1),
  ]);
  expect(rounds.map(({ won }) => won)).toEqual([true, false, false]);
  expect(rounds.map((round) => round.time)).toEqual([time, time, time]);
});
