import { plural } from '../../ui/words';
import { formatNumber } from '../format';
import { layerSlices } from '../ml/network';
import type { TrainingRun } from '../ml/training';
import styles from './Training.module.css';

const WIDTH = 240;
const HEIGHT = 84;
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

/** How the weights are spread, layer by layer, now and before the first step. */
export function WeightHistograms({ run }: { run: TrainingRun }) {
  const { sizes, params } = run.network;
  const layers = layerSlices(sizes);
  return (
    <figure className={styles.weights}>
      <figcaption>
        <h3>How its weights are spread</h3>
        <p className="key">
          <span>
            <i />
            now
          </span>
          <span>
            <i className={styles.beforeKey} />
            before the first step
          </span>
        </p>
      </figcaption>
      <ul>
        {layers.map(({ weights, biases }, l) => {
          const current = params.slice(weights, biases);
          const name = l === layers.length - 1 ? 'Output layer' : `Hidden layer ${l + 1}`;
          if (!current.every(Number.isFinite)) {
            return <li key={name}>{name}: its weights went off to infinity.</li>;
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
            <li key={name}>
              <b>{name}</b>
              <svg
                viewBox={`-2 -4 ${WIDTH + 4} ${HEIGHT + 26}`}
                role="img"
                aria-label={`${name}: ${plural(current.length, 'weight')}, standard deviation ${formatNumber(deviation(current))}`}
              >
                {now.map((count, i) => (
                  <rect
                    key={i}
                    x={i * width + 1}
                    y={y(count)}
                    width={width - 2}
                    height={HEIGHT - y(count)}
                    rx={Math.min(3, (HEIGHT - y(count)) / 2)}
                    className={styles.bar}
                  />
                ))}
                <path
                  d={`M0,${HEIGHT}${before.map((count, i) => `V${y(count)}H${(i + 1) * width}`).join('')}V${HEIGHT}`}
                  className={styles.before}
                />
                <text y={HEIGHT + 18}>{formatNumber(-reach)}</text>
                <text x={WIDTH / 2} y={HEIGHT + 18} textAnchor="middle">
                  0
                </text>
                <text x={WIDTH} y={HEIGHT + 18} textAnchor="end">
                  {formatNumber(reach)}
                </text>
              </svg>
              <small>
                {plural(current.length, 'weight')}, standard deviation{' '}
                {formatNumber(deviation(current))}
              </small>
            </li>
          );
        })}
      </ul>
    </figure>
  );
}
