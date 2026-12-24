/** The player models as characters. In the game, Doku also listens to two of the others. */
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
};

/** The vote is not one of them: it is what three of them say together. */
export type MindId = Exclude<ModelId, 'vote'>;

export const MINDS: Record<MindId, Mind> = {
  elo: {
    name: 'Doku',
    proper: 'Elo rating',
    idea: ({ them }) =>
      `Rates ${them} like a chess player. A surprise moves the rating a lot, an expected result hardly at all.`,
    mood: 'smug',
  },
  bkt: {
    name: 'Detective',
    proper: 'Hidden Markov model',
    idea: ({ they }) =>
      `Believes ${they} either know a kind of move or do not, and works out which it is.`,
    mood: 'hmm',
  },
  markov: {
    name: 'Goldfish',
    proper: 'Markov chain',
    idea: ({ their }) =>
      `Remembers one thing about each kind of move: whether ${their} last try was right.`,
    mood: 'wow',
  },
  baseline: {
    name: 'Sleeper',
    proper: 'Baseline',
    idea: ({ them }) => `Never looks at ${them}. It gives everyone the same numbers.`,
    mood: 'sleep',
  },
};

export const MIND_IDS = Object.keys(MINDS) as readonly MindId[];

/** Sets the colors of one of them: its face, its bars and its line in a chart. */
export const mindColors = (id: MindId) => styles[id]!;

export function MindFace({ id }: { id: MindId }) {
  return (
    <span className={`${styles.face} ${mindColors(id)}`}>
      <Doku mood={MINDS[id].mood} look={{ x: 0.2, y: 0.1 }} />
    </span>
  );
}
