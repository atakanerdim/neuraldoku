import { useState } from 'react';
import type { PointerEvent } from 'react';
import { useSize } from '../../ui/motion';
import { formatNumber } from '../format';
import { MAX_EPOCHS } from '../ml/training';
import type { EpochRecord } from '../ml/training';
import styles from './Training.module.css';

const HEIGHT = 180;
const LEFT = 44;
const RIGHT = 12;
const TOP = 10;
const BOTTOM = 26;
const USUAL_WIDTH = 480;

/** The next number that is easy to read and to halve: 1.7 becomes 2. */
function roundUp(value: number): number {
  const power = 10 ** Math.floor(Math.log10(value));
  return power * [1, 1.5, 2, 3, 4, 6, 8, 10].find((n) => n * power >= value)!;
}

type Twin = {
  label: string;
  history: readonly EpochRecord[];
};

/** How wrong the guesses are after each pass over the examples. */
export function LossChart({
  history,
  twin,
}: {
  history: readonly EpochRecord[];
  twin: Twin | null;
}) {
  const [box, size] = useSize<HTMLDivElement>();
  const [asked, setAsked] = useState<number | null>(null);
  const width = (size.width || USUAL_WIDTH) - LEFT - RIGHT;
  const latest = history.length - 1;
  const epoch = asked ?? latest;
  const starts = [history[0]!.trainLoss, twin?.history[0]?.trainLoss ?? 0, 0.1];
  const top = roundUp(1.05 * Math.max(...starts));
  // Most of it happens in the first few passes, so they get most of the room.
  const x = (e: number) => (Math.log1p(e) / Math.log1p(MAX_EPOCHS)) * width;
  // Under a narrow chart some of the labels would run into their neighbors.
  const ticks = [0, 1, 5, 20, 60, MAX_EPOCHS].filter(
    (e) => width > (e === 1 ? 310 : e === 20 ? 200 : e === 60 ? 390 : 0),
  );
  // Values off the scale stay just above the plot, so a loss that blows up is seen leaving it.
  const y = (loss: number) => HEIGHT - Math.min(loss / top, 1.1) * HEIGHT;
  const points = (records: readonly EpochRecord[], key: keyof EpochRecord) =>
    records
      .map((record, e) => [e, record[key]] as const)
      .filter(([, loss]) => !Number.isNaN(loss))
      .map(([e, loss]) => `${x(e).toFixed(1)},${y(loss).toFixed(1)}`)
      .join(' ');

  const ask = (event: PointerEvent<SVGSVGElement>) => {
    const { left } = event.currentTarget.getBoundingClientRect();
    const last = Math.max(latest, (twin?.history.length ?? 1) - 1);
    const share = (event.clientX - left - LEFT) / width;
    const passes = Math.expm1(share * Math.log1p(MAX_EPOCHS));
    setAsked(Math.min(last, Math.max(0, Math.round(passes))));
  };

  const series = [
    { name: 'what it studies', records: history, key: 'trainLoss', className: styles.studyLine },
    {
      name: 'exam',
      records: history,
      key: 'validationLoss',
      className: styles.examLine,
    },
    ...(twin
      ? [
          {
            name: `the twin (${twin.label})`,
            records: twin.history,
            key: 'trainLoss',
            className: styles.twinLoss,
          } as const,
        ]
      : []),
  ] as const;

  return (
    <figure ref={box}>
      <svg
        width={width + LEFT + RIGHT}
        height={HEIGHT + TOP + BOTTOM}
        role="img"
        aria-label={`Error after each of ${latest} passes over the examples, now ${formatNumber(history.at(-1)!.trainLoss)}`}
        onPointerMove={ask}
        onPointerDown={ask}
        onPointerLeave={() => setAsked(null)}
        className={styles.loss}
      >
        <g transform={`translate(${LEFT} ${TOP})`}>
          <clipPath id="loss-clip">
            <rect y={-TOP} width={width + 6} height={HEIGHT + TOP + 2} />
          </clipPath>
          {[0, 0.5, 1].map((share) => (
            <g key={share}>
              <line x2={width} y1={y(share * top)} y2={y(share * top)} className={styles.grid} />
              <text x={-8} y={y(share * top) + 5} textAnchor="end">
                {formatNumber(share * top)}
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
          {asked !== null && (
            <line x1={x(asked)} x2={x(asked)} y2={HEIGHT} className={styles.crosshair} />
          )}
          {ticks.map((e) => (
            <text
              key={e}
              className={e > 0 && e < MAX_EPOCHS ? styles.between : undefined}
              x={x(e)}
              y={HEIGHT + 20}
              textAnchor={e === 0 ? 'start' : e === MAX_EPOCHS ? 'end' : 'middle'}
            >
              {e === 0 ? 'start' : e === MAX_EPOCHS ? `${e} passes` : e}
            </text>
          ))}
        </g>
      </svg>
      <figcaption>
        <ul className={styles.readout}>
          {series.map(({ name, records, key, className }) => {
            const record = records[epoch];
            return (
              <li key={name}>
                <svg width="26" height="8" aria-hidden="true">
                  <line x1="2" x2="24" y1="4" y2="4" className={`${styles.line} ${className}`} />
                </svg>
                <b>{record ? formatNumber(record[key]) : 'none'}</b> {name}
              </li>
            );
          })}
        </ul>
      </figcaption>
    </figure>
  );
}
