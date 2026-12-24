/**
 * Reads game records as the game itself does, for ml/src/sudoku_ml/pace.py. Takes a JSON list of
 * records on standard input, oldest first. The first line it writes holds what the game assumes;
 * then comes one JSON object per game, one per line: the time of every digit, and every second as
 * the model of being stuck sees it.
 *
 *   node web/scripts/pace.mjs < games.json
 */
import { text } from 'node:stream/consumers';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const games = JSON.parse(await text(process.stdin));

const server = await createServer({
  root: fileURLToPath(new URL('..', import.meta.url)),
  logLevel: 'error',
  server: { middlewareMode: true, watch: null },
  appType: 'custom',
});
const { apply, replay } = await server.ssrLoadModule('/src/game/state.ts');
const { SPREAD } = await server.ssrLoadModule('/src/predict/ghost.ts');
const stuck = await server.ssrLoadModule('/src/predict/stuck.ts');
const { DigitTimer, learnPace, MOVE_SECONDS, NEW_PLAYER, StuckTracker } = stuck;

const write = (row) => process.stdout.write(`${JSON.stringify(row)}\n`);
write({
  spread: SPREAD,
  slowness: NEW_PLAYER.slowness,
  flowing: stuck.FLOWING,
  stuck: stuck.STUCK,
  gettingStuck: stuck.GETTING_STUCK,
  recovering: stuck.RECOVERING,
  start: stuck.START,
});

/** The player's pace before each game comes from their earlier games, as while playing. */
const paces = new Map();

for (const game of games) {
  const timer = new DigitTimer();
  const digits = [];
  let state = replay({ ...game, events: [] });
  for (const event of game.events) {
    const time = timer.observe(event, state);
    // Two digits in the same millisecond have no logarithm; no person is that fast.
    if (time && time.seconds > 0) digits.push({ ...time, expected: MOVE_SECONDS[time.kind] });
    state = apply(state, event);
  }

  const pace = paces.get(game.player) ?? NEW_PLAYER;
  /** Stretches of play without help; the model starts anew after each hint. */
  const stretches = [[]];
  new StuckTracker(game, pace).update(game.events, game.events.at(-1)?.t ?? 0, (_, tick) => {
    if (tick) stretches.at(-1).push([tick.seen, tick.moves]);
    else if (stretches.at(-1).length > 0) stretches.push([]);
  });
  paces.set(game.player, learnPace([game], pace));

  write({ player: game.player, digits, stretches: stretches.filter((s) => s.length > 0) });
}
await server.close();
