/**
 * Elo: the player meets a technique, and the outcome shifts the ratings.
 *   P(success) = sigmoid(overall ability + skill in the technique - difficulty of the technique)
 * A surprising outcome moves them a lot, an expected one a little; steps shrink with attempts,
 * down to a smallest one, so that a player who changes after many games is still followed.
 * Python counterpart: ml/src/sudoku_ml/models/elo.py.
 */
import type { Technique } from '../engine/techniques';
import type { Attempt, PlayerModel, PlayerTracker, Question } from './types';

export type EloParameters = {
  step: number;
  decay: number;
  /** Steps do not shrink below this. */
  smallestStep: number;
  /** For techniques not in the list. */
  usualDifficulty: number;
  difficulty: Partial<Record<Technique, number>>;
};

export const sigmoid = (x: number) => 1 / (1 + Math.exp(-Math.max(-30, Math.min(30, x))));

export class EloTracker implements PlayerTracker {
  /** Ability shared by all techniques. 0 for a new player. */
  ability = 0;
  private seen = 0;
  private readonly skills = new Map<Technique, { value: number; seen: number }>();
  private readonly parameters: EloParameters;

  constructor(parameters: EloParameters) {
    this.parameters = parameters;
  }

  /** Skill specific to this technique, added on top of the overall ability. */
  skill(technique: Technique): number {
    return this.skills.get(technique)?.value ?? 0;
  }

  predict({ technique }: Question): number {
    const { difficulty, usualDifficulty } = this.parameters;
    return sigmoid(
      this.ability + this.skill(technique) - (difficulty[technique] ?? usualDifficulty),
    );
  }

  observe({ technique, success }: Attempt) {
    const surprise = Number(success) - this.predict({ technique });
    const seen = this.skills.get(technique)?.seen ?? 0;
    this.skills.set(technique, {
      value: this.skill(technique) + this.stepSize(seen) * surprise,
      seen: seen + 1,
    });
    this.ability += this.stepSize(this.seen) * surprise;
    this.seen += 1;
  }

  private stepSize(seen: number): number {
    const { step, decay, smallestStep } = this.parameters;
    return Math.max(smallestStep, step / (1 + decay * seen));
  }
}

export const eloModel = (parameters: EloParameters): PlayerModel<EloTracker> => ({
  id: 'elo',
  name: 'Elo',
  startPlayer: () => new EloTracker(parameters),
});
