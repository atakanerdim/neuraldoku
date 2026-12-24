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
import { endingOf } from '../predict/rounds';
import type { Ending } from '../predict/rounds';
import { learnPace } from '../predict/stuck';
import { Cards, useTurning } from './Cards';
import styles from './End.module.css';
import { Glyph } from './Glyph';
import { formatGap, formatMinutes, formatPercent, formatRange, formatTime } from './labels';
import { isStill, useGlide, useSeen } from './motion';
import { Pips } from './Pips';
import { RoundChart } from './RoundChart';
import { MOVES } from './words';

/** How the round went, in one line. */
function titleOf(ending: Ending | null): string {
  if (!ending) return 'Solved';
  const gap = formatGap(Math.abs(ending.lead));
  switch (ending.verdict) {
    case 'won':
      return `You beat Doku by ${gap}`;
    case 'lost':
      return `Doku beat you by ${gap}`;
    case 'known':
      return 'Doku knew your time';
    case 'even':
      return 'You finished together';
  }
}

/** Its words before the cards turn over. */
function opening({ race, forecast, league }: GameRecord, time: number): string {
  // The server's time is on the screen already, and it can differ by a second.
  if (league) return 'Now let us see what I had guessed about your moves.';
  const took = `You took ${formatTime(time)}`;
  if (race || !forecast) return `${took}. Now let us see what I had guessed about your moves.`;
  const { expected, low, high } = forecast;
  const said = `I said ${formatMinutes(expected)}`;
  const others = 'Now my other guesses.';
  switch (outcomeOf(forecast, time)) {
    case 'held':
      return `${said}, likely ${formatRange(low, high)}. ${took}. ${others}`;
    case 'faster':
      return `${said}, ${formatMinutes(low)} at the least. ${took}! ${others}`;
    case 'slower':
      return `${said}, ${formatMinutes(high)} at the most. ${took}! ${others}`;
  }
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

/** Its words about one move. The numbers stand below them. */
function about(
  { technique, chance, success, surprise }: Call,
  /** The player asked for a hint before they placed the digit. */
  hinted: boolean,
): string {
  const sure = Math.max(chance, 1 - chance) >= 0.9 ? 'I was sure' : 'I thought';
  const guess = `${sure} you would ${chance > 0.5 ? 'get' : 'miss'} it`;
  const outcome = hinted
    ? 'you took a hint.'
    : !surprise
      ? 'you did.'
      : success
        ? 'you got it!'
        : 'you missed it.';
  return `${MOVES[technique].name}. ${guess}, and ${outcome}`;
}

/** From this many percents on, a change of its mind is worth words of its own. */
const CLEAR_SHIFT = 3;

function noteText(change: Change): string {
  const { moves, successes, expected, luck } = change;
  const shift = shiftOf(change);
  if (shift >= CLEAR_SHIFT) return 'You are better at this than I thought.';
  if (shift <= -CLEAR_SHIFT) return 'This goes wrong more often than I thought.';
  if (successes === moves) return 'You keep getting these right.';
  const off = successes - expected;
  if (moves === 1)
    return `You missed the only one. ${off < -0.7 ? 'But a single move hardly changes my mind.' : 'I was not so sure of it myself.'}`;
  const misses = `You missed ${moves - successes} of ${moves}`;
  if (off < -1.5 * luck)
    return `${misses}, more than I expected. But one round hardly changes my mind.`;
  return `${misses}, ${off > 1.5 * luck ? 'fewer than' : 'about as many as'} I expected.`;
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
  const ending = useMemo(() => endingOf(record), [record]);
  /** One object for as long as the game stays the same: the card is drawn again for every new one. */
  const daily = useMemo(() => record.daily && { ...record, daily: record.daily }, [record]);
  const won = !ending || ending.verdict === 'won';

  const heading = useRef<HTMLHeadingElement>(null);
  const [noted, sawNotes] = useSeen<HTMLHeadingElement>();
  const showNotes = () => {
    noted.current?.scrollIntoView({ block: 'start', behavior: isStill() ? 'auto' : 'smooth' });
    noted.current?.focus({ preventScroll: true });
  };
  useEffect(() => heading.current?.focus({ preventScroll: true }), []);

  // Between two surprises it stays with the first of them, so that there is time to read.
  const topic = asked ?? (turning.over ? null : turning.surprise);
  const hinted = (cell: number) =>
    record.events.find((e) => (e.type === 'place' || e.type === 'hint') && e.cell === cell)
      ?.type === 'hint';
  const line = topic
    ? about(topic, hinted(topic.cell))
    : turning.over
      ? closing(lesson, won)
      : opening(record, state.elapsed);
  const mood: Mood = (asked ?? turning.now)?.surprise
    ? 'wow'
    : asked || !turning.over
      ? 'smug'
      : won
        ? 'sore'
        : 'glad';

  return (
    <main className={`page ${styles.end}`}>
      <div>
        <h1 ref={heading} tabIndex={-1}>
          {titleOf(ending)}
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
        <Doku lead mood={mood} look={{ x: -0.3, y: 0.55 }} />
        <div className={`paper ${styles.bubble}`}>
          <p role="status">{line}</p>
          {topic ? (
            <Shift key={`${topic.cell} ${turning.round}`} from={topic.chance} to={topic.after} />
          ) : (
            turning.over &&
            lesson.calls.length > 0 &&
            (sawNotes ? (
              <small>Pick a card to ask why.</small>
            ) : (
              <button type="button" className="text" onClick={showNotes}>
                See what I wrote down
              </button>
            ))
          )}
        </div>
      </div>

      <div className={styles.cards}>
        <Cards record={record} lesson={lesson} turning={turning} asked={asked} onAsk={setAsked} />
      </div>

      <section className={`paper ${styles.notes}`} aria-labelledby="notes">
        <h2 id="notes" ref={noted} tabIndex={-1}>
          {notes.length > 0 ? 'What I wrote down about you' : 'Nothing new to write down'}
        </h2>
        {notes.length === 0 && <p>You played just as I expected.</p>}
        <ul>
          {notes.map((change) => (
            <Note
              key={`${change.technique} ${turning.round}`}
              change={change}
              open={turning.over}
            />
          ))}
        </ul>
        {lesson.kinds.length > 0 && <Kinds kinds={lesson.kinds} />}
        <a href="#lab">See how it works that out</a>
      </section>

      <div className={styles.wide}>
        {daily && (
          <div className={styles.section}>
            <DailyCard record={daily} store={store} />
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
            One half of Doku studies you. The half that solves sudoku is a neural network: give it
            the board you have just finished, and watch what it thinks about every cell.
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

type Shift = {
  from: number;
  to: number;
  /** Where it is by now, on its way from the one to the other; null while that is a secret. */
  now: number | null;
};

/** "80% to 87%", or one number if it stayed the same. */
const Chances = ({ from, to, now }: Shift) => (
  <span className={styles.chances}>
    {formatPercent(from)}
    {formatPercent(from) !== formatPercent(to) && (
      <>
        <Arrow />
        <b>{now === null ? '?' : formatPercent(now)}</b>
      </>
    )}
  </span>
);

/** What a single move does to its opinion, while it speaks about that move. */
function Shift({ from, to }: { from: number; to: number }) {
  const now = useGlide(from, to, true);
  return (
    <div className={styles.shift} aria-hidden="true">
      <Pips from={from} to={now} />
      <Chances from={from} to={to} now={now} />
    </div>
  );
}

/** One change of mind. `open`: the cards it rests on are turned over. */
function Note({ change, open }: { change: Change; open: boolean }) {
  const { technique, from, to } = change;
  const [note, seen] = useSeen<HTMLLIElement>();
  const now = useGlide(from, to, open && seen);
  return (
    <li className={styles.note} ref={note}>
      <Glyph technique={technique} />
      <div>
        <p className={styles.change}>
          <strong>{MOVES[technique].name}</strong>
          <Chances from={from} to={to} now={open ? now : null} />
        </p>
        <Pips from={from} to={now} />
        <p className={open ? undefined : styles.hidden}>{noteText(change)}</p>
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
