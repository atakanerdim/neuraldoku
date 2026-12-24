import type { TrainingConfig } from './ml/training';
import { TRAIN_COUNT } from './ml/data';

export const DEFAULT_CONFIG: TrainingConfig = {
  task: 'regression',
  hiddenLayers: 1,
  width: 8,
  activation: 'tanh',
  init: 'xavier',
  // Learns well from few and from many moves, and slowly enough to watch.
  optimizer: { id: 'momentum', learningRate: 0.01, momentum: 0.9 },
  batchSize: 16,
  noise: 0.3,
  seed: 1,
};

/** Two networks that differ in one thing, side by side on the same generated examples. */
export interface Experiment {
  id: string;
  title: string;
  question: string;
  /** What there is to see at the end. */
  lesson: string;
  /** The setting the visitor watches. */
  config: TrainingConfig;
  twin: TrainingConfig;
  twinLabel: string;
}

const sgd = (learningRate: number) => ({ id: 'sgd', learningRate, momentum: 0.9 }) as const;
const CLEAR = { ...DEFAULT_CONFIG, noise: 0.1 };

/** experiments.test.ts measures each claim; whoever changes a setting must run that test too. */
export const EXPERIMENTS: readonly Experiment[] = [
  {
    id: 'hidden-layer',
    title: 'Only straight lines',
    question:
      'The twin has no hidden layer, so all it can draw is a straight line. Is that enough?',
    lesson:
      'It is not. The minutes rise in a curve, and the straight twin cuts right through it. One layer of eight neurons is enough to bend.',
    config: CLEAR,
    twin: { ...CLEAR, hiddenLayers: 0 },
    twinLabel: 'no hidden layer',
  },
  {
    id: 'learning-rate',
    title: 'Giant steps',
    question: 'Big steps should get there sooner. The twin takes steps a twelfth of the size.',
    lesson:
      'Every giant step overshot and landed farther away than the one before. The twin got there at its own pace.',
    config: { ...DEFAULT_CONFIG, hiddenLayers: 0, optimizer: sgd(1.2), batchSize: TRAIN_COUNT },
    twin: { ...DEFAULT_CONFIG, hiddenLayers: 0, optimizer: sgd(0.1), batchSize: TRAIN_COUNT },
    twinLabel: 'small steps',
  },
  {
    id: 'batch',
    title: 'Bit by bit',
    question:
      'This one takes a step after every 16 puzzles. The twin looks at all of them before each step.',
    lesson:
      'Many small steps beat a few careful ones: in the same time the twin took one step for every nine.',
    config: { ...DEFAULT_CONFIG, optimizer: sgd(0.05) },
    twin: { ...DEFAULT_CONFIG, optimizer: sgd(0.05), batchSize: TRAIN_COUNT },
    twinLabel: 'all at once',
  },
  {
    id: 'zero-init',
    title: 'All the same',
    question: 'Here every weight starts at zero. The twin starts with random ones.',
    lesson:
      'Neurons that start the same always get the same push, and here even that is zero. The line stays flat for good. That is why networks start at random.',
    config: { ...DEFAULT_CONFIG, init: 'zero' },
    twin: DEFAULT_CONFIG,
    twinLabel: 'random start',
  },
  {
    id: 'momentum',
    title: 'With a run-up',
    question: 'This one keeps some speed from step to step. The twin starts every step from rest.',
    lesson:
      'Speed pays off: steps that point the same way add up, so this one was there long before the twin.',
    config: DEFAULT_CONFIG,
    twin: { ...DEFAULT_CONFIG, optimizer: sgd(0.01) },
    twinLabel: 'no momentum',
  },
];
