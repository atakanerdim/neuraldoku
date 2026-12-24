import { useMemo } from 'react';
import { LEVELS } from '../engine/difficulty';
import { formatGrid } from '../engine/grid';
import type { GameRecord } from '../game/events';
import type { GameStore } from '../game/storage';
import { attemptsOf } from '../predict/attempts';
import { forecastTime } from '../predict/forecast';
import { roundsOf } from '../predict/rounds';
import { formatTime, LEVEL_NAMES } from '../ui/labels';
import { Guess, Holding, Slip, TimeGuess } from '../ui/Slip';
import { DailyCard } from './DailyCard';
import { dailyLevel, weekdayOf, weekOf } from './daily';
import styles from './DailyPage.module.css';
import { Leaf } from './Leaf';
import type { DailyGame } from './summary';
import { solvedOn } from './useDaily';
import { usePuzzleOf } from './useToday';

type SlipProps = {
  day: string;
  games: readonly GameRecord[];
  /** Another game is open; starting today's from here would end it. */
  inGame: boolean;
  starting: boolean;
  onPlay: () => void;
};

type Props = SlipProps & {
  /** Today's puzzle, if the player has solved it. */
  solved: DailyGame | null;
  store: GameStore;
};

/** The puzzle of the day, and how the week goes. */
export function DailyPage({ solved, store, ...props }: Props) {
  const { day, games } = props;
  return (
    <main className={`page ${styles.daily} ${solved ? styles.solved : styles.ahead}`}>
      <header className={styles.lead}>
        <Leaf day={day} />
        <div>
          <h1>{solved ? 'Today’s puzzle is solved' : 'Today’s puzzle'}</h1>
          <p>
            {solved
              ? 'The next one comes at midnight.'
              : 'Everyone in the world gets the same one, so you can compare.'}
          </p>
        </div>
      </header>
      {solved ? <DailyCard record={solved} store={store} /> : <TodaySlip {...props} />}
      <Week day={day} games={games} />
    </main>
  );
}

/** Today's puzzle is a round against Doku like any other, with its guess before the start. */
function TodaySlip({ day, games, inGame, starting, onPlay }: SlipProps) {
  const puzzle = usePuzzleOf(day);
  const known = useMemo(() => attemptsOf(games).length > 0, [games]);
  const number = useMemo(() => roundsOf(games).length + 1, [games]);
  const forecast = useMemo(
    () =>
      puzzle &&
      forecastTime({ givens: formatGrid(puzzle.givens), level: puzzle.rating.level }, games),
    [puzzle, games],
  );
  return (
    <Holding mood={!puzzle ? 'hmm' : known ? 'smug' : 'calm'} className={styles.table}>
      <Slip title={`Round ${number}`} level={LEVEL_NAMES[dailyLevel(day)]} held>
        {puzzle ? (
          <TimeGuess forecast={forecast} known={known} />
        ) : (
          <Guess large="Let me think" thinking>
            I am having a look at today’s puzzle.
          </Guess>
        )}
        {inGame ? (
          <p className={styles.busy}>
            You have a game open. <a href="#">Finish or leave it first</a>
          </p>
        ) : (
          <button
            type="button"
            className={`primary big ${styles.play}`}
            disabled={starting}
            onClick={onPlay}
          >
            {starting ? 'One moment' : 'Play it'}
          </button>
        )}
      </Slip>
    </Holding>
  );
}

/** Seven days from easy to expert, and what the player made of them. */
function Week({ day, games }: { day: string; games: readonly GameRecord[] }) {
  const days = useMemo(
    () =>
      weekOf(day).map((date) => {
        const game = solvedOn(date, games);
        return { date, level: dailyLevel(date), round: game && roundsOf([game])[0] };
      }),
    [day, games],
  );
  return (
    <section aria-labelledby="week">
      <h2 id="week">This week</h2>
      <p>It starts easy on Monday and gets harder until Sunday.</p>
      <ol className={`paper ${styles.week}`}>
        {days.map(({ date, level, round }) => (
          <li key={date} aria-current={date === day ? 'date' : undefined}>
            <span className={styles.day}>
              {weekdayOf(date)} <b>{Number(date.slice(8))}</b>
            </span>
            <span className={styles.level}>
              <span className={styles.steps} aria-hidden="true">
                {LEVELS.map((step, i) => (
                  <i key={step} className={i <= LEVELS.indexOf(level) ? styles.on : undefined} />
                ))}
              </span>
              {LEVEL_NAMES[level]}
            </span>
            <span className={styles.result}>
              {round ? (
                <>
                  <span className="unseen">
                    {round.won ? 'You were faster than Doku: ' : 'Doku was faster than you: '}
                  </span>
                  {formatTime(round.time)}
                  <i className={round.won ? styles.you : undefined} aria-hidden="true" />
                </>
              ) : (
                date === day && 'today'
              )}
            </span>
          </li>
        ))}
      </ol>
      {days.some(({ round }) => round) && (
        <p className="key">
          <span>
            <i className="you" />
            you were faster
          </span>
          <span>
            <i />
            Doku was faster
          </span>
        </p>
      )}
    </section>
  );
}
