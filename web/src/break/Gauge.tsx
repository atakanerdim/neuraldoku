import type { CSSProperties } from 'react';
import { Doku } from '../doku/Doku';
import { plural } from '../ui/words';
import styles from './Gauge.module.css';

export type Attempt = { left: number; steps: number; solved: boolean };

/** No puzzle with fewer digits has a single answer. */
const FEWEST = 17;

type Props = {
  /** Digits on the board now. */
  left: number;
  attempts: readonly Attempt[];
  /** Digits left in the best break against this network. */
  best: number | null;
};

/**
 * From many digits (easy for the network) to few (hard for it): where the board is now, and what
 * became of the visitor's attempts on this puzzle.
 */
export function Gauge({ left, attempts, best }: Props) {
  const most = Math.max(40, left, best ?? 0, ...attempts.map((a) => a.left));
  const at = (digits: number) => ({ '--at': (most - digits) / (most - FEWEST) }) as CSSProperties;
  // Several questions about the same number of digits: the last one counts.
  const latest = [...new Map(attempts.map((attempt) => [attempt.left, attempt])).values()];
  const ticks = [40, 35, 30, 25, 20].filter((digits) => digits <= most);
  return (
    <figure className={styles.gauge}>
      <figcaption>
        <b>{left}</b> digits left
      </figcaption>
      <div className={styles.line} aria-hidden="true">
        {ticks.map((digits) => (
          <span key={digits} className={styles.tick} style={at(digits)}>
            {digits}
          </span>
        ))}
        {latest.map(({ left: digits, solved }) => (
          <span key={digits} className={styles.head} style={at(digits)}>
            <Doku mood={solved ? 'glad' : 'sore'} look={{ x: 0, y: 0.4 }} />
          </span>
        ))}
        <span className={styles.now} style={at(left)} />
        {best !== null && (
          <span
            // On the head of the one it was won against, if that is still here.
            className={`${styles.best} ${latest.some((a) => a.left === best) ? styles.onHead : ''}`}
            style={at(best)}
          >
            <Flag />
          </span>
        )}
      </div>
      <p className={styles.ends} aria-hidden="true">
        <span>easy for it</span>
        <span>hard for it</span>
      </p>
      <p className={styles.record}>
        {best === null ? (
          'No break yet. The more digits you leave on the board, the better the break.'
        ) : (
          <>
            <Flag /> Your best break: {best} digits left
          </>
        )}
      </p>
      {attempts.length > 0 && (
        <ol className="unseen" aria-label="Your attempts on this puzzle">
          {attempts.map((attempt, i) => (
            <li key={i}>
              {attempt.left} digits left:{' '}
              {attempt.solved ? `solved in ${plural(attempt.steps, 'step')}` : 'wrong'}
            </li>
          ))}
        </ol>
      )}
    </figure>
  );
}

const Flag = () => (
  <svg viewBox="0 0 16 22" className={styles.flag} aria-hidden="true">
    <path d="M3 21V2" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
    <path d="M4 2.5h10.5l-3.2 4 3.2 4H4z" fill="var(--mint)" />
  </svg>
);
