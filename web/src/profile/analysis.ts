/**
 * The panel's numbers: the chance the model gave before each move versus what happened.
 * Everything comes from predictionsFor, so the model has always spoken before seeing the outcome.
 */
import { TECHNIQUES } from '../engine/techniques';
import type { Technique } from '../engine/techniques';
import type { Prediction } from '../predict';

/** With fewer attempts than this, model and player are not compared. */
export const MIN_ATTEMPTS = 10;
/** Total attempts needed before the models are compared with each other. */
export const MIN_TO_COMPARE = 50;
/** Probability the band should cover. */
const COVERAGE = 0.95;
/** So small a chance that leaving it out of the sums changes no number that is shown. */
const IMPOSSIBLE = 1e-18;

/**
 * Expected range of the success rate: if the given chances were right, the rate would land here
 * at least 95% of the time. Wide with few attempts, narrow with many.
 *
 * The distribution of the success count is built one attempt at a time (Poisson binomial).
 * Moves are treated as independent once their chances are given.
 */
export function expectedRange(chances: readonly number[]): { low: number; high: number } {
  // distribution[k]: chance of exactly k successes in the attempts so far. One array is updated in
  // place, from the top down. Only the counts between `from` and `to` are: after thousands of
  // moves all others are as good as impossible, and they would take almost all of the time.
  const n = chances.length;
  const distribution = new Float64Array(n + 1);
  distribution[0] = 1;
  let from = 0;
  let to = 0;
  for (const chance of chances) {
    to++;
    for (let k = to; k > from; k--) {
      distribution[k] = distribution[k]! * (1 - chance) + distribution[k - 1]! * chance;
    }
    distribution[from]! *= 1 - chance;
    while (distribution[from]! < IMPOSSIBLE) distribution[from++] = 0;
    while (distribution[to]! < IMPOSSIBLE) distribution[to--] = 0;
  }
  const tail = (1 - COVERAGE) / 2;
  const firstBeyondTail = (probabilities: Float64Array) => {
    let sum = 0;
    return probabilities.findIndex((p) => (sum += p) > tail);
  };
  return {
    low: firstBeyondTail(distribution) / n,
    high: (n - firstBeyondTail(distribution.toReversed())) / n,
  };
}

/**
 * `match`: the actual rate is inside the band. `overrated`: the model expected more than the
 * player did. `underrated`: it expected less. `few`: not enough attempts to judge.
 */
export type Verdict = 'match' | 'overrated' | 'underrated' | 'few';

export type Comparison = {
  attempts: number;
  /** Mean of the chances the model gave before the moves. */
  expected: number;
  low: number;
  high: number;
  /** The player's actual success rate. */
  actual: number;
  verdict: Verdict;
};

const mean = (values: readonly number[]) => values.reduce((a, b) => a + b, 0) / values.length;

/** `predictions` must not be empty. */
export function compare(predictions: readonly Prediction[]): Comparison {
  const chances = predictions.map(({ chance }) => chance);
  const actual = mean(predictions.map(({ attempt }) => Number(attempt.success)));
  const { low, high } = expectedRange(chances);
  const attempts = predictions.length;
  // Judged in whole percent, as the pages show it: after many moves the band is so thin that a
  // miss could otherwise be too small to see.
  const whole = (share: number) => Math.round(share * 100);
  const verdict =
    attempts < MIN_ATTEMPTS
      ? 'few'
      : whole(actual) < whole(low)
        ? 'overrated'
        : whole(actual) > whole(high)
          ? 'underrated'
          : 'match';
  return { attempts, expected: mean(chances), low, high, actual, verdict };
}

export type SkillRow = Comparison & { technique: Technique };

/** Techniques the player has met, easiest first. */
export function skillRows(predictions: readonly Prediction[]): SkillRow[] {
  return TECHNIQUES.flatMap(({ id }) => {
    const own = predictions.filter(({ attempt }) => attempt.technique === id);
    return own.length > 0 ? [{ technique: id, ...compare(own) }] : [];
  });
}

/** The technique the model got most wrong; null if it missed none. */
export function biggestMiss(rows: readonly SkillRow[]): SkillRow | null {
  const gap = ({ actual, expected }: SkillRow) => Math.abs(actual - expected);
  return rows
    .filter(({ verdict }) => verdict === 'overrated' || verdict === 'underrated')
    .reduce<SkillRow | null>((a, b) => (a && gap(a) >= gap(b) ? a : b), null);
}

/** When it says 70%, does it happen 70% of the time? Chances are split into equal bins. */
export function calibration(predictions: readonly Prediction[], bins = 5): Comparison[] {
  const groups = Array.from({ length: bins }, (): Prediction[] => []);
  for (const prediction of predictions) {
    groups[Math.min(Math.floor(prediction.chance * bins), bins - 1)]!.push(prediction);
  }
  return groups.filter((group) => group.length > 0).map(compare);
}

/** Mean negative log of the chances given to the outcomes that happened. */
export const logLoss = (predictions: readonly Prediction[]): number =>
  mean(predictions.map(({ attempt, chance }) => -Math.log(attempt.success ? chance : 1 - chance)));

/**
 * Whether one model really predicted better than another, or luck may explain the gap: on the same
 * moves, the mean difference of their losses has to be more than two standard errors from 0.
 */
export function isClearGap(a: readonly Prediction[], b: readonly Prediction[]): boolean {
  const loss = (prediction: Prediction) => logLoss([prediction]);
  const gaps = a.map((prediction, i) => loss(prediction) - loss(b[i]!));
  const center = mean(gaps);
  const variance = mean(gaps.map((gap) => (gap - center) ** 2));
  return Math.abs(center) > 2 * Math.sqrt(variance / gaps.length);
}
