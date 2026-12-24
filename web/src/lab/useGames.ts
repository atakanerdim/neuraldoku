import { useEffect, useState } from 'react';
import type { GameRecord } from '../game/events';
import type { GameStore } from '../game/storage';
import { attemptsOf } from '../predict/attempts';
import { loadExample } from '../profile/loadExample';

export type LabGames = {
  /** Null while they are being read, or while the made-up player is still playing them. */
  games: readonly GameRecord[] | null;
  /** The player has not made a move yet, so these are the games of the made-up player. */
  example: boolean;
  /** The player's own games could not be read. */
  failed: boolean;
};

/** The games for the rooms that study them; null until it is clear whose they will be. */
export function useGames(store: GameStore): LabGames | null {
  const [state, setState] = useState<LabGames | null>(null);
  useEffect(() => {
    let current = true;
    const own = store.all().then(
      (games) => ({ games, failed: false }),
      () => ({ games: [] as GameRecord[], failed: true }),
    );
    void own.then(async ({ games, failed }) => {
      const example = attemptsOf(games).length === 0;
      if (current) setState({ games: example ? null : games, example, failed });
      if (!example) return;
      // Without the example the rooms are empty, but they still stand.
      const played = await loadExample().catch(() => []);
      if (current) setState({ games: played, example, failed });
    });
    return () => void (current = false);
  }, [store]);
  return state;
}
