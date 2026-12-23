import { SCHEMA } from './events';
import type { GameRecord, LogExport } from './events';

export type GameStore = {
  /** Do records survive closing the browser? */
  persistent: boolean;
  save(record: GameRecord): Promise<void>;
  /** Oldest first. */
  all(): Promise<GameRecord[]>;
  clear(): Promise<void>;
};

const STORE = 'games';

const done = <T>(request: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB error'));
  });

const byStart = (a: GameRecord, b: GameRecord) => a.startedAt.localeCompare(b.startedAt);

async function openIndexedDb(): Promise<GameStore> {
  // Named before the game was called Neuraldoku. A new name would leave recorded games behind.
  const request = indexedDB.open('neuraldoku', 1);
  request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'id' });
  const db = await done(request);
  const store = (mode: IDBTransactionMode) => db.transaction(STORE, mode).objectStore(STORE);
  return {
    persistent: true,
    save: async (record) => void (await done(store('readwrite').put(record))),
    all: async () =>
      (await done(store('readonly').getAll() as IDBRequest<GameRecord[]>)).sort(byStart),
    clear: async () => void (await done(store('readwrite').clear())),
  };
}

export function memoryStore(): GameStore {
  const games = new Map<string, GameRecord>();
  return {
    persistent: false,
    save: (record) => Promise.resolve(void games.set(record.id, record)),
    all: () => Promise.resolve([...games.values()].sort(byStart)),
    clear: () => Promise.resolve(games.clear()),
  };
}

/** If the browser blocks storage, the game still works; the record goes when the tab closes. */
export async function openStore(): Promise<GameStore> {
  try {
    return await openIndexedDb();
  } catch {
    return memoryStore();
  }
}

export const toExport = (games: GameRecord[], now: Date): LogExport => ({
  schema: SCHEMA,
  exportedAt: now.toISOString(),
  games,
});
