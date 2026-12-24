import { expect, test } from 'vitest';
import type { Technique } from '../engine/techniques';
import { seededRandom } from '../engine/random';
import { MODELS, predictionsFor } from '../predict';
import type { Prediction } from '../predict';
import type { Attempt } from '../predict/types';
import {
  biggestMiss,
  calibration,
  compare,
  expectedRange,
  isClearGap,
  logLoss,
  skillRows,
} from './analysis';

const constant = (chance: number, successes: number, attempts: number): Prediction[] =>
  Array.from({ length: attempts }, (_, i) => ({
    attempt: { technique: 'naked-pair', success: i < successes },
    chance,
  }));

test('the expected range is the 95% range of a known binomial', () => {
  // Binomial(20, 0.5): each tail outside 6–14 holds 0.0207, outside 5–15 it holds 0.0059.
  expect(expectedRange(Array(20).fill(0.5))).toEqual({ low: 6 / 20, high: 14 / 20 });
  expect(expectedRange([0.5])).toEqual({ low: 0, high: 1 });
  expect(expectedRange([1, 1, 0, 0])).toEqual({ low: 0.5, high: 0.5 });
});

test('the expected range is right and quick after years of play', () => {
  // The exact quantiles of Binomial(50000, 0.5), from whole-number arithmetic. Counted without
  // leaving out what is as good as impossible, this takes longer than a test may.
  const range = expectedRange(Array(50_000).fill(0.5));
  expect(range).toEqual({ low: 24_781 / 50_000, high: 25_219 / 50_000 });
});

test('below the band is overrated, above is underrated, inside matches; few attempts give no verdict', () => {
  expect(compare(constant(0.5, 5, 20)).verdict).toBe('overrated');
  expect(compare(constant(0.5, 6, 20)).verdict).toBe('match');
  expect(compare(constant(0.5, 15, 20)).verdict).toBe('underrated');
  expect(compare(constant(0.9, 0, 9)).verdict).toBe('few');
});

test('a miss that whole percents do not show is none', () => {
  const { high, verdict } = compare(constant(0.95, 964, 1000));
  expect(high).toBeLessThan(0.964);
  expect(verdict).toBe('match');
  expect(compare(constant(0.95, 966, 1000)).verdict).toBe('underrated');
});

test('rows run from easy to hard and the biggest miss is picked', () => {
  const swap = (list: Prediction[], technique: Technique) =>
    list.map(({ attempt, chance }) => ({ attempt: { ...attempt, technique }, chance }));
  const rows = skillRows([
    ...swap(constant(0.5, 0, 20), 'x-wing'),
    ...swap(constant(0.5, 16, 20), 'hidden-single'),
    ...swap(constant(0.9, 0, 5), 'swordfish'),
  ]);
  expect(rows.map((r) => r.technique)).toEqual(['hidden-single', 'x-wing', 'swordfish']);
  expect(biggestMiss(rows)?.technique).toBe('x-wing');
  expect(biggestMiss(rows.filter((r) => r.verdict === 'few'))).toBeNull();
});

test('calibration bins: 100% goes in the last bin, empty bins are skipped', () => {
  const bins = calibration([...constant(1, 3, 3), ...constant(0.85, 1, 2), ...constant(0.1, 0, 4)]);
  expect(bins.map((b) => b.attempts)).toEqual([4, 5]);
  expect(bins[1]!.expected).toBeCloseTo((3 + 2 * 0.85) / 5);
  expect(bins[1]!.actual).toBeCloseTo(4 / 5);
});

test('log loss uses the chance given to the outcome that happened', () => {
  expect(logLoss(constant(0.8, 1, 2))).toBeCloseTo(-(Math.log(0.8) + Math.log(0.2)) / 2);
});

/** A player who succeeds with the chance the model states (`shift` = 0), or deviates from it. */
function verdicts(model: 'bkt' | 'elo' | 'baseline', shift: number, players = 400) {
  const random = seededRandom(7);
  return Array.from({ length: players }, () => {
    const tracker = MODELS[model].startPlayer();
    const attempts = Array.from({ length: 40 }, (): Attempt => {
      const question = { technique: 'naked-pair' } as const;
      const attempt = { ...question, success: random() < tracker.predict(question) + shift };
      tracker.observe(attempt);
      return attempt;
    });
    return compare(predictionsFor(MODELS[model], attempts)).verdict;
  });
}
const share = (list: readonly string[], value: string) =>
  list.filter((v) => v === value).length / list.length;

test.each(['baseline', 'bkt', 'elo'] as const)(
  'positive control: when %s is right, at least 95 in 100 players stay inside the band',
  (model) => {
    expect(share(verdicts(model, 0), 'match')).toBeGreaterThanOrEqual(0.95);
  },
);

test('negative control: the band catches a player much weaker than the model says', () => {
  expect(share(verdicts('baseline', -0.35), 'overrated')).toBeGreaterThan(0.95);
});

test('a gap between two models is clear only if luck could hardly make it', () => {
  const attempts = Array.from({ length: 60 }, (_, i) => i % 4 !== 0);
  const saying = (chance: (i: number) => number) =>
    attempts.map((success, i) => ({
      attempt: { technique: 'hidden-single' as const, success },
      chance: chance(i),
    }));
  const good = saying(() => 0.75);
  expect(
    isClearGap(
      good,
      saying(() => 0.2),
    ),
  ).toBe(true);
  expect(
    isClearGap(
      good,
      saying(() => 0.72),
    ),
  ).toBe(false);
  // Better on one move only, however much better.
  expect(
    isClearGap(
      good,
      saying((i) => (i === 1 ? 0.01 : 0.75)),
    ),
  ).toBe(false);
});
