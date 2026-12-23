/**
 * Markov chain: the next outcome depends only on the previous outcome with the same technique.
 * Python counterpart: ml/src/sudoku_ml/models/markov.py.
 */
import type { Technique } from '../engine/techniques';
import type { Attempt, PlayerModel, PlayerTracker, Question } from './types';

/** State of the chain: the last outcome with this technique. */
export type Previous = 'first' | 'failure' | 'success';
/** Chance of success after each state. */
export type MarkovRates = Record<Previous, number>;
export type MarkovParameters = {
  /** For techniques not in the list. */
  overall: MarkovRates;
  techniques: Partial<Record<Technique, Partial<MarkovRates>>>;
};

export class MarkovTracker implements PlayerTracker {
  readonly last = new Map<Technique, Previous>();
  private readonly parameters: MarkovParameters;

  constructor(parameters: MarkovParameters) {
    this.parameters = parameters;
  }

  predict({ technique }: Question): number {
    const previous = this.last.get(technique) ?? 'first';
    const { techniques, overall } = this.parameters;
    return techniques[technique]?.[previous] ?? overall[previous];
  }

  observe({ technique, success }: Attempt) {
    this.last.set(technique, success ? 'success' : 'failure');
  }
}

export const markovModel = (parameters: MarkovParameters): PlayerModel<MarkovTracker> => ({
  id: 'markov',
  name: 'Markov chain',
  startPlayer: () => new MarkovTracker(parameters),
});
