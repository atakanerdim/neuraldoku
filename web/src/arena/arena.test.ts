import { expect, test } from 'vitest';
import { parseGrid } from '../engine/grid';
import { solveUnique } from '../engine/solver';
import type { Network } from '../solver/network';
import networkUrl from '../solver/trained.onnx?inline';
import { attempt } from './contestants';
import { checkJudge, fingerprint, measure, puzzleFingerprint } from './measure';
import { EXTREME, puzzlesOf } from './puzzleSets';
import report from './results.json';

const EASY = puzzlesOf('easy', 1)[0]!;

/** A stand-in for the network that gives these answers, one per round, then repeats the last. */
const fakeNetwork = (answers: readonly (readonly number[])[]): Network => ({
  start: () => {
    let round = 0;
    return () => {
      const digits = answers[Math.min(round++, answers.length - 1)]!;
      const scores = digits.flatMap((digit) =>
        Array.from({ length: 9 }, (_, i) => (i === digit - 1 ? 9 : 0)),
      );
      const state = new Float32Array(81);
      return Promise.resolve({ scores: Float32Array.from(scores), y: state, z: state });
    };
  },
});

test('the judge accepts right answers and rejects wrong ones', () => {
  expect(() => checkJudge(EXTREME.slice(0, 20).map(parseGrid))).not.toThrow();
});

test('search counts the wrong digits it took back', async () => {
  const nearlyFull = solveUnique(EASY)!.with(EASY.indexOf(0), 0);
  expect(await attempt('search', nearlyFull, null)).toMatchObject({ solved: true, effort: 0 });
  const hard = await attempt('search', parseGrid(EXTREME[0]!), null);
  expect(hard.solved).toBe(true);
  expect(hard.effort).toBeGreaterThan(0);
});

test('techniques get stuck on a puzzle beyond them and leave cells empty', async () => {
  const result = await attempt('techniques', parseGrid(EXTREME[0]!), null);
  expect(result.solved).toBe(false);
  expect(result.grid).toContain(0);
});

test('the network is stopped at its first right answer and judged like the others', async () => {
  const solution = solveUnique(EASY)!;
  const wrong = solution.map((digit) => (digit % 9) + 1);
  const right = await attempt('network', EASY, fakeNetwork([wrong, solution, wrong]));
  expect(right).toMatchObject({ solved: true, effort: 2 });
  const never = await attempt('network', EASY, fakeNetwork([wrong]));
  expect(never).toMatchObject({ solved: false, effort: 16 });
});

// The page shows these numbers as measured, so they must not outlive what was measured.
const AGAIN = 'results.json is out of date: run "npm run measure-arena" in web/';

test('the network that was measured is the one in the app', async () => {
  const file = Uint8Array.from(atob(networkUrl.split(',')[1]!), (char) => char.charCodeAt(0));
  expect(await fingerprint(file), AGAIN).toBe(report.tool.networkSha256);
});

test('the puzzles that were measured are the ones a seed gives today', async () => {
  expect(await puzzleFingerprint(), AGAIN).toBe(report.tool.puzzlesSha256);
});

test.each(['search', 'techniques'] as const)('%s still scores what was measured', async (who) => {
  const { solved } = await measure(who, puzzlesOf('extreme'), null);
  expect(solved, AGAIN).toBe(report.results.extreme[who].solved);
  expect(report.puzzlesPerSet).toBe(EXTREME.length);
});
