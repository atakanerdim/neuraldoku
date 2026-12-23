import { useState, type PointerEvent } from 'react';
import { formatNumber } from './format';
import styles from './Lab.module.css';
import { MAX_EPOCHS, type EpochRecord } from './ml/training';

const WIDTH = 360;
const HEIGHT = 200;
const LEFT = 36;
const RIGHT = 14;

export interface PinnedRun {
  label: string;
  history: readonly EpochRecord[];
}

export function LossChart({
  history,
  pinned,
}: {
  history: readonly EpochRecord[];
  pinned: PinnedRun | null;
}) {
  const [hovered, setHovered] = useState<number | null>(null);
  const latest = history.length - 1;
  const epoch = hovered ?? latest;
  const top = 1.25 * Math.max(history[0]!.trainLoss, pinned?.history[0]?.trainLoss ?? 0, 0.1);
  const x = (e: number) => (e / MAX_EPOCHS) * WIDTH;
  // Values off the scale stay just above the plot, so a loss that blows up is seen leaving it.
  const y = (loss: number) => HEIGHT - Math.min(loss / top, 1.1) * HEIGHT;
  const points = (records: readonly EpochRecord[], key: keyof EpochRecord) =>
    records
      .map((record, e) => [e, record[key]] as const)
      .filter(([, loss]) => !Number.isNaN(loss))
      .map(([e, loss]) => `${x(e).toFixed(1)},${y(loss).toFixed(1)}`)
      .join(' ');

  const hover = (event: PointerEvent<SVGSVGElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const position = ((event.clientX - box.left) / box.width) * (WIDTH + LEFT + RIGHT) - LEFT;
    const last = Math.max(latest, (pinned?.history.length ?? 1) - 1);
    setHovered(Math.min(last, Math.max(0, Math.round((position / WIDTH) * MAX_EPOCHS))));
  };

  const series = [
    { name: 'training', records: history, key: 'trainLoss', className: styles.trainLine },
    {
      name: 'validation',
      records: history,
      key: 'validationLoss',
      className: styles.validationLine,
    },
    ...(pinned
      ? [
          {
            name: `pinned: ${pinned.label}`,
            records: pinned.history,
            key: 'trainLoss',
            className: styles.pinnedLine,
          } as const,
        ]
      : []),
  ] as const;

  return (
    <figure>
      <figcaption>
        <strong>Loss (error) curve</strong>
        <span>epoch {epoch}</span>
      </figcaption>
      <svg
        viewBox={`${-LEFT} -6 ${WIDTH + LEFT + RIGHT} ${HEIGHT + 38}`}
        role="img"
        aria-label="Loss by epoch"
        onPointerMove={hover}
        onPointerLeave={() => setHovered(null)}
      >
        <clipPath id="loss-clip">
          <rect y={-6} width={WIDTH + 6} height={HEIGHT + 6} />
        </clipPath>
        {[0, 0.5, 1].map((share) => (
          <g key={share}>
            <line x2={WIDTH} y1={y(share * top)} y2={y(share * top)} className={styles.grid} />
            <text x={-6} y={y(share * top) + 4} textAnchor="end" className={styles.axisText}>
              {formatNumber(Number((share * top).toPrecision(2)))}
            </text>
          </g>
        ))}
        <g clipPath="url(#loss-clip)">
          {series.toReversed().map(({ name, records, key, className }) => (
            <polyline
              key={name}
              points={points(records, key)}
              className={`${styles.line} ${className}`}
            />
          ))}
        </g>
        {hovered !== null && (
          <line x1={x(hovered)} x2={x(hovered)} y2={HEIGHT} className={styles.crosshair} />
        )}
        {[0, 100, 200].map((e) => (
          <text key={e} x={x(e)} y={HEIGHT + 14} textAnchor="middle" className={styles.axisText}>
            {e}
          </text>
        ))}
        <text x={WIDTH} y={HEIGHT + 29} textAnchor="end" className={styles.axisText}>
          epoch →
        </text>
      </svg>
      <ul className={styles.readout}>
        {series.map(({ name, records, key, className }) => {
          const record = records[epoch];
          return (
            <li key={name}>
              <svg width="18" height="8" aria-hidden="true">
                <line x2="18" y1="4" y2="4" className={`${styles.line} ${className}`} />
              </svg>
              <strong>{record ? formatNumber(record[key]) : '–'}</strong> {name}
            </li>
          );
        })}
      </ul>
    </figure>
  );
}
