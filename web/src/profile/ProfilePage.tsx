import { useEffect, useMemo, useState } from 'react';
import type { GameRecord } from '../game/events';
import type { GameStore } from '../game/storage';
import { MODELS, predictionsFor } from '../predict';
import { attemptsOf } from '../predict/attempts';
import { DECISION_MODEL } from '../predict/decision';
import type { ModelId } from '../predict/types';
import { biggestMiss, calibration, skillRows } from './analysis';
import type { SkillRow } from './analysis';
import { CalibrationChart } from './CalibrationChart';
import { ModelComparison } from './ModelComparison';
import { ModelDetails } from './ModelDetails';
import { NextPuzzle } from './NextPuzzle';
import styles from './Profile.module.css';
import { StuckChart } from './StuckChart';
import { SkillTable } from './SkillTable';
import { inSentence } from './text';

function headline(rows: readonly SkillRow[]): string {
  if (rows.length === 0) return 'The model does not know you yet';
  const miss = biggestMiss(rows);
  if (miss) {
    const view = miss.verdict === 'overrated' ? 'overestimated' : 'underestimated';
    return `The model ${view} you on ${inSentence(miss.technique)} moves`;
  }
  return rows.some((r) => r.verdict === 'match')
    ? 'So far the model has predicted you well'
    : 'The model is just getting to know you';
}

type Props = {
  store: GameStore;
  /** Target success of a "Pick for me" game. */
  target: number;
};

export function ProfilePage({ store, target }: Props) {
  const [games, setGames] = useState<GameRecord[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    store.all().then(setGames, () => setFailed(true));
  }, [store]);

  if (failed) {
    return (
      <main className={styles.profile}>
        <p role="alert">Your records could not be read. Reload the page and try again.</p>
      </main>
    );
  }
  return games && <Profile games={games} target={target} />;
}

function Profile({ games, target }: { games: readonly GameRecord[]; target: number }) {
  const [modelId, setModelId] = useState<ModelId>(DECISION_MODEL.id);
  const attempts = useMemo(() => attemptsOf(games), [games]);
  const predictions = useMemo(() => predictionsFor(MODELS[modelId], attempts), [modelId, attempts]);
  const rows = useMemo(() => skillRows(predictions), [predictions]);

  return (
    <main className={styles.profile}>
      <header className={styles.intro}>
        <h1>{headline(rows)}</h1>
        {attempts.length === 0 ? (
          <>
            <p>
              As you play, the model predicts before every move whether you will get it right. Here
              you will see those predictions next to your real results.
            </p>
            <p>
              <a href="#">Start a game</a>
            </p>
          </>
        ) : (
          <>
            <p>
              Before every move, the model states your chance of getting it right. The pink band is
              where your success rate should land if those chances are right. The bar is your actual
              rate: purple inside the band, blue outside. With few attempts the band is wide,
              because luck plays a big part; a faded band means it is too early to judge.
            </p>
            <p className={styles.soft}>
              Success means filling a cell correctly on the first try, without a hint. The technique
              is the hardest method that cell requires; we cannot know what you were actually
              thinking.
            </p>
          </>
        )}
      </header>

      {attempts.length > 0 && (
        <>
          <SkillTable rows={rows} model={MODELS[modelId]} attempts={attempts} />
          <StuckChart games={games} />
          <div className={styles.columns}>
            <CalibrationChart bins={calibration(predictions)} />
            <ModelComparison attempts={attempts} selected={modelId} onSelect={setModelId} />
          </div>
          <NextPuzzle games={games} target={target} />
          <ModelDetails modelId={modelId} games={games} rows={rows} />
        </>
      )}
      <p className={styles.soft}>
        This page is computed only from your records in this browser; nothing is sent anywhere. To
        download or delete them, go to <a href="#records">Records</a>.
      </p>
    </main>
  );
}
