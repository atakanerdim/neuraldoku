import { expect, test } from 'vitest';
import { parseGrid } from '../engine/grid';
import { filledUp } from './words';

const FULL = '534678912672195348198342567859761423426853791713924856961537284287419635345286179';

/** What Doku says to a digit in the first cell, a 5, while other cells are empty. */
const with5 = (...empty: number[]) =>
  filledUp(parseGrid([...FULL].map((d, cell) => (empty.includes(cell) ? '.' : d)).join('')), 0);

test('Doku has a word for a digit that fills up more than one thing', () => {
  // Of the other 5s, one is still missing. It shares no box, row or column with the first.
  expect(with5(14)).toBe('Box, row and column at once!');
  // The row, the column, the box around them, and then two of the three have a gap.
  expect(with5(14, 8)).toBe('A box and a column at once!');
  expect(with5(14, 72)).toBe('A box and a row at once!');
  expect(with5(14, 10)).toBe('A row and a column at once!');
  expect(with5(14, 8, 72)).toBeNull();
  expect(with5(8)).toBe('That was the last 5.');
});
