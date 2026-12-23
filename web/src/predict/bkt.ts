/**
 * BKT: a hidden Markov model with two hidden states. The player either knows a technique or does
 * not; we cannot see which, only the outcomes. A known technique is never forgotten.
 * Python counterpart: ml/src/sudoku_ml/models/bkt.py.
 */
import type { Technique } from '../engine/techniques';
import type { Attempt, PlayerModel, PlayerTracker, Question } from './types';

export type SkillParameters = {
  /** Chance of knowing the technique from the start. */
  known: number;
  /** Chance that someone who does not know it learns it after one attempt. */
  learn: number;
  /** Chance that someone who knows it still gets it wrong. */
  slip: number;
  /** Chance that someone who does not know it still gets it right. */
  guess: number;
};
export type BktParameters = {
  /** For techniques not in the list. */
  overall: SkillParameters;
  techniques: Partial<Record<Technique, SkillParameters>>;
};

const successProbability = ({ slip, guess }: SkillParameters, known: number) =>
  known * (1 - slip) + (1 - known) * guess;

export class KnowledgeTracker implements PlayerTracker {
  private readonly known = new Map<Technique, number>();
  private readonly parameters: BktParameters;

  constructor(parameters: BktParameters) {
    this.parameters = parameters;
  }

  private skill(technique: Technique): SkillParameters {
    return this.parameters.techniques[technique] ?? this.parameters.overall;
  }

  /** Chance that the player knows this technique right now. */
  knownProbability(technique: Technique): number {
    return this.known.get(technique) ?? this.skill(technique).known;
  }

  predict({ technique }: Question): number {
    return successProbability(this.skill(technique), this.knownProbability(technique));
  }

  observe({ technique, success }: Attempt) {
    const skill = this.skill(technique);
    const before = this.knownProbability(technique);
    // Bayes' rule: chance that they knew the technique in this attempt, given the outcome.
    const knew = before * (success ? 1 - skill.slip : skill.slip);
    const didNot = (1 - before) * (success ? skill.guess : 1 - skill.guess);
    // Dividing by the sum itself keeps the result from rounding to more than 1, which would grow
    // with every further failure.
    const after = knew / (knew + didNot);
    // If they did not know it, this attempt may have taught it.
    this.known.set(technique, after + (1 - after) * skill.learn);
  }
}

export const bktModel = (parameters: BktParameters): PlayerModel<KnowledgeTracker> => ({
  id: 'bkt',
  name: 'Hidden Markov (BKT)',
  startPlayer: () => new KnowledgeTracker(parameters),
});
