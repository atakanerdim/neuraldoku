import 'fake-indexeddb/auto';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { MockInstance } from 'vitest';
import { generate } from '../engine/generator';
import type { GameEvent, GameRecord } from './events';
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

const moves = (id: string, count: number, last?: GameEvent['type']): GameRecord => {
  const events = Array.from({ length: count }, (_, t): GameEvent => ({ t, type: 'undo' }));
  if (last) events.push({ t: count, type: last } as GameEvent);
  return { ...record(id, 1), events };
};
const unsaved = () => Object.keys(localStorage).filter((key) => key.includes('unsaved'));

let opening: MockInstance<IDBFactory['open']>;
beforeEach(async () => {
  opening = vi.spyOn(indexedDB, 'open');
  await (await openStore()).clear();
});
afterEach(() => vi.restoreAllMocks());

/** The browser drops every open connection; `forGood`: new ones fail until the page is reloaded. */
function loseConnections(forGood: boolean) {
  for (const { value } of opening.mock.results) (value as IDBOpenDBRequest).result.close();
  if (forGood)
    opening.mockImplementation(() => {
      throw new DOMException('Connection to Indexed Database server lost.', 'UnknownError');
    });
}

test('an older copy of a game never replaces a newer one, and learns of it', async () => {
  const [old, app] = [await openStore(), await openStore()];
  await app.save(moves('a', 47, 'complete'));
  expect(await old.save(moves('a', 7, 'resume'))).toEqual(moves('a', 47, 'complete'));
  // Not even with more moves: the game is over.
  await old.save(moves('a', 60));
  expect(await app.all()).toEqual([moves('a', 47, 'complete')]);

  await app.save(moves('b', 20));
  expect(await old.save(moves('b', 19, 'pause'))).toEqual(moves('b', 20));
  const longer = moves('b', 21);
  expect(await old.save(longer)).toBe(longer);
});

test('a lost connection is opened again', async () => {
  const store = await openStore();
  await store.save(moves('a', 5));
  loseConnections(false);
  await store.save(moves('a', 6));
  expect(unsaved()).toEqual([]);
  expect(await (await openStore()).all()).toEqual([moves('a', 6)]);
});

test('without a connection, moves wait in a second place until the page is loaded again', async () => {
  const store = await openStore();
  await store.save(moves('a', 5));
  loseConnections(true);
  await store.save(moves('a', 6));
  await store.save(moves('a', 7, 'complete'));
  await store.save(moves('b', 1));
  await expect(store.all()).rejects.toThrow('server lost');
  expect(unsaved()).toHaveLength(2);
  // Loading the page does not always help: what is saved is then not taken for empty.
  await expect((await openStore()).all()).rejects.toThrow('server lost');

  vi.restoreAllMocks();
  const again = await openStore();
  const games = [moves('a', 7, 'complete'), moves('b', 1)];
  expect(await again.all()).toEqual(games);
  await vi.waitFor(() => expect(unsaved()).toEqual([]));
  expect(await again.all()).toEqual(games);
});

test('waiting moves do not replace what another window saved after them', async () => {
  const store = await openStore();
  loseConnections(true);
  await store.save(moves('a', 5));
  const [key] = unsaved();
  const waiting = localStorage.getItem(key!)!;
  vi.restoreAllMocks();
  await store.save(moves('a', 9));
  localStorage.setItem(key!, waiting);
  expect(await store.all()).toEqual([moves('a', 9)]);
  await vi.waitFor(() => expect(unsaved()).toEqual([]));
  expect(await store.all()).toEqual([moves('a', 9)]);
});

test('a save fails only if both places do', async () => {
  const store = await openStore();
  loseConnections(true);
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new DOMException('Full', 'QuotaExceededError');
  });
  await expect(store.save(moves('a', 5))).rejects.toThrow('server lost');
});
