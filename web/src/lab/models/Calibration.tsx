import type { Comparison } from '../../profile/analysis';
import { formatPercent } from '../../ui/labels';
import { Track } from '../../ui/Track';
import { plural } from '../../ui/words';
import styles from './Opinions.module.css';

/** When it says 70%, does it happen 70% of the time? */
export function Calibration({ bins }: { bins: readonly Comparison[] }) {
  const judged = bins.filter(({ verdict }) => verdict !== 'few');
  const missed = judged.filter(({ verdict }) => verdict !== 'match').length;
  const summary =
    judged.length === 0
      ? 'It is too early to say.'
      : missed === 0
        ? 'So far it does, wherever there are enough moves to tell.'
        : `Not always: ${missed} of ${judged.length} times it was off by more than luck.`;

  return (
    <section aria-labelledby="word" className={styles.word}>
      <h3 id="word">Does it keep its word?</h3>
      <p>If it says 70%, it should happen 7 times in 10. {summary}</p>
      <ul>
        {bins.map(({ expected, low, high, actual, attempts, verdict }) => (
          <li key={expected}>
            <span>
              It said about <b>{formatPercent(expected)}</b>
            </span>
            <Track
              low={low}
              high={high}
              actual={actual}
              unsure={verdict === 'few'}
              ticks={[0, 0.5, 1]}
            />
            <span>
              and it was <b>{formatPercent(actual)}</b> of {plural(attempts, 'move')}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
