import { normal, seededRandom } from '../../engine/random';
import type { Task } from './network';

/** The network sees `(value - mean) / deviation`, so that its inputs are about 0 ± 1. */
export interface Scale {
  mean: number;
  deviation: number;
}
export const scaled = ({ mean, deviation }: Scale, value: number) => (value - mean) / deviation;
export const unscaled = ({ mean, deviation }: Scale, value: number) => value * deviation + mean;

/** The lab's data contract, filled by generated data (here) or by the game's log (gameData.ts). */
export interface Dataset {
  task: Task;
  source: 'synthetic' | 'game';
  /** What the network sees, scaled with `inputScales` (one scale per input). */
  inputs: readonly (readonly number[])[];
  inputScales: readonly Scale[];
  /** For regression, time scaled with `targetScale`; for classification, 0 or 1. */
  targets: readonly number[];
  targetScale: Scale;
  train: readonly number[];
  validation: readonly number[];
}

export const TRAIN_COUNT = 140;
export const VALIDATION_COUNT = 60;
const COUNT = TRAIN_COUNT + VALIDATION_COUNT;

/** The standard deviation of a uniform distribution is 1/√12 of its range. */
const uniformScale = (low: number, high: number): Scale => ({
  mean: (low + high) / 2,
  deviation: (high - low) / Math.sqrt(12),
});
const DIFFICULTY_SCALE = uniformScale(0, 10);
const MOVE_SCALE = uniformScale(-1, 1);
export const MINUTES_SCALE: Scale = { mean: 13, deviation: 7 };
/** Classification targets are already 0 or 1. */
export const LABEL_SCALE: Scale = { mean: 0, deviation: 1 };

/** Hidden rule of the generated regression data: difficulty (0-10) → solving time (minutes). */
export function trueMinutes(difficulty: number): number {
  return 4 + 18 / (1 + Math.exp(-1.2 * (difficulty - 5.5)));
}

function split(): Pick<Dataset, 'train' | 'validation'> {
  const all = Array.from({ length: COUNT }, (_, i) => i);
  return { train: all.slice(0, TRAIN_COUNT), validation: all.slice(TRAIN_COUNT) };
}

/** Examples are drawn independently, so the first 140 can train and the rest validate. */
export function createDataset(task: Task, noise: number, seed: number): Dataset {
  const random = seededRandom(seed);
  const inputs: number[][] = [];
  const targets: number[] = [];
  for (let n = 0; n < COUNT; n++) {
    if (task === 'regression') {
      const difficulty = 10 * random();
      const minutes = trueMinutes(difficulty) + 5 * noise * normal(random);
      inputs.push([scaled(DIFFICULTY_SCALE, difficulty)]);
      targets.push(scaled(MINUTES_SCALE, minutes));
    } else {
      // Hidden rule: rushing a hard move, or drifting off on an easy one, brings mistakes.
      const difficulty = 2 * random() - 1;
      const pace = 2 * random() - 1;
      const score = difficulty * pace + 0.4 * noise * normal(random);
      inputs.push([difficulty, pace].map((x) => scaled(MOVE_SCALE, x)));
      targets.push(score > 0 ? 1 : 0);
    }
  }
  return {
    task,
    source: 'synthetic',
    inputs,
    targets,
    ...(task === 'regression'
      ? { inputScales: [DIFFICULTY_SCALE], targetScale: MINUTES_SCALE }
      : { inputScales: [MOVE_SCALE, MOVE_SCALE], targetScale: LABEL_SCALE }),
    ...split(),
  };
}
