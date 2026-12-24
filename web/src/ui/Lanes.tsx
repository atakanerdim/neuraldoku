import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { filledAt } from '../game/race';
import type { Progress } from '../game/race';
import type { GameSession } from '../game/session';
import { clockOf } from '../league/game';
import { leadAt, rivalTime } from '../predict/rounds';
import styles from './GameScreen.module.css';
import { formatTime } from './labels';
import { plural } from './words';

/** The time the game has taken, read again every second. */
export function useClock(session: GameSession): number {
  const [, tick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(timer);
  }, []);
  return clockOf(session);
}

type LaneProps = {
  name: string;
  filled: number;
  total: number;
  className?: string;
  children: ReactNode;
};

const Lane = ({ name, filled, total, className = '', children }: LaneProps) => (
  <div className={`${styles.lane} ${className}`}>
    <span>{name}</span>
    <span className={styles.track}>
      <span className={styles.run} style={{ width: `${(filled / total) * 100}%` }}>
        {filled}
        <span className="unseen"> of {total}</span>
      </span>
    </span>
    {children}
  </div>
);

type Props = {
  session: GameSession;
  /** How Doku's side fills up; null in a game without its guess. */
  rival: Progress[] | null;
  filled: number;
  total: number;
};

/** Two lanes: how many digits the player has, and how many Doku has or expected by now. */
export function Lanes({ session, rival, filled, total }: Props) {
  const elapsed = useClock(session);
  const { race } = session.record;
  const its = rival ? filledAt(rival, elapsed) : 0;
  const itsTime = rivalTime(session.record);
  const isDone = itsTime !== null && elapsed >= itsTime;
  const lead = leadAt(session.record, rival, filled, elapsed);
  return (
    <section
      className={race ? `${styles.lanes} ${styles.race}` : styles.lanes}
      aria-label="You and Doku"
    >
      <Lane name="You" className={styles.you} filled={filled} total={total}>
        <time role="timer" aria-label="Time">
          {formatTime(elapsed)}
        </time>
      </Lane>
      {rival && itsTime !== null && (
        <>
          <Lane name="Doku" filled={its} total={total}>
            {/* In a race its time is not known before it is done. */}
            {race && !isDone ? <em>racing</em> : <time>{formatTime(itsTime)}</time>}
          </Lane>
          <p className={styles.lead}>
            {lead === null
              ? race
                ? 'Doku is done'
                : 'The time it gave you is up'
              : lead === 0
                ? 'Side by side'
                : lead > 0
                  ? `You are ${plural(lead, 'digit')} ahead`
                  : `Doku is ${plural(-lead, 'digit')} ahead`}
          </p>
          <p className="unseen" role="status">
            {isDone &&
              (race
                ? `Doku finished at ${formatTime(itsTime)}. Your game goes on.`
                : 'The time Doku gave you is up. Your game goes on.')}
          </p>
        </>
      )}
    </section>
  );
}
