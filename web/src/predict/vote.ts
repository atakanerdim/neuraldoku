/**
 * Weighted vote: several models judge the same player, and each counts as much as it has earned.
 * After every outcome, a model's weight is multiplied by the chance it had given to that outcome.
 * Whatever the player is like, the vote can fall behind a member by log(1 / its starting weight)
 * at most, over all of the player's attempts together.
 * Python counterpart: ml/src/sudoku_ml/models/vote.py.
 */
import type { Attempt, PlayerModel, PlayerTracker, Question } from './types';

/** Markov chain, BKT, Elo. Chosen by hand: only Elo judges techniques the player has not met, so
 *  the others have to earn their say. */
export const STARTING_WEIGHTS = [0.1, 0.1, 0.8] as const;

export type Voter = { model: PlayerModel; tracker: PlayerTracker; weight: number };

export class VoteTracker implements PlayerTracker {
  /** The weights add up to 1. */
  readonly voters: readonly Voter[];

  constructor(models: readonly PlayerModel[], weights: readonly number[]) {
    this.voters = models.map((model, i) => ({
      model,
      tracker: model.startPlayer(),
      weight: weights[i]!,
    }));
  }

  predict(question: Question): number {
    return this.voters.reduce((sum, v) => sum + v.weight * v.tracker.predict(question), 0);
  }

  observe(attempt: Attempt) {
    for (const voter of this.voters) {
      const chance = voter.tracker.predict(attempt);
      voter.weight *= attempt.success ? chance : 1 - chance;
      voter.tracker.observe(attempt);
    }
    const total = this.voters.reduce((sum, { weight }) => sum + weight, 0);
    for (const voter of this.voters) voter.weight /= total;
  }
}

export const voteModel = (
  models: readonly PlayerModel[],
  weights: readonly number[] = STARTING_WEIGHTS,
): PlayerModel<VoteTracker> => ({
  id: 'vote',
  name: 'Weighted vote',
  startPlayer: () => new VoteTracker(models, weights),
});
