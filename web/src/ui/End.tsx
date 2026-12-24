import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { DailyCard } from '../daily/DailyCard';
import { Doku } from '../doku/Doku';
import type { Mood } from '../doku/Doku';
import type { GameRecord } from '../game/events';
import type { GameState } from '../game/state';
import type { GameStore } from '../game/storage';
import { LeagueResult } from '../league/LeagueResult';
import { lessonOf, notesOf, shiftOf } from '../predict/lesson';
import type { Call, Change, Lesson } from '../predict/lesson';
import { outcomeOf } from '../predict/forecast';
import { roundsOf } from '../predict/rounds';
import { learnPace } from '../predict/stuck';
import { Cards, useTurning } from './Cards';
import styles from './End.module.css';
import { Glyph } from './Glyph';
import { formatGap, formatMinutes, formatPercent, formatRange, formatTime } from './labels';
import { Pips } from './Pips';
import { RoundChart } from './RoundChart';
import { inTen, MOVES } from './words';

/** A guess this close to the player's time counts as a hit. */
const CLOSE = 0.06;

/** How the round went: for whom, and in one line. */
function outcome(record: GameRecord): { title: string; won: boolean } {
  const [round] = roundsOf([record]);
  if (!round) return { title: 'Solved', won: true };
  const lead = round.rival - round.time;
  if (!record.race && Math.abs(lead) < CLOSE * round.rival)
    return { title: 'Doku knew your time', won: false };
  if (Math.abs(lead) < 1000) return { title: 'You finished together', won: false };
  return lead > 0
    ? { title: `You beat Doku by ${formatGap(lead)}`, won: true }
    : { title: `Doku beat you by ${formatGap(-lead)}`, won: false };
}

/** Its words before the cards turn over. */
function opening({ race, forecast }: GameRecord, time: number): string {
  if (race)
    return `You took ${formatTime(time)}. Now let us see what I had guessed about your moves.`;
  if (!forecast) return 'Now let us see what I had guessed about your moves.';
  const said = `I said ${formatMinutes(forecast.expected)}, you took ${formatTime(time)}.`;
  const range = `${formatRange(forecast.low, forecast.high)}`;
  return outcomeOf(forecast, time) === 'held'
    ? `${said} That is within my ${range}. Now my other guesses.`
    : `${said} I had not seen that coming: my range was ${range}. Now my other guesses.`;
}

/** Its words when the last card is open. */
function closing({ calls, right }: Lesson, won: boolean): string {
  if (calls.length === 0) return 'You made no move that I could learn from.';
  const wrong = calls.length - right;
  if (wrong > 0)
    return `I was right about ${right} of your ${calls.length} moves. The other ${wrong === 1 ? 'one' : wrong} surprised me.`;
  const all = `I was right about all ${calls.length} of your moves`;
  return won ? `${all}, and still you beat me.` : `${all}. No surprises.`;
}

/** From this many percents on, a change of its mind is worth words of its own. */
const CLEAR_SHIFT = 3;

function noteText(change: Change): string {
  const shift = shiftOf(change);
  const missed = change.moves - change.successes;
  if (shift >= CLEAR_SHIFT) return 'You are better at this than I thought.';
  if (shift <= -CLEAR_SHIFT) return 'This goes wrong more often than I thought.';
  return missed === 0
    ? 'You keep getting these right.'
    : `You missed ${missed} of ${change.moves}, about as often as I expected.`;
}

type Props = {
  record: GameRecord;
  state: GameState;
  /** All of the player's records. */
  past: readonly GameRecord[];
  store: GameStore;
  /** The slip of the next round. */
  children: ReactNode;
};

