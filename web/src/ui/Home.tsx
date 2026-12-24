import { cloneElement, useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, ReactElement, ReactNode } from 'react';
import { dailyLevel } from '../daily/daily';
import { Doku } from '../doku/Doku';
import { LEVELS } from '../engine/difficulty';
import type { Level } from '../engine/difficulty';
import type { Technique } from '../engine/techniques';
import type { GameRecord } from '../game/events';
import type { GameSession } from '../game/session';
import { clockOf } from '../league/game';
import { leagueInMenu } from '../league/server';
import { attemptsOf } from '../predict/attempts';
import type { GameChoice } from '../predict/decision';
import { roundsOf } from '../predict/rounds';
import type { Round } from '../predict/rounds';
import { Glyph } from './Glyph';
import styles from './Home.module.css';
import { ScoreTiles } from './Score';
import { formatMinutes, formatTime, gameName, LEVEL_NAMES, LEVEL_NOTES } from './labels';
import { Guess, Slip } from './Slip';
import { plural } from './words';

const REPOSITORY = 'https://github.com/atakanerdim/neuraldoku';

/** The kind of move that sets a level apart from the one before. */
const TYPICAL_MOVE: Record<Level, Technique> = {
  easy: 'hidden-single',
  'easy-plus': 'naked-single',
  medium: 'naked-pair',
  hard: 'hidden-triple',
  expert: 'x-wing',
};

type Props = {
  /** All records of the player, the game in progress included. */
  past: readonly GameRecord[];
  /** The game in progress. */
  session: GameSession | null;
  /** The round the model offers. */
  slip: ReactElement<{ held?: boolean; onPlay: () => void }>;
  /** The model is still picking that round. */
  thinking: boolean;
  /** A game is being prepared. */
  starting: boolean;
  /** Today's date, and today's daily puzzle if it is already solved. */
  daily: { day: string; solved: GameRecord | null };
  onStart: (choice: GameChoice) => void;
  onContinue: () => void;
};

