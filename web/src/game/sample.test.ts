import { expect, test } from 'vitest';
import { generate } from '../engine/generator';
import type { Level } from '../engine/difficulty';
import { candidatesOf } from '../engine/grid';
import { deduceNext } from '../engine/techniques';
import type { GameEvent } from './events';
import { apply, eventsFor, newRecord, replay } from './state';
import { toExport } from './storage';

/** A sample player who follows the engine's path, slips now and then, takes notes, pauses,
 * accepts one hint offer and declines another. Without a version, like the older records. */
function sampleGame(
  level: Level,
  seed: number,
  id: string,
  day: number,
  moves: number,
  version?: string,
) {
  const record = newRecord(generate(level, seed), {
    id,
    player: '00000000-0000-4000-8000-000000000000',
    startedAt: new Date(Date.UTC(2026, 11, day, 18)),
    version,
    forecast: {
      model: 'sample',
      expected: 540_000,
      low: 180_000,
      high: 1_320_000,
      games: 0,
      sameLevel: 0,
    },
  });
  let state = replay(record);
  let t = 0;
  const add = (events: GameEvent[]) => {
    for (const event of events) {
      record.events.push(event);
      state = apply(state, event);
    }
  };
  for (let move = 1; move <= moves && state.status === 'playing'; move++) {
    t += 4000 + ((move * 1700) % 9000);
    const steps = deduceNext(candidatesOf(state.values))!;
    const { cell, digit } = steps.at(-1)!.placement!;
    if (move === 3) {
      add([
        { t, type: 'pause' },
        { t, type: 'resume' },
      ]);
    }
    if (move === 4) add(eventsFor(state, { type: 'note', cell, digit }, t));
    if (move % 9 === 5) {
      add(eventsFor(state, { type: 'digit', cell, digit: (digit % 9) + 1 }, t));
      if (move === 14) add([{ t: t + 1000, type: 'check', wrong: [cell] }]);
      t += 2500;
      add(eventsFor(state, move === 5 ? { type: 'undo' } : { type: 'erase', cell }, t));
    }
    if (move === 7 || move === 11)
      add([{ t: t - 1000, type: 'offer', stuck: 0.85, model: 'sample' }]);
    if (move === 11) add([{ t, type: 'decline' }]);
    if (move === 7)
      add([
        { t, type: 'hint', techniques: steps.map((s) => s.technique), cell, digit, stage: 'where' },
        { t: t + 400, type: 'reveal', step: 0, stage: 'why' },
      ]);
    t += 1000;
    add(eventsFor(state, { type: 'digit', cell, digit }, t));
  }
  if (state.status === 'playing') add([{ t: t + 1000, type: 'abandon' }]);
  return record;
}

/**
 * `ml/` reads the same file. If this test fails, the log format has changed: raise SCHEMA if the
 * meaning changed, then refresh the file with `npx vitest run src/game/sample.test.ts -u`.
 */
test('the sample log file is up to date', async () => {
  const games = [
    sampleGame('easy', 1, 'sample-1', 21, 81),
    sampleGame('hard', 2, 'sample-2', 22, 20, '0.1.0+sample'),
  ];
  const text = JSON.stringify(toExport(games, new Date(Date.UTC(2026, 11, 23))), null, 1) + '\n';
  await expect(text).toMatchFileSnapshot('../../../shared/event-log-sample.json');
});
