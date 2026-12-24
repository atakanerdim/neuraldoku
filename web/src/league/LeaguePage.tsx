import { useEffect, useState } from 'react';
import { Doku } from '../doku/Doku';
import type { Mood } from '../doku/Doku';
import type { GameRecord } from '../game/events';
import type { GameStore } from '../game/storage';
import { placeOf } from '../platform/install';
import { ComeBack } from './ComeBack';
import { JoinPage } from './JoinPage';
import styles from './League.module.css';
import { NickForm } from './NickForm';
import { OwnerPage } from './OwnerPage';
import { Ranking } from './Ranking';
import { SEASON_KEPT } from './rules';
import { codeOf, finishSignIn } from './server';
import type { Me, Season } from './server';
import { useLeague } from './useLeague';
import { EarlierGames, WeekGames } from './WeekGames';
import { placeName, sentenceFor } from './words';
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
    <main className={`page ${styles.text}`}>
      <h1>League</h1>
      <p role="status">Signing you in.</p>
    </main>
  );
}

const day = new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric' });

function seasonLine({ startsAt, endsAt, weeks, week, goesOn }: Season, now: number) {
  if (now < startsAt) return `The season starts on ${day.format(startsAt)}.`;
  if (now >= endsAt) return `The season ended on ${day.format(endsAt)}.`;
  const next = startsAt + week * 7 * 24 * 3_600_000;
  const end = goesOn ? 'A new season starts' : 'The season ends';
  const then = week === weeks ? end : 'New puzzles come';
  // With the date: on the day a week begins, the name of the day alone would sound like today.
  return `Week ${week} of ${weeks}. ${then} on ${day.format(next)}.`;
}

/** Doku's face and words on the league's page. */
function hostOf(me: Me | null, isOver: boolean): { mood: Mood; says: string } {
  if (isOver) return { mood: 'glad', says: 'The season is over. Thank you for playing!' };
  if (!me?.nick)
    return { mood: 'calm', says: 'This one is not about me. Here you play against each other.' };
  if (me.places.week === 1) return { mood: 'glad', says: 'You lead this week!' };
  if (me.places.week)
    return { mood: 'smug', says: `You are ${placeName(me.places.week)} this week.` };
  return { mood: 'calm', says: 'Three puzzles, one try each. Take your time to begin.' };
}

type HomeProps = Omit<LeagueProps, 'page'> & { problem?: string };

function LeagueHome({ problem, store, current, onPlay, onGaveUp }: HomeProps) {
  const { ranking, me, failure, now, reload } = useLeague(store);
  const [isNew, setIsNew] = useState(false);
  const season = ranking?.season;
  const open = season && now >= season.startsAt && now < season.endsAt;
  const plays = open && me && !me.removed;
  const trouble = failure ?? problem;
  const isOver = season && now >= season.endsAt;
  const host = hostOf(me ?? null, Boolean(isOver));

  return (
    <main className={`page ${styles.league}`} aria-busy={!ranking && !failure}>
      <div className={styles.hero}>
        <h1>League</h1>
        <p>
          Everyone solves the same three puzzles each week. Whoever solves more is ahead; then fewer
          hints count, then less time.
        </p>
        {season && <p className={styles.season}>{seasonLine(season, now)}</p>}
        {trouble && <p role="alert">{sentenceFor(trouble)}</p>}
        {failure && (
          <div className="actions">
            <button type="button" onClick={() => void reload()}>
              Try again
            </button>
          </div>
        )}
        {!ranking && !failure && <p role="status">Loading the league.</p>}
        {ranking && !me && placeOf() === 'inside-app' && (
          <p>
            This page is open inside another app, where Google may not let you sign in. To join,
            open it in Chrome or Safari.
          </p>
        )}
        {ranking && !season && <p>No season is planned yet.</p>}
        {(open || isOver) && !me?.removed && (
          <div className={styles.host}>
            <Doku mood={host.mood} />
            <p className={`paper ${styles.says}`}>{host.says}</p>
          </div>
        )}
      </div>
      {open && !me && <Welcome />}
      {isOver && !me && now < season.endsAt + SEASON_KEPT && (
        <section className={`paper ${styles.card}`} aria-label="Your league data">
          <p>
            Did you play? Your data is kept until {day.format(season.endsAt + SEASON_KEPT)}. Sign in
            to see it, download it or delete it.
          </p>
          <div className="actions">
            <ComeBack />
          </div>
        </section>
      )}
      {me?.removed && (
        <section className={`paper ${styles.card}`} aria-label="You were removed">
          <p>
            You were removed from the league for this season. Your results are not shown, and you
            cannot play. If you think that is wrong, write to the address in the{' '}
            <a href="./terms.html">terms</a>, which also say until when. Your data is kept so that
            the decision can be looked at again. You can{' '}
            <a href="#league/you">download it or delete it</a>.
          </p>
        </section>
      )}
      {plays && !me.joined && (
        <section className={`paper ${styles.card}`} aria-label="Agree again">
          <p>To play this season, read the terms and the privacy notice and agree again.</p>
          <div className="actions">
            <a href="#league/join" className="button primary">
              Read and agree
            </a>
          </div>
        </section>
      )}
      {plays && me.joined && (me.nick === null || me.hidden) && (
        <NickForm
          hidden={me.hidden}
          onDone={() => {
            setIsNew(true);
            void reload();
          }}
        />
      )}
      {plays && me.joined && me.nick !== null && !me.hidden && (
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
      {me && me.earlier.length > 0 && <EarlierGames games={me.earlier} />}
      {season && <Ranking first={ranking} me={me ?? null} now={now} />}
      <p className={styles.links}>
        {me && <a href="#league/you">Your data and signing out</a>}
        {me?.owner && <a href="#league/owner">Games to look at</a>}
        <a href="./terms.html">Terms</a>
        <a href="./privacy.html">Privacy notice</a>
      </p>
    </main>
  );
}

function Welcome() {
  return (
    <section className={`paper ${styles.card}`} aria-label="Join">
      <p>
        You need a Google Account to come back with the same nickname, and to be 18 or older. The
        ranking shows only your nickname and your results.
      </p>
      <div className="actions">
        <button
          type="button"
          className="primary big"
          onClick={() => void (window.location.hash = '#league/join')}
        >
          Join the league
        </button>
        <ComeBack />
      </div>
    </section>
  );
}