/** After the game: how the round went, and what Doku learned from it. */
export function End({ record, state, past, store, children }: Props) {
  const before = useMemo(
    () => past.filter(({ id, startedAt }) => id !== record.id && startedAt <= record.startedAt),
    [past, record],
  );
  const lesson = useMemo(() => lessonOf(before, record), [before, record]);
  const pace = useMemo(() => learnPace(before), [before]);
  const notes = notesOf(lesson).slice(0, 3);
  const turning = useTurning(lesson.calls);
  const [asked, setAsked] = useState<Call | null>(null);
  const { title, won } = outcome(record);

  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    window.scrollTo(0, 0);
    heading.current?.focus({ preventScroll: true });
  }, []);

  const about = asked ?? (turning.now?.surprise ? turning.now : null);
  /** The player asked for a hint before they placed the digit. */
  const hinted = (cell: number) =>
    record.events.find((e) => (e.type === 'place' || e.type === 'hint') && e.cell === cell)
      ?.type === 'hint';
  const line = about
    ? `${MOVES[about.technique].name}. I gave you ${inTen(about.chance)}, and ${
        about.success ? 'you got it.' : hinted(about.cell) ? 'you took a hint.' : 'you missed it.'
      }`
    : turning.over
      ? closing(lesson, won)
      : opening(record, state.elapsed);
  const mood: Mood = about
    ? about.surprise
      ? 'wow'
      : 'smug'
    : turning.over
      ? won
        ? 'sore'
        : 'glad'
      : 'smug';

  return (
    <main className={`page ${styles.end}`}>
      <div>
        <h1 ref={heading} tabIndex={-1}>
          {title}
        </h1>
        <dl className={styles.facts}>
          {/* In the league the server's time counts. */}
          {!record.league && (
            <div>
              <dt>Time</dt>
              <dd>{formatTime(state.elapsed)}</dd>
            </div>
          )}
          <div>
            <dt>Mistakes</dt>
            <dd>{state.mistakes}</dd>
          </div>
          <div>
            <dt>Hints</dt>
            <dd>{state.hints}</dd>
          </div>
        </dl>
        {record.league && <LeagueResult record={record} />}
      </div>

      <div className={styles.verdict}>
        <Doku mood={mood} look={{ x: -0.3, y: 0.55 }} />
        <p className={`paper ${styles.bubble}`} role="status">
          {line}
        </p>
      </div>

      <div className={styles.cards}>
        <Cards record={record} lesson={lesson} turning={turning} asked={asked} onAsk={setAsked} />
      </div>

      <section className={`paper ${styles.notes}`} aria-labelledby="notes">
        <h2 id="notes">
          {notes.length > 0 ? 'What I wrote down about you' : 'Nothing new to write down'}
        </h2>
        {notes.length === 0 && <p>You played just as I expected.</p>}
        <ul>
          {notes.map((change) => (
            <Note key={change.technique} change={change} open={turning.over} />
          ))}
        </ul>
        {lesson.kinds.length > 0 && <Kinds kinds={lesson.kinds} />}
        <a href="#lab">See how it works that out</a>
      </section>

      <div className={styles.wide}>
        {record.daily && (
          <div className={styles.section}>
            <DailyCard record={{ ...record, daily: record.daily }} store={store} />
          </div>
        )}
        <div className={styles.next}>{children}</div>
        <section className={styles.section}>
          <h2>The round, minute by minute</h2>
          <RoundChart record={record} pace={pace} />
        </section>
        <section className={`${styles.section} ${styles.network}`}>
          <h2>Could it have solved this one?</h2>
          <p>
            Doku also has a small neural network that solves sudoku by itself. Give it the board you
            have just finished, and watch what it thinks about every cell.
          </p>
          <a href="#solver" className="button">
            Watch it solve this board
          </a>
        </section>
      </div>
    </main>
  );
}

const Arrow = () => (
  <svg width="16" height="10" viewBox="0 0 16 10" role="img" aria-label="to">
    <path
      d="M1 5h13M10 1l4 4-4 4"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

/** One change of mind. `open`: the cards it rests on are turned over. */
function Note({ change, open }: { change: Change; open: boolean }) {
  const { technique, from, to } = change;
  return (
    <li className={styles.note}>
      <Glyph technique={technique} />
      <div>
        <p className={styles.change}>
          <strong>{MOVES[technique].name}</strong>
          <span>
            {formatPercent(from)}
            <Arrow />
            <b>{formatPercent(to)}</b>
          </span>
        </p>
        <Pips from={from} to={open ? to : from} />
        <p>{noteText(change)}</p>
      </div>
    </li>
  );
}

/** All of the player's moves by kind. They are what the player met, not one fixed way to solve it. */
function Kinds({ kinds }: { kinds: readonly Change[] }) {
  return (
    <details>
      <summary>All your moves by kind</summary>
      <div className="table-wrap" role="group" aria-label="Your moves by kind" tabIndex={0}>
        <table className={styles.kinds}>
          <thead>
            <tr>
              <th scope="col">Kind of move</th>
              <th scope="col">Right at once</th>
              <th scope="col">It thought</th>
              <th scope="col">Now</th>
            </tr>
          </thead>
          <tbody>
            {kinds.map(({ technique, moves, successes, from, to }) => (
              <tr key={technique}>
                <td>{MOVES[technique].name}</td>
                <td>
                  {successes} of {moves}
                </td>
                <td>{formatPercent(from)}</td>
                <td>{formatPercent(to)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}
