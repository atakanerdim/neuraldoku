/**
 * A yardstick for the game's model, not a model for the game: it is told how the steady players
 * are spread, which the game cannot know. What it still gets wrong is close to what nobody could
 * learn from the same moves.
 *
 * Its belief about the player's log-odds is a normal distribution over all techniques at once.
 * Each outcome moves it by one Newton step toward the exact answer of Bayes' rule.
 */
import { TECHNIQUES } from '../engine/techniques';
import { sigmoid } from '../predict/elo';
import type { Attempt, PlayerTracker, Question } from '../predict/types';
import { difficultyOf, SPREAD } from './players';

const IDS = TECHNIQUES.map(({ id }) => id);

export class InformedTracker implements PlayerTracker {
  private mean = IDS.map((technique) => -difficultyOf(technique));
  /** What one technique says about another comes from the ability they share. */
  private covariance = IDS.map((_, i) =>
    IDS.map((_, j) => SPREAD.ability ** 2 + (i === j ? SPREAD.skill ** 2 : 0)),
  );

  /** The mean chance over the belief, with MacKay's approximation. */
  predict({ technique }: Question): number {
    const i = IDS.indexOf(technique);
    return sigmoid(this.mean[i]! / Math.sqrt(1 + (Math.PI * this.covariance[i]![i]!) / 8));
  }

  observe({ technique, success }: Attempt) {
    const i = IDS.indexOf(technique);
    const chance = sigmoid(this.mean[i]!);
    const information = chance * (1 - chance);
    const shared = this.covariance.map((row) => row[i]!);
    const scale = 1 + information * shared[i]!;
    this.mean = this.mean.map((m, a) => m + (shared[a]! * (Number(success) - chance)) / scale);
    this.covariance = this.covariance.map((row, a) =>
      row.map((c, b) => c - (shared[a]! * shared[b]! * information) / scale),
    );
  }
}
