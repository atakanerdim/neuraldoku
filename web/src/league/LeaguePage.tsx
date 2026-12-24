import { useEffect, useState } from 'react';
import type { GameRecord } from '../game/events';
import type { GameStore } from '../game/storage';
import { JoinPage } from './JoinPage';
import styles from './League.module.css';
import { NickForm } from './NickForm';
import { OwnerPage } from './OwnerPage';
import { Ranking } from './Ranking';
import { codeOf, finishSignIn, goToGoogle } from './server';
import type { Season } from './server';
import { useLeague } from './useLeague';
import { WeekGames } from './WeekGames';
import { sentenceFor } from './words';
import { YourData } from './YourData';

export type LeagueProps = {
  /** What follows `#league/` in the address. */
  page: string;
  store: GameStore;
  /** The game that is going on. Starting a league game ends it. */
  current: GameRecord | null;
  onPlay: (slot: number) => Promise<void>;
  onGaveUp: (id: string) => void;
};

export default function LeaguePage({ page, ...props }: LeagueProps) {
  const [name, rest = ''] = page.split('/');
  // The keys make a page that is opened again with another problem start anew.
  if (name === 'signed-in') return <SigningIn code={rest} />;
  if (name === 'join') return <JoinPage key={rest} problem={rest || undefined} />;
  if (name === 'you') return <YourData store={props.store} />;
  if (name === 'owner') return <OwnerPage />;
  const problem = name === 'not-signed-in' ? name : name === 'problem' ? rest : undefined;
  return <LeagueHome key={page} problem={problem} {...props} />;
}

/** Google has sent the player back. */
function SigningIn({ code }: { code: string }) {
  useEffect(() => {
    // Replaces the address, so that the Back button does not lead to a used code.
    const go = (page: string) => window.location.replace(`#league${page}`);
    finishSignIn(code).then(
      () => go(''),
      (error: unknown) => {
        const problem = codeOf(error);
        go(problem === 'not_joined' ? `/join/${problem}` : `/problem/${problem}`);
      },
    );
  }, [code]);
  return (
    <main className="records">
      <h1>League</h1>
      <p role="status">Signing you in.</p>
    </main>
  );
}

const weekday = new Intl.DateTimeFormat('en-US', { weekday: 'long' });
const day = new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric' });

function seasonLine({ startsAt, endsAt, weeks, week }: Season, now: number) {
  if (now < startsAt) return `The season starts on ${day.format(startsAt)}.`;
  if (now >= endsAt) return `The season ended on ${day.format(endsAt)}.`;
  const next = startsAt + week * 7 * 24 * 3_600_000;
  const then = week === weeks ? 'The season ends' : 'New puzzles come';
  return `Week ${week} of ${weeks}. ${then} on ${weekday.format(next)}.`;
}

type HomeProps = Omit<LeagueProps, 'page'> & { problem?: string };

function LeagueHome({ problem, store, current, onPlay, onGaveUp }: HomeProps) {
  const { ranking, me, failure, now, reload } = useLeague(store);
  const [isNew, setIsNew] = useState(false);
  const season = ranking?.season;
  const open = season && now >= season.startsAt && now < season.endsAt;
  const trouble = failure ?? problem;

  return (
    <main className="records">
      <h1>League</h1>
      <p>
        Everyone solves the same three puzzles each week. Whoever solves more is ahead; then fewer
        hints count, then less time.
      </p>
      {trouble && <p role="alert">{sentenceFor(trouble)}</p>}
      {failure && (
        <div className="hint-actions">
          <button type="button" onClick={() => void reload()}>
            Try again
          </button>
        </div>
      )}
      {!ranking && !failure && <p role="status">Loading the league.</p>}
      {ranking && !season && <p>No season is planned yet.</p>}
      {season && <p className={styles.season}>{seasonLine(season, now)}</p>}
      {open && !me && <Welcome />}
      {open && me && !me.joined && (
        <section className="confirm" aria-label="New season">
          <p>A new season is on. To play it, read the notice and agree again.</p>
          <a href="#league/join">Read the notice</a>
        </section>
      )}
      {open && me?.joined && (me.nick === null || me.hidden) && (
        <NickForm
          hidden={me.hidden}
          onDone={() => {
            setIsNew(true);
            void reload();
          }}
        />
      )}
      {open && me?.joined && me.nick !== null && !me.hidden && (
        <WeekGames
          me={me}
          store={store}
          current={current}
          isNew={isNew}
          onPlay={onPlay}
          onGaveUp={(id) => {
            onGaveUp(id);
            void reload();
          }}
        />
      )}
      {season && <Ranking first={ranking} me={me ?? null} />}
      <p className="about">
        {me && <a href="#league/you">Your data and signing out</a>}
        {me?.owner && <a href="#league/owner">Games to look at</a>}
        <a href="./privacy.html">Privacy notice</a>
      </p>
    </main>
  );
}

function Welcome() {
  return (
    <section className={styles.welcome} aria-label="Join">
      <p>
        You need a Google Account to come back with the same nickname, and to be 18 or older. The
        ranking shows only your nickname and your results.
      </p>
      <div className="hint-actions">
        <button
          type="button"
          className="primary"
          onClick={() => void (window.location.hash = '#league/join')}
        >
          Join the league
        </button>
        <button
          type="button"
          onClick={() => {
            goToGoogle(null).catch((error: unknown) => {
              window.location.hash = `#league/problem/${codeOf(error)}`;
            });
          }}
        >
          I have joined before
        </button>
      </div>
    </section>
  );
}
