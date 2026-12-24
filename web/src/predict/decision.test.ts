import { describe, expect, test } from 'vitest';
import { MODELS } from '.';
import { choosePuzzle, demandsOf, producePuzzle, weakestDemand } from '../engine/choose';
import type { Chances } from '../engine/choose';
import { LEVELS } from '../engine/difficulty';
import { generate } from '../engine/generator';
import { TECHNIQUES } from '../engine/techniques';
import type { Technique } from '../engine/techniques';
import type { GameRecord } from '../game/events';
import { newRecord } from '../game/state';
import { attemptsOf } from './attempts';
import { chancesFor, untriedFor } from './decision';
import { playGhost } from './ghost';
import { NEW_PLAYER as NEW_PACE } from './stuck';

const NEW_PLAYER = chancesFor([]);
const chances = (known: readonly Technique[], rest: number) =>
  Object.fromEntries(TECHNIQUES.map(({ id }) => [id, known.includes(id) ? 0.99 : rest])) as Chances;

test("a puzzle's hardest technique is among its demands", () => {
  for (const level of LEVELS) {
    const { givens, rating } = generate(level, 5);
    expect(demandsOf(givens)).toContain(rating.hardest);
  }
});

test('difficulty depends on the player and the target', () => {
  const levelFor = (of: Chances, target: number) =>
    producePuzzle({ chances: of, target, seed: 3 }).rating.level;
  expect(levelFor(NEW_PLAYER, 0.9)).toBe('easy');
  expect(levelFor(NEW_PLAYER, 0.85)).toBe('easy-plus');
  expect(levelFor(NEW_PLAYER, 0.75)).toBe('medium');
  expect(levelFor(NEW_PLAYER, 0.4)).toBe('expert');

  const singles = ['hidden-single', 'naked-single'] as const;
  expect(levelFor(chances(singles, 0.85), 0.85)).not.toBe('easy');
  expect(levelFor(chances(singles, 0.3), 0.85)).toBe('easy');
}, 30_000);

test('the same request gives the same puzzle, which can be regenerated from its own seed', () => {
  const request = { chances: NEW_PLAYER, target: 0.6, seed: 9 };
  const puzzle = producePuzzle(request);
  expect(producePuzzle(request)).toEqual(puzzle);
  expect(generate(puzzle.rating.level, puzzle.seed)).toEqual(puzzle);
  expect(weakestDemand(puzzle.givens, NEW_PLAYER).chance).toBeCloseTo(0.6, 1);
}, 30_000);

test('Elo carries success on easy techniques over to untried ones, BKT does not', () => {
  const after = (model: (typeof MODELS)['elo' | 'bkt']) => {
    const tracker = model.startPlayer();
    for (let i = 0; i < 40; i++) tracker.observe({ technique: 'hidden-single', success: true });
    return tracker.predict({ technique: 'x-wing' });
  };
  expect(after(MODELS.elo)).toBeGreaterThan(NEW_PLAYER['x-wing'] + 0.05);
  expect(after(MODELS.bkt)).toBeCloseTo(NEW_PLAYER['x-wing'], 10);
});

describe('trying a technique the player has not met', () => {
  const puzzle = generate('easy-plus', 1);
  const played = (number: number, extra: Partial<GameRecord> = {}): GameRecord => {
    const record = newRecord(puzzle, {
      id: `${number}`,
      player: 'player',
      startedAt: new Date(number),
      choice: { model: 'elo', target: 0.85, technique: 'naked-single', chance: 0.85 },
    });
    const events = playGhost(record, { pace: NEW_PACE, chances: chances([], 0.9) }, number);
    return { ...record, events, ...extra };
  };
  const four = [1, 2, 3, 4].map((number) => played(number));

  test('is due in every fifth game that the model picked; other games do not count', () => {
    expect(untriedFor([])).toEqual([]);
    expect(untriedFor(four.slice(1))).toEqual([]);
    const met = new Set(attemptsOf(four).map(({ technique }) => technique));
    expect(met).toEqual(new Set(['hidden-single', 'naked-single']));
    expect(untriedFor(four)).toEqual(TECHNIQUES.map(({ id }) => id).filter((id) => !met.has(id)));
    expect(untriedFor([...four, played(5)])).toEqual([]);

    const own = played(6, { choice: undefined });
    const race = played(7, { race: { model: 'ghost-2', slowness: 1, moves: 0, ghost: [] } });
    expect(untriedFor([...four.slice(1), own, race])).toEqual([]);
    expect(untriedFor([...four, own, race])).toEqual(untriedFor(four));
  });

  const known: Technique[] = ['hidden-single', 'naked-single'];
  const candidates = [
    known,
    [...known, 'naked-pair'],
    [...known, 'x-wing'],
    [...known, 'swordfish'],
  ].map((demands) => ({ demands: demands as Technique[] }));
  const pick = (own: Partial<Chances>, untried: Technique[], target = 0.85) =>
    choosePuzzle(candidates, {
      chances: { ...chances(known, 0.1), ...own },
      target,
      untried,
    }).candidate.demands.at(-1);

  test('takes the closest to the target among the puzzles with something new', () => {
    const own: Partial<Chances> = { 'naked-single': 0.86, 'naked-pair': 0.8, 'x-wing': 0.7 };
    expect(pick(own, [])).toBe('naked-single');
    expect(pick(own, ['naked-pair', 'x-wing'])).toBe('naked-pair');
    expect(pick(own, ['x-wing', 'swordfish'])).toBe('x-wing');
  });

  test('waits if everything new would be far too hard for the target', () => {
    const own: Partial<Chances> = { 'naked-single': 0.86, 'x-wing': 0.59 };
    expect(pick(own, ['x-wing', 'swordfish'])).toBe('naked-single');
    expect(pick(own, ['x-wing', 'swordfish'], 0.8)).toBe('x-wing');
    expect(pick(own, ['hidden-triple'])).toBe('naked-single');
  });

  test.each(['hidden-triple', 'x-wing', 'swordfish'] as const)(
    'finds a puzzle for %s, which the usual candidates rarely need',
    (technique) => {
      const request = { seed: 1, target: 0.85, untried: [technique] };
      const puzzle = producePuzzle({ ...request, chances: chances([], 0.85) });
      expect(demandsOf(puzzle.givens)).toContain(technique);
    },
  );
});
