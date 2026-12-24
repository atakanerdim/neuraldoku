import { useEffect, useMemo, useState } from 'react';
import type { GameRecord } from '../game/events';
import type { GameStore } from '../game/storage';
import { MODELS, predictionsFor } from '../predict';
import { attemptsOf } from '../predict/attempts';
import { DECISION_MODEL, TARGETS } from '../predict/decision';
import type { ModelId } from '../predict/types';
import { biggestMiss, calibration, skillRows } from './analysis';
import type { SkillRow } from './analysis';
import { CalibrationChart } from './CalibrationChart';
import { loadExample } from './loadExample';
import { ModelComparison } from './ModelComparison';
import { ModelDetails } from './ModelDetails';
import { NextPuzzle } from './NextPuzzle';
import styles from './Profile.module.css';
import { StuckChart } from './StuckChart';
import { SkillTable } from './SkillTable';
import { EXAMPLE, inSentence, PersonContext, usePerson } from './text';

function headline(rows: readonly SkillRow[], name: string): string {
  if (rows.length === 0) return `The model does not know ${name} yet`;
  const miss = biggestMiss(rows);
  if (miss) {
    const view = miss.verdict === 'overrated' ? 'overestimated' : 'underestimated';
    return `The model ${view} ${name} on ${inSentence(miss.technique)} moves`;
  }
  return rows.some((r) => r.verdict === 'match')
    ? `So far the model has predicted ${name} well`
    : `The model is just getting to know ${name}`;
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

/** The same page for a simulated player. Its games stay in this component, out of the store. */
export function ExamplePage() {
  const [games, setGames] = useState<GameRecord[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    loadExample().then(setGames, () => setFailed(true));
  }, []);

  if (!games) {
    return (
      <main className={styles.profile}>
        <header className={styles.intro}>
          <h1>Example player</h1>
          {failed ? (
            <p role="alert">The example could not be loaded. Reload the page and try again.</p>
          ) : (
            <p role="status">A made-up player is playing a few games…</p>
          )}
        </header>
      </main>
    );
  }
  return (
    <PersonContext value={EXAMPLE}>
      <Profile games={games} target={TARGETS.initial} />
    </PersonContext>
  );
}

function Profile({ games, target }: { games: readonly GameRecord[]; target: number }) {
  const person = usePerson();
  const { name, they, their } = person;
  const example = person === EXAMPLE;
  const [modelId, setModelId] = useState<ModelId>(DECISION_MODEL.id);
  const attempts = useMemo(() => attemptsOf(games), [games]);
  const predictions = useMemo(() => predictionsFor(MODELS[modelId], attempts), [modelId, attempts]);
  const rows = useMemo(() => skillRows(predictions), [predictions]);

  return (
    <main className={styles.profile}>
      <header className={styles.intro}>
        {example && <p className={styles.label}>Made-up player</p>}
        <h1>{headline(rows, name)}</h1>
        {example && <AboutExample games={games.length} />}
        {attempts.length === 0 ? (
          <>
            <p>
              As you play, the model predicts before every move whether you will get it right. Here
              you will see those predictions next to your real results.
            </p>
            <p className={styles.choices}>
              <a href="#">Start a game</a>
              <a href="#example">See an example player</a>
            </p>
          </>
        ) : (
          <>
            <p>
              Before every move, the model states {their} chance of getting it right. The pink band
              is where {their} success rate should land if those chances are right. The bar is{' '}
              {their} actual rate: purple inside the band, blue outside. With few attempts the band
              is wide, because luck plays a big part; a faded band means it is too early to judge.
            </p>
            <p className={styles.soft}>
              Success means filling a cell correctly on the first try, without a hint. The technique
              is the hardest method that cell requires
              {example ? '.' : `; we cannot know what ${they} were actually thinking.`}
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
      {example ? (
        <p className={styles.soft}>
          These games were played by a program in your browser just now. They are not saved and
          never mix with <a href="#records">your records</a>.
        </p>
      ) : (
        <p className={styles.soft}>
          This page is computed in your browser, only from the records stored here. It sends
          nothing. To download or delete them, go to <a href="#records">Records</a>.
          {attempts.length > 0 && (
            <>
              {' '}
              To compare, see an <a href="#example">example player</a>.
            </>
          )}
        </p>
      )}
    </main>
  );
}

function AboutExample({ games }: { games: number }) {
  return (
    <div className={styles.about}>
      <p>
        No person played these {games} games. A small program did, and we gave it a weak spot:
        hidden pairs. The models were not told. They saw only its moves, just as they would see
        yours.
      </p>
      <p>
        So this page shows what the models can say about a player, not how well they do with real
        people.
      </p>
      <p>
        <a href="#profile">Go to your own profile</a>
      </p>
    </div>
  );
}
