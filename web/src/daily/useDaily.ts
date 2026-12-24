import { useSyncExternalStore } from 'react';
import type { GameRecord } from '../game/events';
import { dateKey } from './daily';
import type { DailyGame } from './summary';

/** A tab left open overnight learns the new date when the player comes back to it. */
const subscribe = (listener: () => void) => {
  document.addEventListener('visibilitychange', listener);
  return () => document.removeEventListener('visibilitychange', listener);
};
const today = () => dateKey(new Date());

/** The first time the puzzle of that day was solved. */
export const solvedOn = (day: string, games: readonly GameRecord[]) =>
  games.find(
    (g): g is DailyGame => g.daily === day && g.events.some((e) => e.type === 'complete'),
  ) ?? null;

/** Today's date and today's solved game, if any. */
export function useDaily(games: readonly GameRecord[]) {
  const day = useSyncExternalStore(subscribe, today);
  return { day, solved: solvedOn(day, games) };
}
