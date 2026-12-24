import { expect, test } from 'vitest';
import report from '../../../ml/reports/loop.json';
import { seededRandom } from '../engine/random';
import { TECHNIQUES } from '../engine/techniques';
import { InformedTracker } from './informed';
import { compare, interval, picksOf } from './measure';
import { playThrough } from './play';
import type { Picker } from './play';
import { PLAYER_KINDS } from './players';

const { games, target } = report.stamp.settings;
const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;
const GAMES = 12;
const play = (picker: Picker, players: number) =>
  Array.from({ length: players }, (_, seed) =>
    playThrough({ kind: 'steady', picker, games: GAMES, target }, seed),
  );
const players = {
  nothing: play('nothing', 30),
  game: play('game', 30),
  closest: play('closest', 10),
  informed: play('informed', 10),
};
type Played = keyof typeof players;

test('the game still picks as it did when it was measured', () => {
  const again = playThrough({ kind: 'steady', picker: 'game', games, target }, 0);
  expect(picksOf(again), 'Run `npm run measure-loop` and update the docs').toEqual(
    report.firstPlayer,
  );
}, 30_000);

test('the event log shows the success rate the players were given', () => {
  const rounds = players.game.flatMap((player) => player.rounds);
  const total = rounds.reduce((sum, { attempts }) => sum + attempts.total, 0);
  const right = rounds.reduce((sum, { attempts }) => sum + attempts.right, 0);
  const expected = rounds.reduce((sum, r) => sum + r.attempts.total * r.named.actual, 0);
  expect(rounds.every(({ attempts }) => attempts.total > 0)).toBe(true);
  expect(Math.abs(right - expected) / total).toBeLessThan(0.02);
});

test('a picker that knows nothing never improves, the game does', () => {
  const errorIn = (picker: Played, game: number) =>
    mean(
      players[picker].map(({ rounds }) => {
        const { expected, actual } = rounds[game - 1]!.named;
        return Math.abs(expected - actual);
      }),
    );
  expect(errorIn('nothing', GAMES)).toBeCloseTo(errorIn('nothing', 1), 10);
  expect(errorIn('game', 1)).toBeCloseTo(errorIn('nothing', 1), 10);
  expect(errorIn('game', GAMES)).toBeLessThan(0.5 * errorIn('game', 1));
});

test('only the game tries new techniques, in every fifth game at most', () => {
  const triedBy = (picker: Played) =>
    players[picker].map(({ rounds }) =>
      rounds.flatMap(({ trying }, game) => (trying ? [game + 1] : [])),
    );
  expect(triedBy('closest').flat()).toEqual([]);
  expect(triedBy('game').every((games) => games.every((game) => game % 5 === 0))).toBe(true);
  expect(triedBy('game').flat().length).toBeGreaterThan(players.game.length);
});

test('nobody comes closer to the target than a picker who knows the player', () => {
  for (const { rounds } of [...players.closest, ...players.informed])
    for (const { weakest, best } of rounds)
      expect(Math.abs(best.weakest - target)).toBeLessThanOrEqual(Math.abs(weakest - target));
});

test('the informed yardstick starts from the average player and ends at the real one', () => {
  const many = Array.from({ length: 4000 }, (_, seed) =>
    PLAYER_KINDS.steady(seededRandom(seed)).chances(),
  );
  const fresh = new InformedTracker();
  for (const { id } of TECHNIQUES)
    expect(Math.abs(fresh.predict({ technique: id }) - mean(many.map((c) => c[id])))).toBeLessThan(
      0.02,
    );

  const [player, random] = [many[0]!, seededRandom(1)];
  const taught = new InformedTracker();
  for (let i = 0; i < 2000; i++)
    for (const technique of ['naked-single', 'x-wing'] as const)
      taught.observe({ technique, success: random() < player[technique] });
  expect(taught.predict({ technique: 'naked-single' })).toBeCloseTo(player['naked-single'], 1);
  expect(taught.predict({ technique: 'x-wing' })).toBeCloseTo(player['x-wing'], 1);
});

test('two pickers are compared on the same players', () => {
  const trial = { kind: 'steady', picker: 'closest', games: GAMES, target } as const;
  const zero = { value: 0, low: 0, high: 0 };
  const same = compare(players.closest, players.closest, trial);
  expect(same['1-30']).toEqual({ offTarget: zero, errorNamed: zero });

  const ignorant = players.nothing.slice(0, players.closest.length);
  const { errorNamed } = compare(ignorant, players.closest, trial)['1-30']!;
  expect(errorNamed!.low).toBeGreaterThan(0);
});

test('the interval of a known sample', () => {
  expect(interval([])).toBeNull();
  expect(interval([0.3, 0.3, 0.3])).toEqual({ value: 0.3, low: 0.3, high: 0.3 });
  // The mean of 400 fair coins has a standard error of 0.025.
  const coins = interval(Array.from({ length: 400 }, (_, i) => i % 2))!;
  expect(Math.abs(coins.low - (0.5 - 1.96 * 0.025))).toBeLessThan(0.01);
  expect(Math.abs(coins.high - (0.5 + 1.96 * 0.025))).toBeLessThan(0.01);
});
