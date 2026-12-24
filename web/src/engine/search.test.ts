import { expect, test } from 'vitest';
import { diggerFor, fullGrid } from './dig';
import { formatGrid } from './grid';
import { seededRandom } from './random';
import { search } from './search';

// Made by a much slower, simpler search, whose puzzles this one must repeat.
test.each([
  [
    'medium',
    1,
    '8.4.....996...1....7.2.5...3......1..98...24..2......5...1.6.7....5...317.....6.2',
  ],
  [
    'medium',
    2,
    '69........7......44..9.8..2...8.1.2.7.......8.5.2.6...5..1.4..31......8........97',
  ],
  [
    'medium',
    3,
    '36..29...........9..9..8.1.83.96.1...1.....3...5.31.24.2.7..4..5...........68..71',
  ],
  ['hard', 1, '854...1.9.6............58..3....2.1....617....2.9....5..91............3.7.5...692'],
  ['hard', 2, '..7.4......1.8.2.5.5.2....3.84..6...1.......6...7..48.3....2.5.2.8.5.3......9.8..'],
  ['hard', 3, '36...........1.3.9..9.78.1.8..9...5.6.......8.9...1..4.2.79.4..5.6.4...........71'],
  [
    'expert',
    4,
    '...8..69.84.........6.15....84.2.3...1.....8...9.6.54....45.9.........37.71..6...',
  ],
  [
    'expert',
    29,
    '725..6...8.........6.2.75.......284.9.......2.421.......63.1.2.........3...7..489',
  ],
] as const)('%s, seed %i: still the same puzzle', (level, seed, puzzle) => {
  expect(search(level, seed)).toBe(puzzle);
});

test('what a digger remembers does not change what it digs', () => {
  const full = fullGrid(seededRandom(1));
  const dig = diggerFor(full);
  for (let seed = 1; seed <= 50; seed++) {
    const puzzle = dig(full, 0, seededRandom(seed));
    expect(formatGrid(puzzle)).toBe(formatGrid(diggerFor(full)(full, 0, seededRandom(seed))));
  }
});
