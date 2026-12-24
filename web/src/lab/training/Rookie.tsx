import type { CSSProperties } from 'react';
import { Doku } from '../../doku/Doku';
import type { Mood } from '../../doku/Doku';
import styles from './Training.module.css';

/** What the exam did to it. */
export type Health = 'growing' | 'flower' | 'wilted';

type Props = {
  mood: Mood;
  /** Where it looks; without it the eyes follow the pointer. */
  look?: { x: number; y: number };
  /** How much it has studied, from 0 to 1. */
  grown: number;
  health: Health;
};

/** A young Doku. The sprout on its head grows on the player's moves, so it has their color. */
export function Rookie({ mood, look, grown, health }: Props) {
  return (
    <span
      className={`${styles.rookie} ${styles[health]}`}
      style={{ '--grown': grown } as CSSProperties}
      aria-hidden="true"
    >
      <svg viewBox="0 0 120 104" className={styles.sprout}>
        <g className={styles.plant}>
          <path d="M60 104C61 88 59 78 60 62" className={styles.stem} />
          <path d="M60 80C32 84 12 70 8 42C38 38 58 52 60 80Z" className={styles.leftLeaf} />
          <path d="M60 72C62 42 84 28 112 30C110 58 90 74 60 72Z" className={styles.rightLeaf} />
          <g className={styles.petals}>
            {[0, 72, 144, 216, 288].map((angle) => (
              <rect
                key={angle}
                x="49"
                y="6"
                width="22"
                height="27"
                rx="9"
                transform={`rotate(${angle} 60 42)`}
              />
            ))}
            <circle cx="60" cy="42" r="9.5" />
          </g>
        </g>
      </svg>
      <Doku mood={mood} {...(look && { look })} />
    </span>
  );
}