export function Home(props: Props) {
  const { past, session, slip, thinking, starting, daily, onStart, onContinue } = props;
  const [jumps, setJumps] = useState(0);
  const [chosen, setChosen] = useState<GameChoice | null>(null);
  const chosenButton = useRef<HTMLElement | null>(null);

  const rounds = useMemo(() => roundsOf(past), [past]);
  const known = useMemo(() => attemptsOf(past).length > 0, [past]);

  const choose = (choice: GameChoice) => {
    chosenButton.current = document.activeElement as HTMLElement;
    setChosen(choice);
    if (!session) onStart(choice);
  };
  const cancel = () => {
    chosenButton.current?.focus();
    setChosen(null);
  };
  /** What follows a choice appears right under the button that made it. */
  const answer = (choice: GameChoice) =>
    choice === chosen &&
    (starting ? (
      <p role="status">Dealing the board.</p>
    ) : (
      session && (
        <LeaveQuestion
          league={session.record.league}
          onLeave={() => onStart(choice)}
          onCancel={cancel}
        />
      )
    ));
  const chooseDaily = () => {
    if (daily.solved) window.location.hash = '#daily';
    else if (session?.record.daily === daily.day) onContinue();
    else choose('daily');
  };
  const [day, month] = dayAndMonth(daily.day);

  const howItGoes = <HowItGoes key="how" />;
  const ways = (
    <section key="ways" className={styles.section}>
      <h2>Other ways to play</h2>
      <ul className={styles.ways}>
        <li>
          <button type="button" className={styles.way} disabled={starting} onClick={chooseDaily}>
            <span className={styles.picture} aria-hidden="true">
              <span className={styles.leaf}>
                <small>{month}</small>
                <b>{day}</b>
              </span>
            </span>
            <span>
              <strong>Daily puzzle</strong>
              {daily.solved
                ? 'Solved. Look at your card, or share it.'
                : `Today’s is ${LEVEL_NAMES[dailyLevel(daily.day)].toLowerCase()}, and the same for everyone.`}
            </span>
          </button>
          {answer('daily')}
        </li>
        <li>
          <button
            type="button"
            className={`${styles.way} ${styles.race}`}
            disabled={starting}
            onClick={() => choose('race')}
          >
            <span className={`${styles.picture} ${styles.lanes}`} aria-hidden="true">
              <i />
              <i />
            </span>
            <span>
              <strong>Race Doku</strong>
              It plays the same puzzle, at your pace and with your kind of mistakes.
            </span>
          </button>
          {answer('race')}
        </li>
        {leagueInMenu() && (
          <li>
            <a href="#league" className={`${styles.way} ${styles.league}`}>
              <span className={`${styles.picture} ${styles.podium}`} aria-hidden="true">
                <i>2</i>
                <i>1</i>
                <i>3</i>
              </span>
              <span>
                <strong>League</strong>
                Three puzzles a week, the same for everyone, and a public ranking.
              </span>
            </a>
          </li>
        )}
      </ul>
      <h3>Or pick the level yourself</h3>
      <ul className={styles.levels}>
        {LEVELS.map((level) => (
          <li key={level}>
            <button
              type="button"
              className={`paper ${styles.level}`}
              disabled={starting}
              onClick={() => choose(level)}
            >
              <Glyph technique={TYPICAL_MOVE[level]} />
              <span>
                <strong>{LEVEL_NAMES[level]}</strong>
                <small>{LEVEL_NOTES[level]}</small>
              </span>
            </button>
            {answer(level)}
          </li>
        ))}
      </ul>
    </section>
  );

  return (
    <main className={`page ${styles.home}`}>
      <div className={styles.hero}>
        <h1>{known ? 'The rival that studies you' : 'A sudoku rival that studies you'}</h1>
        <p className={styles.lead}>
          Doku is an AI. It guesses how you will play, and learns from every move it got wrong.
        </p>
      </div>

      <div className={styles.table}>
        <button
          type="button"
          className={styles.face}
          aria-label="Poke Doku"
          onClick={() => setJumps(jumps + 1)}
        >
          <Doku mood={thinking && !session ? 'hmm' : known ? 'smug' : 'calm'} jumps={jumps} />
        </button>
        {session ? (
          <WaitingSlip session={session} starting={starting} onContinue={onContinue}>
            <button type="button" className="text" onClick={() => choose('personal')}>
              Deal me a new round instead
            </button>
            {answer('personal')}
          </WaitingSlip>
        ) : (
          cloneElement(slip, { held: true })
        )}
      </div>
      {rounds.length > 0 && <Score rounds={rounds} />}
      {!known && (
        <a href="#learn" className={styles.lesson}>
          Never played sudoku? Learn it in a minute
        </a>
      )}

      {known ? [ways, howItGoes] : [howItGoes, ways]}

      <section className={styles.solver}>
        <div>
          <h2>It solves sudoku, too</h2>
          <p>
            A small neural network looks at a board and fills it in, a little surer with every look.
            Watch it think, or make a puzzle that it gets wrong.
          </p>
          <div className="actions">
            <a href="#solver" className="button">
              Watch it solve
            </a>
            <a href="#break" className="button">
              Try to break it
            </a>
          </div>
        </div>
        <Thought />
      </section>

      <p className={styles.links}>
        {known && <a href="#learn">The rules of sudoku</a>}
        <a href={REPOSITORY}>Code on GitHub</a>
        <a href={`${REPOSITORY}/blob/main/docs/technical-report.md`}>
          Technical report: the models and how well they work
        </a>
      </p>
    </main>
  );
}

const MONTH = new Intl.DateTimeFormat('en-GB', { month: 'short', timeZone: 'UTC' });
/** Of a date as YYYY-MM-DD. */
const dayAndMonth = (day: string) => [
  Number(day.slice(8)),
  MONTH.format(new Date(`${day}T00:00Z`)),
];

type WaitingProps = {
  session: GameSession;
  starting: boolean;
  onContinue: () => void;
  children: ReactNode;
};

/** The game in progress, where the next round would be. */
function WaitingSlip({ session, starting, onContinue, children }: WaitingProps) {
  const { record, state } = session;
  const left = state.values.filter((digit) => digit === 0).length;
  return (
    <Slip title="Your game is waiting" level={gameName(record)} held>
      <Guess large={formatTime(clockOf(session))}>
        on your clock, {left === 0 ? 'and the board is full' : `${plural(left, 'digit')} to go`}.
        {record.forecast && ` I said ${formatMinutes(record.forecast.expected)}.`}
      </Guess>
      <button
        type="button"
        className={`primary big ${styles.resume}`}
        disabled={starting}
        onClick={onContinue}
      >
        Go on
      </button>
      {children}
    </Slip>
  );
}

