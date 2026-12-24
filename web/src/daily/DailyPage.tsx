import { useMemo } from 'react';
import { LEVELS } from '../engine/difficulty';
import type { GameRecord } from '../game/events';
import type { GameStore } from '../game/storage';
import { roundsOf } from '../predict/rounds';
import { formatTime, LEVEL_NAMES } from '../ui/labels';
import { DailyCard } from './DailyCard';
import { dailyLevel, weekdayOf, weekOf } from './daily';
import styles from './DailyPage.module.css';
import { Leaf } from './Leaf';
import type { DailyGame } from './summary';
import { solvedOn } from './useDaily';

type Props = {
  day: string;
  /** Today's puzzle, if the player has solved it. */
  solved: DailyGame | null;
  games: readonly GameRecord[];
  store: GameStore;
  /** Another game is open; starting today's from here would end it. */
  inGame: boolean;
  starting: boolean;
  onPlay: () => void;
};

/** The puzzle of the day, and how the week goes. */
export function DailyPage({ day, solved, games, store, inGame, starting, onPlay }: Props) {
  const level = LEVEL_NAMES[dailyLevel(day)].toLowerCase();
  return (
    <main className={`page ${styles.daily} ${solved ? styles.solved : ''}`}>
      <header className={styles.lead}>
        <Leaf day={day} />
        <div>
          <h1>{solved ? 'Today’s puzzle is solved' : 'Today’s puzzle'}</h1>
          <p>
            {solved
              ? 'The next one comes at midnight.'
              : `It is ${level}, and the same for everyone in the world.`}
          </p>
        </div>
      </header>
      {!solved &&
        (inGame ? (
          <p>
            You have a game open. <a href="#">Finish or leave it first</a>
          </p>
        ) : (
          <button type="button" className="primary big" disabled={starting} onClick={onPlay}>
            Play it
          </button>
        ))}
      {solved && <DailyCard record={solved} store={store} />}
      <Week day={day} games={games} />
    </main>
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
                date === day && <span className={styles.today}>today</span>
              )}
            </span>
          </li>
        ))}
      </ol>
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
    </section>
  );
}
