import { expect, test } from 'vitest';
import { MODELS } from '.';
import { demandsOf, producePuzzle, weakestDemand } from '../engine/choose';
import type { Chances } from '../engine/choose';
import { LEVELS } from '../engine/difficulty';
import { generate } from '../engine/generator';
import { TECHNIQUES } from '../engine/techniques';
import type { Technique } from '../engine/techniques';
import { chancesFor } from './decision';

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
