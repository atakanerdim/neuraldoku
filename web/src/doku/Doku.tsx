/** Doku, the rival: one box of a sudoku with a face. The face lies across its nine tiles. */
import { useEffect, useId, useRef } from 'react';
import type { CSSProperties } from 'react';
import styles from './Doku.module.css';

export type Mood = 'calm' | 'smug' | 'glad' | 'wow' | 'hmm' | 'sleep' | 'sore';

type Face = {
  /** How far the lids are down, from 0 to 1, and how much they slant towards the nose. */
  lid: number;
  slant?: number;
  /** Sizes of the eyes and the pupils; 1 is normal. */
  eye?: number;
  pupil?: number;
  /** A path across the three tiles at the bottom: a line, or a shape if the mouth is open. */
  mouth: string;
  open?: boolean;
};

const FACES: Record<Mood, Face> = {
  calm: { lid: 0.1, mouth: 'M66 240Q150 286 234 240' },
  smug: { lid: 0.44, mouth: 'M84 258Q176 282 236 222' },
  glad: {
    lid: 0,
    eye: 1.04,
    pupil: 1.16,
    mouth: 'M58 224H242Q236 286 150 286T58 224Z',
    open: true,
  },
  wow: { lid: 0, eye: 1.16, pupil: 0.62, mouth: 'M150 218a27 31 0 1 1-.1 0Z', open: true },
  hmm: { lid: 0.26, mouth: 'M96 252Q122 236 150 252T206 250' },
  sleep: { lid: 1, mouth: 'M136 252Q150 262 164 252' },
  sore: { lid: 0.3, slant: 15, pupil: 0.94, mouth: 'M74 268Q150 220 226 268' },
};

const TILE = 94;
const at = (i: number) => 3 + i * 100;
/** Center of a tile, along either axis. */
const mid = (i: number) => at(i) + TILE / 2;

type Props = {
  mood?: Mood;
  /** Where it looks, from -1 to 1 each way. Without it the eyes follow the pointer. */
  look?: { x: number; y: number };
  /** Every new number makes the tiles jump apart once. */
  jumps?: number;
  /** Only the row of tiles with the eyes. */
  brow?: boolean;
  className?: string;
};

export function Doku({ mood = 'calm', look, jumps = 0, brow = false, className = '' }: Props) {
  const id = useId();
  const svg = useRef<SVGSVGElement>(null);
  const follows = !look;

  useEffect(() => {
    if (!follows) return;
    const watch = ({ clientX, clientY }: PointerEvent) => {
      const box = svg.current?.getBoundingClientRect();
      if (!box?.width) return;
      const dx = clientX - (box.left + box.width / 2);
      const dy = clientY - (box.top + box.height / 6);
      const distance = Math.hypot(dx, dy) || 1;
      const turn = Math.min(1, distance / (box.width * 0.7)) / distance;
      svg.current?.style.setProperty('--gaze-x', String(dx * turn));
      svg.current?.style.setProperty('--gaze-y', String(dy * turn));
    };
    window.addEventListener('pointermove', watch, { passive: true });
    window.addEventListener('pointerdown', watch, { passive: true });
    return () => {
      window.removeEventListener('pointermove', watch);
      window.removeEventListener('pointerdown', watch);
    };
  }, [follows]);

  const { lid, slant = 0, eye = 1, pupil = 1, mouth, open } = FACES[mood];

  const eyeOn = (column: number) => (
    <g clipPath={`url(#${id}eye${column})`}>
      <circle className={styles.white} cx={mid(column)} cy={mid(0) + 2} r={35 * eye} />
      <g className={styles.pupil}>
        <circle className={styles.ink} cx={mid(column)} cy={mid(0) + 2} r={18.5 * pupil} />
        <circle
          className={styles.white}
          cx={mid(column) - 7 * pupil}
          cy={mid(0) + 2 - 7 * pupil}
          r={5.5 * pupil}
        />
      </g>
      <g className={styles.lid} style={{ transform: `translateY(${(lid - 1) * 74}px)` }}>
        <g className={styles.blink}>
          <rect
            className={styles.cover}
            x={at(column) - 20}
            y={at(0) - 60}
            width="134"
            height="146"
            transform={`rotate(${column === 0 ? slant : -slant} ${mid(column)} ${at(0) + 86})`}
          />
          <path className={styles.lash} d={`M${at(column) + 22} ${at(0) + 54}q25 17 50 0`} />
        </g>
      </g>
    </g>
  );

  const tile = (i: number) => {
    const [column, row] = [i % 3, Math.floor(i / 3)];
    const box = { width: TILE, height: TILE, rx: 20 };
    return (
      <g
        key={i}
        className={styles.tile}
        style={{ '--dx': column - 1, '--dy': row - 1, '--i': i } as CSSProperties}
      >
        <rect className={styles.edge} x={at(column)} y={at(row) + 9} {...box} />
        <rect className={styles.top} x={at(column)} y={at(row)} {...box} />
        {row === 0 && column !== 1 && eyeOn(column)}
        {row === 1 && column !== 1 && (
          <circle className={styles.cheek} cx={mid(column)} cy={mid(1) + 3} r="19" />
        )}
        {row === 2 && (
          <g clipPath={`url(#${id}mouth${column})`}>
            <path className={open ? styles.open : styles.mouth} d={mouth} />
            {mood === 'glad' && (
              <ellipse className={styles.tongue} cx="150" cy="284" rx="46" ry="20" />
            )}
          </g>
        )}
      </g>
    );
  };

  return (
    <svg
      ref={svg}
      className={[
        styles.doku,
        styles[mood],
        mood === 'sleep' && styles.closed,
        (mood === 'glad' || mood === 'wow') && styles.warm,
        className,
      ]
        .filter(Boolean)
        .join(' ')}
      viewBox={brow ? '3 0 294 112' : '-14 -14 328 336'}
      aria-hidden="true"
      style={look && ({ '--gaze-x': look.x, '--gaze-y': look.y } as CSSProperties)}
    >
      <defs>
        {[0, 1, 2].map((column) => (
          <clipPath key={column} id={`${id}mouth${column}`}>
            <rect x={at(column)} y={at(2)} width={TILE} height={TILE} rx="20" />
          </clipPath>
        ))}
        {[0, 2].map((column) => (
          <clipPath key={column} id={`${id}eye${column}`}>
            <circle cx={mid(column)} cy={mid(0) + 2} r={35 * eye} />
          </clipPath>
        ))}
      </defs>
      {/* A new key starts the jump again. */}
      <g key={jumps} className={jumps > 0 ? styles.jump : undefined}>
        {Array.from({ length: brow ? 3 : 9 }, (_, i) => tile(i))}
      </g>
    </svg>
  );
}