type LeaveProps = {
  /** The current game is a league game. */
  league?: boolean;
  onLeave: () => void;
  onCancel: () => void;
};

function LeaveQuestion({ league, onLeave, onCancel }: LeaveProps) {
  const section = useRef<HTMLElement>(null);
  // Focus also scrolls the question into view when it opens below the edge of the screen.
  useEffect(() => section.current?.focus(), []);

  return (
    <section
      ref={section}
      tabIndex={-1}
      className={styles.confirm}
      aria-label="Leave the current game"
    >
      <p>
        The game you left open would end unfinished. What Doku learned from its moves stays.
        {league && ' In the league it counts as given up, and you cannot play it again.'}
      </p>
      <div className="actions">
        <button type="button" className="primary" onClick={onLeave}>
          Leave it and start
        </button>
        <button type="button" className="text" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </section>
  );
}

/** Who was faster so far, the player or Doku. */
function Score({ rounds }: { rounds: readonly Round[] }) {
  const won = rounds.filter((round) => round.won).length;
  const text =
    rounds.length === 1
      ? won === 1
        ? 'You beat its time in your first round'
        : 'Its time was better in your first round'
      : won === rounds.length
        ? 'You beat its time in every round so far'
        : `You beat its time in ${won} of ${rounds.length} rounds`;
  return (
    <a href="#profile" className={styles.score}>
      <ScoreTiles rounds={rounds} />
      {text}
    </a>
  );
}

function HowItGoes() {
  return (
    <section className={styles.section}>
      <h2>How a round goes</h2>
      <ol className={styles.steps}>
        <li>
          <div className={styles.scene} aria-hidden="true">
            <Doku mood="hmm" look={{ x: 0.7, y: 0.5 }} />
            <span className={styles.says}>I say 26 minutes.</span>
          </div>
          <div>
            <h3>It guesses</h3>
            <p>Your time, and how each of your moves will go. Those guesses stay face down.</p>
          </div>
        </li>
        <li>
          <div className={styles.scene} aria-hidden="true">
            <Doku mood="calm" look={{ x: -0.5, y: 0.7 }} />
            <span className={styles.pile}>
              {[0, 1, 2, 3].map((i) => (
                <i key={i} style={{ '--i': i } as CSSProperties} />
              ))}
            </span>
          </div>
          <div>
            <h3>You play</h3>
            <p>Beat its time. It watches your pace, and says nothing about mistakes.</p>
          </div>
        </li>
        <li>
          <div className={styles.scene} aria-hidden="true">
            <Doku mood="wow" look={{ x: 0, y: 0 }} />
            <span className={styles.says}>I was wrong here!</span>
          </div>
          <div>
            <h3>It learns</h3>
            <p>
              Its guesses turn over, and every wrong one changes its mind about you.{' '}
              <a href="#lab">See how</a>
            </p>
          </div>
        </li>
      </ol>
    </section>
  );
}

/** A picture: some digits the network is sure of, and some cells where it still wavers. */
function Thought() {
  const cells: [string, number][][] = [
    [['7', 2.25]],
    [
      ['2', 1.25],
      ['8', 0.8125],
    ],
    [['4', 1.875]],
    [
      ['1', 1],
      ['3', 1],
      ['6', 0.75],
    ],
    [['5', 2.25]],
    [
      ['9', 1.375],
      ['1', 0.75],
    ],
    [['3', 1.75]],
    [
      ['6', 1.125],
      ['8', 1],
    ],
    [['2', 2.125]],
  ];
  return (
    <div className={styles.thought} aria-hidden="true">
      {cells.map((digits, i) => (
        <span key={i} className={digits.length > 1 ? styles.unsure : undefined}>
          {digits.map(([digit, size]) => (
            <b key={digit} style={{ fontSize: `${size}rem` }}>
              {digit}
            </b>
          ))}
        </span>
      ))}
    </div>
  );
}
