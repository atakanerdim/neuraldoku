/**
 * The one interface of all prediction models: player history in, chance of success out.
 * Python counterpart: ml/src/sudoku_ml/models/base.py.
 *
 * Usage: `startPlayer` opens an empty tracker; for each attempt call `predict`, then `observe`.
 */
import type { Technique } from '../engine/techniques';

/** The move in front of the player: the technique needed to fill the cell. */
export type Question = { technique: Technique };

/** `success`: did the player place the right digit on the first try, without a hint? */
export type Attempt = Question & { success: boolean };

/** What is known so far about a single player. */
export type PlayerTracker = {
  /** The player's chance of getting this move right unaided. */
  predict(question: Question): number;
  observe(attempt: Attempt): void;
};

export type ModelId = 'baseline' | 'markov' | 'bkt' | 'elo' | 'vote';

export type PlayerModel<Tracker extends PlayerTracker = PlayerTracker> = {
  id: ModelId;
  name: string;
  startPlayer(): Tracker;
};
