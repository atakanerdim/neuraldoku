import { useState } from 'react';
import type { Forecast } from '../predict/forecast';
import { outcomeOf } from '../predict/forecast';
import type { Round } from '../predict/rounds';
import { formatMinutes, formatRange, formatTime, LEVEL_NAMES } from '../ui/labels';
import { minuteTicks } from '../ui/RoundChart';
import { Track } from '../ui/Track';
import { plural } from '../ui/words';
import { capital, usePerson } from './text';
import styles from './Times.module.css';

const MINUTE = 60_000;
/** Older rounds are one tap away. */
const SHOWN = 6;

type Guessed = Round & { number: number; forecast: Forecast };

/** Each round on one line: its range, its guess, and the time the player really took. */
export function Times({ rounds }: { rounds: readonly Round[] }) {
  const { they, their } = usePerson();
  const [all, setAll] = useState(false);
  const guessed = rounds.flatMap((round, i): Guessed[] => {
    const { forecast } = round.game;
    return forecast ? [{ ...round, number: i + 1, forecast }] : [];
  });
  if (guessed.length === 0) return null;

  const latest = guessed.toReversed();
  const shown = all ? latest : latest.slice(0, SHOWN);
  const longest = Math.max(...shown.map(({ time, forecast }) => Math.max(time, forecast.high)));
  const minutes = minuteTicks(longest);
  // The axis ends at a round number, so that the last tick stands at its end.
  const end = (minutes.at(-1)! + (minutes[1] ?? 1)) * MINUTE;
  const ticks = [...minutes, end / MINUTE];
  const inside = guessed.filter(
    ({ time, forecast }) => outcomeOf(forecast, time) === 'held',
  ).length;

  return (
    <section className={styles.times} aria-labelledby="times">
      <h2 id="times">My guesses about {their} time</h2>
      <p>
        {guessed.length === 1
          ? `${capital(they)} finished ${inside === 1 ? 'inside' : 'outside'} the range I gave.`
          : inside === guessed.length
            ? `${capital(they)} finished inside the range I gave in every round.`
            : `In ${inside} of ${guessed.length} rounds ${they} finished inside the range I gave.`}{' '}
        The closer the green tile is to my face, the better my guess was.
      </p>
      <ol>
        {shown.map(({ game, number, time, forecast }) => (
          <li key={game.id}>
            <span>
              Round {number} <small>{LEVEL_NAMES[game.puzzle.level]}</small>
            </span>
            <Track
              low={forecast.low / end}
              high={forecast.high / end}
              guess={forecast.expected / end}
              actual={time / end}
              ticks={ticks.map((minute) => (minute * MINUTE) / end)}
            />
            <span className="unseen">
              It guessed {formatMinutes(forecast.expected)},{' '}
              {formatRange(forecast.low, forecast.high)}. {capital(they)} took
            </span>
            <time>{formatTime(time)}</time>
          </li>
        ))}
      </ol>
      <div className={styles.axis} aria-hidden="true">
        {ticks.map((minute, i) => (
          <span key={minute} style={{ left: `${((minute * MINUTE) / end) * 100}%` }}>
            {minute}
            {i === ticks.length - 1 && ' min'}
          </span>
        ))}
      </div>
      <p className={`key ${styles.key}`}>
        <span>
          <i className="you" />
          {their} time
        </span>
        <span>
          <i className={styles.rangeKey} />
          my range
        </span>
        {guessed.length > SHOWN && (
          <button type="button" className="text" onClick={() => setAll(!all)}>
            {all ? 'Only the latest rounds' : `Show all ${plural(guessed.length, 'round')}`}
          </button>
        )}
      </p>
    </section>
  );
}
