import { useEffect, useRef, useState } from 'react';
import { dailyLevel, formatDay } from '../daily/daily';
import { LEVELS } from '../engine/difficulty';
import type { GameRecord } from '../game/events';
import type { GameSession } from '../game/session';
import { clockOf } from '../league/game';
import { leagueInMenu } from '../league/server';
import { TARGETS } from '../predict/decision';
import type { GameChoice } from '../predict/decision';
import { formatPercent, formatTime, gameName, LEVEL_NAMES, LEVEL_NOTES } from './labels';

const REPOSITORY = 'https://github.com/atakanerdim/neuraldoku';

type Props = {
  /** The game in progress. */
  session: GameSession | null;
  preparing: boolean;
  /** Today's date, and today's daily puzzle if it is already solved. */
  daily: { day: string; solved: GameRecord | null };
  /** Chance of success that "Pick for me" aims for. */
  target: number;
  onTarget: (target: number) => void;
  onStart: (choice: GameChoice) => void;
  onContinue: () => void;
};

export function Home({ session, preparing, daily, target, onTarget, onStart, onContinue }: Props) {
  const [chosen, setChosen] = useState<GameChoice | null>(null);
  const chosenButton = useRef<HTMLButtonElement>(null);
  const choose = (choice: GameChoice, button: HTMLButtonElement) => {
    chosenButton.current = button;
    setChosen(choice);
    if (!session) onStart(choice);
  };
  const cancel = () => {
    chosenButton.current?.focus();
    setChosen(null);
  };
  /** What follows a choice appears right under the button that made it. */
  const answer = (choice: GameChoice) => {
    if (preparing) {
      // After a visit to another page the choice is forgotten; the message is still shown.
      return choice === (chosen ?? 'personal') && <p role="status">Preparing the puzzle.</p>;
    }
    return (
      session &&
      choice === chosen && (
        <LeaveQuestion
          choice={choice}
          league={session.record.league}
          onLeave={() => onStart(choice)}
          onCancel={cancel}
        />
      )
    );
  };
  const chooseDaily = (button: HTMLButtonElement) => {
    if (daily.solved) window.location.hash = '#daily';
    else if (session?.record.daily === daily.day) onContinue();
    else choose('daily', button);
  };
  const empty = session?.state.values.filter((d) => d === 0).length;

  return (
    <main className="home">
      <h1>Neuraldoku</h1>
      <p>The sudoku that learns how you play.</p>
      {session && (
        <section className="current" aria-label="Current game">
          <p>
            {gameName(session.record)} game in progress: {empty} empty cells,{' '}
            {formatTime(clockOf(session))}.
          </p>
          <button type="button" className="primary" onClick={onContinue}>
            Resume
          </button>
        </section>
      )}
      <h2>New game</h2>
      <section className="personal" aria-label="Pick for me">
        <button
          type="button"
          className="primary"
          disabled={preparing}
          onClick={(event) => choose('personal', event.currentTarget)}
        >
          Pick for me
        </button>
        {answer('personal')}
        <p>
          The model looks at your past games and picks a puzzle where, with the technique that will
          give you the most trouble, it expects you to get {formatPercent(target)} of your moves
          right without a hint. Every fifth puzzle tries a technique you have not met yet, unless it
          would be far too hard.
        </p>
        <label>
          <span>Target success: {formatPercent(target)}</span>
          <input
            type="range"
            min={TARGETS.min}
            max={TARGETS.max}
            step={TARGETS.step}
            value={target}
            aria-valuetext={formatPercent(target)}
            onChange={(event) => onTarget(Number(event.target.value))}
          />
          <small>Lower it for a harder puzzle.</small>
        </label>
      </section>
      <ul className="levels">
        <li>
          <button
            type="button"
            className="level"
            disabled={preparing}
            onClick={(event) => chooseDaily(event.currentTarget)}
          >
            <strong>Daily</strong>
            <span>
              {daily.solved
                ? `${formatDay(daily.day)}: solved. See your card.`
                : `${formatDay(daily.day)}: one ${LEVEL_NAMES[dailyLevel(daily.day)].toLowerCase()} puzzle, the same for everyone.`}
            </span>
          </button>
          {answer('daily')}
        </li>
        <li>
          <button
            type="button"
            className="level"
            disabled={preparing}
            onClick={(event) => choose('race', event.currentTarget)}
          >
            <strong>Race a ghost</strong>
            <span>
              A simulated player, modelled on your pace and your slips, solves the same puzzle.
            </span>
          </button>
          {answer('race')}
        </li>
        {leagueInMenu() && (
          <li>
            <a className="level" href="#league">
              <strong>League</strong>
              <span>The same three puzzles for everyone each week, and a public ranking.</span>
            </a>
          </li>
        )}
      </ul>
      <h3>Or choose the level yourself</h3>
      <ul className="levels">
        {LEVELS.map((level) => (
          <li key={level}>
            <button
              type="button"
              className="level"
              disabled={preparing}
              onClick={(event) => choose(level, event.currentTarget)}
            >
              <strong>{LEVEL_NAMES[level]}</strong>
              <span>{LEVEL_NOTES[level]}</span>
            </button>
            {answer(level)}
          </li>
        ))}
      </ul>
      <p className="about">
        <a href={REPOSITORY}>Code on GitHub</a>
        <a href={`${REPOSITORY}/blob/main/docs/technical-report.md`}>
          Technical report: the models and how well they work
        </a>
      </p>
    </main>
  );
}

const newGameName = (choice: GameChoice) => {
  if (choice === 'personal') return 'a new game';
  if (choice === 'race') return 'a race';
  return `a new ${choice === 'daily' ? choice : LEVEL_NAMES[choice].toLowerCase()} game`;
};

type LeaveProps = {
  choice: GameChoice;
  /** The current game is a league game. */
  league?: boolean;
  onLeave: () => void;
  onCancel: () => void;
};

function LeaveQuestion({ choice, league, onLeave, onCancel }: LeaveProps) {
  const section = useRef<HTMLElement>(null);
  // Focus also scrolls the question into view when it opens below the edge of the screen.
  useEffect(() => section.current?.focus(), []);

  return (
    <section ref={section} tabIndex={-1} className="confirm" aria-label="Leave the current game">
      <p>
        If you start {newGameName(choice)}, the current game is recorded as unfinished.
        {league && ' In the league it counts as given up, and you cannot play it again.'}
      </p>
      <div className="hint-actions">
        <button type="button" className="primary" onClick={onLeave}>
          Leave it and start
        </button>
        <button type="button" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </section>
  );
}
