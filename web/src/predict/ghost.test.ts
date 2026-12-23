import { describe, expect, test } from 'vitest';
import { generate } from '../engine/generator';
import type { Chances } from '../engine/choose';
import { TECHNIQUES } from '../engine/techniques';
import type { GameRecord } from '../game/events';
import { leadOf } from '../game/race';
import { newRecord, replay } from '../game/state';
import { attemptsOf } from './attempts';
import { chancesFor } from './decision';
import { playGhost, withGhost } from './ghost';
import type { GhostLevel } from './ghost';
import { learnPace, NEW_PLAYER } from './stuck';

const evenChances = (chance: number) =>
  Object.fromEntries(TECHNIQUES.map(({ id }) => [id, chance])) as Chances;
const level = (slowness: number, chance: number): GhostLevel => ({
  pace: { slowness, moves: 100 },
  chances: evenChances(chance),
});

const puzzles = [generate('easy', 1), generate('hard', 2)];
const records = puzzles.map((puzzle, i) =>
  newRecord(puzzle, { id: `game-${i}`, player: 'player', startedAt: new Date(i) }),
);
/** The ghost's games, as if a player had played them. */
const games = (ghost: GhostLevel, rounds: number): GameRecord[] =>
  records.flatMap((record, i) =>
    Array.from({ length: rounds }, (_, round) => ({
      ...record,
      id: `${i}-${round}`,
      events: playGhost(record, ghost, i * 1000 + round),
    })),
  );

const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;

test('the ghost finishes the puzzle, and the same seed plays the same game', () => {
  for (const record of records) {
    const events = playGhost(record, level(1, 0.7), 7);
    expect(replay({ ...record, events }).status).toBe('completed');
    expect(events.every((e, i) => i === 0 || e.t >= events[i - 1]!.t)).toBe(true);
    expect(playGhost(record, level(1, 0.7), 7)).toEqual(events);
    expect(playGhost(record, level(1, 0.7), 8)).not.toEqual(events);
  }
});

describe('read by the models that watch the player, the ghost looks like the player', () => {
  test.each([0.5, 1, 2])('pace: slowness %d comes back', (slowness) => {
    const measured = learnPace(games(level(slowness, 0.8), 10)).slowness;
    expect(measured / slowness).toBeGreaterThan(0.85);
    expect(measured / slowness).toBeLessThan(1.15);
  });

  test.each([0.5, 0.9])('success: chance %d comes back', (chance) => {
    const attempts = attemptsOf(games(level(1, chance), 10));
    expect(mean(attempts.map((a) => Number(a.success)))).toBeCloseTo(chance, 1);
  });
});

test('slower or more error-prone players get a slower ghost', () => {
  const duration = (ghost: GhostLevel) => mean(games(ghost, 10).map((g) => g.events.at(-1)!.t));
  const usual = duration(level(1, 0.9));
  expect(duration(level(2, 0.9))).toBeGreaterThan(1.8 * usual);
  expect(duration(level(1, 0.5))).toBeGreaterThan(1.2 * usual);
});

test('the race is kept apart from what the models learn about the player', () => {
  const race = withGhost(records[0]!, { pace: NEW_PLAYER, chances: chancesFor([]) }, 1);
  expect(race.race).toMatchObject({ slowness: 2, moves: 0 });
  expect(race.events).toEqual([]);
  expect(attemptsOf([race])).toEqual([]);
  expect(learnPace([race])).toEqual(NEW_PLAYER);
  expect(leadOf(race)).toBeNull();
});
