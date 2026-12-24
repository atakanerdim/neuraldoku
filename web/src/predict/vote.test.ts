import { expect, test } from 'vitest';
import type { PlayerModel } from './types';
import { voteModel } from './vote';

const always = (chance: number): PlayerModel => ({
  id: 'baseline',
  name: `always ${chance}`,
  startPlayer: () => ({ predict: () => chance, observe: () => undefined }),
});
const technique = 'naked-single';

test('a model gains weight by the chance it gave to what happened', () => {
  const tracker = voteModel([always(0.9), always(0.5)], [0.5, 0.5]).startPlayer();
  const weights = () => tracker.voters.map(({ weight }) => weight);
  expect(tracker.predict({ technique })).toBeCloseTo(0.7, 12);

  tracker.observe({ technique, success: true });
  expect(weights()[0]).toBeCloseTo(0.45 / 0.7, 12);
  tracker.observe({ technique, success: false });
  expect(weights()[0]).toBeCloseTo(0.045 / 0.17, 12);
  expect(weights()[0]! + weights()[1]!).toBeCloseTo(1, 12);
  expect(tracker.predict({ technique })).toBeCloseTo((0.045 * 0.9 + 0.125 * 0.5) / 0.17, 12);
});

test('a long log leaves the weights in order', () => {
  const tracker = voteModel([always(0.9), always(0.2)], [0.5, 0.5]).startPlayer();
  for (let i = 0; i < 5000; i++) tracker.observe({ technique, success: true });
  expect(tracker.predict({ technique })).toBeCloseTo(0.9, 12);
});
