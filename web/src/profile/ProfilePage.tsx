import { useEffect, useMemo, useState } from 'react';
import { Doku } from '../doku/Doku';
import { TECHNIQUES } from '../engine/techniques';
import type { GameRecord } from '../game/events';
import { isFinished } from '../game/session';
import type { GameStore } from '../game/storage';
import { predictionsFor } from '../predict';
import { attemptsOf } from '../predict/attempts';
import { chancesFor, DECISION_MODEL, TEMPERS } from '../predict/decision';
import { skillsOf } from '../predict/lesson';
import { roundsOf } from '../predict/rounds';
import { formatPercent } from '../ui/labels';
import { ScoreTiles } from '../ui/Score';
import type { NextRound } from '../ui/useNextRound';
import { list, MOVES, timesInTen } from '../ui/words';
import { biggestMiss, skillRows } from './analysis';
import type { SkillRow } from './analysis';
import { Deck } from './Deck';
import { loadExample } from './loadExample';
import { News } from './News';
import styles from './ProfilePage.module.css';
import { SkillRows } from './SkillRows';
import { StuckChart } from './StuckChart';
import { capital, EXAMPLE, PersonContext, usePerson, YOU } from './text';
import type { Person } from './text';
import { Times } from './Times';

/** The most telling thing about its guesses so far. */
function insight(rows: readonly SkillRow[], name: string): string {
  const miss = biggestMiss(rows);
  if (miss) {
    const amount = miss.verdict === 'overrated' ? 'much' : 'little';
    return `I expected too ${amount} of ${name} on ${MOVES[miss.technique].many}.`;
  }
  return rows.some((row) => row.verdict === 'match')
    ? `So far my guesses about ${name} hold up.`
    : `I am only getting to know ${name}.`;
}

/** The rounds so far, in one line. */
function score(won: number, lost: number, { they }: Person): string {
  if (won === lost) return `We are even, ${won} to ${lost}`;
  return won > lost ? `${capital(they)} lead ${won} to ${lost}` : `I lead ${lost} to ${won}`;
}

type Props = {
  store: GameStore;
  /** How often the player should get the trickiest move of a puzzle right. */
  target: number;
  /** The round that waits on the start page; null while there is none. */
  round?: NextRound | null;
};

export function ProfilePage({ store, target, round = null }: Props) {
  const [games, setGames] = useState<GameRecord[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    store.all().then(setGames, () => setFailed(true));
  }, [store]);

  if (failed) {
    return (
      <main className="page">
        <h1>What I know about you</h1>
        <p role="alert">Your games could not be read. Reload the page and try again.</p>
      </main>
    );
  }
  return games && <Profile games={games} target={target} round={round} />;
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
      <main className={`page ${styles.head}`} aria-busy={!failed}>
        <Doku lead mood={failed ? 'sleep' : 'hmm'} />
        <h1 className={styles.title}>Example player</h1>
        <div className={styles.words}>
          {failed ? (
            <p role="alert">The example could not be loaded. Reload the page and try again.</p>
          ) : (
            <p role="status">A made-up player is playing a few games for you to look at.</p>
          )}
        </div>
      </main>
    );
  }
  return (
    <PersonContext value={EXAMPLE}>
      <Profile games={games} target={TEMPERS[0].target} round={null} />
    </PersonContext>
  );
}

type ProfileProps = { games: readonly GameRecord[]; target: number; round: NextRound | null };

