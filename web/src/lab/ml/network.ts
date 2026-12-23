import { normal, type Random } from '../../engine/random';

export type Activation = 'tanh' | 'relu' | 'sigmoid';
export type InitId = 'zero' | 'small' | 'xavier' | 'he' | 'large';
export type Task = 'regression' | 'classification';

/**
 * Fully connected network. All parameters live in one array; for each layer, first
 * the weights (outputs × inputs), then the biases. Without a hidden layer
 * the model is linear regression or logistic regression.
 */
export interface Network {
  sizes: readonly number[];
  activation: Activation;
  params: Float64Array;
}

export interface LayerSlice {
  inputs: number;
  outputs: number;
  weights: number;
  biases: number;
}

/** Where each layer's weights and biases start within `params`. */
export function layerSlices(sizes: readonly number[]): LayerSlice[] {
  let offset = 0;
  return sizes.slice(1).map((outputs, i) => {
    const inputs = sizes[i]!;
    const weights = offset;
    const biases = weights + inputs * outputs;
    offset = biases + outputs;
    return { inputs, outputs, weights, biases };
  });
}

/** Standard deviation of the initial weights. */
export function initDeviation(init: InitId, inputs: number, outputs: number): number {
  switch (init) {
    case 'zero':
      return 0;
    case 'small':
      return 0.01;
    case 'xavier':
      return Math.sqrt(2 / (inputs + outputs));
    case 'he':
      return Math.sqrt(2 / inputs);
    case 'large':
      return 3;
  }
}

export function createNetwork(
  sizes: readonly number[],
  activation: Activation,
  init: InitId,
  random: Random,
): Network {
  const layers = layerSlices(sizes);
  const last = layers.at(-1)!;
  const params = new Float64Array(last.biases + last.outputs);
  for (const { inputs, outputs, weights, biases } of layers) {
    const deviation = initDeviation(init, inputs, outputs);
    for (let i = weights; i < biases; i++) params[i] = deviation * normal(random);
  }
  return { sizes, activation, params };
}

function activate(kind: Activation, z: number): number {
  switch (kind) {
    case 'tanh':
      return Math.tanh(z);
    case 'relu':
      return Math.max(0, z);
    case 'sigmoid':
      return sigmoid(z);
  }
}

/** Derivative of the activation, in terms of its own output `a`. */
function activationSlope(kind: Activation, a: number): number {
  switch (kind) {
    case 'tanh':
      return 1 - a * a;
    case 'relu':
      return a > 0 ? 1 : 0;
    case 'sigmoid':
      return a * (1 - a);
  }
}

export function sigmoid(z: number): number {
  return 1 / (1 + Math.exp(-z));
}

/** The output of each layer; the first item is the input, the last the network's raw output. */
function forward(network: Network, input: readonly number[]): (readonly number[])[] {
  const { params, activation } = network;
  const layers = layerSlices(network.sizes);
  const outputs: (readonly number[])[] = [input];
  layers.forEach((layer, l) => {
    const previous = outputs[l]!;
    const current: number[] = [];
    for (let o = 0; o < layer.outputs; o++) {
      let z = params[layer.biases + o]!;
      for (let i = 0; i < layer.inputs; i++) {
        z += params[layer.weights + o * layer.inputs + i]! * previous[i]!;
      }
      current.push(l === layers.length - 1 ? z : activate(activation, z));
    }
    outputs.push(current);
  });
  return outputs;
}

/** The prediction for regression, the logit for classification (see `sigmoid`). */
export function predict(network: Network, input: readonly number[]): number {
  return forward(network, input).at(-1)![0]!;
}

/** Loss of a single example: squared error for regression, cross-entropy for classification. */
export function exampleLoss(task: Task, output: number, target: number): number {
  if (task === 'regression') return (output - target) ** 2;
  // log(1 + e^z) - z·y, in a form that does not overflow for large |z|.
  return Math.max(output, 0) - output * target + Math.log1p(Math.exp(-Math.abs(output)));
}

export function meanLoss(
  network: Network,
  task: Task,
  inputs: readonly (readonly number[])[],
  targets: readonly number[],
  indices: readonly number[],
): number {
  let total = 0;
  for (const n of indices) {
    total += exampleLoss(task, predict(network, inputs[n]!), targets[n]!);
  }
  return total / indices.length;
}

/** Backpropagation: gradient of the mean loss over the batch picked by `indices`. */
export function batchGradient(
  network: Network,
  task: Task,
  inputs: readonly (readonly number[])[],
  targets: readonly number[],
  indices: readonly number[],
): Float64Array {
  const { params, activation } = network;
  const layers = layerSlices(network.sizes);
  const gradient = new Float64Array(params.length);

  for (const n of indices) {
    const outputs = forward(network, inputs[n]!);
    const output = outputs.at(-1)![0]!;
    const target = targets[n]!;
    // Derivative of the loss with respect to the last layer's raw output.
    let delta = [task === 'regression' ? 2 * (output - target) : sigmoid(output) - target];

    for (let l = layers.length - 1; l >= 0; l--) {
      const layer = layers[l]!;
      const previous = outputs[l]!;
      const previousDelta = new Array<number>(layer.inputs).fill(0);
      for (let o = 0; o < layer.outputs; o++) {
        const d = delta[o]!;
        gradient[layer.biases + o]! += d / indices.length;
        for (let i = 0; i < layer.inputs; i++) {
          const w = layer.weights + o * layer.inputs + i;
          gradient[w]! += (d * previous[i]!) / indices.length;
          previousDelta[i]! += d * params[w]!;
        }
      }
      if (l > 0) {
        delta = previousDelta.map((d, i) => d * activationSlope(activation, previous[i]!));
      }
    }
  }
  return gradient;
}
