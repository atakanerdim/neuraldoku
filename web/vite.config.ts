import { statSync } from 'node:fs';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';
import { offline } from './offline/plugin.ts';

const bytes = (path: string) => statSync(new URL(path, import.meta.url)).size;
const RUNTIME = './node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded';

export default defineConfig(({ mode }) => ({
  // Relative paths: works from a subfolder and on any static host.
  base: './',
  // The Android app carries its files with it.
  plugins: [react(), mode !== 'android' && offline()],
  // The solver worker loads its runtime (CPU or GPU) after it starts.
  worker: { format: 'es' },
  // The libraries' licenses ask that their text goes along with every copy.
  build: { license: { fileName: 'licenses.md' } },
  assetsInclude: ['**/*.onnx'],
  // For the solver's download bar: a compressed answer does not say how large the file is.
  define: {
    SOLVER_BYTES: JSON.stringify({
      model: bytes('./src/solver/network.onnx'),
      cpu: bytes(`${RUNTIME}.wasm`),
      gpu: bytes(`${RUNTIME}.asyncify.wasm`),
    }),
  },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.{ts,tsx}', 'offline/*.test.ts'],
    setupFiles: ['./src/test-setup.ts'],
  },
}));
