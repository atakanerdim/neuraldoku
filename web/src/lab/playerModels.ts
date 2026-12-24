/**
 * The game's player models with settings the visitor can change. The models themselves are the
 * ones in predict/; nothing is computed twice here.
 */
import { TECHNIQUES, type Technique } from '../engine/techniques';
import { createModels, MODELS, predictionsFor } from '../predict';
import { KnowledgeTracker } from '../predict/bkt';
import { EloTracker } from '../predict/elo';
import { STARTING_PARAMETERS } from '../predict/parameters';
import type { Attempt, ModelId } from '../predict/types';

export type OpenModel = Exclude<ModelId, 'baseline' | 'vote'>;

/** Every number that can be changed. Which model reads which is in SETTINGS_OF. */
export type Settings = {
  /** Markov: chance of success after a miss, and after a success. */
  failure: number;
  success: number;
  /** BKT: see SkillParameters. */
  known: number;
  learn: number;
  slip: number;
  guess: number;
  /** Elo: size of the first step, and how fast the steps shrink. */
  step: number;
  decay: number;
};
export type Setting = keyof Settings;

export const SETTINGS_OF: Record<OpenModel, readonly Setting[]> = {
  markov: ['failure', 'success'],
  bkt: ['learn', 'slip', 'guess', 'known'],
  elo: ['step', 'decay'],
};

/** What the game itself uses for this technique. */
export function gameSettings(technique: Technique): Settings {
  const { markov, bkt, elo } = STARTING_PARAMETERS;
  const { failure, success } = { ...markov.overall, ...markov.techniques[technique] };
  const { step, decay } = elo;
  return { failure, success, ...(bkt.techniques[technique] ?? bkt.overall), step, decay };
}

function modelsWith(technique: Technique, settings: Settings) {
  const { markov, bkt, elo } = STARTING_PARAMETERS;
  const { failure, success, known, learn, slip, guess, step, decay } = settings;
  return createModels({
    ...STARTING_PARAMETERS,
    markov: {
      ...markov,
      techniques: {
        ...markov.techniques,
        [technique]: { ...markov.techniques[technique], failure, success },
      },
    },
    bkt: { ...bkt, techniques: { ...bkt.techniques, [technique]: { known, learn, slip, guess } } },
    // At a step of 0 the ratings must stand still.
    elo: { ...elo, step, decay, smallestStep: Math.min(elo.smallestStep, step) },
  });
}

/** A technique that is not among the results, to see whether a model carries success over. */
export const otherTechnique = (technique: Technique): Technique =>
  technique === 'x-wing' ? 'swordfish' : 'x-wing';

/** What the model believes at one point in the history. */
export type Belief = {
  /** Chance of success on the next attempt. */
  chance: number;
  /** The same for `otherTechnique`. */
  otherChance: number;
  /** BKT only: chance that the player knows the technique. */
  known: number | null;
  /** Elo only. */
  ability: number | null;
};

/** The belief before the first attempt and after each one: one more entry than there are results. */
export function beliefs(
  model: ModelId,
  technique: Technique,
  settings: Settings,
  results: readonly boolean[],
): Belief[] {
  const tracker = modelsWith(technique, settings)[model].startPlayer();
  const now = (): Belief => ({
    chance: tracker.predict({ technique }),
    otherChance: tracker.predict({ technique: otherTechnique(technique) }),
    known: tracker instanceof KnowledgeTracker ? tracker.knownProbability(technique) : null,
    ability: tracker instanceof EloTracker ? tracker.ability : null,
  });
  return [
    now(),
    ...results.map((success) => {
      tracker.observe({ technique, success });
      return now();
    }),
  ];
}

/** The predictions behind `beliefs`, for scoring. */
export const predictions = (
  model: OpenModel,
  technique: Technique,
  settings: Settings,
  results: readonly boolean[],
) =>
  predictionsFor(
    modelsWith(technique, settings)[model],
    results.map((success) => ({ technique, success })),
  );

/** BKT learns after it has judged the result. This undoes the learning, leaving Bayes' rule alone. */
export const beforeLearning = (known: number, learn: number) => (known - learn) / (1 - learn);

/** Longer histories would not fit the chart. */
export const MAX_RESULTS = 40;
/** So many of the player's own results are shown, which leaves room to add some. */
export const OWN_RESULTS = 30;

/** The player's latest results with one technique, oldest first. */
export const resultsWith = (attempts: readonly Attempt[], technique: Technique): boolean[] =>
  attempts
    .filter((attempt) => attempt.technique === technique)
    .slice(-OWN_RESULTS)
    .map(({ success }) => success);

/**
 * The technique the player's own results say most about: the one with the most misses. Null if
 * there is none with a miss, because a history of nothing but successes is a flat line.
 */
export function mostTelling(attempts: readonly Attempt[]): Technique | null {
  const misses = ({ id }: { id: Technique }) =>
    resultsWith(attempts, id).filter((success) => !success).length;
  const most = TECHNIQUES.reduce((a, b) => (misses(b) > misses(a) ? b : a));
  return misses(most) > 0 ? most.id : null;
}

/** "+" is a success, "-" a miss. */
export const parseResults = (text: string) => [...text].map((sign) => sign === '+');

export interface Case {
  id: string;
  title: string;
  question: string;
  /** The model it is about. */
  model: OpenModel;
  /** It is about how the others take the same results. */
  compares?: boolean;
  results: readonly boolean[];
  changes: Partial<Settings>;
}

/** All cases are about this technique. */
export const CASE_TECHNIQUE: Technique = 'hidden-pair';

/** playerModels.test.ts measures what each case shows; whoever changes one must run it too. */
export const CASES: readonly Case[] = [
  {
    id: 'slip',
    title: 'One slip',
    question:
      'Eight right in a row, then one miss. Goldfish sees only the miss. How hard does the same miss hit the others?',
    model: 'markov',
    compares: true,
    results: parseResults('++++++++-'),
    changes: {},
  },
  {
    id: 'guess',
    title: 'Lucky guess',
    question:
      'Five misses, then one success. If half of all guesses work, how much does that success prove to Detective?',
    model: 'bkt',
    results: parseResults('-----+'),
    changes: { guess: 0.5 },
  },
  {
    id: 'learn',
    title: 'Nobody ever learns',
    question:
      'With learn at zero, you either knew it from the start or never will. How many successes does it take to change Detective’s mind?',
    model: 'bkt',
    results: parseResults('------++++++++++++'),
    changes: { learn: 0 },
  },
  {
    id: 'step',
    title: 'Overreacting',
    question:
      'Hits and misses take turns, and every surprise moves Scout four times as far as in the game. Does it guess better that way?',
    model: 'elo',
    results: parseResults('+-+-+-+-+-+-'),
    changes: { step: 1.6 },
  },
];

/** How much each voter counts: before the first attempt, and after each one. */
export function trustPath(attempts: readonly Attempt[]): number[][] {
  const tracker = MODELS.vote.startPlayer();
  const weights = () => tracker.voters.map(({ weight }) => weight);
  return [
    weights(),
    ...attempts.map((attempt) => {
      tracker.observe(attempt);
      return weights();
    }),
  ];
}
