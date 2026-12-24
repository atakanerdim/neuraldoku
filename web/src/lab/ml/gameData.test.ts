import { expect, test } from 'vitest';
import { normal, seededRandom } from '../../engine/random';
import type { GameEvent, GameRecord } from '../../game/events';
import { DEFAULT_CONFIG } from '../experiments';
import { scaled, unscaled } from './data';
import { gameDataset, latestMoves, MIN_MOVES, movesInGame, shortage, type Move } from './gameData';
import { predict } from './network';
import { playGames } from './testGames';
import { createRun, grade, guessMetric, runToEnd, toTime, validationMetric } from './training';

const [game] = playGames(1);
const open = [...game!.puzzle.givens].flatMap((c, cell) => (c === '.' ? [cell] : []));
const withEvents = (events: GameEvent[]): GameRecord => ({ ...game!, events });
const place = (seconds: number, i: number, correct = true): GameEvent => ({
  t: seconds * 1000,
  type: 'place',
  cell: open[i]!,
  digit: 1,
  correct,
  technique: 'naked-single',
});

test('a move is a first digit in a cell, timed from the digit before it', () => {
  const moves = movesInGame(
    withEvents([
      place(30, 0), // Reading the board: not counted.
      place(40, 1, false),
      place(45, 1), // The second try in a cell does not count, but the clock restarts.
      { t: 50_000, type: 'pause' },
      { t: 50_000, type: 'resume' },
      place(52, 2),
    ]),
  );
  expect(moves).toEqual([
    { game: 'game-0', seconds: 10, empty: open.length - 1, difficulty: 1, mistake: true },
    { game: 'game-0', seconds: 7, empty: open.length - 2, difficulty: 1, mistake: false },
  ]);
});

test.each<GameEvent>([
  { t: 35_000, type: 'hint', techniques: ['naked-single'], cell: open[1]!, digit: 1 },
  { t: 35_000, type: 'check', wrong: [] },
  { t: 35_000, type: 'offer', stuck: 0.9, model: 'test' },
])('the digit after help ($type) is not counted', (help) => {
  const moves = movesInGame(withEvents([place(30, 0), help, place(40, 1), place(46, 2)]));
  expect(moves.map((move) => move.seconds)).toEqual([6]);
});

test('only the latest 200 moves are used, oldest first', () => {
  const games = playGames(6);
  const all = games.flatMap(movesInGame);
  expect(all.length).toBeGreaterThan(200);
  expect(latestMoves(games.toReversed())).toEqual(all.slice(-200));
});

const move = (patch: Partial<Move> = {}): Move => ({
  game: 'g',
  seconds: 10,
  empty: 30,
  difficulty: 0,
  mistake: false,
  ...patch,
});

test('says what is missing for each task', () => {
  const few = Array.from({ length: MIN_MOVES - 1 }, () => move());
  expect(shortage(few, 'regression')).toEqual({ what: 'moves', have: 49, need: 50 });
  const clean = [...few, move()];
  expect(shortage(clean, 'regression')).toBeNull();
  expect(shortage(clean, 'classification')).toEqual({ what: 'mistakes', have: 0, need: 5 });
  const wrong = clean.map((m) => ({ ...m, mistake: true }));
  expect(shortage(wrong, 'classification')).toMatchObject({ what: 'clean moves', have: 0 });
});

test('the split shares no move, keeps mistakes on both sides and depends on the seed', () => {
  const moves = Array.from({ length: 60 }, (_, i) => move({ mistake: i < 5 }));
  const { train, validation, targets } = gameDataset(moves, 'classification', 1);
  expect([...train, ...validation].sort((a, b) => a - b)).toEqual(moves.map((_, i) => i));
  for (const part of [train, validation]) expect(part.some((n) => targets[n] === 1)).toBe(true);
  expect(gameDataset(moves, 'classification', 2).train).not.toEqual(train);
});

test('identical inputs do not break the scaling or the training', () => {
  const moves = Array.from({ length: MIN_MOVES }, () => move());
  const run = runToEnd(createRun(DEFAULT_CONFIG, gameDataset(moves, 'regression', 1)));
  expect(run.status).toBe('finished');
  expect(validationMetric(run)).toBeLessThan(0.5);
});

test('positive control: from the log of a player with a known rule, the model finds the rule', () => {
  const dataset = gameDataset(latestMoves(playGames(4)), 'regression', 1);
  const run = runToEnd(
    createRun(
      {
        ...DEFAULT_CONFIG,
        hiddenLayers: 0,
        batchSize: 1000,
        optimizer: { id: 'sgd', learningRate: 0.1, momentum: 0 },
      },
      dataset,
    ),
  );
  // ln(seconds) = 1 + 0.04 × empty cells
  const slope =
    (run.network.params[0]! * dataset.targetScale.deviation) / dataset.inputScales[0]!.deviation;
  expect(slope).toBeCloseTo(0.04, 5);
  // The second input, tricky or not, is always 0 here, so only the third number is the offset.
  const atMean = unscaled(dataset.targetScale, run.network.params[2]!);
  expect(atMean - slope * dataset.inputScales[0]!.mean).toBeCloseTo(1, 4);
  expect(validationMetric(run)).toBeLessThan(0.01);
  expect(guessMetric(dataset)).toBeGreaterThan(1);
});

test('positive control: tricky moves that take longer are told apart from quick ones', () => {
  const random = seededRandom(7);
  const moves = Array.from({ length: 200 }, () => {
    const tricky = random() < 0.2;
    const seconds = (tricky ? 60 : 6) * Math.exp(0.3 * normal(random));
    return move({ empty: Math.floor(50 * random()), difficulty: tricky ? 5 : 0, seconds });
  });
  const dataset = gameDataset(moves, 'regression', 1);
  const run = runToEnd(createRun(DEFAULT_CONFIG, dataset));
  const guess = (tricky: number) =>
    toTime(
      dataset,
      predict(run.network, [
        scaled(dataset.inputScales[0]!, 25),
        scaled(dataset.inputScales[1]!, tricky),
      ]),
    );
  expect(guess(1) / guess(0)).toBeGreaterThan(7);
  expect(guess(1) / guess(0)).toBeLessThan(14);
  expect(grade(run)).toBeGreaterThan(0.75);
});

test('positive control: mistakes on rushed moves are found', () => {
  const random = seededRandom(3);
  const moves = Array.from({ length: 200 }, () => {
    const seconds = Math.exp(1 + 3 * random());
    return move({ seconds, difficulty: Math.floor(3 * random()), mistake: seconds < 6 });
  });
  const dataset = gameDataset(moves, 'classification', 1);
  const run = runToEnd(createRun({ ...DEFAULT_CONFIG, task: 'classification' }, dataset));
  // The chance given to what happened: about even for the guess, close to certain for the model.
  expect(guessMetric(dataset)).toBeLessThan(0.7);
  expect(validationMetric(run)).toBeGreaterThan(0.85);
  expect(grade(run)).toBeGreaterThan(0.75);
});

test('negative control: with no rule, the model does not clearly beat the guess', () => {
  const gains = [1, 2, 3, 4, 5].map((seed) => {
    const random = seededRandom(seed);
    const moves = Array.from({ length: 200 }, () =>
      move({ empty: Math.floor(60 * random()), seconds: Math.exp(2 + 0.5 * normal(random)) }),
    );
    const dataset = gameDataset(moves, 'regression', seed);
    const run = runToEnd(createRun(DEFAULT_CONFIG, dataset));
    return 1 - validationMetric(run) / guessMetric(dataset);
  });
  expect(gains.reduce((a, b) => a + b) / gains.length).toBeLessThan(0.03);
});
