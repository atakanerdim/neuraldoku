import { Doku } from '../doku/Doku';
import styles from './Track.module.css';

type Props = {
  /** Doku's range, in shares of the track. */
  low: number;
  high: number;
  /** Its single best guess: its face goes there. */
  guess?: number;
  /** What the player did. */
  actual: number;
  /** Too little data to judge by, so the range is only an outline. */
  unsure?: boolean;
  /** Thin lines across the track. */
  ticks?: readonly number[];
};

const at = (share: number) => `${share * 100}%`;

/**
 * What Doku expected as a bar, and what the player did as a tile: while the tile lies in the bar,
 * it was right. Hidden from screen readers, because the same numbers stand next to it as text.
 */
export function Track({ low, high, guess, actual, unsure, ticks = [] }: Props) {
  return (
    <span className={styles.track} aria-hidden="true">
      {ticks.map((share) => (
        <span key={share} className={styles.tick} style={{ left: at(share) }} />
      ))}
      <span
        className={unsure ? `${styles.range} ${styles.unsure}` : styles.range}
        style={{ left: at(low), width: at(high - low) }}
      />
      {guess !== undefined && (
        <span className={styles.guess} style={{ left: at(guess) }}>
          <Doku
            mood={actual < guess ? 'sore' : 'glad'}
            look={{ x: actual < guess ? -1 : 1, y: 0.1 }}
          />
        </span>
      )}
      <span className={styles.actual} style={{ left: at(actual) }} />
    </span>
  );
}
