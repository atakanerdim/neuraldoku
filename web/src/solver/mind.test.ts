import { expect, test } from 'vitest';
import { bit, candidatesOf, digitsIn, parseGrid } from '../engine/grid';
import { checkMind, readMind } from './mind';
import { openNetwork } from './network';
import firstUrl from './network.onnx?inline';
import first from './probe.json';
import trained from './probe-trained.json';
import trainedUrl from './trained.onnx?inline';

const GIVENS = parseGrid(
  '.9...12...3..284.6.6.....8..7....14..2..5.7....3.....2.1.9........7.5....872.6..4',
);

// Runs the real networks. Both sides must agree on the order of the state's numbers.
test.each([
  ['first', firstUrl, first.example],
  ['trained', trainedUrl, trained.example],
] as const)('the browser reads the same digits as the probe: %s', async (name, url, example) => {
  const file = Uint8Array.from(atob(url.split(',')[1]!), (char) => char.charCodeAt(0));
  const givens = parseGrid(example.puzzle);
  const network = await openNetwork({ file });
  const mind = readMind(givens, await network.start(givens)(), name);
  expect(mind.map((mask) => digitsIn(mask).join(''))).toEqual(example.possible);
});

test('a mind that matches the clues has no mistakes', () => {
  const check = checkMind(GIVENS, candidatesOf(GIVENS));
  expect(check.right).toBe(check.total);
  expect(check.total).toBe(9 * GIVENS.filter((digit) => digit === 0).length);
  expect(check.known).toEqual(candidatesOf(GIVENS));
});

test('tells a digit that is wrongly there from one that was dropped', () => {
  // Cell 0: 9 is in its row, 7 is possible.
  const possible = candidatesOf(GIVENS);
  expect(digitsIn(possible[0]!)).toEqual([4, 5, 7, 8]);
  const check = checkMind(GIVENS, possible.with(0, (possible[0]! & ~bit(7)) | bit(9)));
  expect(digitsIn(check.known[0]!)).toEqual([4, 5, 8]);
  expect(digitsIn(check.wrong[0]!)).toEqual([9]);
  expect(digitsIn(check.dropped[0]!)).toEqual([7]);
  expect(check.total - check.right).toBe(2);
});
