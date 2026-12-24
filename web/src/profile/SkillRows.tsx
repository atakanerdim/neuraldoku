import { Glyph } from '../ui/Glyph';
import { formatPercent } from '../ui/labels';
import { Track } from '../ui/Track';
import { MOVES, plural } from '../ui/words';
import type { SkillRow, Verdict } from './analysis';
import styles from './SkillRows.module.css';
import { usePerson } from './text';

const VERDICTS: Record<Verdict, string> = {
  match: 'As I expected',
  overrated: 'I expected too much',
  underrated: 'I expected too little',
  few: 'Too early to say',
};

/** For every kind of move: where the player's score should land if the model is right, and where it did. */
export function SkillRows({ rows }: { rows: readonly SkillRow[] }) {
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
          <strong>{MOVES[technique].name}</strong>
          <span
            className={verdict === 'overrated' || verdict === 'underrated' ? styles.wrong : 'soft'}
          >
            {VERDICTS[verdict]}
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
              I expected {Math.round(low * 100)} to {formatPercent(high)},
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
