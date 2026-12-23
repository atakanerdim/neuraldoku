import { normal, seededRandom } from '../../engine/random';
import { batchGradient, type Network } from './network';
import {
  createOptimizerState,
  optimizerStep,
  type OptimizerId,
  type OptimizerState,
} from './optimizers';
import { shuffledIndices } from './random';

/**
 * Optimizer race: the model time = weight × number of hard steps + bias has two parameters,
 * so its loss surface can be drawn like a map. The racers start from the same point and
 * see the same batch at every step.
 */
export interface RaceConfig {
  /** Scale the input to mean 0 and deviation 1? */
  scaled: boolean;
  learningRate: number;
  momentum: number;
  batchSize: number;
  seed: number;
}

export type Point = readonly [weight: number, bias: number];

/** Loss surface: loss(p) = minimum + (p - best)ᵀ A (p - best). Hessian = 2A. */
export interface Surface {
  best: Point;
  minimum: number;
  /** Eigenvalues of A (largest first) and its unit eigenvectors. */
  eigenvalues: readonly [number, number];
  eigenvectors: readonly [Point, Point];
}

export interface Racer {
  id: OptimizerId;
  path: readonly Point[];
  optimizerState: OptimizerState;
  diverged: boolean;
}

export interface Race {
  config: RaceConfig;
  inputs: readonly (readonly number[])[];
  targets: readonly number[];
  surface: Surface;
  racers: readonly Racer[];
  step: number;
}

export const RACE_COUNT = 60;
export const MAX_STEPS = 300;
export const RACERS: readonly OptimizerId[] = ['sgd', 'momentum', 'rmsprop', 'adam'];
const START_OFFSET: Point = [3.5, 4.5];
const DIVERGENCE_DISTANCE = 1e4;

function createData(scaled: boolean, seed: number) {
  const random = seededRandom(seed);
  const steps = Array.from({ length: RACE_COUNT }, () => Math.floor(7 * random()));
  const targets = steps.map((s) => 4 + 2.5 * s + normal(random));
  if (!scaled) return { inputs: steps.map((s) => [s]), targets };
  const mean = steps.reduce((a, b) => a + b, 0) / RACE_COUNT;
  const deviation = Math.sqrt(steps.reduce((a, b) => a + (b - mean) ** 2, 0) / RACE_COUNT);
  return { inputs: steps.map((s) => [(s - mean) / deviation]), targets };
}

export function analyzeSurface(
  inputs: readonly (readonly number[])[],
  targets: readonly number[],
): Surface {
  const mean = (f: (x: number, y: number) => number) =>
    inputs.reduce((sum, [x], i) => sum + f(x!, targets[i]!), 0) / inputs.length;
  const xx = mean((x) => x * x);
  const x1 = mean((x) => x);
  const y1 = mean((_, y) => y);
  const xy = mean((x, y) => x * y);

  // Least squares solution.
  const determinant = xx - x1 * x1;
  const weight = (xy - x1 * y1) / determinant;
  const bias = y1 - weight * x1;
  const minimum = mean((x, y) => (weight * x + bias - y) ** 2);

  // Eigendecomposition of the symmetric matrix A = [[xx, x1], [x1, 1]].
  const center = (xx + 1) / 2;
  const radius = Math.hypot((xx - 1) / 2, x1);
  const angle = Math.atan2(2 * x1, xx - 1) / 2;
  return {
    best: [weight, bias],
    minimum,
    eigenvalues: [center + radius, center - radius],
    eigenvectors: [
      [Math.cos(angle), Math.sin(angle)],
      [-Math.sin(angle), Math.cos(angle)],
    ],
  };
}

export function surfaceLoss(surface: Surface, point: Point): number {
  const dw = point[0] - surface.best[0];
  const db = point[1] - surface.best[1];
  return surface.eigenvalues.reduce((sum, value, i) => {
    const [vw, vb] = surface.eigenvectors[i]!;
    return sum + value * (dw * vw + db * vb) ** 2;
  }, surface.minimum);
}

/** Full-batch SGD diverges above this rate: 2 / (largest eigenvalue of the Hessian). */
export const sgdLimit = (surface: Surface) => 1 / surface.eigenvalues[0];

export function createRace(config: RaceConfig): Race {
  const { inputs, targets } = createData(config.scaled, config.seed);
  const surface = analyzeSurface(inputs, targets);
  const start: Point = [surface.best[0] + START_OFFSET[0], surface.best[1] + START_OFFSET[1]];
  const racers = RACERS.map((id) => ({
    id,
    path: [start],
    optimizerState: createOptimizerState(2),
    diverged: false,
  }));
  return { config, inputs, targets, surface, racers, step: 0 };
}

export const raceFinished = (race: Race) =>
  race.step >= MAX_STEPS || race.racers.every((racer) => racer.diverged);

export function advanceRace(race: Race): Race {
  if (raceFinished(race)) return race;
  const { config, inputs, targets, surface } = race;
  const batchesPerEpoch = Math.ceil(RACE_COUNT / config.batchSize);
  const order = shuffledIndices(RACE_COUNT, config.seed, Math.floor(race.step / batchesPerEpoch));
  const from = (race.step % batchesPerEpoch) * config.batchSize;
  const batch = order.slice(from, from + config.batchSize);

  const racers = race.racers.map((racer) => {
    if (racer.diverged) return racer;
    // A network with one input, one output and no hidden layer: its parameters are [weight, bias].
    const network: Network = {
      sizes: [1, 1],
      activation: 'tanh',
      params: Float64Array.from(racer.path.at(-1)!),
    };
    const { params, state } = optimizerStep(
      { id: racer.id, learningRate: config.learningRate, momentum: config.momentum },
      network.params,
      batchGradient(network, 'regression', inputs, targets, batch),
      racer.optimizerState,
    );
    const point: Point = [params[0]!, params[1]!];
    const distance = Math.hypot(point[0] - surface.best[0], point[1] - surface.best[1]);
    return {
      ...racer,
      path: [...racer.path, point],
      optimizerState: state,
      diverged: !(distance < DIVERGENCE_DISTANCE),
    };
  });
  return { ...race, racers, step: race.step + 1 };
}
