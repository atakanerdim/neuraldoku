import { describe, expect, test } from 'vitest';
import { ALL, bit, candidatesOf, has } from './grid';
import { LEVELS } from './difficulty';
import { generate } from './generator';
import {
  applyStep,
  deduceNext,
  easiestMove,
  findSteps,
  nextStep,
  solveLogically,
  techniqueFor,
  TECHNIQUES,
} from './techniques';
import type { CellDigit, Step } from './techniques';

const at = (row: number, column: number) => (row - 1) * 9 + column - 1;
const mask = (...digits: number[]) => digits.reduce((m, d) => m | bit(d), 0);

/** A board with every candidate open, except in the given cells. */
function board(cells: Record<number, number>, fill = ALL): number[] {
  return Array.from({ length: 81 }, (_, c) => cells[c] ?? fill);
}

/** Removes candidate `digit` from row `r` everywhere but the `keep` columns. */
function onlyIn(candidates: number[], r: number, digit: number, keep: number[]) {
  for (let c = 1; c <= 9; c++) if (!keep.includes(c)) candidates[at(r, c)]! &= ~bit(digit);
}

const keys = (list: CellDigit[]) => list.map(({ cell, digit }) => `${cell}:${digit}`).sort();
const eliminates = (steps: Step[], expected: CellDigit[]) =>
  steps.some((s) => keys(s.eliminations).join() === keys(expected).join());

describe('each technique eliminates the expected candidates in a hand-built pattern', () => {
  test('locked candidates', () => {
    const c = board({});
    for (const cell of [at(2, 1), at(2, 2), at(2, 3), at(3, 1), at(3, 2), at(3, 3)])
      c[cell]! &= ~bit(5);
    const expected = [4, 5, 6, 7, 8, 9].map((col) => ({ cell: at(1, col), digit: 5 }));
    expect(eliminates(findSteps(c, 'locked-candidates'), expected)).toBe(true);
    expect(findSteps(board({}), 'locked-candidates')).toEqual([]);
  });

  test('naked pair', () => {
    const c = board({ [at(1, 1)]: mask(1, 2), [at(1, 9)]: mask(1, 2) });
    const expected = [2, 3, 4, 5, 6, 7, 8].flatMap((col) =>
      [1, 2].map((digit) => ({ cell: at(1, col), digit })),
    );
    expect(findSteps(c, 'naked-pair')).toHaveLength(1);
    expect(eliminates(findSteps(c, 'naked-pair'), expected)).toBe(true);
  });

  test('naked triple, even when no cell holds all three candidates', () => {
    const c = board({
      [at(1, 1)]: mask(1, 2),
      [at(1, 5)]: mask(2, 3),
      [at(1, 9)]: mask(1, 3),
    });
    const expected = [2, 3, 4, 6, 7, 8].flatMap((col) =>
      [1, 2, 3].map((digit) => ({ cell: at(1, col), digit })),
    );
    expect(eliminates(findSteps(c, 'naked-triple'), expected)).toBe(true);
  });

  test('hidden pair and hidden triple', () => {
    const pair = board({});
    for (const d of [1, 2]) onlyIn(pair, 1, d, [1, 9]);
    const others = (digits: number[], cols: number[]) =>
      cols.flatMap((col) => digits.map((digit) => ({ cell: at(1, col), digit })));
    expect(eliminates(findSteps(pair, 'hidden-pair'), others([3, 4, 5, 6, 7, 8, 9], [1, 9]))).toBe(
      true,
    );

    const triple = board({});
    for (const d of [1, 2, 3]) onlyIn(triple, 1, d, [1, 5, 9]);
    expect(
      eliminates(findSteps(triple, 'hidden-triple'), others([4, 5, 6, 7, 8, 9], [1, 5, 9])),
    ).toBe(true);
  });

  test('x-wing and swordfish', () => {
    const wing = board({});
    for (const r of [2, 7]) onlyIn(wing, r, 4, [3, 8]);
    const rest = (rows: number[], cols: number[]) =>
      cols.flatMap((col) => rows.map((r) => ({ cell: at(r, col), digit: 4 })));
    expect(eliminates(findSteps(wing, 'x-wing'), rest([1, 3, 4, 5, 6, 8, 9], [3, 8]))).toBe(true);

    const sword = board({});
    onlyIn(sword, 1, 4, [2, 5]);
    onlyIn(sword, 4, 4, [5, 8]);
    onlyIn(sword, 9, 4, [2, 8]);
    expect(findSteps(sword, 'x-wing')).toEqual([]);
    expect(eliminates(findSteps(sword, 'swordfish'), rest([2, 3, 5, 6, 7, 8], [2, 5, 8]))).toBe(
      true,
    );
  });

  test('xy-wing affects only the cells that see both wings', () => {
    const c = board({ [at(1, 1)]: mask(1, 2), [at(1, 5)]: mask(1, 3), [at(5, 1)]: mask(2, 3) });
    const steps = findSteps(c, 'xy-wing');
    expect(steps).toHaveLength(1);
    expect(steps[0]!.eliminations).toEqual([{ cell: at(5, 5), digit: 3 }]);

    // If the wings share the same candidate of the pivot, there is no pattern.
    const broken = board({
      [at(1, 1)]: mask(1, 2),
      [at(1, 5)]: mask(1, 3),
      [at(5, 1)]: mask(1, 3),
    });
    expect(findSteps(broken, 'xy-wing')).toEqual([]);
  });
});

