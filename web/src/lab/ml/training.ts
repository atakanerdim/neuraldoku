import { seededRandom } from '../../engine/random';
import { createDataset, unscaled, type Dataset } from './data';
import {
  batchGradient,
  createNetwork,
  meanLoss,
  predict,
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

export function runToEnd(run: TrainingRun): TrainingRun {
  let next = run;
  while (next.status === 'running') next = advanceEpoch(next);
  return next;
}

/** A regression output as a time: minutes for generated data, seconds for the player's moves. */
export function toTime({ source, targetScale }: Dataset, output: number): number {
  const value = unscaled(targetScale, output);
  return source === 'game' ? Math.exp(value) : value;
}

/** Mean error on validation data (as a time) for regression, accuracy for classification. */
function score(dataset: Dataset, output: (n: number) => number): number {
  const { task, targets, validation } = dataset;
  const total = validation.reduce((sum, n) => {
    if (task === 'regression') {
      return sum + Math.abs(toTime(dataset, output(n)) - toTime(dataset, targets[n]!));
    }
    return sum + (output(n) > 0 === (targets[n] === 1) ? 1 : 0);
  }, 0);
  return total / validation.length;
}

/** Readable measure on validation data. */
export const validationMetric = ({ dataset, network }: TrainingRun): number =>
  score(dataset, (n) => predict(network, dataset.inputs[n]!));

/**
 * The same measure for a guess that never looks at the inputs: the training average, or the more
 * common class. A model that does not beat it has learned nothing useful.
 */
export function guessMetric(dataset: Dataset): number {
  const { task, targets, train } = dataset;
  const mean = train.reduce((sum, n) => sum + targets[n]!, 0) / train.length;
  return score(dataset, () => (task === 'regression' ? mean : mean - 0.5));
}
