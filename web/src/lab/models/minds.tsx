/**
 * The player models as characters. The first three are the advisers in Doku's head: together they
 * make every guess in the game. The last one is there for comparison.
 */
import type { ReactNode } from 'react';
import { Doku } from '../../doku/Doku';
import type { Mood } from '../../doku/Doku';
import type { ModelId } from '../../predict/types';
import type { Person } from '../../profile/text';
import styles from './Minds.module.css';

type Mind = {
  name: string;
  /** What the kind of model is called in the literature. */
  proper: string;
  /** How it thinks, in one line. */
  idea: (person: Person) => string;
  mood: Mood;
  /** What it wears, in the measures of a face (doku/face.ts). */
  wears: ReactNode;
};

/** The vote is not one of them: it is what three of them say together. */
export type MindId = Exclude<ModelId, 'vote'>;

export const MINDS: Record<MindId, Mind> = {
  elo: {
    name: 'Scout',
    proper: 'Elo rating',
    idea: ({ them }) =>
      `Rates ${them} like a chess player. A surprise moves the rating a lot, an expected result hardly at all.`,
    mood: 'smug',
    wears: (
      <>
        <path d="M72 6C68-62 98-92 130-76q20 11 40 0c32-16 62 14 58 82Z" />
        <path d="M71-8C71-20 72-30 75-40H225C228-30 229-20 229-8Z" className={styles.band} />
        <ellipse cx="150" cy="4" rx="172" ry="19" />
      </>
    ),
  },
  bkt: {
    name: 'Detective',
    proper: 'Hidden Markov model',
    idea: ({ they }) =>
      `Believes ${they} either know a kind of move or do not, and works out which it is.`,
    mood: 'hmm',
    wears: (
      <>
        <path d="M290 92 344 152" className={styles.handle} />
        <circle cx="250" cy="52" r="53" className={styles.lens} />
      </>
    ),
  },
  markov: {
    name: 'Goldfish',
    proper: 'Markov chain',
    idea: ({ their }) =>
      `Remembers one thing about each kind of move: whether ${their} last try was right.`,
    mood: 'wow',
    wears: (
      <>
        <path d="M92 6C112-46 168-66 216-56c-12 20-14 42-8 62Z" />
        <path d="M296 160c22-38 46-60 76-66-12 42-12 90 0 132-30-6-54-28-76-66Z" />
      </>
    ),
  },
  baseline: {
    name: 'Sleeper',
    proper: 'Baseline',
    idea: ({ them }) => `Never looks at ${them}. It gives everyone the same numbers.`,
    mood: 'sleep',
    wears: (
      <>
        <path d="M22 4C64-84 190-104 292-50c42 22 62 62 58 108-22-40-48-56-80-54Z" />
        <rect x="6" y="-12" width="288" height="30" rx="15" className={styles.trim} />
        <circle cx="350" cy="66" r="23" className={styles.trim} />
      </>
    ),
  },
};

export const MIND_IDS = Object.keys(MINDS) as readonly MindId[];

/** Sets the colors of one of them: its face, its bars and its line in a chart. */
export const mindColors = (id: MindId) => styles[id]!;

export function MindFace({ id }: { id: MindId }) {
  return (
    <span className={`${styles.face} ${mindColors(id)}`}>
      <Doku mood={MINDS[id].mood} look={{ x: 0.2, y: 0.1 }} />
      <svg viewBox="-14 -14 328 336" aria-hidden="true" className={styles.wears}>
        {MINDS[id].wears}
      </svg>
    </span>
  );
}
