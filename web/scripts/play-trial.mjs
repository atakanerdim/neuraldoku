/**
 * Plays the games of made-up testers with the game's own code, for
 * ml/src/sudoku_ml/rehearsal.py. Takes a JSON list of planned games on standard input and writes
 * their records, one JSON object per line. NOT real player data.
 *
 *   node web/scripts/play-trial.mjs < plan.json
 */
import { text } from 'node:stream/consumers';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const plan = JSON.parse(await text(process.stdin));

const server = await createServer({
  root: fileURLToPath(new URL('..', import.meta.url)),
  logLevel: 'error',
  server: { middlewareMode: true, watch: null },
  appType: 'custom',
});
const { generate } = await server.ssrLoadModule('/src/engine/generator.ts');
const { newRecord } = await server.ssrLoadModule('/src/game/state.ts');
const { playGhost } = await server.ssrLoadModule('/src/predict/ghost.ts');

for (const { id, player, startedAt, version, level, seed, slowness, chances, ending } of plan) {
  const about = { id, player, startedAt: new Date(startedAt), version };
  const record = newRecord(generate(level, seed), about);
  const played = playGhost(record, { pace: { slowness, moves: 0 }, chances }, seed);
  if (ending === 'solved') {
    record.events = played;
  } else {
    record.events = ending === 'no_digit' ? [] : played.slice(0, Math.ceil(played.length / 3));
    const t = (record.events.at(-1)?.t ?? 0) + 1000;
    record.events.push({ t, type: ending === 'left_open' ? 'pause' : 'abandon' });
  }
  process.stdout.write(`${JSON.stringify(record)}\n`);
}
await server.close();
