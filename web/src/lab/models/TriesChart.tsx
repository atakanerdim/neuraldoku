import { useState } from 'react';
import type { PointerEvent } from 'react';
import type { ModelId } from '../../predict/types';
import { useSize } from '../../ui/motion';
import { MindFace, mindColors } from './minds';
import styles from './Playground.module.css';

const HEIGHT = 300;
/** Above 100% and below 0% lie the results: right at the top, missed at the bottom. */
const EDGE = 34;
const LEFT = 60;
const RIGHT = 52;
const FACE = 30;
/** Before the first layout, and where there is none. */
const USUAL_WIDTH = 640;
/** Short histories keep the same scale while the visitor adds to them. */
const FEWEST = 11;

const y = (chance: number) => EDGE + (1 - chance) * (HEIGHT - 2 * EDGE);

export type Line = {
  name: string;
  /** Whose line it is. */
  mind: ModelId;
  /** `game` is dashed, `known` is thin. */
  look?: 'game' | 'known';
  /** The chance before every try, and before the next one. */
  chances: readonly number[];
};

/** Moves faces apart that would cover each other. */
function spread(places: readonly number[]): number[] {
  const order = places.map((_, i) => i).sort((a, b) => places[a]! - places[b]!);
  const spots = [...places];
  for (let round = 0; round < 40; round++) {
    order.slice(1).forEach((i, k) => {
      const above = order[k]!;
      const lack = FACE + 1 - (spots[i]! - spots[above]!);
      if (lack <= 0) return;
      spots[above]! -= lack / 2;
      spots[i]! += lack / 2;
    });
  }
  return spots;
}

type Props = {
  results: readonly boolean[];
  lines: readonly Line[];
  /** Results in the whole history, so that the scale stays put while it plays. */
  total: number;
  label: string;
  /** Which try the pointer is on. */
  onAsk: (tried: number | null) => void;
};

/** What the models expected before each try, and how the try went. */
export function TriesChart({ results, lines, total, label, onAsk }: Props) {
  const [box, size] = useSize<HTMLDivElement>();
  const [asked, setAsked] = useState<number | null>(null);
  const width = size.width || USUAL_WIDTH;
  const steps = Math.max(total, FEWEST);
  const gap = (width - LEFT - RIGHT) / steps;
  const x = (tried: number) => LEFT + tried * gap;
  const last = results.length;
  const tile = Math.min(16, gap * 0.8);

  const ask = (event: PointerEvent) => {
    const { left } = event.currentTarget.getBoundingClientRect();
    const tried = Math.min(last, Math.max(0, Math.round((event.clientX - left - LEFT) / gap)));
    if (tried === asked) return;
    setAsked(tried);
    onAsk(tried);
  };
  const leave = () => {
    setAsked(null);
    onAsk(null);
  };

  const faces = lines.filter(({ look }) => !look);
  const spots = spread(faces.map(({ chances }) => y(chances.at(-1)!)));
  const every = steps > 20 ? 10 : 5;

  return (
    <div
      className={styles.chart}
      ref={box}
      onPointerMove={ask}
      onPointerDown={ask}
      onPointerLeave={leave}
    >
      <svg width={width} height={HEIGHT + 24} role="img" aria-label={label}>
        {[0, 0.5, 1].map((share) => (
          <g key={share}>
            <path d={`M${LEFT - 8} ${y(share)}H${width - RIGHT + 8}`} className={styles.grid} />
            <text x={LEFT - 14} y={y(share) + 5} textAnchor="end">
              {share * 100}%
            </text>
          </g>
        ))}
        <text x="0" y={EDGE / 2 + 1}>
          right
        </text>
        <text x="0" y={HEIGHT - EDGE / 2 + 9}>
          missed
        </text>
        {asked !== null && <path d={`M${x(asked)} 6V${HEIGHT - 6}`} className={styles.crosshair} />}
        {lines.toReversed().map(({ name, mind, look, chances }) => (
          <polyline
            key={name}
            points={chances.map((chance, i) => `${x(i)},${y(chance)}`).join(' ')}
            className={[styles.line, look && styles[look], mindColors(mind)]
              .filter(Boolean)
              .join(' ')}
          />
        ))}
        {results.map((success, i) => (
          <rect
            key={i}
            x={x(i) - tile / 2}
            y={(success ? EDGE / 2 - 4 : HEIGHT - EDGE / 2 + 4) - tile / 2}
            width={tile}
            height={tile}
            rx={tile * 0.28}
            className={success ? styles.right : styles.missed}
          />
        ))}
        {Array.from({ length: steps }, (_, i) => i + 1)
          .filter((tried) => tried === 1 || tried % every === 0)
          .map((tried) => (
            <text key={tried} x={x(tried - 1)} y={HEIGHT + 20} textAnchor="middle">
              {tried === 1 ? 'try 1' : tried}
            </text>
          ))}
      </svg>
      {faces.map(({ mind }, i) => (
        <span
          key={mind}
          className={styles.face}
          style={{ transform: `translate(${x(last) + 9}px, ${spots[i]! - FACE / 2}px)` }}
          aria-hidden="true"
        >
          <MindFace id={mind} />
        </span>
      ))}
    </div>
  );
}
