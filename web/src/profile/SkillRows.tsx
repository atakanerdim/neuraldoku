import { Glyph } from '../ui/Glyph';
import { formatPercent } from '../ui/labels';
import { Track } from '../ui/Track';
import { MOVES, plural } from '../ui/words';
import type { SkillRow, Verdict } from './analysis';
import styles from './SkillRows.module.css';
import { usePerson } from './text';

/** Who speaks: Doku about itself, or the page about a model. */
type Voice = 'I' | 'it';

const VERDICTS: Record<Voice, Record<Verdict, string>> = {
  I: {
    match: 'As I expected',
    overrated: 'I expected too much',
    underrated: 'I expected too little',
    few: 'Too early to say',
  },
  it: {
    match: 'As it expected',
    overrated: 'It expected too much',
    underrated: 'It expected too little',
    few: 'Too early to say',
  },
};

type Props = { rows: readonly SkillRow[]; voice?: Voice };

/**
 * For every kind of move: where the player's score should land if the model is right, and where it
 * did. Kinds with too few moves to judge are one tap away.
 */
export function SkillRows({ rows, voice = 'I' }: Props) {
  const early = rows.filter(({ verdict }) => verdict === 'few');
  const judged = rows.filter(({ verdict }) => verdict !== 'few');
  return (
    <>
      {judged.length > 0 && <Rows rows={judged} voice={voice} />}
      {early.length > 0 && (
        <details>
          <summary>
            Too early to say: {plural(early.length, 'kind of move', 'kinds of moves')}
          </summary>
          <p className={styles.early}>
            With so few moves the bar is wide, because luck plays a big part.
          </p>
          <Rows rows={early} voice={voice} />
        </details>
      )}
    </>
  );
}

function Rows({ rows, voice }: Required<Props>) {
  const { they } = usePerson();
  return (
    <ul className={styles.rows}>
      <li className={styles.axis} aria-hidden="true">
        <span>never</span>
        <span>half</span>
        <span>always</span>
      </li>
      {rows.map(({ technique, low, high, actual, attempts, verdict }) => (
        <li key={technique} className={styles.row}>
          <Glyph technique={technique} />
          <span className={styles.head}>
            <strong>{MOVES[technique].name}</strong>{' '}
            <span
              className={
                verdict === 'overrated' || verdict === 'underrated' ? styles.wrong : 'soft'
              }
            >
              {VERDICTS[voice][verdict]}
            </span>
          </span>
          <Track
            low={low}
            high={high}
            actual={actual}
            unsure={verdict === 'few'}
            ticks={[0, 0.5, 1]}
          />
          <span className={styles.numbers}>
            <span>
              {voice === 'I' ? 'I' : 'It'} expected {Math.round(low * 100)} to {formatPercent(high)}
              ,
            </span>{' '}
            <span>
              {they} got {formatPercent(actual)} of {plural(attempts, 'move')}
            </span>
          </span>
        </li>
      ))}
    </ul>
  );
}
