// Fills src/engine/bank.json. Run from web/: npm run make-bank
// It takes a while; needed again only if the techniques or the level limits change.
// It gives every date another daily puzzle.
import { writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { isMainThread, parentPort, Worker } from 'node:worker_threads';
import { format, resolveConfig } from 'prettier';
import { build } from 'vite';

const SIZES = { medium: 40, hard: 40, expert: 30 };
const OUTPUT = 'src/engine/bank.json';
/** Built first: running the sources through Vite's module runner is several times slower. */
const BUILT = 'node_modules/.make-bank';

if (isMainThread) {
  await build({
    logLevel: 'error',
    build: { ssr: 'src/engine/search.ts', outDir: BUILT, copyPublicDir: false },
  });
  const bank = Object.fromEntries(Object.keys(SIZES).map((level) => [level, []]));
  // The slowest level first, so that the workers finish together.
  const jobs = Object.entries(SIZES)
    .reverse()
    .flatMap(([level, size]) => Array.from({ length: size }, (_, i) => ({ level, seed: i + 1 })));
  let left = jobs.length;
  for (let i = 0; i < availableParallelism(); i++) {
    const worker = new Worker(new URL(import.meta.url));
    const next = () => {
      const job = jobs.shift();
      if (job) worker.postMessage(job);
      else void worker.terminate();
    };
    worker.on('message', async ({ level, seed, givens }) => {
      bank[level][seed - 1] = givens;
      console.log(`${--left} left: ${level} ${seed}`);
      next();
      if (left > 0) return;
      const options = await resolveConfig(OUTPUT);
      writeFileSync(OUTPUT, await format(JSON.stringify(bank), { ...options, parser: 'json' }));
    });
    next();
  }
} else {
  const { search } = await import(new URL(`../${BUILT}/search.js`, import.meta.url));
  parentPort.on('message', ({ level, seed }) => {
    parentPort.postMessage({ level, seed, givens: search(level, seed) });
  });
}
