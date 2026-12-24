import { useState } from 'react';
import { formatTime } from '../ui/labels';
import styles from './League.module.css';
import { SEASON_KEPT } from './rules';
import { ask, codeOf } from './server';
import type { Me, Ranking as Data, Span } from './server';
import { placeName, sentenceFor } from './words';

type Loaded = Extract<Data, { rows: unknown }>;
type Props = {
  /** The open week, already loaded. */
  first: Loaded;
  me: Me | null;
  now: number;
};

export function Ranking({ first, me, now }: Props) {
  const [data, setData] = useState(first);
  const [problem, setProblem] = useState<string | null>(null);
  const { season, week, rows, players } = data;

  const show = async (wanted: Span) => {
    setProblem(null);
    try {
      const answer = await ask<Data>(`GET /ranking?week=${wanted}`);
      if (answer.season) setData(answer);
    } catch (error) {
      setProblem(codeOf(error));
    }
  };

  const weeks = Array.from({ length: season.week }, (_, i) => i + 1);
  const isOpen = now < season.endsAt && (week === 0 || week === season.week);
  const place = week === season.week ? me?.places.week : week === 0 ? me?.places.season : null;
  const others = rows.flatMap(({ nick }) => (nick !== null && nick !== me?.nick ? [nick] : []));

  return (
    <section aria-labelledby="ranking" className={`${styles.section} ${styles.ranking}`}>
      <h2 id="ranking">Ranking</h2>
      <div className="actions" role="group" aria-label="Which ranking">
        {weeks.map((number) => (
          <button
            key={number}
            type="button"
            aria-pressed={number === week}
            onClick={() => void show(number)}
          >
            Week {number}
          </button>
        ))}
        <button type="button" aria-pressed={week === 0} onClick={() => void show(0)}>
          Season
        </button>
        {season.hasLast && (
          <button type="button" aria-pressed={week === 'last'} onClick={() => void show('last')}>
            Last season
          </button>
        )}
      </div>
      {problem && <p role="alert">{sentenceFor(problem)}</p>}
      {place && (
        <p>
          You are <strong>{placeName(place)}</strong> of {players}.
        </p>
      )}
      {rows.length === 0 ? (
        <p>
          {isOpen
            ? 'Nobody has solved a puzzle yet. The first one leads.'
            : now < season.endsAt + SEASON_KEPT
              ? 'Nobody solved a puzzle.'
              : 'The results are deleted by now, as the privacy notice says.'}
        </p>
      ) : (
        <>
          {rows.length > 2 && <Podium nicks={rows.slice(0, 3).map(({ nick }) => nick)} />}
          <div
            className={`paper table-wrap ${styles.table}`}
            role="group"
            aria-label="Ranking table"
            tabIndex={0}
          >
            <table>
              <thead>
                <tr>
                  <th scope="col" className="number">
                    Place
                  </th>
                  <th scope="col">Nickname</th>
                  <th scope="col" className="number">
                    Solved
                  </th>
                  <th scope="col" className="number">
                    Hints
                  </th>
                  <th scope="col" className="number">
                    Time
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ nick, solved, hints, ms }, index) => (
                  <tr key={index} className={nick !== null && nick === me?.nick ? styles.you : ''}>
                    <td className="number">{index + 1}</td>
                    <td>{nick ?? <em>hidden</em>}</td>
                    <td className="number">{solved}</td>
                    <td className="number">{hints}</td>
                    <td className="number">{formatTime(ms)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      {rows.length > 0 && isOpen && (
        <p className="soft">New results appear within {week === 0 ? 30 : 5} minutes.</p>
      )}
      {players > rows.length && (
        <p className="soft">
          The table shows the first {rows.length} of {players}.
        </p>
      )}
      {me && others.length > 0 && <Report nicks={others} />}
    </section>
  );
}

function Podium({ nicks }: { nicks: (string | null)[] }) {
  const [first, second, third] = nicks;
  return (
    <ol className={styles.podium} aria-hidden="true">
      {[second, first, third].map((nick, i) => (
        <li key={i}>
          <span>{nick ?? 'hidden'}</span>
          <b>{[2, 1, 3][i]}</b>
        </li>
      ))}
    </ol>
  );
}

function Report({ nicks }: { nicks: string[] }) {
  const [nick, setNick] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const report = async () => {
    try {
      await ask('POST /report', { nick });
      setMessage(`Thank you. We will look at “${nick}”.`);
      setNick('');
    } catch (error) {
      setMessage(sentenceFor(codeOf(error)));
    }
  };
  return (
    <details>
      <summary>Report a nickname</summary>
      <div className="actions">
        <select
          aria-label="Nickname to report"
          value={nick}
          onChange={(event) => setNick(event.target.value)}
        >
          <option value="">Choose one</option>
          {nicks.map((name) => (
            <option key={name}>{name}</option>
          ))}
        </select>
        <button type="button" disabled={nick === ''} onClick={() => void report()}>
          Report
        </button>
      </div>
      <p role="status">{message}</p>
    </details>
  );
}