function Profile({ games, target, round }: ProfileProps) {
  const person = usePerson();
  const { name, they, their } = person;
  const example = person === EXAMPLE;
  const attempts = useMemo(() => attemptsOf(games), [games]);
  const rows = useMemo(() => skillRows(predictionsFor(DECISION_MODEL, attempts)), [attempts]);
  const skills = useMemo(() => skillsOf(games), [games]);
  const rounds = useMemo(() => roundsOf(games), [games]);
  const known = attempts.length > 0;
  /** The last game in which the player made a move. */
  const latest = attempts.at(-1)?.game;
  const open = games.some((game) => game.id === latest && !isFinished(game));
  const won = rounds.filter((round) => round.won).length;

  return (
    <main className="page">
      <header className={styles.head}>
        <Doku lead mood={known ? 'smug' : 'hmm'} />
        <div className={styles.title}>
          {example && <p className={styles.label}>Made-up player</p>}
          <h1>{known ? `What I know about ${name}` : 'Who are you?'}</h1>
        </div>
        <div className={styles.words}>
          {known ? (
            <p className={styles.insight}>{insight(rows, name)}</p>
          ) : (
            <>
              <p>
                I know nothing about you yet, so every card is face down. Play one round, and the
                first ones turn over: one for every kind of move, with how often I expect you to get
                it right.
              </p>
              <p className="actions">
                <a href="#" className="button primary">
                  Play the first round
                </a>
                <a href="#example">See an example player</a>
              </p>
            </>
          )}
          {rounds.length > 0 && (
            <p className={styles.score}>
              <ScoreTiles rounds={rounds} />
              {score(won, rounds.length - won, person)}
            </p>
          )}
        </div>
      </header>
      {example && <AboutExample games={games.length} />}

      <section className={styles.section} aria-labelledby={known ? 'cards' : undefined}>
        {known && <News skills={skills} open={open} first={attempts[0]!.game === latest} />}
        <Deck skills={skills} open={open} />
      </section>

      {rounds.length > 0 && (
        <div className={styles.section}>
          <Times rounds={rounds} />
        </div>
      )}

      {known && (
        <>
          <section className={`paper ${styles.section} ${styles.verdicts}`} aria-labelledby="right">
            <h2 id="right">Where I was right and wrong</h2>
            <p>
              Before every move I say how likely {they} are to get it right. The orange bar is where{' '}
              {their} score should land if I am right, and the green tile is where it did.
            </p>
            <SkillRows rows={rows} />
            <details>
              <summary>How I count</summary>
              <p>
                Right means the correct digit on the first try, without a hint. The kind of a move
                is the hardest thing its cell calls for
                {example ? '' : '; I cannot see what you were really thinking'}. In ten rows, one
                can fall outside its bar by luck alone.
              </p>
            </details>
          </section>

          <div className={`${styles.section} ${styles.stuck}`}>
            <StuckChart games={games} />
          </div>

          <Next games={games} target={target} round={round} />
        </>
      )}

      <footer className={styles.foot}>
        {example ? (
          <p>
            These games were played by a program in your browser just now. They are not saved, and
            they never mix with your own.
          </p>
        ) : (
          <>
            <p>
              I work all this out in your browser, from your own games. Nothing is sent anywhere.
            </p>
            <p className="actions">
              <a href="#records">Your games: look, download or delete</a>
              {known && <a href="#example">An example player to compare with</a>}
              {known && <a href="#models">How I work this out</a>}
            </p>
          </>
        )}
      </footer>
    </main>
  );
}

/** From what it knows to what it does: the puzzle it has picked, or the kind it looks for. */
function Next({ games, target, round }: ProfileProps) {
  const person = usePerson();
  const { they, them, their } = person;
  const found = (): string => {
    if (round?.choice.trying) {
      const moves = round.choice.trying.map((id) => MOVES[id].one);
      return `This time I picked one to see ${them} try something new: ${list(moves)}.`;
    }
    const known = `I give ${them}`;
    if (round) {
      const { technique, chance } = round.choice;
      return `The best one I have found turns on ${MOVES[technique].one}: ${known} ${formatPercent(chance)}.`;
    }
    const chances = chancesFor(games);
    const { id } = TECHNIQUES.reduce((a, b) =>
      Math.abs(chances[b.id] - target) < Math.abs(chances[a.id] - target) ? b : a,
    );
    return `Right now ${MOVES[id].one} comes closest: ${known} ${formatPercent(chances[id])}.`;
  };
  return (
    <section className={`${styles.section} ${styles.next}`} aria-labelledby="next">
      <Doku look={{ x: 0.7, y: 0.2 }} />
      <div>
        <h2 id="next">So {their} next round</h2>
        <p>
          I look for a puzzle whose trickiest move {they} get right {timesInTen(target)}. {found()}{' '}
          {person === YOU && <a href="#pick">See how I pick</a>}
        </p>
        <a href="#" className="button primary">
          {person === EXAMPLE ? 'Play a round of your own' : 'Play the next round'}
        </a>
      </div>
    </section>
  );
}

function AboutExample({ games }: { games: number }) {
  return (
    <div className={`notice ${styles.about}`}>
      <p>
        No person played these {games} games. A small program did, and we gave it a weak spot:{' '}
        {MOVES['hidden-pair'].many}. I was not told. I saw only its moves, just as I would see
        yours.
      </p>
      <p>
        So this page shows what I can say about a player, not how well I do with real people.{' '}
        <a href="#profile">Go to your own page</a>
      </p>
    </div>
  );
}
