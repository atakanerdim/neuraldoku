import { seededRandom } from '../../engine/random';
import { createDataset, unscaled, type Dataset } from './data';
import {
  batchGradient,
  createNetwork,
  exampleLoss,
  meanLoss,
  predict,
  sigmoid,
  type Activation,
  type InitId,
  type Network,
  type Task,
} from './network';
import {
  createOptimizerState,
  optimizerStep,
  type OptimizerSettings,
  type OptimizerState,
} from './optimizers';
import { shuffledIndices } from './random';

export interface TrainingConfig {
  task: Task;
  hiddenLayers: number;
  width: number;
  activation: Activation;
  init: InitId;
  optimizer: OptimizerSettings;
  batchSize: number;
  noise: number;
  seed: number;
}

export interface EpochRecord {
  trainLoss: number;
  validationLoss: number;
}

/** The state of a training run at one moment. Never mutated; every step returns a new state. */
export interface TrainingRun {
  config: TrainingConfig;
  dataset: Dataset;
  network: Network;
  initialParams: Float64Array;
  optimizerState: OptimizerState;
  /** `history.length - 1` epochs are complete; the first entry is from before training. */
  history: readonly EpochRecord[];
  /** Number of examples processed so far in the current epoch. */
  seenInEpoch: number;
  status: 'running' | 'finished' | 'diverged';
}

export const MAX_EPOCHS = 200;
/** If the loss grows to this many times its start, training counts as blown up. */
const DIVERGENCE_FACTOR = 1e4;

function measure(network: Network, dataset: Dataset): EpochRecord {
  const { task, inputs, targets, train, validation } = dataset;
  return {
    trainLoss: meanLoss(network, task, inputs, targets, train),
    validationLoss: meanLoss(network, task, inputs, targets, validation),
  };
}

/** Without a `dataset`, the run trains on generated data. */
export function createRun(
  config: TrainingConfig,
  dataset: Dataset = createDataset(config.task, config.noise, config.seed),
): TrainingRun {
  const hidden = new Array<number>(config.hiddenLayers).fill(config.width);
  const sizes = [dataset.inputs[0]!.length, ...hidden, 1];
  const network = createNetwork(
    sizes,
    config.activation,
    config.init,
    seededRandom(config.seed + 1000),
  );
  return {
    config,
    dataset,
    network,
    initialParams: network.params,
    optimizerState: createOptimizerState(network.params.length),
    history: [measure(network, dataset)],
    seenInEpoch: 0,
    status: 'running',
  };
}

export const completedEpochs = (run: TrainingRun) => run.history.length - 1;

/** How many examples it has looked at since the start; an epoch looks at each of them once. */
export const examplesSeen = (run: TrainingRun) =>
  completedEpochs(run) * run.dataset.train.length + run.seenInEpoch;

/** Processes one batch: computes the gradient and updates the weights once. */
export function advanceBatch(run: TrainingRun): TrainingRun {
  if (run.status !== 'running') return run;
  const { config, dataset } = run;
  const count = dataset.train.length;
  const order = shuffledIndices(count, config.seed, completedEpochs(run));
  const end = Math.min(run.seenInEpoch + config.batchSize, count);
  const batch = order.slice(run.seenInEpoch, end).map((i) => dataset.train[i]!);
  const gradient = batchGradient(run.network, dataset.task, dataset.inputs, dataset.targets, batch);
  const { params, state } = optimizerStep(
    config.optimizer,
    run.network.params,
    gradient,
    run.optimizerState,
  );
  const next: TrainingRun = {
    ...run,
    network: { ...run.network, params },
    optimizerState: state,
    seenInEpoch: end,
  };
  if (!params.every(Number.isFinite)) return { ...next, status: 'diverged' };
  if (end < count) return next;

  const record = measure(next.network, dataset);
  const history = [...run.history, record];
  const limit = DIVERGENCE_FACTOR * Math.max(1, run.history[0]!.trainLoss);
  const diverged = !(record.trainLoss < limit);
  return {
    ...next,
    history,
    seenInEpoch: 0,
    status: diverged ? 'diverged' : history.length > MAX_EPOCHS ? 'finished' : 'running',
  };
}

/** Runs the current epoch to its end. */
export function advanceEpoch(run: TrainingRun): TrainingRun {
  const epoch = completedEpochs(run);
  let next = run;
  while (next.status === 'running' && completedEpochs(next) === epoch) next = advanceBatch(next);
  return next;
}

/** Goes on until it has looked at so many examples, or until it ends. */
export function advanceTo(run: TrainingRun, examples: number): TrainingRun {
  let next = run;
  while (next.status === 'running' && examplesSeen(next) < examples) next = advanceBatch(next);
  return next;
}

export const runToEnd = (run: TrainingRun): TrainingRun => advanceTo(run, Infinity);

/** A regression output as a time: minutes for generated data, seconds for the player's moves. */
export function toTime({ source, targetScale }: Dataset, output: number): number {
  const value = unscaled(targetScale, output);
  return source === 'game' ? Math.exp(value) : value;
}

/**
 * How well these outputs do on validation data. Regression: the mean error, as a time.
 * Classification: the chance given to what really happened, as a geometric mean.
 */
function score(dataset: Dataset, output: (n: number) => number): number {
  const { task, targets, validation } = dataset;
  const mean = (value: (n: number) => number) =>
    validation.reduce((sum, n) => sum + value(n), 0) / validation.length;
  return task === 'regression'
    ? mean((n) => Math.abs(toTime(dataset, output(n)) - toTime(dataset, targets[n]!)))
    : Math.exp(-mean((n) => exampleLoss(task, output(n), targets[n]!)));
}

export const validationMetric = ({ dataset, network }: TrainingRun): number =>
  score(dataset, (n) => predict(network, dataset.inputs[n]!));

/** The best answer without looking at the inputs: the training average, or how common a 1 is. */
function constantOutput({ task, targets, train }: Dataset): number {
  const mean = train.reduce((sum, n) => sum + targets[n]!, 0) / train.length;
  return task === 'regression' ? mean : Math.log(mean / (1 - mean));
}

/** What that answer is, as a time or as the chance of a 1. */
export const constantGuess = (dataset: Dataset): number =>
  dataset.task === 'regression'
    ? toTime(dataset, constantOutput(dataset))
    : sigmoid(constantOutput(dataset));

/** The same measure for that answer. A model that does not beat it has learned nothing useful. */
export const guessMetric = (dataset: Dataset): number =>
  score(dataset, () => constantOutput(dataset));

/**
 * An exam on validation data: 1 if every answer were right, 0 if they are worth no more than the
 * constant answer, below 0 if they are worse. For regression this is R², for classification
 * McFadden's pseudo-R².
 */
export function grade({ dataset, network }: TrainingRun): number {
  const { task, inputs, targets, validation } = dataset;
  const constant = constantOutput(dataset);
  const worst =
    validation.reduce((sum, n) => sum + exampleLoss(task, constant, targets[n]!), 0) /
    validation.length;
  const loss = meanLoss(network, task, inputs, targets, validation);
  return worst > 0 ? 1 - loss / worst : 0;
}
