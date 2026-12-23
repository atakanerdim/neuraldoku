import { describe, expect, test } from 'vitest';
import { DEFAULT_CONFIG, EXPERIMENTS } from './experiments';
import { MINUTES_SCALE, TRAIN_COUNT } from './ml/data';
import { layerSlices } from './ml/network';
import {
  advanceBatch,
  advanceEpoch,
  completedEpochs,
  createRun,
  MAX_EPOCHS,
  runToEnd,
  validationMetric,
  type TrainingConfig,
} from './ml/training';

const seeds = [1, 2, 3, 4, 5];

function results(id: string, seed: number) {
  const experiment = EXPERIMENTS.find((e) => e.id === id)!;
  const run = (config: TrainingConfig) => runToEnd(createRun({ ...config, seed }));
  return { baseline: run(experiment.baseline), run: run(experiment.config) };
}

describe.each(seeds)('claims of the ready-made experiments, seed %i', (seed) => {
  test('a hidden layer solves what a straight boundary cannot', () => {
    const { baseline, run } = results('hidden-layer', seed);
    expect(validationMetric(baseline)).toBeLessThan(0.7);
    // Label noise makes absolute accuracy vary from seed to seed; the claim is the difference.
    expect(validationMetric(run) - validationMetric(baseline)).toBeGreaterThan(0.15);
  });

  test('a learning rate that is too large blows up, a small one does not', () => {
    const { baseline, run } = results('learning-rate', seed);
    expect(baseline.status).toBe('finished');
    expect(run.status).toBe('diverged');
  });

  test('a small batch reaches a lower loss in the same number of epochs', () => {
    const { baseline, run } = results('batch', seed);
    expect(run.history[50]!.trainLoss).toBeLessThan(baseline.history[50]!.trainLoss);
  });

  test('from a zero start the weights never differ and the model does not learn', () => {
    const { baseline, run } = results('zero-init', seed);
    const [first] = layerSlices(run.network.sizes);
    expect(run.network.params.slice(first!.weights, first!.biases).every((w) => w === 0)).toBe(
      true,
    );
    expect(validationMetric(run)).toBeLessThan(0.7);
    expect(validationMetric(baseline) - validationMetric(run)).toBeGreaterThan(0.15);
  });

  test('momentum descends faster at the same learning rate', () => {
    const { baseline, run } = results('momentum', seed);
    expect(run.history[50]!.trainLoss).toBeLessThan(baseline.history[50]!.trainLoss);
  });
});

test('the linear model reaches the least squares solution', () => {
  const run = runToEnd(
    createRun({
      ...DEFAULT_CONFIG,
      hiddenLayers: 0,
      batchSize: TRAIN_COUNT,
      optimizer: { id: 'sgd', learningRate: 0.1, momentum: 0 },
    }),
  );
  const x = run.dataset.train.map((n) => run.dataset.inputs[n]![0]!);
  const y = run.dataset.train.map((n) => run.dataset.targets[n]!);
  const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
  const [mx, my] = [mean(x), mean(y)];
  const slope = mean(x.map((a, i) => (a - mx) * (y[i]! - my))) / mean(x.map((a) => (a - mx) ** 2));
  expect(run.network.params[0]).toBeCloseTo(slope, 6);
  expect(run.network.params[1]).toBeCloseTo(my - slope * mx, 6);
});

test('the target scaling constants fit the data', () => {
  const { targets } = createRun(DEFAULT_CONFIG).dataset;
  const mean = targets.reduce((a, b) => a + b, 0) / targets.length;
  const deviation = Math.sqrt(targets.reduce((a, b) => a + (b - mean) ** 2, 0) / targets.length);
  expect(Math.abs(mean) * MINUTES_SCALE.deviation).toBeLessThan(MINUTES_SCALE.mean * 0.15);
  expect(Math.abs(deviation - 1)).toBeLessThan(0.2);
});

test('going batch by batch equals going epoch by epoch', () => {
  const start = createRun({ ...DEFAULT_CONFIG, batchSize: 32 });
  let byBatch = start;
  for (let i = 0; i < Math.ceil(TRAIN_COUNT / 32); i++) byBatch = advanceBatch(byBatch);
  expect(completedEpochs(byBatch)).toBe(1);
  expect(byBatch).toEqual(advanceEpoch(start));
});

test('training stops at the maximum number of epochs', () => {
  const run = runToEnd(createRun(DEFAULT_CONFIG));
  expect(run.status).toBe('finished');
  expect(completedEpochs(run)).toBe(MAX_EPOCHS);
  expect(advanceEpoch(run)).toBe(run);
});
