/**
 * A remedy that was tested and not adopted: the game's vote, with an Elo whose steps stop shrinking.
 * It follows a player who suddenly changes sooner, but misjudges one who improves little by little:
 * getting better at easy moves then raises the shared ability, and with it the rare techniques.
 * See ml/src/sudoku_ml/long_run_study.py.
 */
import { MODELS } from '../predict';
import { EloTracker } from '../predict/elo';
import { STARTING_PARAMETERS } from '../predict/parameters';
import type { PlayerModel } from '../predict/types';
import { voteModel } from '../predict/vote';

const SMALLEST_STEP = 0.02;

class SteppingTracker extends EloTracker {
  protected override stepSize(seen: number): number {
    return Math.max(SMALLEST_STEP, super.stepSize(seen));
  }
}

const elo: PlayerModel = {
  ...MODELS.elo,
  startPlayer: () => new SteppingTracker(STARTING_PARAMETERS.elo),
};

export const SMALLEST_STEP_VOTE = voteModel([MODELS.markov, MODELS.bkt, elo]);
