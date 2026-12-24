import { cloneElement, useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, ReactElement, ReactNode } from 'react';
import { dailyLevel } from '../daily/daily';
import { Leaf } from '../daily/Leaf';
import { Doku } from '../doku/Doku';
import { LEVELS } from '../engine/difficulty';
import type { Level } from '../engine/difficulty';
import type { Technique } from '../engine/techniques';
import type { GameRecord } from '../game/events';
import { filledIn } from '../game/race';
import type { GameSession } from '../game/session';
import { clockOf } from '../league/game';
import { leagueInMenu } from '../league/server';
import { placeOf } from '../platform/install';
import { attemptsOf } from '../predict/attempts';
import type { GameChoice } from '../predict/decision';
import { leadAt, rivalProgress, roundsOf } from '../predict/rounds';
import type { Round } from '../predict/rounds';
import { Glyph } from './Glyph';
import styles from './Home.module.css';
import { Install } from './Install';
import { ScoreTiles } from './Score';
import { formatMinutes, formatTime, gameName, LEVEL_NAMES, LEVEL_NOTES } from './labels';
import { isStill, useQueue, useSeen } from './motion';
import { Guess, Holding, Slip } from './Slip';
import { plural, standing } from './words';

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
  const [chosen, setChosen] = useState<GameChoice | null>(null);
  const chosenButton = useRef<HTMLElement | null>(null);

  const rounds = useMemo(() => roundsOf(past), [past]);
  const known = useMemo(() => attemptsOf(past).length > 0, [past]);
  const [place] = useState(placeOf);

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

  const howItGoes = <HowItGoes key="how" />;
  const ways = (
    <section key="ways" className={styles.section}>
      <h2>Other ways to play</h2>
      <ul className={styles.ways}>
        <li>
          <button type="button" className={styles.way} disabled={starting} onClick={chooseDaily}>
            <span className={styles.picture} aria-hidden="true">
              <Leaf day={daily.day} />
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
              No guess about your time: it solves the same puzzle while you do, at your pace and
              with your kind of mistakes.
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

      <Holding
        mood={thinking && !session ? 'hmm' : known ? 'smug' : 'calm'}
        className={styles.table}
      >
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
      </Holding>
      {rounds.length > 0 && <Score rounds={rounds} />}
      {!known && (
        <p className={styles.first}>
          <a href="#learn">Never played sudoku? Learn it in a minute</a>
          {place !== 'installed' && place !== 'computer' && (
            <a href="#install">Put it on your Home Screen, like an app</a>
          )}
        </p>
      )}

      {known ? [ways, howItGoes] : [howItGoes, ways]}
      <Install place={place} className={styles.section} />

      <section className={styles.solver}>
        <div>
          <h2>It solves sudoku, too</h2>
          <p>
            One half of Doku studies you. The other is a neural network that looks at a board and
            fills it in, a little surer with every look. Watch it think, or make a puzzle that it
            gets wrong.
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

type WaitingProps = {
  session: GameSession;
  starting: boolean;
  onContinue: () => void;
  children: ReactNode;
};

/** The game in progress, where the next round would be. */
function WaitingSlip({ session, starting, onContinue, children }: WaitingProps) {
  const { record, state } = session;
  const { race, forecast, puzzle } = record;
  const left = state.values.filter((digit) => digit === 0).length;
  const lead = race && leadAt(record, rivalProgress(record), filledIn(state), session.elapsed());
  const said = race
    ? typeof lead === 'number'
      ? standing(lead)
      : 'I am done.'
    : forecast && `I said ${formatMinutes(forecast.expected)}.`;
  return (
    <Slip
      title={race ? 'Our race is waiting' : 'Your game is waiting'}
      level={race ? LEVEL_NAMES[puzzle.level] : gameName(record)}
      held
    >
      <Guess large={formatTime(clockOf(session))}>
        on your clock, {left === 0 ? 'and the board is full' : `${plural(left, 'digit')} to go`}.{' '}
        {said}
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
  // The question can open below the edge of the screen. Focus alone can leave a part of it there,
  // as in Firefox.
  useEffect(() => {
    section.current?.focus({ preventScroll: true });
    void section.current?.scrollIntoView({ block: 'nearest' });
  }, []);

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

type PileProps = {
  cards: number;
  /** They are on the table; before that, Doku still holds them. */
  laid: boolean;
  /** The digit on the card on top, which the player proved wrong. */
  surprise?: number;
  turned?: boolean;
};

/** Its guesses, face down until they are turned over. */
function Pile({ cards, laid, surprise, turned }: PileProps) {
  return (
    <span className={`${styles.pile} ${laid ? '' : styles.held} ${turned ? styles.turned : ''}`}>
      {Array.from({ length: cards }, (_, i) => (
        <i key={i} style={{ '--i': i } as CSSProperties} />
      ))}
      {surprise && <b>{surprise}</b>}
    </span>
  );
}

type StepProps = {
  title: string;
  /** Gives each beat its turn, over all the steps. */
  queue: (start: () => void) => void;
  /** The picture before anything has happened (0), after its first beat and after its second. */
  scene: (beat: number) => ReactNode;
  children: ReactNode;
};

/** One part of a round. Its picture plays once, when someone sees it. */
function Step({ title, queue, scene, children }: StepProps) {
  const [picture, seen] = useSeen<HTMLDivElement>();
  const [beat, setBeat] = useState(isStill() ? 2 : 0);
  useEffect(() => {
    if (!seen || isStill()) return;
    for (const next of [1, 2]) queue(() => setBeat(next));
  }, [seen, queue]);
  return (
    <li>
      <div ref={picture} className={styles.scene} aria-hidden="true">
        {scene(beat)}
      </div>
      <div>
        <h3>{title}</h3>
        <p>{children}</p>
      </div>
    </li>
  );
}

const says = (words: string, on: boolean) => (
  <span className={on ? styles.says : `${styles.says} ${styles.silent}`}>{words}</span>
);

function HowItGoes() {
  const queue = useQueue(700);
  return (
    <section className={styles.section}>
      <h2>How a round goes</h2>
      <ol className={styles.steps}>
        <Step
          title="It guesses"
          queue={queue}
          scene={(beat) => (
            <>
              <Doku mood="hmm" look={{ x: 0.7, y: beat > 1 ? 0.5 : -0.4 }} />
              {says('I say 26 minutes.', beat > 0)}
              <Pile cards={1} laid={beat > 1} />
            </>
          )}
        >
          Your time, and how each of your moves will go. Those guesses stay face down.
        </Step>
        <Step
          title="You play"
          queue={queue}
          scene={(beat) => (
            <>
              <Doku mood="calm" look={{ x: beat === 1 ? 0.7 : -0.5, y: 0.7 }} />
              <span className={beat > 0 ? `${styles.pace} ${styles.running}` : styles.pace}>
                <i />
                <i />
              </span>
              <Pile cards={4} laid={beat > 0} />
            </>
          )}
        >
          Beat its time. It watches, and teases you about your pace.
        </Step>
        <Step
          title="It learns"
          queue={queue}
          scene={(beat) => (
            <>
              <Doku mood={beat > 1 ? 'wow' : 'calm'} look={{ x: beat > 1 ? 0 : 0.7, y: 0 }} />
              {says('I was wrong here!', beat > 1)}
              <Pile cards={2} laid surprise={4} turned={beat > 0} />
            </>
          )}
        >
          Its guesses turn over, and every wrong one changes its mind about you.{' '}
          <a href="#lab">See how</a>
        </Step>
      </ol>
    </section>
  );
}

/**
 * Four looks at one box: the digits that the network thinks of in each cell, and their size. The
 * surer it is, the larger. At the end every digit is there once.
 */
const LOOKS: readonly Record<number, readonly number[]>[] = [
  { 7: [2.25, 2.25, 2.25, 2.25] },
  { 2: [1.25, 0.875], 8: [0.8125, 1.25, 1.875, 2.125] },
  { 4: [1.875, 2, 2.125, 2.25] },
  { 1: [1, 1.125, 1.375, 2], 3: [1, 0.875], 6: [0.75, 0.75, 0.75] },
  { 5: [2.25, 2.25, 2.25, 2.25] },
  { 9: [1.375, 1.75, 2, 2.125], 1: [0.75] },
  { 3: [1.75, 1.875, 2, 2.125] },
  { 6: [1.125, 1.25, 1.875, 2.125], 8: [1, 0.75] },
  { 2: [2.125, 2.125, 2.25, 2.25] },
];

/** The network at work, small. It starts when someone sees it. */
function Thought() {
  const [board, seen] = useSeen<HTMLDivElement>();
  const [look, setLook] = useState(0);
  useEffect(() => {
    if (!seen || look > 2 || isStill()) return;
    const timer = setTimeout(() => setLook(look + 1), 900);
    return () => clearTimeout(timer);
  }, [seen, look]);
  return (
    <div ref={board} className={styles.thought} aria-hidden="true">
      {LOOKS.map((digits, i) => {
        const open = Object.entries(digits).filter(([, sizes]) => sizes[look]);
        const settled = Object.values(digits).some((sizes) => sizes.length === look);
        const className = open.length > 1 ? styles.unsure : settled ? styles.settled : undefined;
        return (
          <span key={i} className={className}>
            {open.map(([digit, sizes]) => (
              <b key={digit} style={{ fontSize: `${sizes[look]}rem` }}>
                {digit}
              </b>
            ))}
          </span>
        );
      })}
    </div>
  );
}
