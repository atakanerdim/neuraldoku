import type { TrainingConfig } from './ml/training';
import { TRAIN_COUNT } from './ml/data';

export const DEFAULT_CONFIG: TrainingConfig = {
  task: 'regression',
  hiddenLayers: 1,
  width: 8,
  activation: 'tanh',
  init: 'xavier',
  optimizer: { id: 'adam', learningRate: 0.03, momentum: 0.9 },
  batchSize: 16,
  noise: 0.3,
  seed: 1,
};

export interface Experiment {
  id: string;
  title: string;
  question: string;
  /** The setting that is run up front and kept as the comparison curve. */
  baseline: TrainingConfig;
  baselineLabel: string;
  /** The setting the visitor watches. */
  config: TrainingConfig;
}

const sgd = (learningRate: number) => ({ id: 'sgd', learningRate, momentum: 0.9 }) as const;

/** experiments.test.ts measures each claim; whoever changes a setting must run that test too. */
export const EXPERIMENTS: readonly Experiment[] = [
  {
    id: 'hidden-layer',
    title: 'A straight line is not enough',
    question:
      'Without a hidden layer the model can draw only a straight boundary. What happens with 8 neurons?',
    baseline: { ...DEFAULT_CONFIG, task: 'classification', hiddenLayers: 0 },
    baselineLabel: 'no hidden layer',
    config: { ...DEFAULT_CONFIG, task: 'classification' },
  },
  {
    id: 'learning-rate',
    title: 'Step too far',
    question:
      'At a learning rate of 0.1 the straight-line model descends calmly. Why does it blow up at 1.2?',
    baseline: { ...DEFAULT_CONFIG, hiddenLayers: 0, optimizer: sgd(0.1), batchSize: TRAIN_COUNT },
    baselineLabel: 'learning rate 0.1',
    config: { ...DEFAULT_CONFIG, hiddenLayers: 0, optimizer: sgd(1.2), batchSize: TRAIN_COUNT },
  },
  {
    id: 'batch',
    title: 'All at once or bit by bit',
    question: 'What teaches faster: one big step per epoch, or a small step for every 16 examples?',
    baseline: { ...DEFAULT_CONFIG, optimizer: sgd(0.05), batchSize: TRAIN_COUNT },
    baselineLabel: 'batch: all',
    config: { ...DEFAULT_CONFIG, optimizer: sgd(0.05) },
  },
  {
    id: 'zero-init',
    title: 'Start from zero',
    question: 'If all weights start at zero, can the neurons ever become different?',
    baseline: { ...DEFAULT_CONFIG, task: 'classification' },
    baselineLabel: 'Xavier start',
    config: { ...DEFAULT_CONFIG, task: 'classification', init: 'zero' },
  },
  {
    id: 'momentum',
    title: 'Gain momentum',
    question: 'At the same learning rate, does momentum beat plain SGD?',
    baseline: { ...DEFAULT_CONFIG, optimizer: sgd(0.01) },
    baselineLabel: 'plain SGD',
    config: { ...DEFAULT_CONFIG, optimizer: { ...sgd(0.01), id: 'momentum' } },
  },
];
