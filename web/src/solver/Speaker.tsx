import type { ReactNode } from 'react';
import { Doku } from '../doku/Doku';
import type { Mood } from '../doku/Doku';
import styles from './Speaker.module.css';

type Props = {
  mood: Mood;
  /** The page has a larger Doku already, and that one goes along from page to page. */
  second?: boolean;
  /** While it talks at every step, a screen reader is left in peace. */
  quiet?: boolean;
  /** What it says. */
  children: ReactNode;
};

/** Doku at work on a board, and what it has to say about it. */
export function Speaker({ mood, second = false, quiet = false, children }: Props) {
  return (
    <div className={styles.speaker}>
      <Doku lead={!second} mood={mood} look={{ x: -0.5, y: 0.6 }} />
      <div role="status" aria-live={quiet ? 'off' : 'polite'} className={`paper ${styles.speech}`}>
        {children}
      </div>
    </div>
  );
}
