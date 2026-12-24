import { useMemo } from 'react';
import type { GameStore } from '../game/storage';
import { attemptsOf } from '../predict/attempts';
import styles from './Lab.module.css';
import { Journey } from './land/Journey';
import { landOf } from './land/land';
import { Race } from './land/Race';
import { OtherRooms, Rooms } from './Rooms';
import { type LabGames, useGames } from './useGames';

/** The first room of the lab: the map on which the decision model looks for the player. */
export default function LabPage({ store }: { store: GameStore }) {
  const lab = useGames(store);
  return (
    <main className={`page ${styles.lab}`}>
      <Rooms current="#lab" />
      {lab && <Room {...lab} />}
    </main>
  );
}

function Room({ games, example, failed }: LabGames) {
  const attempts = useMemo(() => attemptsOf(games ?? []), [games]);
  const land = useMemo(() => landOf(attempts), [attempts]);

  const title = (
    <header className={styles.lead}>
      <h1>Inside Doku’s head</h1>
      <p>
        Doku has two halves: one studies you, the other solves sudoku. This is how the first one
        sees you. Every spot on the map is a player someone could be: the deeper, the better it
        explains {example ? 'the' : 'your'} moves. Doku feels its way down, one step after every
        move.
      </p>
    </header>
  );

  return (
    <>
      {failed && (
        <p role="alert" className="notice">
          Your games could not be read, so this is the map of a made-up player.
        </p>
      )}
      {example && !failed && (
        <p className="notice">
          You have not made a move yet, so this is the map of a made-up player.{' '}
          <a href="#">Play a round</a>, and Doku starts one of you.
        </p>
      )}
      {games ? (
        <>
          <Journey games={games} example={example}>
            {title}
          </Journey>
          <Race land={land} example={example} />
          <OtherRooms current="#lab" />
        </>
      ) : (
        title
      )}
    </>
  );
}
