import { useState, type PointerEvent } from 'react';
import { formatChance } from './format';
import styles from './Lab.module.css';
import type { Belief } from './playerModels';

const WIDTH = 360;
const HEIGHT = 160;
const LEFT = 44;
const RIGHT = 14;
/** Room above and below for the results, which sit at 100% and 0%. */
const EDGE = 14;
/** Short histories keep the same scale while the visitor adds to them. */
const MIN_ATTEMPTS = 12;

const y = (chance: number) => (1 - chance) * HEIGHT;

export function ResultMark({ success }: { success: boolean }) {
  return success ? (
    <circle r="5" className={styles.clean} />
  ) : (
    <path d="M-4 -4L4 4M4 -4L-4 4" className={styles.miss} />
  );
}

interface Props {
  /** The results so far. Attempts that are still to come are left out. */
  results: readonly boolean[];
  /** One more than there are results: the last one is about the next attempt. */
  yours: readonly Belief[];
  game: readonly Belief[];
  /** Attempts in the whole history, so that the scale stays put while it plays. */
  total: number;
}

export function BeliefChart({ results, yours, game, total }: Props) {
  const [hovered, setHovered] = useState<number | null>(null);
  const last = results.length;
  const at = Math.min(hovered ?? last, last);
  const steps = Math.max(total, MIN_ATTEMPTS);
  const x = (attempt: number) => 8 + (attempt / steps) * (WIDTH - 16);
  const points = (path: readonly Belief[], value: (belief: Belief) => number) =>
    path.map((belief, i) => `${x(i).toFixed(1)},${y(value(belief)).toFixed(1)}`).join(' ');

  const hover = (event: PointerEvent<SVGSVGElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const position = ((event.clientX - box.left) / box.width) * (WIDTH + LEFT + RIGHT) - LEFT;
    setHovered(Math.min(last, Math.max(0, Math.round(((position - 8) / (WIDTH - 16)) * steps))));
  };

  const series = [
    {
      name: 'success, your settings',
      path: yours,
      value: (belief: Belief) => belief.chance,
      className: styles.prediction,
    },
    ...(yours[0]!.known === null
      ? []
      : [
          {
            name: 'you know it, your settings',
            path: yours,
            value: (belief: Belief) => belief.known!,
            className: styles.knownLine,
          },
        ]),
    {
      name: 'success, the game’s settings',
      path: game,
      value: (belief: Belief) => belief.chance,
      className: styles.pinnedLine,
    },
  ];
  const ticks = Array.from({ length: steps + 1 }, (_, i) => i + 1).filter(
    (attempt) => attempt === 1 || attempt % (steps > 20 ? 10 : 5) === 0,
  );

  return (
    <figure className={styles.beliefs}>
      <figcaption>
        <strong>What the model expects</strong>
        <span>
          attempt {at + 1}
          {at === last ? ' (next)' : results[at] ? ': right' : ': miss'}
        </span>
      </figcaption>
      <svg
        viewBox={`${-LEFT} ${-EDGE} ${WIDTH + LEFT + RIGHT} ${HEIGHT + 2 * EDGE + 34}`}
        role="img"
        aria-label={`Expected chance of success before each attempt. It starts at ${formatChance(yours[0]!.chance)} and is ${formatChance(yours[last]!.chance)} after ${last} ${last === 1 ? 'attempt' : 'attempts'}.`}
        onPointerMove={hover}
        onPointerLeave={() => setHovered(null)}
      >
        {[0, 0.5, 1].map((share) => (
          <g key={share}>
            <line x2={WIDTH} y1={y(share)} y2={y(share)} className={styles.grid} />
            <text x={-8} y={y(share) + 4} textAnchor="end" className={styles.axisText}>
              {share * 100}%
            </text>
          </g>
        ))}
        {hovered !== null && (
          <line x1={x(at)} x2={x(at)} y2={HEIGHT} className={styles.crosshair} />
        )}
        {series.toReversed().map(({ name, path, value, className }) => (
          <polyline
            key={name}
            points={points(path, value)}
            className={`${styles.line} ${className}`}
          />
        ))}
        <circle cx={x(last)} cy={y(yours[last]!.chance)} r="6" className={styles.nextPoint} />
        {results.map((success, i) => (
          <g key={i} transform={`translate(${x(i)} ${y(Number(success))})`}>
            <ResultMark success={success} />
          </g>
        ))}
        {ticks.map((attempt) => (
          <text
            key={attempt}
            x={x(attempt - 1)}
            y={HEIGHT + EDGE + 14}
            textAnchor="middle"
            className={styles.axisText}
          >
            {attempt}
          </text>
        ))}
        <text x={WIDTH} y={HEIGHT + EDGE + 30} textAnchor="end" className={styles.axisText}>
          attempt →
        </text>
      </svg>
      <ul className={styles.readout}>
        {series.map(({ name, path, value, className }) => (
          <li key={name}>
            <svg width="18" height="8" aria-hidden="true">
              <line x2="18" y1="4" y2="4" className={`${styles.line} ${className}`} />
            </svg>
            <span>
              <strong>{formatChance(value(path[at]!))}</strong> {name}
            </span>
          </li>
        ))}
        {[true, false].map((success) => (
          <li key={String(success)}>
            <svg width="18" height="14" viewBox="-9 -7 18 14" aria-hidden="true">
              <ResultMark success={success} />
            </svg>
            {success ? 'right' : 'miss'}
          </li>
        ))}
      </ul>
    </figure>
  );
}
