import { describe, expect, test } from 'vitest';
import { DEFAULT_CONFIG, EXPERIMENTS } from './experiments';
import { MINUTES_SCALE, TRAIN_COUNT } from './ml/data';
import { layerSlices, predict } from './ml/network';
import {
  advanceBatch,
  advanceEpoch,
  advanceTo,
  completedEpochs,
  createRun,
  examplesSeen,
  grade,
  MAX_EPOCHS,
  runToEnd,
  type TrainingConfig,
} from './ml/training';

const seeds = [1, 2, 3, 4, 5];

function results(id: string, seed: number) {
  const experiment = EXPERIMENTS.find((e) => e.id === id)!;
  const run = (config: TrainingConfig) => runToEnd(createRun({ ...config, seed }));
  return { twin: run(experiment.twin), run: run(experiment.config) };
}

describe.each(seeds)('claims of the ready-made experiments, seed %i', (seed) => {
  test('a hidden layer bends where the straight twin cannot', () => {
    const { twin, run } = results('hidden-layer', seed);
    expect(grade(run)).toBeGreaterThan(0.97);
    // What is left to learn: the straight line leaves at least three times as much of it.
    expect((1 - grade(twin)) / (1 - grade(run))).toBeGreaterThan(3);
  });

  test('steps that are too large blow up, small ones arrive', () => {
    const { twin, run } = results('learning-rate', seed);
    expect(run.status).toBe('diverged');
    expect(twin.status).toBe('finished');
    expect(grade(twin)).toBeGreaterThan(0.7);
  });

  test('many small batches reach a lower loss than one large batch in the same time', () => {
    const { twin, run } = results('batch', seed);
    expect(run.history[50]!.trainLoss).toBeLessThan(twin.history[50]!.trainLoss);
    expect(run.optimizerState.step).toBe(9 * twin.optimizerState.step);
  });

  test('from a zero start the weights never move and the line stays flat', () => {
    const { twin, run } = results('zero-init', seed);
    const [first] = layerSlices(run.network.sizes);
    expect(run.network.params.slice(first!.weights, first!.biases).every((w) => w === 0)).toBe(
      true,
    );
    expect(predict(run.network, [-1])).toBe(predict(run.network, [1]));
    expect(Math.abs(grade(run))).toBeLessThan(0.05);
    expect(grade(twin)).toBeGreaterThan(0.9);
  });

  test('momentum descends faster with the same step size', () => {
    const { twin, run } = results('momentum', seed);
    expect(run.history[50]!.trainLoss).toBeLessThan(twin.history[50]!.trainLoss);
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

test('the clock stops at the batch that reaches the number of examples', () => {
  const start = createRun({ ...DEFAULT_CONFIG, batchSize: 32 });
  const run = advanceTo(start, 33);
  expect(run.optimizerState.step).toBe(2);
  expect(examplesSeen(run)).toBe(64);
  // Someone who looks at everything before a step takes that step a little later.
  const all = createRun({ ...DEFAULT_CONFIG, batchSize: TRAIN_COUNT });
  expect(examplesSeen(advanceTo(all, 33))).toBe(TRAIN_COUNT);
  expect(advanceTo(run, 64)).toBe(run);
});

test('the grade is 0 for the constant answer and close to 1 for the rule', () => {
  const run = createRun({ ...DEFAULT_CONFIG, noise: 0 });
  const mean = run.dataset.train.reduce((sum, n) => sum + run.dataset.targets[n]!, 0) / TRAIN_COUNT;
  const params = new Float64Array(run.network.params.length);
  params[params.length - 1] = mean;
  expect(grade({ ...run, network: { ...run.network, params } })).toBeCloseTo(0, 12);
  expect(grade(runToEnd(run))).toBeGreaterThan(0.98);
});

test('training stops at the maximum number of epochs', () => {
  const run = runToEnd(createRun(DEFAULT_CONFIG));
  expect(run.status).toBe('finished');
  expect(completedEpochs(run)).toBe(MAX_EPOCHS);
  expect(advanceEpoch(run)).toBe(run);
});
