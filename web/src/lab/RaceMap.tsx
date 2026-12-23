import { OPTIMIZER_LABELS } from './controls';
import { formatNumber } from './format';
import styles from './Lab.module.css';
import type { OptimizerId } from './ml/optimizers';
import type { Point, Race } from './ml/race';

const SIZE = 440;
const MARGIN = 34;
/** How far the map reaches from the best point in each direction (in parameter units). */
const REACH = 7;
const CONTOURS = [512, 256, 128, 64, 32, 16, 8, 4, 2, 1, 0.5, 0.25];

const MARK_PATHS: Record<OptimizerId, string> = {
  sgd: 'M-5,0a5,5 0 1,0 10,0a5,5 0 1,0 -10,0',
  momentum: 'M-5,-5H5V5H-5Z',
  rmsprop: 'M0,-6L6,5H-6Z',
  adam: 'M0,-7L7,0L0,7L-7,0Z',
};

/** A racer's mark, which can be told apart without its color. */
export function RacerMark({ id }: { id: OptimizerId }) {
  return <path d={MARK_PATHS[id]} className={`${styles.racerMark} ${styles[id]}`} />;
}

export function RaceMap({ race, visible }: { race: Race; visible: readonly OptimizerId[] }) {
  const { surface, racers } = race;
  const [bestWeight, bestBias] = surface.best;
  const scale = SIZE / (2 * REACH);
  const x = (weight: number) => SIZE / 2 + (weight - bestWeight) * scale;
  const y = (bias: number) => SIZE / 2 - (bias - bestBias) * scale;
  const [steep, flat] = surface.eigenvalues;
  const [direction] = surface.eigenvectors;
  const angle = (-Math.atan2(direction[1], direction[0]) * 180) / Math.PI;
  const shown = racers.filter((racer) => visible.includes(racer.id));
  const ticks = [-5, 0, 5];

  return (
    <svg
      viewBox={`${-MARGIN} 0 ${SIZE + MARGIN} ${SIZE + MARGIN}`}
      role="img"
      aria-label="Error map and the paths of the optimizers. See the table for the numbers."
    >
      <clipPath id="race-clip">
        <rect width={SIZE} height={SIZE} />
      </clipPath>
      <g clipPath="url(#race-clip)">
        <rect width={SIZE} height={SIZE} className={styles.plotBackground} />
        {CONTOURS.map((level) => (
          <ellipse
            key={level}
            rx={Math.sqrt(level / steep) * scale}
            ry={Math.sqrt(level / flat) * scale}
            transform={`translate(${SIZE / 2} ${SIZE / 2}) rotate(${angle})`}
            className={styles.contour}
          />
        ))}
        {shown.map((racer) => (
          <polyline
            key={racer.id}
            points={racer.path
              .filter((point: Point) => point.every(Number.isFinite))
              .map(([w, b]) => `${x(w).toFixed(1)},${y(b).toFixed(1)}`)
              .join(' ')}
            className={`${styles.line} ${styles[racer.id]}`}
          />
        ))}
        <path
          d={`M${SIZE / 2 - 6},${SIZE / 2}h12m-6,-6v12`}
          className={styles.target}
          aria-hidden="true"
        />
        {shown
          .filter((racer) => !racer.diverged)
          .map((racer) => {
            const [w, b] = racer.path.at(-1)!;
            return (
              <g key={racer.id} transform={`translate(${x(w)} ${y(b)})`}>
                <title>{OPTIMIZER_LABELS[racer.id]}</title>
                <RacerMark id={racer.id} />
              </g>
            );
          })}
      </g>
      <text x={SIZE / 2 + 10} y={SIZE / 2 - 10} className={styles.mapLabel}>
        best point
      </text>
      {ticks.map((offset) => (
        <g key={offset} className={styles.axisText}>
          <text x={x(bestWeight + offset)} y={SIZE + 14} textAnchor="middle">
            {formatNumber(Number((bestWeight + offset).toFixed(1)))}
          </text>
          <text x={-6} y={y(bestBias + offset) + 4} textAnchor="end">
            {formatNumber(Number((bestBias + offset).toFixed(1)))}
          </text>
        </g>
      ))}
      <text x={SIZE} y={SIZE + 30} textAnchor="end" className={styles.axisText}>
        weight →
      </text>
      <text x={8} y={16} className={styles.axisText}>
        ↑ bias
      </text>
    </svg>
  );
}
