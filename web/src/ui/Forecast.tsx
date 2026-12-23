import type { Level } from '../engine/difficulty';
import type { GameRecord } from '../game/events';
import type { GameState } from '../game/state';
import { outcomeOf } from '../predict/forecast';
import type { Forecast } from '../predict/forecast';
import { formatMinutes, formatTime, LEVEL_NAMES } from './labels';

const HOUR = 3_600_000;

/** The range in words; "min" is said once if both ends are under an hour. */
const formatRange = ({ low, high }: Forecast) =>
  `${high < HOUR ? low / 60_000 : formatMinutes(low)} to ${formatMinutes(high)}`;

/** The forecast during the game, with a word on what the model does not know. */
export function ForecastNote({ forecast, level }: { forecast: Forecast; level: Level }) {
  return (
    <p className="forecast">
      {forecast.games === 0 ? 'Forecast: ' : 'Forecast for you: '}
      <strong className="by-model">about {formatMinutes(forecast.expected)}</strong>, likely{' '}
      {formatRange(forecast)}.
      {forecast.sameLevel === 0 && (
        <span className="unknown">
          {forecast.games === 0
            ? ' It does not know you yet.'
            : ` It has not seen you on ${LEVEL_NAMES[level]} yet.`}
        </span>
      )}
    </p>
  );
}

const HEADINGS = {
  held: 'The time forecast held',
  faster: 'The time forecast was wrong: you were faster',
  slower: 'The time forecast was wrong: you took longer',
};

function basisOf({ games, sameLevel }: Forecast, level: Level): string {
  if (games === 0)
    return 'It had no finished games of yours to go by, so it guessed for a new player.';
  const name = LEVEL_NAMES[level];
  if (games === 1)
    return `It went by one finished game of yours, ${sameLevel === 1 ? 'also' : 'not'} on ${name}.`;
  const here = sameLevel === 0 ? 'none' : sameLevel === games ? 'all' : sameLevel;
  return `It went by ${games} finished games of yours, ${here} of them on ${name}.`;
}

/** After the game: the forecast next to the real time, and whether it was right. */
export function ForecastResult({ record, state }: { record: GameRecord; state: GameState }) {
  const { forecast, puzzle } = record;
  if (!forecast) return null;
  const time = state.elapsed;
  const outcome = outcomeOf(forecast, time);
  const end = Math.max(forecast.high, time) * 1.05;
  const at = (t: number) => `${(t / end) * 100}%`;
  return (
    <section className="forecast-result" aria-label="Time forecast">
      <h3>{HEADINGS[outcome]}</h3>
      <p>
        Before the game the model said{' '}
        <strong className="by-model">about {formatMinutes(forecast.expected)}</strong>, likely{' '}
        {formatRange(forecast)}. You took <strong className="by-player">{formatTime(time)}</strong>.
      </p>
      <div className="forecast-range" aria-hidden="true">
        <span
          className={`range ${outcome}`}
          style={{ left: at(forecast.low), width: at(forecast.high - forecast.low) }}
        />
        <span className="expected" style={{ left: at(forecast.expected) }} />
        <span className="taken" style={{ left: at(time) }} />
      </div>
      <p className="soft">
        {basisOf(forecast, puzzle.level)} If the model is right about you, 8 of 10 such ranges hold.
        {state.hints > 0 && ' It cannot know how many hints you will take.'} This game now counts
        for the next forecast.
      </p>
    </section>
  );
}
