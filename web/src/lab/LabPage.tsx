import { useEffect, useState } from 'react';
import type { GameStore } from '../game/storage';
import styles from './Lab.module.css';
import { RaceSection } from './RaceSection';
import { latestMoves, type Move } from './ml/gameData';
import { TrainingSection } from './TrainingSection';

export default function LabPage({ store }: { store: GameStore }) {
  const [moves, setMoves] = useState<Move[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    store
      .all()
      .then((games) => setMoves(latestMoves(games)))
      .catch(() => {
        setFailed(true);
        setMoves([]);
      });
  }, [store]);

  return (
    <main className={styles.lab}>
      <h1>ML lab</h1>
      <p>
        Play with how models learn: the same kind of models the game uses to predict you. Everything
        is computed in your browser.
      </p>
      <p className={styles.notice}>
        The race and the ready-made experiments use generated data, not real games: we made up the
        rule behind it, so we can see whether the model finds it. In part 2 you can also train on
        your own moves. They stay in this browser.
      </p>
      <RaceSection />
      {failed && (
        <p role="alert">Your records could not be read, so only generated data is available.</p>
      )}
      {moves && <TrainingSection moves={moves} />}
    </main>
  );
}
