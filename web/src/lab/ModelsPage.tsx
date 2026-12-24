import type { GameStore } from '../game/storage';
import { attemptsOf } from '../predict/attempts';
import { EXAMPLE, PersonContext, YOU } from '../profile/text';
import styles from './Lab.module.css';
import { Opinions } from './models/Opinions';
import { Playground } from './models/Playground';
import { Trust } from './models/Trust';
import { OtherRooms, Rooms } from './Rooms';
import { type LabGames, useGames } from './useGames';

/** The second room: the four models that judge the same moves, and what makes them differ. */
export default function ModelsPage({ store }: { store: GameStore }) {
  const lab = useGames(store);
  return (
    <main className={`page ${styles.lab}`} aria-busy={!lab?.games}>
      <Rooms current="#models" />
      {lab && <Room {...lab} />}
    </main>
  );
}

function Room({ games, example, failed }: LabGames) {
  const { they, them } = example ? EXAMPLE : YOU;
  return (
    <>
      {failed && (
        <p role="alert" className="notice">
          Your games could not be read, so this is about a made-up player.
        </p>
      )}
      {example && !failed && (
        <p className="notice">
          You have not made a move yet, so this is about a made-up player.{' '}
          <a href="#">Play a round</a>, and it will be about you.
        </p>
      )}
      <header className={styles.lead}>
        <h1>Who knows {them} best?</h1>
        <p>
          Before every move, four models say how likely {they} are to get it right. Three of them
          advise Doku. Sleeper never looks at {them}, so the others should beat it.
        </p>
      </header>
      {games && (
        <>
          <PersonContext value={example ? EXAMPLE : YOU}>
            <Opinions games={games} />
            <Trust attempts={attemptsOf(games)} />
            <Playground attempts={attemptsOf(games)} />
          </PersonContext>
          <OtherRooms current="#models" />
        </>
      )}
    </>
  );
}
