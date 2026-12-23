import { expect, test } from 'vitest';
import { createOptimizerState, optimizerStep, type OptimizerId } from './optimizers';

/**
 * Positive control: values after 10 steps on a problem whose gradient is c·p + d.
 * The references were produced with optax 0.2.9 (float64): sgd(.05), sgd(.05, momentum=.9),
 * rmsprop(.05, decay=.9, eps_in_sqrt=False) and adam(.05).
 */
const reference: Record<OptimizerId, number[]> = {
  sgd: [0.4783580210098926, 0.09794921875, 0.45111013046577186],
  momentum: [-0.7041997838705175, -0.08422201279999941, 0.3019718375462529],
  rmsprop: [0.25521278886052134, -1.202816752140851, -0.1986014573795306],
  adam: [0.5085547592590204, -1.5046725156227567, 0.012293470538882391],
};

test.each(Object.entries(reference) as [OptimizerId, number[]][])(
  '%s gives the same result as optax',
  (id, expected) => {
    const c = [1, 10, 0.1];
    const d = [0.3, -1, 0.05];
    let params: Float64Array = Float64Array.from([1, -2, 0.5]);
    let state = createOptimizerState(3);
    for (let i = 0; i < 10; i++) {
      const gradient = params.map((p, k) => c[k]! * p + d[k]!);
      ({ params, state } = optimizerStep(
        { id, learningRate: 0.05, momentum: 0.9 },
        params,
        gradient,
        state,
      ));
    }
    expected.forEach((value, k) => expect(params[k]).toBeCloseTo(value, 10));
  },
);
