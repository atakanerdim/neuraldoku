import { useEffect, useState } from 'react';
import type { GameStore } from '../game/storage';
import styles from './Lab.module.css';
import { attemptsOf } from '../predict/attempts';
import type { Attempt } from '../predict/types';
import { PlayerModelSection } from './PlayerModelSection';
import { RaceSection } from './RaceSection';
import { latestMoves, type Move } from './ml/gameData';
import { TrainingSection } from './TrainingSection';

export default function LabPage({ store }: { store: GameStore }) {
  const [records, setRecords] = useState<{ moves: Move[]; attempts: Attempt[] } | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    store
      .all()
      .then((games) => setRecords({ moves: latestMoves(games), attempts: attemptsOf(games) }))
      .catch(() => {
        setFailed(true);
        setRecords({ moves: [], attempts: [] });
      });
  }, [store]);

  return (
    <main className={styles.lab}>
      <h1>ML lab</h1>
      <p>
        Play with how models learn: from small networks to the very models the game uses to predict
        you. Everything is computed in your browser.
      </p>
      <p className={styles.notice}>
        The race and the ready-made experiments use generated data, not real games: we made up the
        rule behind it, so we can see whether the model finds it. In parts 2 and 3 you can also use
        your own moves. Training on them happens in this browser and sends nothing.
      </p>
      <RaceSection />
      {failed && (
        <p role="alert">Your records could not be read, so only generated data is available.</p>
      )}
      {records && (
        <>
          <TrainingSection moves={records.moves} />
          <PlayerModelSection attempts={records.attempts} />
        </>
      )}
    </main>
  );
}
