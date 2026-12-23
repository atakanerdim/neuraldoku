import { useEffect, useState, useSyncExternalStore } from 'react';
import type { GameRecord } from '../game/events';
import type { GameStore } from '../game/storage';
import { dateKey } from './daily';
import type { DailyGame } from './summary';

/** A tab left open overnight learns the new date when the player comes back to it. */
const subscribe = (listener: () => void) => {
  document.addEventListener('visibilitychange', listener);
  return () => document.removeEventListener('visibilitychange', listener);
};
const today = () => dateKey(new Date());

const solvedOn = (day: string, games: readonly GameRecord[]) =>
  games.find(
    (g): g is DailyGame => g.daily === day && g.events.some((e) => e.type === 'complete'),
  ) ?? null;

/** Today's date and today's solved game, if any. `route`: the records are read again per page. */
export function useDaily(store: GameStore, initial: readonly GameRecord[], route: string) {
  const day = useSyncExternalStore(subscribe, today);
  const [games, setGames] = useState(initial);
  useEffect(() => {
    let current = true;
    store.all().then(
      (all) => current && setGames(all),
      () => undefined,
    );
    return () => void (current = false);
  }, [store, route]);
  return { day, solved: solvedOn(day, games) };
}
