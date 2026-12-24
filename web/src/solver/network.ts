import type { InferenceSession, Tensor } from 'onnxruntime-web';
import gpuUrl from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm?url';
import cpuUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';
import type { Grid } from '../engine/grid';
import type { Random } from '../engine/random';
import { download } from './download';
import type { OnPercent } from './download';
import firstUrl from './network.onnx?url';
import trainedUrl from './trained.onnx?url';
import trainedStart from './trained-start.json';

/** Filled in by vite.config.ts. */
declare const SOLVER_BYTES: Record<NetworkName | 'cpu' | 'gpu', number>;

/**
 * Two networks of the same design. The trained one had 11 hours on a GPU and solves nearly
 * everything; the first had 25 minutes on an ordinary processor, which leaves something to break.
 */
export type NetworkName = 'first' | 'trained';
const MODELS: Record<NetworkName, string> = { first: firstUrl, trained: trainedUrl };

/** File name of the network that visitors break; in a build it changes with the content. */
export const NETWORK_ID = firstUrl.split('/').at(-1)!;

export type NetworkStep = {
  /** 81 × 9: a score for every digit in every cell. */
  scores: Float32Array;
  /** The inner state, the same number of values for each of the 81 cells: draft and scratchpad. */
  y: Float32Array;
  z: Float32Array;
};

export type Network = {
  /**
   * Starts the puzzle from scratch; every call is one thinking step. With `random` it starts from a
   * random draft instead of its usual one, which only the trained network can do.
   */
  start: (givens: Grid, random?: Random) => () => Promise<NetworkStep>;
};

/**
 * A draft that points in a random direction in every empty cell, as long as the usual one, and the
 * usual scratchpad: the same as `Network.think` in ml/src/sudoku_ml/solver/versions.py.
 */
export function randomStart(givens: Grid, random: Random): { y: Float32Array; z: Float32Array } {
  const length = Math.hypot(...trainedStart.y);
  const normal = () => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
  const y = givens.flatMap((digit) => {
    if (digit !== 0) return trainedStart.y;
    const direction = trainedStart.y.map(normal);
    const scale = length / Math.hypot(...direction);
    return direction.map((value) => value * scale);
  });
  return { y: Float32Array.from(y), z: Float32Array.from(givens.flatMap(() => trainedStart.z)) };
}

/** A GPU emulated in software is far slower than the CPU, so it is not used. */
async function hasGpu(): Promise<boolean> {
  type Adapter = { info?: { isFallbackAdapter?: boolean } };
  const { gpu } = navigator as { gpu?: { requestAdapter: () => Promise<Adapter | null> } };
  const adapter = await gpu?.requestAdapter().catch(() => null);
  return !!adapter && !adapter.info?.isFallbackAdapter;
}

type Options = {
  /** Not used if `file` is given. */
  name?: NetworkName;
  /** The content of the network's file, for use outside a browser; downloaded if not given. */
  file?: Uint8Array;
  onPercent?: OnPercent;
};

export async function openNetwork({
  name = 'trained',
  file,
  onPercent,
}: Options = {}): Promise<Network> {
  let model = file;

  const open = async (gpu: boolean) => {
    const ort = gpu ? await import('onnxruntime-web/webgpu') : await import('onnxruntime-web/wasm');
    if (!file) {
      const runtime = gpu
        ? { url: gpuUrl, bytes: SOLVER_BYTES.gpu }
        : { url: cpuUrl, bytes: SOLVER_BYTES.cpu };
      // Already there if the GPU has just failed.
      const network = model ? [] : [{ url: MODELS[name], bytes: SOLVER_BYTES[name] }];
      const [wasmBinary, content] = await download([runtime, ...network], onPercent);
      ort.env.wasm.wasmBinary = wasmBinary;
      model ??= content;
    }
    const session = await ort.InferenceSession.create(model!, {
      executionProviders: [gpu ? 'webgpu' : 'wasm'],
    });
    return { ort, session };
  };
  // A GPU can be listed and still fail; fall back to the CPU then.
  const { ort, session } = (await hasGpu())
    ? await open(true).catch(() => open(false))
    : await open(false);

  // The first step uses the network's own initial state instead, unless a random draft is asked
  // for; only the size matters here.
  const input = session.inputMetadata.find((i) => i.name === 'y');
  if (!input?.isTensor) throw new Error('The network file has no input named y');
  const shape = input.shape.map(Number);
  const blank = new ort.Tensor('float32', new Float32Array(shape.reduce((a, b) => a * b)), shape);

  return {
    start: (givens, random) => {
      const puzzle = new ort.Tensor('int64', BigInt64Array.from(givens, BigInt), [1, 81]);
      const drawn = random && randomStart(givens, random);
      let y: Tensor = drawn ? new ort.Tensor('float32', drawn.y, shape) : blank;
      let z: Tensor = drawn ? new ort.Tensor('float32', drawn.z, shape) : blank;
      let first = !drawn;
      return async () => {
        const result: InferenceSession.OnnxValueMapType = await session.run({
          puzzle,
          y,
          z,
          first: new ort.Tensor('bool', [first], []),
        });
        first = false;
        y = result.next_y!;
        z = result.next_z!;
        return {
          scores: result.logits!.data as Float32Array,
          y: y.data as Float32Array,
          z: z.data as Float32Array,
        };
      };
    },
  };
}
