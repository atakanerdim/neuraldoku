import type { GameRecord } from '../game/events';
import { attemptsOf } from './attempts';
import { baselineModel } from './baseline';
import { bktModel } from './bkt';
import { eloModel } from './elo';
import { markovModel } from './markov';
import { STARTING_PARAMETERS } from './parameters';
import type { ModelParameters } from './parameters';
import type { Attempt, PlayerModel, PlayerTracker } from './types';
import { voteModel } from './vote';

export function createModels(parameters: ModelParameters) {
  const markov = markovModel(parameters.markov);
  const bkt = bktModel(parameters.bkt);
  const elo = eloModel(parameters.elo);
  return {
    baseline: baselineModel(parameters.baseline),
    markov,
    bkt,
    elo,
    vote: voteModel([markov, bkt, elo]),
  };
}

/** The models the game uses, with STARTING_PARAMETERS. */
export const MODELS = createModels(STARTING_PARAMETERS);

/** A tracker that has seen the player's whole history. */
export function trackPlayer<Tracker extends PlayerTracker>(
  model: PlayerModel<Tracker>,
  games: readonly GameRecord[],
): Tracker {
  const tracker = model.startPlayer();
  for (const attempt of attemptsOf(games)) tracker.observe(attempt);
  return tracker;
}

export type Prediction<A extends Attempt = Attempt> = { attempt: A; chance: number };

/** For each attempt, the chance given before its outcome was seen. */
export function predictionsFor<A extends Attempt>(
  model: PlayerModel,
  attempts: readonly A[],
): Prediction<A>[] {
  const tracker = model.startPlayer();
  return attempts.map((attempt) => {
    const chance = tracker.predict(attempt);
    tracker.observe(attempt);
    return { attempt, chance };
  });
}
