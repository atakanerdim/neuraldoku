import type { InferenceSession, Tensor } from 'onnxruntime-web';
import gpuUrl from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm?url';
import cpuUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';
import type { Grid } from '../engine/grid';
import { download } from './download';
import type { OnPercent } from './download';
import firstUrl from './network.onnx?url';
import trainedUrl from './trained.onnx?url';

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
  /** Starts the puzzle from scratch; every call is one thinking step. */
  start: (givens: Grid) => () => Promise<NetworkStep>;
};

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

  // The first step uses the network's own initial state instead; only the size matters here.
  const input = session.inputMetadata.find((i) => i.name === 'y');
  if (!input?.isTensor) throw new Error('The network file has no input named y');
  const shape = input.shape.map(Number);
  const blank = new ort.Tensor('float32', new Float32Array(shape.reduce((a, b) => a * b)), shape);

  return {
    start: (givens) => {
      const puzzle = new ort.Tensor('int64', BigInt64Array.from(givens, BigInt), [1, 81]);
      let y: Tensor = blank;
      let z: Tensor = blank;
      let first = true;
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
