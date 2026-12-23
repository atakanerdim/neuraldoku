// Fills src/arena/results.json. Run from web/: npm run measure-arena
// Needed again whenever network.onnx, the technique engine or the puzzles change.
import { readFileSync, writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import * as ort from 'onnxruntime-web/wasm';
import { format, resolveConfig } from 'prettier';
import { build } from 'vite';

const OUTPUT = 'src/arena/results.json';
const NETWORK = 'src/solver/network.onnx';
const BUILT = 'node_modules/.measure-arena';

await build({
  logLevel: 'error',
  build: { ssr: 'src/arena/measure.ts', outDir: BUILT, copyPublicDir: false },
});
const arena = await import(new URL(`../${BUILT}/measure.js`, import.meta.url));

// The browser also runs the network on one core, unless it has a GPU.
ort.env.wasm.numThreads = 1;
const file = readFileSync(NETWORK);
const net = await arena.openNetwork({ file: new Uint8Array(file) });

const results = {};
for (const set of arena.PUZZLE_SETS) {
  const puzzles = arena.puzzlesOf(set);
  arena.checkJudge(puzzles);
  results[set] = {};
  for (const who of arena.CONTESTANTS) {
    // The first puzzles only warm up the compiler.
    if (set === arena.PUZZLE_SETS[0]) await arena.measure(who, puzzles.slice(0, 10), net);
    results[set][who] = await arena.measure(who, puzzles, net);
    console.log(set, who, results[set][who]);
  }
}

const report = {
  tool: {
    script: 'web/scripts/measure-arena.mjs',
    date: new Date().toISOString().slice(0, 10),
    networkSha256: await arena.fingerprint(file),
    puzzlesSha256: await arena.puzzleFingerprint(),
    onnxruntime: ort.env.versions.web,
    node: process.version,
    cpu: `${cpus()[0].model}, one core`,
  },
  puzzlesPerSet: arena.puzzlesOf('extreme').length,
  results,
};
const options = await resolveConfig(OUTPUT);
writeFileSync(OUTPUT, await format(JSON.stringify(report), { ...options, parser: 'json' }));
