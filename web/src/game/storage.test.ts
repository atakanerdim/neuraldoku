import 'fake-indexeddb/auto';
import { afterEach, expect, test, vi } from 'vitest';
import { generate } from '../engine/generator';
import { newRecord } from './state';
import { openStore } from './storage';

const record = (id: string, day: number) =>
  newRecord(generate('easy', 1), {
    id,
    player: 'player',
    startedAt: new Date(Date.UTC(2026, 0, day)),
  });

afterEach(() => vi.unstubAllGlobals());

test('records survive reopening, are overwritten per game, and can be cleared', async () => {
  const first = await openStore();
  await first.save(record('b', 2));
  await first.save(record('a', 1));
  await first.save({ ...record('b', 2), events: [{ t: 5, type: 'pause' }] });

  const again = await openStore();
  expect(again.persistent).toBe(true);
  const games = await again.all();
  expect(games.map((g) => g.id)).toEqual(['a', 'b']);
  expect(games[1]!.events).toEqual([{ t: 5, type: 'pause' }]);

  await again.clear();
  expect(await first.all()).toEqual([]);
});

test('keeps records in memory, and says so, when storage is blocked', async () => {
  vi.stubGlobal('indexedDB', undefined);
  const store = await openStore();
  expect(store.persistent).toBe(false);
  await store.save(record('a', 1));
  expect(await store.all()).toHaveLength(1);
});
