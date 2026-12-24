// Fills ml/reports/loop.json. Run from web/: npm run measure-loop
// Needed again whenever the picking rule, the decision model or the puzzles change.
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { isMainThread, parentPort, Worker } from 'node:worker_threads';
import { format } from 'prettier';
import { build } from 'vite';

const OUTPUT = '../ml/reports/loop.json';
/** Built first: running the sources through Vite's module runner is several times slower. */
const BUILT = 'node_modules/.measure-loop';
const CODE = new URL(`../${BUILT}/measure.js`, import.meta.url);

const PLAYERS = 1000;
/** Players per job of a worker. */
const BATCH = 50;
const SETTINGS = { games: 30, target: 0.85 };
/** The informed picker is told how the steady players are spread, so it only suits them. */
const TRIALS = [
  { kind: 'steady', picker: 'nothing' },
  { kind: 'steady', picker: 'closest' },
  { kind: 'steady', picker: 'elo' },
  { kind: 'steady', picker: 'endless-shrinking' },
  { kind: 'steady', picker: 'game' },
  { kind: 'steady', picker: 'informed' },
  { kind: 'learning', picker: 'nothing' },
  { kind: 'learning', picker: 'closest' },
  { kind: 'learning', picker: 'elo' },
  { kind: 'learning', picker: 'endless-shrinking' },
  { kind: 'learning', picker: 'game' },
  { kind: 'all-or-nothing', picker: 'nothing' },
  { kind: 'all-or-nothing', picker: 'closest' },
  { kind: 'all-or-nothing', picker: 'elo' },
  { kind: 'all-or-nothing', picker: 'endless-shrinking' },
  { kind: 'all-or-nothing', picker: 'game' },
].map((trial) => ({ ...trial, ...SETTINGS }));

if (isMainThread) {
  await build({
    logLevel: 'error',
    build: { ssr: 'src/loop/measure.ts', outDir: BUILT, copyPublicDir: false },
  });
  const loop = await import(CODE);
  const played = TRIALS.map(() => []);
  const jobs = TRIALS.flatMap((_, trial) =>
    Array.from({ length: PLAYERS / BATCH }, (_, batch) => ({ trial, first: batch * BATCH })),
  );
  await Promise.all(
    Array.from({ length: availableParallelism() }, async () => {
      const worker = new Worker(new URL(import.meta.url));
      for (let job = jobs.shift(); job; job = jobs.shift()) {
        const { trial, first } = job;
        worker.postMessage(job);
        const [players] = await once(worker, 'message');
        players.forEach((player, i) => (played[trial][first + i] = player));
      }
      await worker.terminate();
    }),
  );

  /** One picker against another, for each kind of player. */
  const compared = (ours, theirs) =>
    Object.fromEntries(
      TRIALS.filter(({ picker }) => picker === ours).map((trial) => {
        const other = TRIALS.findIndex((t) => t.kind === trial.kind && t.picker === theirs);
        return [trial.kind, loop.compare(played[TRIALS.indexOf(trial)], played[other], trial)];
      }),
    );
  const report = {
    data: 'simulated',
    warning: 'Simulated players, NOT real player data.',
    stamp: {
      tool: 'web/scripts/measure-loop.mjs',
      codeSha256: createHash('sha256').update(readFileSync(CODE)).digest('hex'),
      node: process.version,
      settings: { players: PLAYERS, ...SETTINGS, puzzlesPerLevel: loop.PUZZLES_PER_LEVEL },
    },
    firstPlayer: loop.picksOf(played[TRIALS.findIndex((t) => t.picker === 'game')][0]),
    results: TRIALS.map((trial, i) => ({
      kind: trial.kind,
      picker: trial.picker,
      groups: loop.summarize(played[i], trial),
    })),
    voteAgainstElo: compared('closest', 'elo'),
    smallestStepAgainstNone: compared('closest', 'endless-shrinking'),
  };
  writeFileSync(OUTPUT, await format(JSON.stringify(report), { parser: 'json', printWidth: 100 }));
} else {
  const { playThrough } = await import(CODE);
  parentPort.on('message', ({ trial, first }) => {
    const seeds = Array.from({ length: BATCH }, (_, i) => first + i);
    parentPort.postMessage(seeds.map((seed) => playThrough(TRIALS[trial], seed)));
  });
}
