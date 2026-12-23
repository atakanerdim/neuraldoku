/**
 * Baseline: knows nothing about the player, only the technique's average success.
 * Python counterpart: ml/src/sudoku_ml/models/baseline.py.
 */
import type { Technique } from '../engine/techniques';
import type { PlayerModel } from './types';

export type BaselineParameters = {
  /** For techniques not in the list. */
  overall: number;
  techniques: Partial<Record<Technique, number>>;
};

export const baselineModel = ({ overall, techniques }: BaselineParameters): PlayerModel => ({
  id: 'baseline',
  name: 'Technique average (baseline)',
  startPlayer: () => ({
    predict: ({ technique }) => techniques[technique] ?? overall,
    observe: () => {},
  }),
});
