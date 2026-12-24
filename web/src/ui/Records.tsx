import { useEffect, useState } from 'react';
import type { GameRecord } from '../game/events';
import { replay } from '../game/state';
import { toExport } from '../game/storage';
import type { GameStore } from '../game/storage';
import { isSignedIn, leagueInMenu } from '../league/server';
import { saveFile } from '../platform/files';
import { roundsOf } from '../predict/rounds';
import { formatGap, formatTime, gameName } from './labels';
import styles from './Records.module.css';
import { plural } from './words';

type Props = { store: GameStore; onCleared: () => void };

/** Older games are one tap away, so that the buttons below the list are never far. */
const SHOWN = 10;

const dateFormat = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium' });

/** How the game ended, and for whom. */
function resultOf(game: GameRecord): { text: string; side?: 'you' | 'doku' } {
  const { status } = replay(game);
  if (status === 'abandoned') return { text: 'Not finished' };
  if (status !== 'completed') return { text: 'Still open' };
  const [round] = roundsOf([game]);
  // Games from before there were time guesses have no other side.
  if (!round) return { text: 'Solved' };
  const by = formatGap(Math.abs(round.rival - round.time));
  return round.won
    ? { text: `You won by ${by}`, side: 'you' }
    : { text: `Doku won by ${by}`, side: 'doku' };
}

function download(games: GameRecord[]) {
  const text = JSON.stringify(toExport(games, new Date()));
  const file = new File([text], 'neuraldoku-records.json', { type: 'application/json' });
  saveFile(file).catch(console.warn);
}

export function Records({ store, onCleared }: Props) {
  const [games, setGames] = useState<GameRecord[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [all, setAll] = useState(false);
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
    <main className={`page ${styles.records}`} aria-busy={!games && !failed}>
      <h1>Your games</h1>
      <p>
        {leagueInMenu() || isSignedIn() ? (
          <>
            Every move you make is kept on this device. Only league games are also sent to the
            league’s server; you can delete them there on <a href="#league/you">your league page</a>
            .
          </>
        ) : (
          'Every move you make is kept on this device and sent nowhere.'
        )}{' '}
        Doku learns from these games and nothing else.
      </p>
      {failed && <p role="alert">Your games could not be read. Reload the page and try again.</p>}
      {games?.length === 0 && (
        <p>
          There are no games yet. <a href="#">Play the first round</a>
        </p>
      )}
      {games && games.length > 0 && (
        <>
          <ul className={`paper ${styles.list}`}>
            {games
              .slice(all ? 0 : -SHOWN)
              .reverse()
              .map((game) => {
                const { elapsed, mistakes, hints } = replay(game);
                const { text, side } = resultOf(game);
                return (
                  <li key={game.id}>
                    <i className={side && styles[side]} aria-hidden="true" />
                    <strong>{gameName(game)}</strong>
                    <time dateTime={game.startedAt}>
                      {dateFormat.format(new Date(game.startedAt))}
                    </time>
                    <span className={styles.result}>{text}</span>
                    <span className={styles.details}>
                      {[
                        formatTime(elapsed),
                        mistakes > 0 ? plural(mistakes, 'mistake') : 'no mistakes',
                        ...(hints > 0 ? [plural(hints, 'hint')] : []),
                      ].join(', ')}
                    </span>
                  </li>
                );
              })}
          </ul>
          {games.length > SHOWN && (
            <p>
              <button type="button" className="text" onClick={() => setAll(!all)}>
                {all ? 'Only the latest games' : `Show all ${plural(games.length, 'game')}`}
              </button>
            </p>
          )}
          <div className="actions">
            <button type="button" onClick={() => download(games)}>
              Download all games
            </button>
            {confirming && (
              <button type="button" className="danger" onClick={() => void clear()}>
                Delete {plural(games.length, 'game')} for good
              </button>
            )}
            {/* One button for both, so that keyboard focus stays on it. */}
            <button type="button" onClick={() => setConfirming(!confirming)}>
              {confirming ? 'Cancel' : 'Delete all games'}
            </button>
          </div>
        </>
      )}
      <p>
        <a href="#profile">What Doku knows about you</a>
      </p>
    </main>
  );
}
