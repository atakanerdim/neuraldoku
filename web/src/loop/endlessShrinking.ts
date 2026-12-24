/**
 * The game's vote as it was before Elo's steps got a smallest size, to see what that changes.
 * See ml/src/sudoku_ml/long_run_study.py.
 */
import { createModels } from '../predict';
import { STARTING_PARAMETERS } from '../predict/parameters';

export const ENDLESS_SHRINKING_VOTE = createModels({
  ...STARTING_PARAMETERS,
  elo: { ...STARTING_PARAMETERS.elo, smallestStep: 0 },
}).vote;
