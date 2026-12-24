import { expect, test } from 'vitest';
import { candidatesOf, digitsIn } from '../engine/grid';
import { boardAfter, clash, LESSONS, SOLUTION } from './lessons';

test('the rules leave exactly one right answer for every task', () => {
  LESSONS.forEach(({ lit, cell, digit, find }, i) => {
    const grid = boardAfter(i);
    expect(grid[cell]).toBe(0);
    if (find === 'digit') {
      // What it is about tells the answer by itself, so nobody has to look elsewhere.
      const there = lit.map((c) => grid[c]).filter((d) => d !== 0);
      expect(new Set(there).size).toBe(8);
      expect(digitsIn(candidatesOf(grid)[cell]!)).toEqual([digit]);
    } else {
      const free = lit.filter((c) => grid[c] === 0 && !clash(grid, c, digit));
      expect(free).toEqual([cell]);
      // Every other empty cell is a real choice.
      expect(lit.filter((c) => grid[c] === 0).length).toBeGreaterThan(3);
    }
  });
});

test('the board of the lessons is a real one', () => {
  expect(candidatesOf(SOLUTION).every((mask) => mask === 0)).toBe(true);
  for (let i = 0; i <= LESSONS.length; i++) {
    boardAfter(i).forEach((digit, cell) => expect([0, SOLUTION[cell]]).toContain(digit));
  }
});

test('a wrong digit is explained by the box, the row or the column', () => {
  const grid = boardAfter(0);
  const { cell } = LESSONS[0]!;
  expect(clash(grid, cell, 7)).toMatchObject({ name: 'box', cell: 18 });
  expect(clash(grid, cell, 5)).toBeNull();
});
