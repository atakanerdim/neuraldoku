/**
 * Rates puzzles with the game's own engine, for measurements in ml/.
 * Writes one JSON object per puzzle, one per line.
 *
 *   node web/scripts/rate.mjs < puzzles.txt      81-character puzzles, one per line
 *   node web/scripts/rate.mjs --generate 50      the game's own puzzles, seeds 1–50 on each level
 */
import { text } from 'node:stream/consumers';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const server = await createServer({
  root: fileURLToPath(new URL('..', import.meta.url)),
  logLevel: 'error',
  server: { middlewareMode: true, watch: null },
  appType: 'custom',
});
const load = (path) => server.ssrLoadModule(path);
const { candidatesOf, formatGrid, parseGrid } = await load('/src/engine/grid.ts');
const { describe, LEVELS, rate } = await load('/src/engine/difficulty.ts');
const { deduceNext, easiestMove, findSteps, hardestOf } = await load('/src/engine/techniques.ts');
const { generate } = await load('/src/engine/generator.ts');
const { MOVE_SECONDS } = await load('/src/predict/stuck.ts');

/** The easiest way forward, digit by digit, as the game itself sees it. Stops if it gets stuck. */
function follow(givens) {
  const values = [...givens];
  const moves = [];
  while (values.includes(0)) {
    const candidates = candidatesOf(values);
    const steps = deduceNext(candidates);
    if (!steps) break;
    const hidden = findSteps(candidates, 'hidden-single');
    const kind = easiestMove(candidates);
    moves.push({
      technique: hardestOf(steps.map((s) => s.technique)),
      kind,
      /** How long the game expects this move to take a practiced player. */
      seconds: MOVE_SECONDS[kind],
      /** Cells a hidden single fills right now: places to go on. */
      places: new Set(hidden.map((s) => s.placement.cell)).size,
    });
    const { cell, digit } = steps.at(-1).placement;
    values[cell] = digit;
  }
  return moves;
}

const write = (grid) => {
  const demand = describe(grid);
  const row = {
    puzzle: formatGrid(grid),
    solved: demand !== null,
    /** The level of the hardest technique alone, and the level the game gives (often none). */
    techniqueLevel: demand?.level ?? null,
    level: rate(grid)?.level ?? null,
    /** How often there is no single left. */
    advanced: demand?.advanced ?? null,
    moves: follow(grid),
  };
  process.stdout.write(`${JSON.stringify(row)}\n`);
};

if (process.argv[2] === '--generate') {
  for (const level of LEVELS)
    for (let seed = 1; seed <= Number(process.argv[3]); seed++) write(generate(level, seed).givens);
} else {
  for (const line of (await text(process.stdin)).split('\n').filter(Boolean))
    write(parseGrid(line));
}
await server.close();
