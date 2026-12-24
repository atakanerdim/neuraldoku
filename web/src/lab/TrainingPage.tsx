import { useMemo } from 'react';
import type { GameStore } from '../game/storage';
import { EXAMPLE, PersonContext, YOU } from '../profile/text';
import styles from './Lab.module.css';
import { latestMoves } from './ml/gameData';
import { OtherRooms, Rooms } from './Rooms';
import { TrainingRoom } from './training/TrainingRoom';
import { type LabGames, useGames } from './useGames';

/** The third room: a small network that learns from the player's moves while they watch. */
export default function TrainingPage({ store }: { store: GameStore }) {
  const lab = useGames(store);
  return (
    <main className={`page ${styles.lab}`}>
      <Rooms current="#training" />
      {lab && <Room {...lab} />}
    </main>
  );
}

function Room({ games, example, failed }: LabGames) {
  const moves = useMemo(() => games && latestMoves(games), [games]);
  const { them, their } = example ? EXAMPLE : YOU;
  return (
    <>
      {failed && (
        <p role="alert" className="notice">
          Your games could not be read, so it learns from a made-up player.
        </p>
      )}
      {example && !failed && (
        <p className="notice">
          You have not made a move yet, so it learns from a made-up player.{' '}
          <a href="#">Play a round</a>, and it can learn from you.
        </p>
      )}
      <header className={styles.lead}>
        <h1>Train your own rookie</h1>
        <p>
          Doku’s advisers came with the game. This small network is your own: it starts out knowing
          nothing about {them}, studies {their} moves, and then takes an exam on some it has never
          seen.
        </p>
      </header>
      {moves && (
        <>
          <PersonContext value={example ? EXAMPLE : YOU}>
            <TrainingRoom moves={moves} />
          </PersonContext>
          <OtherRooms current="#training" />
        </>
      )}
    </>
  );
}
