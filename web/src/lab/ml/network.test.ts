import { describe, expect, test } from 'vitest';
import { normal, seededRandom } from '../../engine/random';
import {
  batchGradient,
  createNetwork,
  initDeviation,
  layerSlices,
  meanLoss,
  type Activation,
  type Task,
} from './network';

const activations: Activation[] = ['tanh', 'relu', 'sigmoid'];
const tasks: Task[] = ['regression', 'classification'];

describe('backpropagation', () => {
  test.each(tasks.flatMap((task) => activations.map((activation) => ({ task, activation }))))(
    'gives the same gradient as the numerical derivative: $task, $activation',
    ({ task, activation }) => {
      const random = seededRandom(7);
      const network = createNetwork([2, 5, 4, 1], activation, 'xavier', random);
      const inputs = Array.from({ length: 6 }, () => [normal(random), normal(random)]);
      const targets = inputs.map(([a, b]) => (task === 'regression' ? a! - b! : a! > b! ? 1 : 0));
      const batch = [0, 2, 3, 5];
      const gradient = batchGradient(network, task, inputs, targets, batch);

      const h = 1e-6;
      gradient.forEach((value, i) => {
        const lossAt = (shift: number) => {
          const params = network.params.slice();
          params[i]! += shift;
          return meanLoss({ ...network, params }, task, inputs, targets, batch);
        };
        expect(value).toBeCloseTo((lossAt(h) - lossAt(-h)) / (2 * h), 6);
      });
      expect(gradient.some((g) => Math.abs(g) > 0.01)).toBe(true);
    },
  );
});

test.each(['small', 'xavier', 'he', 'large'] as const)(
  '%s initialization gives the intended distribution, with zero biases',
  (init) => {
    const network = createNetwork([100, 60, 1], 'tanh', init, seededRandom(3));
    const [first] = layerSlices(network.sizes);
    const weights = network.params.slice(first!.weights, first!.biases);
    const deviation = Math.sqrt(weights.reduce((sum, w) => sum + w * w, 0) / weights.length);
    expect(deviation / initDeviation(init, 100, 60)).toBeCloseTo(1, 1);
    expect(network.params.slice(first!.biases, first!.biases + 60).every((b) => b === 0)).toBe(
      true,
    );
  },
);
