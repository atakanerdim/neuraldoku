import { formatPercent } from '../ui/labels';
import type { Comparison } from './analysis';
import styles from './Profile.module.css';

const SIZE = 300;
const at = (share: number) => share * SIZE;

export function CalibrationChart({ bins }: { bins: readonly Comparison[] }) {
  const judged = bins.filter((b) => b.verdict !== 'few');
  const missed = judged.filter((b) => b.verdict !== 'match').length;
  const summary =
    judged.length === 0
      ? 'There are too few attempts to judge yet.'
      : missed === 0
        ? 'It kept its word in every range with enough attempts.'
        : `It missed in ${missed} of the ${judged.length} ranges with enough attempts.`;

  return (
    <figure className={styles.panel}>
      <figcaption>
        <h2>Can you trust the model’s word?</h2>
        <p>
          When the model says 70%, does it happen 70% of the time? Across is what it said, up is
          what happened. A dot inside the pink band means it kept its word. {summary}
        </p>
      </figcaption>
      <svg
        viewBox={`-54 -16 ${SIZE + 82} ${SIZE + 44}`}
        role="img"
        aria-label={`What the model said versus what happened. ${summary}`}
      >
        <path d={`M0 0V${SIZE}H${SIZE}`} className={styles.axis} />
        <path d={`M0 ${SIZE}L${SIZE} 0`} className={styles.diagonal} />
        {[0, 0.5, 1].map((share) => (
          <g key={share} className={styles.axisText}>
            <text x={at(share)} y={SIZE + 20} textAnchor="middle">
              {formatPercent(share)}
            </text>
            {share > 0 && (
              <text x={-8} y={SIZE - at(share) + 5} textAnchor="end">
                {formatPercent(share)}
              </text>
            )}
          </g>
        ))}
        {bins.map((bin) => {
          const few = bin.verdict === 'few';
          const x = at(bin.expected);
          return (
            <g key={bin.expected}>
              <title>
                {`The model said ${formatPercent(bin.expected)}, it was ${formatPercent(bin.actual)} (${bin.attempts} attempts)`}
              </title>
              <rect
                x={x - 14}
                y={SIZE - at(bin.high) - 2}
                width="28"
                height={at(bin.high - bin.low) + 4}
                className={few ? styles.faintBand : styles.band}
              />
              <circle
                cx={x}
                cy={SIZE - at(bin.actual)}
                r="9"
                className={bin.verdict === 'match' ? styles.matchFill : styles.playerFill}
              />
            </g>
          );
        })}
      </svg>
      <details>
        <summary>See the numbers</summary>
        <table>
          <thead>
            <tr>
              <th scope="col">Model said</th>
              <th scope="col" className="number">
                Happened
              </th>
              <th scope="col" className="number">
                Attempts
              </th>
            </tr>
          </thead>
          <tbody>
            {bins.map((bin) => (
              <tr key={bin.expected}>
                <td>{formatPercent(bin.expected)}</td>
                <td className="number">{formatPercent(bin.actual)}</td>
                <td className="number">{bin.attempts}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
