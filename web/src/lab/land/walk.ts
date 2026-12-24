/** Four ways to walk down the same land. Their steps are the lab's own optimizers. */
import { createOptimizerState, optimizerStep } from '../ml/optimizers';
import type { OptimizerId } from '../ml/optimizers';
import { spotAt } from './ground';
import type { Frame } from './ground';
import { curvatures, slopeAt } from './land';
import type { Land, Spot } from './land';

export const WALKERS: readonly OptimizerId[] = ['sgd', 'momentum', 'rmsprop', 'adam'];

/** Nobody walks longer than this. */
export const MOST_STEPS = 120;
/** So close to the lowest spot counts as there. */
const CLOSE = 0.12;

export type Walk = {
  id: OptimizerId;
  path: Spot[];
  /** The step from which on it stays at the lowest spot; null if it never settles. */
  arrived: number | null;
};

/**
 * `rate`: the learning rate, in units of the land. At 1, a plain step from close by lands at the
 * bottom; from 2 on, every step jumps farther away.
 */
export function walkDown(land: Land, frame: Frame, start: Spot, rate: number): Walk[] {
  const steepest = Math.max(...curvatures(land));
  const [low, high] = [spotAt(frame, { u: -1, v: -1 }), spotAt(frame, { u: 1, v: 1 })];
  const isFar = ([x, y]: Spot) => Math.hypot(x - land.best[0], y - land.best[1]) > CLOSE;

  return WALKERS.map((id) => {
    let state = createOptimizerState(2);
    const path: Spot[] = [start];
    for (let step = 0; step < MOST_STEPS; step++) {
      const at = path.at(-1)!;
      const next = optimizerStep(
        { id, learningRate: rate, momentum: 0.9 },
        Float64Array.from(at),
        Float64Array.from(slopeAt(land, at), (slope) => slope / steepest),
        state,
      );
      state = next.state;
      // Nobody walks off the paper.
      const inside = (axis: 0 | 1) => Math.max(low[axis], Math.min(high[axis], next.params[axis]!));
      path.push([inside(0), inside(1)]);
    }
    const lastFar = path.findLastIndex(isFar);
    return { id, path, arrived: lastFar < path.length - 1 ? lastFar + 1 : null };
  });
}
