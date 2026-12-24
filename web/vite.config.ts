import { spawnSync } from 'node:child_process';
import { statSync } from 'node:fs';
import react from '@vitejs/plugin-react';
import { loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';
import { offline } from './offline/plugin.ts';
import { version } from './package.json';

const bytes = (path: string) => statSync(new URL(path, import.meta.url)).size;
const RUNTIME = './node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded';

/** Whether the build has a league (league/README.md). */
function hasLeague(mode: string) {
  const env = loadEnv(mode, import.meta.dirname);
  if (mode === 'android' || !env.VITE_LEAGUE_URL) return false;
  if (!env.VITE_LEAGUE_CONTROLLER || !env.VITE_LEAGUE_CONTACT)
    throw new Error('The privacy notice of the league must say who is responsible.');
  return true;
}

/**
 * Written into every game record. The part after the plus is git's name for the content of src/, so
 * it changes only when the app does. Without git, the version stands alone.
 */
function appVersion() {
  const git = spawnSync('git', ['rev-parse', '--short', 'HEAD:./src'], {
    cwd: import.meta.dirname,
    encoding: 'utf8',
  });
  return git.status === 0 ? `${version}+${git.stdout.trim()}` : version;
}

export default defineConfig(({ mode }) => ({
  // Relative paths: works from a subfolder and on any static host.
  base: './',
  // The Android app carries its files with it.
  plugins: [react(), mode !== 'android' && offline()],
  // The solver worker loads its runtime (CPU or GPU) after it starts.
  worker: { format: 'es' },
  // The libraries' licenses ask that their text goes along with every copy.
  build: {
    license: { fileName: 'licenses.md' },
    // The league's terms and privacy notice need addresses of their own.
    ...(hasLeague(mode) && {
      rolldownOptions: { input: ['index.html', 'terms.html', 'privacy.html'] },
    }),
  },
  assetsInclude: ['**/*.onnx'],
  define: {
    APP_VERSION: JSON.stringify(appVersion()),
    // For the solver's download bar: a compressed answer does not say how large the file is.
    SOLVER_BYTES: JSON.stringify({
      first: bytes('./src/solver/network.onnx'),
      trained: bytes('./src/solver/trained.onnx'),
      cpu: bytes(`${RUNTIME}.wasm`),
      gpu: bytes(`${RUNTIME}.asyncify.wasm`),
    }),
  },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.{ts,tsx}'],
    setupFiles: ['./src/test-setup.ts'],
  },
}));
