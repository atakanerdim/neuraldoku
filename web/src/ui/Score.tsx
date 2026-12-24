import type { Round } from '../predict/rounds';
import styles from './Score.module.css';

/** How many of the latest rounds are drawn. */
const SHOWN = 8;

/** Who won each round, as tiles in the colors of the two sides. */
export function ScoreTiles({ rounds }: { rounds: readonly Round[] }) {
  return (
    <span className={styles.tiles} aria-hidden="true">
      {rounds.slice(-SHOWN).map(({ game, won }) => (
        <i key={game.id} className={won ? styles.won : undefined} />
      ))}
    </span>
  );
}
