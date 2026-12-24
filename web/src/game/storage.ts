import { SCHEMA } from './events';
import type { GameRecord, LogExport } from './events';
import { further } from './state';

export type GameStore = {
  /** Do records survive closing the browser? */
  persistent: boolean;
  /**
   * Resolves to the copy that is kept: another window may have gone further with the same game, and
   * an older copy never replaces a newer one. Rejects only if the record is held nowhere.
   */
  save(record: GameRecord): Promise<GameRecord>;
  /** Oldest first, with the moves that are still waiting to be saved. */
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

function openDatabase(): Promise<IDBDatabase> {
  // A new name would leave recorded games behind.
  const request = indexedDB.open('neuraldoku', 1);
  request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'id' });
  return done(request);
}

/**
 * The connection may be lost while the page is open: Safari drops it when an iPhone runs short of
 * memory, for example. Whatever fails is therefore tried once more on a new connection.
 */
function reconnecting() {
  let connection: Promise<IDBDatabase> | null = null;
  const attempt = async <T>(work: (db: IDBDatabase) => Promise<T>): Promise<T> => {
    const mine = (connection ??= openDatabase());
    try {
      return await work(await mine);
    } catch (error) {
      if (connection === mine) connection = null;
      throw error;
    }
  };
  return <T>(work: (db: IDBDatabase) => Promise<T>) => attempt(work).catch(() => attempt(work));
}

/** Keeps the copy that went further, and says which one that is. */
const put = (db: IDBDatabase, record: GameRecord) =>
  new Promise<GameRecord>((resolve, reject) => {
    // Reading and writing in one transaction: no other window gets in between.
    const transaction = db.transaction(STORE, 'readwrite');
    const games = transaction.objectStore(STORE);
    let kept = record;
    const reading = games.get(record.id) as IDBRequest<GameRecord | undefined>;
    reading.onsuccess = () => {
      kept = further(reading.result ?? record, record);
      if (kept !== reading.result) games.put(kept);
    };
    transaction.oncomplete = () => resolve(kept);
    transaction.onabort = () => reject(transaction.error ?? new Error('IndexedDB error'));
  });

/**
 * The second place for a record, until IndexedDB has it. Before Safari 26.5 a lost connection only
 * comes back when the page is loaded again (https://bugs.webkit.org/show_bug.cgi?id=309386).
 */
const waiting = {
  key: (id: string) => `neuraldoku-unsaved-${id}`,
  get(key: string): GameRecord | null {
    try {
      return JSON.parse(localStorage.getItem(key) ?? 'null') as GameRecord | null;
    } catch {
      return null;
    }
  },
  all(): GameRecord[] {
    try {
      const keys = Object.keys(localStorage).filter((key) => key.startsWith(waiting.key('')));
      return keys.flatMap((key) => waiting.get(key) ?? []);
    } catch {
      return [];
    }
  },
  /** False if there is no room, or the browser does not allow it. */
  add(record: GameRecord): boolean {
    try {
      localStorage.setItem(waiting.key(record.id), JSON.stringify(record));
      return true;
    } catch {
      return false;
    }
  },
  /** Moves that came after `saved` stay. */
  remove(saved: GameRecord) {
    const key = waiting.key(saved.id);
    const record = waiting.get(key);
    if (record && further(saved, record) === saved) localStorage.removeItem(key);
  },
};

function browserStore(): GameStore {
  const withDatabase = reconnecting();
  const settle = async (record: GameRecord) => {
    const kept = await withDatabase((db) => put(db, record));
    waiting.remove(kept);
    return kept;
  };
  return {
    persistent: true,
    save: async (record) => {
      const newest = further(waiting.get(waiting.key(record.id)) ?? record, record);
      const held = waiting.add(newest);
      try {
        return await settle(newest);
      } catch (error) {
        if (held) return newest;
        throw error;
      }
    },
    all: async () => {
      const games = new Map<string, GameRecord>();
      const saved = await withDatabase((db) =>
        done(db.transaction(STORE).objectStore(STORE).getAll() as IDBRequest<GameRecord[]>),
      );
      for (const game of saved) games.set(game.id, game);
      for (const game of waiting.all()) {
        games.set(game.id, further(games.get(game.id) ?? game, game));
        // Not waited for: the games can be shown before. If it fails, the record goes on waiting.
        settle(game).catch(() => undefined);
      }
      return [...games.values()].sort(byStart);
    },
    clear: async () => {
      await withDatabase((db) =>
        done(db.transaction(STORE, 'readwrite').objectStore(STORE).clear()),
      );
      for (const { id } of waiting.all()) localStorage.removeItem(waiting.key(id));
    },
  };
}

export function memoryStore(): GameStore {
  const games = new Map<string, GameRecord>();
  return {
    persistent: false,
    save: (record) => {
      const kept = further(games.get(record.id) ?? record, record);
      games.set(record.id, kept);
      return Promise.resolve(kept);
    },
    all: () => Promise.resolve([...games.values()].sort(byStart)),
    clear: () => Promise.resolve(games.clear()),
  };
}

/** If the browser blocks storage, the game still works; the record goes when the tab closes. */
export async function openStore(): Promise<GameStore> {
  try {
    (await openDatabase()).close();
  } catch (error) {
    // An UnknownError is a storage that is there but does not answer, as after a lost connection.
    if ((error as Error).name !== 'UnknownError') return memoryStore();
  }
  return browserStore();
}

export const toExport = (games: GameRecord[], now: Date): LogExport => ({
  schema: SCHEMA,
  exportedAt: now.toISOString(),
  games,
});
