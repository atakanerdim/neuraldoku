import { useCallback, useEffect, useState } from 'react';
import { saveFile } from '../platform/files';
import { formatTime } from '../ui/labels';
import styles from './League.module.css';
import { ask, codeOf } from './server';
import { hintCount, sentenceFor } from './words';

type Waiting = {
  games: {
    id: string;
    nick: string | null;
    week: number;
    slot: number;
    ms: number;
    hints: number;
    /** Null once the moves have been deleted. */
    moves: string | null;
  }[];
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
  const [waiting, setWaiting] = useState<Waiting | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const load = useCallback(
    () =>
      ask<Waiting>('GET /owner/waiting').then(setWaiting, (error: unknown) =>
        setProblem(codeOf(error)),
      ),
    [],
  );
  useEffect(() => void load(), [load]);

  const decide = (route: string, body: object) => {
    ask(route, body).then(load, (error: unknown) => setProblem(codeOf(error)));
  };
  const download = async () => {
    const text = JSON.stringify(await ask('GET /owner/model-games'));
    await saveFile(new File([text], 'league-games.json', { type: 'application/json' }));
  };

  return (
    <main className={`page ${styles.text}`}>
      <h1>Games to look at</h1>
      {problem && <p role="alert">{sentenceFor(problem)}</p>}
      {waiting && (
        <>
          <p>
            These games look copied from a solver. They count only if you let them. A quick player
            can look the same, so ask before you turn one down.
          </p>
          {waiting.games.length === 0 && <p>No game is waiting.</p>}
          <ul className={styles.games}>
            {waiting.games.map(({ id, nick, week, slot, ms, hints, moves }) => (
              <li key={id} className="paper">
                <p>
                  <strong>{nick}</strong>, week {week}, puzzle {slot + 1}: {formatTime(ms)},{' '}
                  {hintCount(hints)}. {paceOf(moves)}
                </p>
                <div className="actions">
                  <button
                    type="button"
                    onClick={() => decide(`POST /owner/games/${id}`, { counts: true })}
                  >
                    Let it count
                  </button>
                  <button
                    type="button"
                    className="danger"
                    onClick={() => decide(`POST /owner/games/${id}`, { counts: false })}
                  >
                    Turn it down
                  </button>
                </div>
              </li>
            ))}
          </ul>
          <h2>Reported nicknames</h2>
          {waiting.reports.length === 0 && <p>None.</p>}
          <ul className={styles.games}>
            {waiting.reports.map(({ id, nick, reports }) => (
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
          <h2>Games for measuring the models</h2>
          <p>Only from players who agreed to it, without their nicknames.</p>
          <div className="actions">
            <button
              type="button"
              onClick={() => void download().catch((error: unknown) => setProblem(codeOf(error)))}
            >
              Download the games
            </button>
          </div>
        </>
      )}
      <p>
        <a href="#league">Back to the league</a>
      </p>
    </main>
  );
}
