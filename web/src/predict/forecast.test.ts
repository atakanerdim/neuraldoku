import { describe, expect, test } from 'vitest';
import humanTimes from '../../../ml/data/cloud-sudoku/puzzles.csv?raw';
import type { Chances } from '../engine/choose';
import { generate } from '../engine/generator';
import type { Level } from '../engine/difficulty';
import { formatGrid } from '../engine/grid';
import { normal, seededRandom } from '../engine/random';
import { TECHNIQUES } from '../engine/techniques';
import type { GameRecord } from '../game/events';
import { newRecord } from '../game/state';
import { forecastTime, nextLogRatio, outcomeOf, practicedSeconds, t90 } from './forecast';
import type { PastGame } from './forecast';
import { playGhost } from './ghost';

const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;

test("people's mean times grow in proportion to the expected time", () => {
  const points = humanTimes
    .trim()
    .split('\n')
    .slice(1)
    .flatMap((row) => {
      const [, puzzle, , seconds] = row.split(',');
      const practiced = practicedSeconds(puzzle!);
      return practiced === null ? [] : [{ x: Math.log(practiced), y: Math.log(Number(seconds)) }];
    });
  expect(points).toHaveLength(1478);
  const [mx, my] = [mean(points.map((p) => p.x)), mean(points.map((p) => p.y))];
  const slope =
    mean(points.map(({ x, y }) => (x - mx) * (y - my))) /
    mean(points.map(({ x }) => (x - mx) ** 2));
  // 1 means: twice the expected time, twice the real time.
  expect(slope).toBeCloseTo(1, 1);
  expect(my - mx).toBeCloseTo(0, 1);
});

test('the limit of the range matches a table of the t distribution', () => {
  expect(t90(6)).toBeCloseTo(1.44, 2);
  expect(t90(10)).toBeCloseTo(1.372, 2);
  expect(t90(30)).toBeCloseTo(1.31, 2);
});

describe('for players who are as the model assumes', () => {
  /** The next game of 4,000 made-up players, each with their own mean and spread. */
  const nextGames = (played: number) => {
    const random = seededRandom(played + 1);
    return Array.from({ length: 4000 }, () => {
      const chi = Array.from({ length: 6 }, () => normal(random) ** 2).reduce((a, b) => a + b, 0);
      const spread = 0.35 * Math.sqrt(6 / chi);
      const own = Math.log(2) + (spread / Math.sqrt(0.5)) * normal(random);
      const play = () => own + spread * normal(random);
      const past = Array.from({ length: played }, () => ({ logRatio: play(), sameLevel: true }));
      const { middle, reach } = nextLogRatio(past);
      return { held: Math.abs(play() - middle) <= reach, reach };
    });
  };

  test.each([0, 1, 5, 20])('8 of 10 ranges hold after %d games', (played) => {
    // The simulation itself is precise to about 0.02.
    expect(Math.abs(mean(nextGames(played).map((g) => Number(g.held))) - 0.8)).toBeLessThan(0.02);
  });

  test('the range narrows as games come in', () => {
    const reach = [0, 1, 5, 20].map((played) => mean(nextGames(played).map((g) => g.reach)));
    expect(reach).toEqual([...reach].sort((a, b) => b - a));
    expect(reach.at(-1)!).toBeLessThan(0.7 * reach[0]!);
  });
});

test('a game at another level says less, and uneven times widen the range', () => {
  const games = (logRatios: number[], sameLevel: boolean): PastGame[] =>
    logRatios.map((logRatio) => ({ logRatio, sameLevel }));
  const start = nextLogRatio([]).middle;
  const here = nextLogRatio(games([2, 2, 2], true));
  const elsewhere = nextLogRatio(games([2, 2, 2], false));
  expect(elsewhere.middle).toBeGreaterThan(start);
  expect(here.middle).toBeGreaterThan(elsewhere.middle);
  expect(here.reach).toBeLessThan(elsewhere.reach);
  expect(nextLogRatio(games([0, 2, 0, 2], true)).reach).toBeGreaterThan(
    nextLogRatio(games([1, 1, 1, 1], true)).reach,
  );
});

describe('from game records', () => {
  const certain = Object.fromEntries(TECHNIQUES.map(({ id }) => [id, 1])) as Chances;
  const played = (level: Level, slowness: number, count: number): GameRecord[] =>
    Array.from({ length: count }, (_, i) => {
      const record = newRecord(generate(level, i + 1), {
        id: `${level}-${i}`,
        player: 'player',
        startedAt: new Date(i),
      });
      const pace = { slowness, moves: 100 };
      return { ...record, events: playGhost(record, { pace, chances: certain }, i) };
    });
  const puzzle = {
    givens: formatGrid(generate('easy-plus', 50).givens),
    level: 'easy-plus',
  } as const;
  const practiced = practicedSeconds(puzzle.givens)! * 1000;

  test('a new player gets the guess for new players', () => {
    const forecast = forecastTime(puzzle, [])!;
    expect(forecast).toMatchObject({ games: 0, sameLevel: 0 });
    expect(forecast.expected / practiced).toBeCloseTo(2, 0);
    expect(forecast.low).toBeLessThan(forecast.expected);
    expect(forecast.high).toBeGreaterThan(forecast.expected);
  });

  test.each([1, 4])('a player %d times as slow as practiced ones is recognized', (slowness) => {
    const forecast = forecastTime(puzzle, played('easy-plus', slowness, 10))!;
    expect(forecast).toMatchObject({ games: 10, sameLevel: 10 });
    expect(forecast.expected / practiced / slowness).toBeGreaterThan(0.8);
    expect(forecast.expected / practiced / slowness).toBeLessThan(1.2);
  });

  test('unfinished games do not count, and other levels are told apart', () => {
    const [finished, left] = played('easy', 1, 2);
    const abandoned = { ...left!, events: [{ t: 5000, type: 'abandon' } as const] };
    expect(forecastTime(puzzle, [abandoned])).toEqual(forecastTime(puzzle, []));
    expect(forecastTime(puzzle, [abandoned, finished!])).toMatchObject({ games: 1, sameLevel: 0 });
  });
});

test('a forecast is judged by the range that was shown', () => {
  const forecast = { model: 'x', expected: 10, low: 5, high: 20, games: 0, sameLevel: 0 };
  expect([4, 5, 20, 21].map((time) => outcomeOf(forecast, time))).toEqual([
    'faster',
    'held',
    'held',
    'slower',
  ]);
});