describe('on generated puzzles', () => {
  const puzzles = LEVELS.flatMap((level) => [1, 2, 3, 4, 5].map((seed) => generate(level, seed)));

  test('no step eliminates the right digit and every placement is right', () => {
    for (const { givens, solution } of puzzles) {
      const { solved, steps, grid } = solveLogically(givens, candidatesOf(givens));
      expect(solved).toBe(true);
      expect(grid).toEqual(solution);
      for (const { placement, eliminations } of steps) {
        if (placement) expect(solution[placement.cell]).toBe(placement.digit);
        for (const { cell, digit } of eliminations) expect(solution[cell]).not.toBe(digit);
      }
    }
  });

  test('the chain to the next digit can be replayed from the start and ends correctly', () => {
    for (const { givens, solution } of puzzles) {
      const values = [...givens];
      while (values.includes(0)) {
        let candidates = candidatesOf(values);
        const chain = deduceNext(candidates)!;
        for (const step of chain) {
          for (const { cell, digit } of step.eliminations)
            expect(has(candidates[cell]!, digit)).toBe(true);
          expect(findSteps(candidates, step.technique)).toContainEqual(step);
          candidates = applyStep(candidates, step);
        }
        const last = chain.at(-1)!.placement!;
        expect(solution[last.cell]).toBe(last.digit);
        values[last.cell] = last.digit;
      }
    }
  });
});

describe('technique needed for a cell', () => {
  test('singles keep their name; other cells are labeled by the eliminating technique', () => {
    expect(techniqueFor(board({ [at(1, 1)]: mask(5) }), at(1, 1))).toBe('naked-single');

    const hidden = board({});
    onlyIn(hidden, 1, 7, [4]);
    expect(techniqueFor(hidden, at(1, 4))).toBe('hidden-single');

    const pair = board({
      [at(1, 1)]: mask(1, 2),
      [at(1, 9)]: mask(1, 2),
      [at(1, 5)]: mask(1, 2, 3),
    });
    expect(techniqueFor(pair, at(1, 5))).toBe('naked-pair');
    expect(techniqueFor(board({}), at(1, 1))).toBeNull();
  });

  test('the next digit never needs a harder technique than its chain uses', () => {
    const order = TECHNIQUES.map((t) => t.id);
    for (const level of LEVELS) {
      const { givens } = generate(level, 1);
      const chain = deduceNext(candidatesOf(givens))!;
      const label = techniqueFor(candidatesOf(givens), chain.at(-1)!.placement!.cell);
      expect(label).not.toBeNull();
      const hardest = Math.max(...chain.map((s) => order.indexOf(s.technique)));
      expect(order.indexOf(label!)).toBeLessThanOrEqual(hardest);
    }
  });
});

test('no pattern, no step', () => {
  expect(nextStep(board({}))).toBeNull();
  expect(deduceNext(board({}))).toBeNull();
});

test('the easiest move is named by what the next digit needs, box before row and column', () => {
  const c = board({});
  expect(easiestMove(c)).toBe('advanced');
  c[at(5, 5)] = mask(7);
  expect(easiestMove(c)).toBe('naked-single');
  onlyIn(c, 1, 3, [1]);
  expect(easiestMove(c)).toBe('line-single');
  for (const cell of [at(8, 8), at(8, 9), at(9, 7), at(9, 8), at(9, 9)]) c[cell]! &= ~bit(2);
  for (const cell of [at(7, 7), at(7, 8), at(7, 9)]) c[cell]! &= ~bit(2);
  expect(easiestMove(c)).toBe('box-single');
});
