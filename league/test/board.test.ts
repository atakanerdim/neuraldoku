import { expect, test } from 'vitest';
import { generate } from '../../web/src/engine/generator';
import { formatGrid, parseGrid } from '../../web/src/engine/grid';
import { solveUnique } from '../../web/src/engine/solver';
import { measuresOf } from '../scripts/measures';
import type { Move } from '../../web/src/league/rules';
import { inVersion, looksCopied, play, versionFor } from '../src/board';
import { movesFor, PUZZLES } from './league';

const SEEDS = Array.from({ length: 50 }, (_, i) => 1000 + i);

test('a version is the same puzzle with a solution of its own', () => {
  const { givens, solution } = PUZZLES[2]!;
  const seen = SEEDS.map((seed) => {
    const version = versionFor(seed);
    const own = inVersion(formatGrid(givens), version);
    expect(formatGrid(solveUnique(parseGrid(own))!)).toBe(inVersion(formatGrid(solution), version));
    return own;
  });
  expect(new Set(seen).size).toBe(SEEDS.length);
});

test('marks copying and spares quick players', () => {
  // In a few puzzles (seed 13 is one) the hard cells differ so much between versions that only
  // quick copying is marked. This is an ordinary one.
  const { givens, solution } = generate('medium', 2001);
  const measures = measuresOf(givens);
  /** How many of the versions are marked when played like this. */
  const marked = (game: (own: string) => Move[]) =>
    SEEDS.filter((seed) => {
      const version = versionFor(seed);
      const own = inVersion(formatGrid(givens), version);
      const moves = game(own);
      const answer = parseGrid(inVersion(formatGrid(solution), version));
      const played = play(parseGrid(own), answer, moves);
      expect(played.solved).toBe(true);
      return looksCopied(played, moves.at(-1)![0] * 1000, version, measures);
    }).length;
  const every = (seconds: number) => (own: string) =>
    movesFor(own, 1).map(([, kind, cell, digit], i): Move => [i * seconds, kind, cell, digit]);

  expect(marked((own) => movesFor(own, 1))).toBe(0);
  expect(marked((own) => movesFor(own, 0.5))).toBe(0);
  expect(marked(every(4))).toBe(SEEDS.length);
  // At this pace the whole game is not too quick, but the hard cells are.
  expect(marked(every(8))).toBeGreaterThan(SEEDS.length / 2);
});
