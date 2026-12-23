export type OptimizerId = 'sgd' | 'momentum' | 'rmsprop' | 'adam';

export interface OptimizerSettings {
  id: OptimizerId;
  learningRate: number;
  /** Decay of velocity in Momentum and of the first moment (β₁) in Adam. Others ignore it. */
  momentum: number;
}

export interface OptimizerState {
  step: number;
  /** Accumulated gradients: velocity in Momentum, first moment in Adam. */
  m: Float64Array;
  /** Moving average of the squared gradients (RMSProp and Adam). */
  v: Float64Array;
}

export const RMSPROP_DECAY = 0.9;
export const ADAM_BETA2 = 0.999;
export const EPSILON = 1e-8;

export function createOptimizerState(size: number): OptimizerState {
  return { step: 0, m: new Float64Array(size), v: new Float64Array(size) };
}

/** One update step. Leaves its inputs alone and returns new parameters and state. */
export function optimizerStep(
  { id, learningRate, momentum }: OptimizerSettings,
  params: Float64Array,
  gradient: Float64Array,
  previous: OptimizerState,
): { params: Float64Array; state: OptimizerState } {
  const next = params.slice();
  const m = previous.m.slice();
  const v = previous.v.slice();
  const step = previous.step + 1;

  for (let i = 0; i < next.length; i++) {
    const g = gradient[i]!;
    switch (id) {
      case 'sgd':
        next[i]! -= learningRate * g;
        break;
      case 'momentum':
        m[i] = momentum * m[i]! + g;
        next[i]! -= learningRate * m[i]!;
        break;
      case 'rmsprop':
        v[i] = RMSPROP_DECAY * v[i]! + (1 - RMSPROP_DECAY) * g * g;
        next[i]! -= (learningRate * g) / (Math.sqrt(v[i]!) + EPSILON);
        break;
      case 'adam': {
        m[i] = momentum * m[i]! + (1 - momentum) * g;
        v[i] = ADAM_BETA2 * v[i]! + (1 - ADAM_BETA2) * g * g;
        // m and v start at zero, so they are too small at first; the division corrects this.
        const mHat = m[i]! / (1 - momentum ** step);
        const vHat = v[i]! / (1 - ADAM_BETA2 ** step);
        next[i]! -= (learningRate * mHat) / (Math.sqrt(vHat) + EPSILON);
        break;
      }
    }
  }
  return { params: next, state: { step, m, v } };
}
