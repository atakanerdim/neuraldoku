import { useEffect, useState } from 'react';
import type { GameRecord } from '../game/events';
import type { GameStore } from '../game/storage';
import { attemptsOf } from '../predict/attempts';
import { loadExample } from '../profile/loadExample';

export type LabGames = {
  /** Null while they are being read. */
  games: readonly GameRecord[] | null;
  /** The player has not made a move yet, so these are the games of the made-up player. */
  example: boolean;
  /** The player's own games could not be read. */
  failed: boolean;
};

/** The player's own games for the rooms that study them. */
export function useGames(store: GameStore): LabGames {
  const [state, setState] = useState<LabGames>({ games: null, example: false, failed: false });
  useEffect(() => {
    let current = true;
    const own = store.all().then(
      (games) => ({ games, failed: false }),
      () => ({ games: [] as GameRecord[], failed: true }),
    );
    void own.then(async ({ games, failed }) => {
      const example = attemptsOf(games).length === 0;
      // Without the example the rooms are empty, but they still stand.
      const shown = example ? await loadExample().catch(() => []) : games;
      if (current) setState({ games: shown, example, failed });
    });
    return () => void (current = false);
  }, [store]);
  return state;
}
