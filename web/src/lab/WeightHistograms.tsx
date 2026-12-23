import { formatNumber } from './format';
import styles from './Lab.module.css';
import { layerSlices } from './ml/network';
import type { TrainingRun } from './ml/training';

const WIDTH = 170;
const HEIGHT = 80;
const BINS = 17;

function countBins(weights: Float64Array, reach: number): number[] {
  const counts = new Array<number>(BINS).fill(0);
  for (const weight of weights) {
    const bin = Math.floor(((weight + reach) / (2 * reach)) * BINS);
    counts[Math.min(BINS - 1, Math.max(0, bin))]! += 1;
  }
  return counts;
}

function deviation(weights: Float64Array): number {
  const mean = weights.reduce((sum, w) => sum + w, 0) / weights.length;
  return Math.sqrt(weights.reduce((sum, w) => sum + (w - mean) ** 2, 0) / weights.length);
}

export function WeightHistograms({ run }: { run: TrainingRun }) {
  const { sizes, params } = run.network;
  const layers = layerSlices(sizes);
  return (
    <figure>
      <figcaption>
        <strong>Distribution of the weights</strong>
        <span className={styles.keys}>
          <svg width="12" height="10" aria-hidden="true">
            <rect width="12" height="10" className={styles.bar} />
          </svg>
          now
          <svg width="18" height="8" aria-hidden="true">
            <line x2="18" y1="4" y2="4" className={`${styles.line} ${styles.initialLine}`} />
          </svg>
          start
        </span>
      </figcaption>
      <div className={styles.histograms}>
        {layers.map(({ weights, biases }, l) => {
          const current = params.slice(weights, biases);
          const name = l === layers.length - 1 ? 'Output layer' : `Hidden layer ${l + 1}`;
          if (!current.every(Number.isFinite)) {
            return <p key={name}>{name}: the weights went to infinity.</p>;
          }
          const initial = run.initialParams.slice(weights, biases);
          const largest = [...current, ...initial].reduce((a, w) => Math.max(a, Math.abs(w)), 0);
          const reach = Math.max(1, 1.05 * largest);
          const now = countBins(current, reach);
          const before = countBins(initial, reach);
          const highest = Math.max(...now, ...before);
          const width = WIDTH / BINS;
          const y = (count: number) => HEIGHT - (count / highest) * HEIGHT;
          return (
            <div key={name}>
              <span>
                {name} ({current.length})
              </span>
              <svg
                viewBox={`-2 -4 ${WIDTH + 4} ${HEIGHT + 20}`}
                role="img"
                aria-label={`${name}: ${current.length} weights, standard deviation ${formatNumber(deviation(current))}`}
              >
                {now.map((count, i) => (
                  <rect
                    key={i}
                    x={i * width + 1}
                    y={y(count)}
                    width={width - 2}
                    height={HEIGHT - y(count)}
                    className={styles.bar}
                  />
                ))}
                <path
                  d={`M0,${HEIGHT}${before.map((count, i) => `V${y(count)}H${(i + 1) * width}`).join('')}V${HEIGHT}`}
                  className={`${styles.line} ${styles.initialLine}`}
                />
                <line x2={WIDTH} y1={HEIGHT} y2={HEIGHT} className={styles.grid} />
                <g className={styles.axisText}>
                  <text y={HEIGHT + 13}>{formatNumber(-reach)}</text>
                  <text x={WIDTH / 2} y={HEIGHT + 13} textAnchor="middle">
                    0
                  </text>
                  <text x={WIDTH} y={HEIGHT + 13} textAnchor="end">
                    {formatNumber(reach)}
                  </text>
                </g>
              </svg>
              <small>standard deviation {formatNumber(deviation(current))}</small>
            </div>
          );
        })}
      </div>
    </figure>
  );
}
