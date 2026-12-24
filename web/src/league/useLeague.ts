import { useCallback, useEffect, useState } from 'react';
import type { GameStore } from '../game/storage';
import { handInRest } from './game';
import { ask, codeOf, isSignedIn } from './server';
import type { Me, Ranking } from './server';

export type League = {
  /** Undefined until it has loaded. */
  ranking?: Ranking;
  /** Null for a visitor. */
  me?: Me | null;
  failure?: string;
  /** When it was loaded. */
  now: number;
};

const askMe = async () => {
  if (!isSignedIn()) return null;
  return ask<Me>('GET /me').catch((error: unknown) => {
    if (codeOf(error) === 'signed_out') return null;
    throw error;
  });
};

async function load(store: GameStore): Promise<League> {
  const now = Date.now();
  try {
    const [ranking, me] = await Promise.all([ask<Ranking>('GET /ranking'), askMe()]);
    // A game that ended without a connection comes in now.
    const late = me && (await handInRest(store, me.games).catch(() => false));
    return { ranking, me: late ? await askMe() : me, now };
  } catch (error) {
    return { failure: codeOf(error), now };
  }
}

export function useLeague(store: GameStore) {
  const [league, setLeague] = useState<League>({ now: 0 });
  useEffect(() => {
    let current = true;
    void load(store).then((loaded) => current && setLeague(loaded));
    return () => void (current = false);
  }, [store]);
  const reload = useCallback(async () => setLeague(await load(store)), [store]);
  return { ...league, reload };
}
