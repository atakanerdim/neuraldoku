import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { saveFile } from '../platform/files';
import { formatTime, LEVEL_NAMES } from '../ui/labels';
import { ComeBack } from './ComeBack';
import styles from './League.module.css';
import { LEVELS } from './rules';
import { ask, codeOf } from './server';
import { Question } from './WeekGames';
import { hintCount, sentenceFor } from './words';

type Game = {
  id: string;
  nick: string | null;
  week: number;
  slot: number;
  ms: number;
  hints: number;
  /** Null once the moves have been deleted. */
  moves: string | null;
  /** Seconds a practiced player needs. */
  usual: number;
};
type Overview = {
  waiting: Game[];
  leading: Game[];
  rejected: Game[];
  reports: { id: string; nick: string; reports: number }[];
};

/** How evenly the digits came: people need long for some, a copier about the same for all. */
function paceOf(moves: string | null): string {
  if (moves === null) return 'The moves are deleted already.';
  const times = (JSON.parse(moves) as [number, string][])
    .filter(([, kind]) => kind === 'p')
    .map(([t]) => t);
  const gaps = times.map((t, i) => t - (times[i - 1] ?? 0)).sort((a, b) => a - b);
  const at = (share: number) => gaps[Math.floor(share * (gaps.length - 1))] ?? 0;
  return `${gaps.length} digits, half of them within ${at(0.5)} s, the slowest after ${at(1)} s.`;
}

/** Only for the owner; anyone else gets the server's "not found". */
export function OwnerPage() {
  const [overview, setOverview] = useState<Overview | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const load = useCallback(
    () =>
      ask<Overview>('GET /owner').then(setOverview, (error: unknown) => setProblem(codeOf(error))),
    [],
  );
  useEffect(() => void load(), [load]);

  const decide = (route: string, body: object) => {
    ask(route, body).then(load, (error: unknown) => setProblem(codeOf(error)));
  };
  const download = async () => {
    const copy = await ask<{ deleteBy: number }>('GET /owner/model-games');
    // The privacy notice promises the day, so the file says it.
    const day = new Date(copy.deleteBy).toISOString().slice(0, 10);
    const name = `league-games-delete-by-${day}.json`;
    await saveFile(new File([JSON.stringify(copy)], name, { type: 'application/json' }));
  };

  const accept = ({ id }: Game) => (
    <button type="button" onClick={() => decide(`POST /owner/games/${id}`, { counts: true })}>
      Let it count
    </button>
  );
  const reject = ({ id }: Game) => (
    <button
      type="button"
      className="danger"
      onClick={() => decide(`POST /owner/games/${id}`, { counts: false })}
    >
      Turn it down
    </button>
  );

  const weeks = [...new Set(overview?.leading.map(({ week }) => week))];

  return (
    <main className={`page ${styles.text}`} aria-busy={!overview && !problem}>
      <h1>Games to look at</h1>
      {problem && <p role="alert">{sentenceFor(problem)}</p>}
      {problem === 'signed_out' && (
        <div className="actions">
          <ComeBack />
        </div>
      )}
      {overview && (
        <>
          <h2>Look copied</h2>
          <p>
            These games look copied from a solver. They count only if you let them. A quick player
            can look the same, so ask before you turn one down.
          </p>
          <Games
            games={overview.waiting}
            actions={(game) => (
              <>
                {accept(game)}
                {reject(game)}
              </>
            )}
          />
          <h2>Reported nicknames</h2>
          {overview.reports.length === 0 && <p>None.</p>}
          <ul className={styles.games}>
            {overview.reports.map(({ id, nick, reports }) => (
              <li key={id} className="paper">
                <p>
                  <strong>{nick}</strong>, reported by {reports}
                </p>
                <div className="actions">
                  <button
                    type="button"
                    onClick={() => decide(`POST /owner/players/${id}`, { hide: false })}
                  >
                    It is fine
                  </button>
                  <button
                    type="button"
                    className="danger"
                    onClick={() => decide(`POST /owner/players/${id}`, { hide: true })}
                  >
                    Hide it
                  </button>
                </div>
              </li>
            ))}
          </ul>
          <h2>Ahead</h2>
          <p>
            These games count. Not every copied game looks copied, so you can turn down any of them.
          </p>
          {weeks.length === 0 && <p>None.</p>}
          {weeks.map((week) => (
            <details key={week}>
              <summary>The first five players of week {week}</summary>
              <Games games={overview.leading.filter((g) => g.week === week)} actions={reject} />
            </details>
          ))}
          <h2>Turned down</h2>
          <p>
            If a player objects, look again. The moves of these games are kept as long as the
            results.
          </p>
          <Games games={overview.rejected} actions={accept} />
          <RemovePlayer onDone={load} />
          <h2>Games for measuring the models</h2>
          <p>
            Only from players who agree to it, without their nicknames. Never publish the file, and
            delete it and all copies by the day in its name.
          </p>
          <div className="actions">
            <button
              type="button"
              onClick={() => void download().catch((error: unknown) => setProblem(codeOf(error)))}
            >
              Download the games
            </button>
          </div>
          <p>
            When you are done, <a href="#league/you">sign out</a>.
          </p>
        </>
      )}
      <p>
        <a href="#league">Back to the league</a>
      </p>
    </main>
  );
}

/** The nickname is typed, because a player who is too young may be in no list on this page. */
function RemovePlayer({ onDone }: { onDone: () => Promise<void> }) {
  const field = useRef<HTMLInputElement>(null);
  const [nick, setNick] = useState('');
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const close = () => {
    setAsking(false);
    field.current?.focus();
  };
  const remove = async () => {
    setBusy(true);
    try {
      await ask('POST /owner/remove', { nick });
      setMessage(`${nick} has been removed.`);
      setNick('');
      await onDone();
    } catch (error) {
      setMessage(sentenceFor(codeOf(error)));
    }
    setBusy(false);
    close();
  };

  return (
    <>
      <h2>Remove a player</h2>
      <p>For players who break the rules seriously or repeatedly, and for those under 18.</p>
      <form
        className={styles.nick}
        onSubmit={(event) => {
          event.preventDefault();
          setMessage('');
          setAsking(true);
        }}
      >
        <div className="actions">
          <input
            ref={field}
            type="text"
            aria-label="Nickname of the player"
            autoComplete="off"
            required
            value={nick}
            onChange={(event) => {
              setNick(event.target.value);
              setAsking(false);
            }}
          />
          <button type="submit">Remove</button>
        </div>
      </form>
      {asking && (
        <Question
          text={`The nickname, results and moves of ${nick} are deleted at once, and the account cannot join again this season. Nothing brings them back.`}
          yes="Delete and remove"
          busy={busy}
          onYes={() => void remove()}
          onNo={close}
        />
      )}
      <p role="status">{message}</p>
    </>
  );
}

type GamesProps = { games: Game[]; actions: (game: Game) => ReactNode };

function Games({ games, actions }: GamesProps) {
  if (games.length === 0) return <p>None.</p>;
  return (
    <ul className={styles.games}>
      {games.map((game) => (
        <li key={game.id} className="paper">
          <p>
            <strong>{game.nick ?? 'hidden'}</strong>, week {game.week},{' '}
            {LEVEL_NAMES[LEVELS[game.slot]!]}: {formatTime(game.ms)} with {hintCount(game.hints)}. A
            practiced player needs about {formatTime(game.usual * 1000)}. {paceOf(game.moves)}
          </p>
          <div className="actions">{actions(game)}</div>
        </li>
      ))}
    </ul>
  );
}
