// Fills src/engine/bank.json and src/engine/rare.json. Run from web/: npm run make-bank
// It takes a while; needed again only if the techniques or the level limits change.
// It gives every date another daily puzzle.
import { writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { isMainThread, parentPort, Worker } from 'node:worker_threads';
import { format, resolveConfig } from 'prettier';
import { build } from 'vite';

const SIZES = { medium: 40, hard: 40, expert: 30 };
/** Techniques that few puzzles in the bank need: the level they belong to, and how many puzzles. */
const RARE = {
  'hidden-triple': { level: 'hard', size: 10 },
  'x-wing': { level: 'hard', size: 10 },
  swordfish: { level: 'expert', size: 10 },
};
const OUTPUTS = { bank: 'src/engine/bank.json', rare: 'src/engine/rare.json' };
/** Built first: running the sources through Vite's module runner is several times slower. */
const BUILT = 'node_modules/.make-bank';

if (isMainThread) {
  await build({
    logLevel: 'error',
    build: { ssr: 'src/engine/search.ts', outDir: BUILT, copyPublicDir: false },
  });
  const found = Object.fromEntries(
    Object.entries({ bank: SIZES, rare: RARE }).map(([file, parts]) => [
      file,
      Object.fromEntries(Object.keys(parts).map((part) => [part, []])),
    ]),
  );
  const jobsFor = (size, job) => Array.from({ length: size }, (_, i) => ({ ...job, seed: i + 1 }));
  // The slowest ones first, so that the workers finish together.
  const jobs = [
    ...Object.entries(SIZES).flatMap(([level, size]) =>
      jobsFor(size, { file: 'bank', part: level, level }),
    ),
    ...Object.entries(RARE).flatMap(([wanted, { level, size }]) =>
      jobsFor(size, { file: 'rare', part: wanted, level, wanted }),
    ),
  ].reverse();
  let left = jobs.length;
  for (let i = 0; i < availableParallelism(); i++) {
    const worker = new Worker(new URL(import.meta.url));
    const next = () => {
      const job = jobs.shift();
      if (job) worker.postMessage(job);
      else void worker.terminate();
    };
    worker.on('message', async ({ file, part, seed, givens }) => {
      found[file][part][seed - 1] = givens;
      console.log(`${--left} left: ${part} ${seed}`);
      next();
      if (left > 0) return;
      for (const [name, output] of Object.entries(OUTPUTS)) {
        const options = await resolveConfig(output);
        const text = JSON.stringify(found[name]);
        writeFileSync(output, await format(text, { ...options, parser: 'json' }));
      }
    });
    next();
  }
} else {
  const { search } = await import(new URL(`../${BUILT}/search.js`, import.meta.url));
  parentPort.on('message', (job) => {
    parentPort.postMessage({ ...job, givens: search(job.level, job.seed, job.wanted) });
  });
}
