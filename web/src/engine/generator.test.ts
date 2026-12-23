import { expect, test } from 'vitest';
import bank from './bank.json';
import { ADVANCED_MOVES, LEVELS, movesOf, rate } from './difficulty';
import { generate } from './generator';
import { parseGrid } from './grid';
import { findSolutions } from './solver';

const SINGLES = ['hidden-single', 'naked-single'];

test.each(LEVELS)('%s: one solution and as many advanced moves as the level asks for', (level) => {
  const { min, max } = ADVANCED_MOVES[level];
  for (let seed = 1; seed <= 8; seed++) {
    const puzzle = generate(level, seed);
    expect(findSolutions(puzzle.givens, 2)).toEqual([puzzle.solution]);
    expect(rate(puzzle.givens)).toEqual(puzzle.rating);
    expect(puzzle.rating.level).toBe(level);

    const advanced = movesOf(puzzle.givens)!.filter((t) => !SINGLES.includes(t)).length;
    expect(puzzle.rating.advanced).toBe(advanced);
    expect(advanced).toBeGreaterThanOrEqual(min);
    expect(advanced).toBeLessThanOrEqual(max);
  }
});

test('every puzzle in the bank still has its level', () => {
  for (const [level, puzzles] of Object.entries(bank)) {
    expect(new Set(puzzles).size).toBe(puzzles.length);
    for (const givens of puzzles) {
      expect(findSolutions(parseGrid(givens), 2)).toHaveLength(1);
      expect(rate(parseGrid(givens))?.level).toBe(level);
    }
  }
});

test('a couple of difficult moves are not enough for a level above easy', () => {
  // Two moves need an XY-wing and the rest only singles: this used to be an expert puzzle.
  const sample =
    '2.7....346...231.7....4.6......7..8....9.4....7..3......4.1....7.968...186....9.3';
  const moves = movesOf(parseGrid(sample))!;
  expect(moves.filter((t) => !SINGLES.includes(t)).length).toBeLessThan(ADVANCED_MOVES.expert.min);
  expect(rate(parseGrid(sample))).toBeNull();
});

test('the same seed gives the same puzzle, a different seed a different one', () => {
  expect(generate('medium', 7)).toEqual(generate('medium', 7));
  expect(generate('medium', 7).givens).not.toEqual(generate('medium', 8).givens);
});

test('easy needs hidden singles only, easy-plus at least one naked single', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const moves = (level: 'easy' | 'easy-plus') => new Set(movesOf(generate(level, seed).givens));
    expect(moves('easy')).toEqual(new Set(['hidden-single']));
    expect(moves('easy-plus')).toEqual(new Set(['hidden-single', 'naked-single']));
  }
});
