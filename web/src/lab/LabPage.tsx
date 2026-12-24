import { useMemo } from 'react';
import type { GameStore } from '../game/storage';
import { attemptsOf } from '../predict/attempts';
import type { Offer } from '../ui/useNextRound';
import styles from './Lab.module.css';
import { Journey } from './land/Journey';
import landStyles from './land/Land.module.css';
import { landOf } from './land/land';
import { Pick } from './land/Pick';
import { Race } from './land/Race';
import { OtherRooms, Rooms } from './Rooms';
import { type LabGames, useGames } from './useGames';

type Props = {
  store: GameStore;
  /** The round that waits on the start page, too. */
  offer: Offer;
  /** Goes on with the open game, if there is one. */
  onBack: (() => void) | null;
};

/** The first room of the lab: the map on which the decision model looks for the player. */
export default function LabPage({ store, offer, onBack }: Props) {
  const lab = useGames(store);
  return (
    <main className={`page ${styles.lab}`} aria-busy={!lab?.games}>
      <Rooms current="#lab" />
      {lab && <Room {...lab} offer={offer} onBack={onBack} />}
    </main>
  );
}

function Room({ games, example, failed, offer, onBack }: LabGames & Omit<Props, 'store'>) {
  const attempts = useMemo(() => attemptsOf(games ?? []), [games]);
  const land = useMemo(() => landOf(attempts), [attempts]);

  const title = <h1>Inside Doku’s head</h1>;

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
          <Journey games={games} example={example} title={title}>
            <p>
              This is the half of Doku that studies you. Every spot on the map is a player someone
              could be: the deeper, the better it explains {example ? 'their' : 'your'} moves. After
              every move, Doku takes a step towards {example ? 'them' : 'you'}.
            </p>
          </Journey>
          <Pick games={games} example={example} offer={offer} onBack={onBack} />
          <Race land={land} example={example} />
          <OtherRooms current="#lab" />
        </>
      ) : (
        <div className={landStyles.journey}>{title}</div>
      )}
    </>
  );
}
