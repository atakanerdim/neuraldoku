import { expect, test } from 'vitest';
import bank from './bank.json';
import { diggerFor, fullGrid } from './dig';
import { formatGrid } from './grid';
import { seededRandom } from './random';
import { search } from './search';

test.each(['medium', 'hard', 'expert'] as const)(
  '%s: a seed still gives the puzzle it gave when the bank was made',
  (level) => {
    for (let seed = 1; seed <= 2; seed++) expect(search(level, seed)).toBe(bank[level][seed - 1]);
  },
  60_000,
);

test('what a digger remembers does not change what it digs', () => {
  const full = fullGrid(seededRandom(1));
  const dig = diggerFor(full);
  for (let seed = 1; seed <= 50; seed++) {
    const puzzle = dig(full, 0, seededRandom(seed));
    expect(formatGrid(puzzle)).toBe(formatGrid(diggerFor(full)(full, 0, seededRandom(seed))));
  }
});
