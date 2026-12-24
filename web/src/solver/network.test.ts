import { expect, test } from 'vitest';
import { EXTREME } from '../arena/puzzleSets';
import { parseGrid } from '../engine/grid';
import { seededRandom } from '../engine/random';
import { openNetwork, randomStart } from './network';
import start from './trained-start.json';
import trainedUrl from './trained.onnx?inline';

const GIVENS = parseGrid(EXTREME[0]!);
const WIDTH = start.y.length;

test('a random draft leaves the clues alone and is as long as the usual one', () => {
  const { y, z } = randomStart(GIVENS, seededRandom(1));
  const part = (state: Float32Array, cell: number) =>
    Array.from(state.subarray(cell * WIDTH, (cell + 1) * WIDTH));
  const usual = Array.from(Float32Array.from(start.y));
  GIVENS.forEach((digit, cell) => {
    if (digit !== 0) expect(part(y, cell)).toEqual(usual);
    else expect(part(y, cell)).not.toEqual(usual);
    expect(Math.hypot(...part(y, cell))).toBeCloseTo(Math.hypot(...usual), 3);
    expect(part(z, cell)).toEqual(Array.from(Float32Array.from(start.z)));
  });
});

// Runs the real network.
test('the same number gives the same try, another number another one', async () => {
  const file = Uint8Array.from(atob(trainedUrl.split(',')[1]!), (char) => char.charCodeAt(0));
  const network = await openNetwork({ file });
  const first = async (seed?: number) =>
    (await network.start(GIVENS, seed === undefined ? undefined : seededRandom(seed))()).scores;
  const [usual, one, again, two] = [await first(), await first(1), await first(1), await first(2)];
  expect(again).toEqual(one);
  expect(one).not.toEqual(two);
  expect(one).not.toEqual(usual);
});
