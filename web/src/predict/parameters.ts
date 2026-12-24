/**
 * Starting parameters of the models. CHOSEN BY HAND, not learned from player data.
 * Once real records build up, parameters fitted in Python replace these in the same format.
 *
 * All four models derive from the same table: they give a new player the same chances, and
 * differ only in what they learn from the player.
 */
import type { Technique } from '../engine/techniques';
import type { BaselineParameters } from './baseline';
import type { BktParameters, SkillParameters } from './bkt';
import { sigmoid } from './elo';
import type { EloParameters } from './elo';
import type { MarkovParameters, MarkovRates } from './markov';

export type ModelParameters = {
  /** `assumed`: chosen by hand. `fitted`: learned from player records. */
  source: 'assumed' | 'fitted';
  baseline: BaselineParameters;
  markov: MarkovParameters;
  bkt: BktParameters;
  elo: EloParameters;
};

/** A new player's chance of success the first time they face the technique. */
const FIRST_SUCCESS: Record<Technique, number> = {
  'hidden-single': 0.9,
  'naked-single': 0.85,
  'locked-candidates': 0.75,
  'naked-pair': 0.7,
  'hidden-pair': 0.6,
  'naked-triple': 0.6,
  'hidden-triple': 0.5,
  'x-wing': 0.45,
  'xy-wing': 0.4,
  swordfish: 0.35,
};
const UNLISTED = 0.5;

const logit = (p: number) => Math.log(p / (1 - p));

/** Markov: the last outcome pushes the log-odds up or down by this much. */
const MARKOV_SHIFT = 1;
const markovRates = (first: number): MarkovRates => ({
  first,
  failure: sigmoid(logit(first) - MARKOV_SHIFT),
  success: sigmoid(logit(first) + MARKOV_SHIFT),
});

const BKT_SHARED = { learn: 0.1, slip: 0.05, guess: 0.2 };
/** `known` is chosen so that the chance of success on the first attempt equals `first`. */
const bktSkill = (first: number): SkillParameters => ({
  known: (first - BKT_SHARED.guess) / (1 - BKT_SHARED.slip - BKT_SHARED.guess),
  ...BKT_SHARED,
});

const perTechnique = <T>(derive: (first: number) => T) =>
  Object.fromEntries(
    Object.entries(FIRST_SUCCESS).map(([technique, first]) => [technique, derive(first)]),
  ) as Record<Technique, T>;

export const STARTING_PARAMETERS: ModelParameters = {
  source: 'assumed',
  baseline: { overall: UNLISTED, techniques: FIRST_SUCCESS },
  markov: { overall: markovRates(UNLISTED), techniques: perTechnique(markovRates) },
  bkt: { overall: bktSkill(UNLISTED), techniques: perTechnique(bktSkill) },
  elo: {
    step: 0.4,
    decay: 0.05,
    smallestStep: 0.02,
    usualDifficulty: -logit(UNLISTED),
    difficulty: perTechnique((first) => -logit(first)),
  },
};
