import { useEffect, useState } from 'react';
import type { GameRecord } from '../game/events';
import { leadOf } from '../game/race';
import { replay } from '../game/state';
import type { GameState } from '../game/state';
import { toExport } from '../game/storage';
import type { GameStore } from '../game/storage';
import { isSignedIn, leagueInMenu } from '../league/server';
import { saveFile } from '../platform/files';
import { formatTime, gameName } from './labels';

type Props = { store: GameStore; onCleared: () => void };

const STATUS: Record<GameState['status'], string> = {
  playing: 'In progress',
  paused: 'In progress',
  completed: 'Solved',
  abandoned: 'Unfinished',
};

/** The status, with the outcome if the game was a race. */
function statusOf(game: GameRecord, { status }: GameState): string {
  if (!game.race) return STATUS[status];
  const lead = leadOf(game);
  if (lead === null) return `${STATUS[status]}, race`;
  return `${STATUS[status]}, ${lead > 0 ? 'beat' : 'lost to'} the ghost`;
}

const dateFormat = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short' });

function download(games: GameRecord[]) {
  const text = JSON.stringify(toExport(games, new Date()));
  const file = new File([text], 'neuraldoku-records.json', { type: 'application/json' });
  saveFile(file).catch(console.warn);
}

export function Records({ store, onCleared }: Props) {
  const [games, setGames] = useState<GameRecord[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    store.all().then(setGames, () => setFailed(true));
  }, [store]);

  const clear = async () => {
    try {
      await store.clear();
      setGames([]);
      setConfirming(false);
      onCleared();
    } catch {
      setFailed(true);
    }
  };

  return (
    <main className="records">
      <h1>Game records</h1>
      <p>
        {leagueInMenu() || isSignedIn() ? (
          <>
            Every move you make is stored on this device. Only league games are also sent to the
            league’s server; you can delete them there on <a href="#league/you">your league page</a>
            .
          </>
        ) : (
          'Every move you make is stored on this device and sent nowhere.'
        )}{' '}
        You can download the file or delete everything here.
      </p>
      {failed && <p role="alert">Could not reach the records. Reload the page and try again.</p>}
      {games?.length === 0 && (
        <p>
          No records yet. <a href="#">Start a game</a>.
        </p>
      )}
      {games && games.length > 0 && (
        <>
          <div className="table-wrap" role="group" aria-label="Records table" tabIndex={0}>
            <table>
              <thead>
                <tr>
                  <th scope="col">Started</th>
                  <th scope="col">Level</th>
                  <th scope="col">Status</th>
                  <th scope="col" className="number">
                    Time
                  </th>
                  <th scope="col" className="number">
                    Mistakes
                  </th>
                  <th scope="col" className="number">
                    Hints
                  </th>
                </tr>
              </thead>
              <tbody>
                {[...games].reverse().map((game) => {
                  const state = replay(game);
                  return (
                    <tr key={game.id}>
                      <td>{dateFormat.format(new Date(game.startedAt))}</td>
                      <td>{gameName(game)}</td>
                      <td>{statusOf(game, state)}</td>
                      <td className="number">{formatTime(state.elapsed)}</td>
                      <td className="number">{state.mistakes}</td>
                      <td className="number">{state.hints}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="hint-actions">
            <button type="button" onClick={() => download(games)}>
              Download records
            </button>
            {confirming && (
              <button type="button" className="danger" onClick={() => void clear()}>
                Permanently delete {games.length} {games.length === 1 ? 'record' : 'records'}
              </button>
            )}
            {/* One button for both, so that keyboard focus stays on it. */}
            <button type="button" onClick={() => setConfirming(!confirming)}>
              {confirming ? 'Cancel' : 'Delete records'}
            </button>
          </div>
        </>
      )}
    </main>
  );
}
