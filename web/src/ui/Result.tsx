import { useEffect, useRef } from 'react';
import { DailyCard } from '../daily/DailyCard';
import type { GameRecord } from '../game/events';
import type { GameState } from '../game/state';
import type { GameStore } from '../game/storage';
import { LeagueResult } from '../league/LeagueResult';
import { attemptsInGame } from '../predict/attempts';
import type { GameChoice } from '../predict/decision';
import { ForecastResult } from './Forecast';
import { RaceResult } from './RaceResult';
import { formatPercent, formatTime, LEVEL_NAMES, namesOf, TECHNIQUE_NAMES } from './labels';

type Props = {
  record: GameRecord;
  state: GameState;
  store: GameStore;
  preparing: boolean;
  onNewGame: (choice: GameChoice) => void;
};

/** If the model picked the puzzle: what did it expect, and what happened? */
function ChoiceOutcome({ record }: { record: GameRecord }) {
  if (!record.choice) return null;
  const { technique, chance, trying } = record.choice;
  const tried = attemptsInGame(record).filter((a) => a.technique === technique);
  const succeeded = tried.filter((a) => a.success).length;
  return (
    <p>
      {trying && `This puzzle was picked to try something new to you: ${namesOf(trying)}. `}
      Hardest technique for you, according to the model: {TECHNIQUE_NAMES[technique]}. It expected{' '}
      <strong className="by-model">{formatPercent(chance)}</strong> success with it.{' '}
      {tried.length === 0 ? (
        'You made no move that needed it in this game.'
      ) : (
        <>
          You got{' '}
          <strong className="by-player">
            {succeeded} of {tried.length}
          </strong>{' '}
          such {tried.length === 1 ? 'move' : 'moves'} right on the first try, without a hint.
        </>
      )}
    </p>
  );
}

export function Result({ record, state, store, preparing, onNewGame }: Props) {
  const { level, uses } = record.puzzle;
  const sameLevel = `New ${LEVEL_NAMES[level].toLowerCase()} game`;
  const personal = { choice: 'personal', label: 'Pick another for me' } as const;
  const manual = { choice: level, label: sameLevel } as const;
  const race = { choice: 'race', label: 'Race again' } as const;
  const [first, second] = record.race
    ? [race, personal]
    : record.choice
      ? [personal, manual]
      : [manual, personal];
  const firstButton = useRef<HTMLButtonElement>(null);
  // Without scrolling, which would take a phone past the outcome.
  useEffect(() => firstButton.current?.focus({ preventScroll: true }), []);
  return (
    <section className="result" aria-label="Game result">
      <h2>Solved</h2>
      <dl>
        {/* In the league the server's time counts. */}
        {!record.league && (
          <>
            <dt>Time</dt>
            <dd>{formatTime(state.elapsed)}</dd>
          </>
        )}
        <dt>Mistakes</dt>
        <dd>{state.mistakes}</dd>
        <dt>Hints</dt>
        <dd>{state.hints}</dd>
      </dl>
      {record.league && <LeagueResult record={record} />}
      <ForecastResult record={record} state={state} />
      <RaceResult record={record} state={state} />
      <ChoiceOutcome record={record} />
      {record.daily && <DailyCard record={{ ...record, daily: record.daily }} store={store} />}
      <h3>Techniques needed to solve this puzzle</h3>
      <ul className="uses">
        {uses.map(({ technique, count }) => (
          <li key={technique}>
            {TECHNIQUE_NAMES[technique]} <span>× {count}</span>
          </li>
        ))}
      </ul>
      <div className="hint-actions">
        {record.league ? (
          <button
            ref={firstButton}
            type="button"
            className="primary"
            onClick={() => void (window.location.hash = '#league')}
          >
            Back to the league
          </button>
        ) : (
          <>
            <button
              ref={firstButton}
              type="button"
              className="primary"
              disabled={preparing}
              onClick={() => onNewGame(first.choice)}
            >
              {preparing ? 'Preparing' : first.label}
            </button>
            <button type="button" disabled={preparing} onClick={() => onNewGame(second.choice)}>
              {second.label}
            </button>
          </>
        )}
        <a href="#">Choose a level</a>
      </div>
    </section>
  );
}
