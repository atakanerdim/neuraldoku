/** A small picture for every kind of move: which cells it looks at, and what is in them. */
import type { Technique } from '../engine/techniques';
import styles from './Glyph.module.css';

/** Positions are [column, row]. */
type Picture = {
  /** Columns and rows of the piece of board shown. */
  size: [number, number];
  /** The cells the move is about, and what is written in them. */
  key: [number, number, string][];
  /** Cells that are taken. */
  off?: [number, number][];
  /** Lines between cells: from, to. */
  links?: [number, number, number, number][];
};

const aroundTheMiddle: [number, number][] = [0, 1, 2].flatMap((x) =>
  [0, 1, 2].flatMap((y): [number, number][] => (x === 1 && y === 1 ? [] : [[x, y]])),
);

// prettier-ignore
const PICTURES: Record<Technique, Picture> = {
  'hidden-single': { size: [3, 3], key: [[1, 1, '5']], off: aroundTheMiddle },
  'naked-single': { size: [5, 5], key: [[2, 2, '9']], off: [[0, 2], [1, 2], [3, 2], [4, 2], [2, 0], [2, 1], [2, 3], [2, 4]] },
  'locked-candidates': { size: [5, 3], key: [[0, 1, '4'], [1, 1, '4']], links: [[1, 1, 4, 1]] },
  'naked-pair': { size: [4, 3], key: [[0, 1, '27'], [3, 1, '27']], links: [[0, 1, 3, 1]] },
  'hidden-pair': { size: [3, 3], key: [[0, 0, '38'], [2, 2, '38']], links: [[0, 0, 2, 2]] },
  'naked-triple': { size: [5, 3], key: [[0, 1, '12'], [2, 1, '23'], [4, 1, '13']], links: [[0, 1, 4, 1]] },
  'hidden-triple': { size: [3, 3], key: [[0, 0, '46'], [2, 0, '69'], [1, 2, '49']], links: [[0, 0, 2, 0], [2, 0, 1, 2], [1, 2, 0, 0]] },
  'x-wing': { size: [4, 4], key: [[0, 0, '7'], [3, 0, '7'], [0, 3, '7'], [3, 3, '7']], links: [[0, 0, 3, 0], [0, 3, 3, 3], [0, 0, 0, 3], [3, 0, 3, 3]] },
  'xy-wing': { size: [4, 4], key: [[0, 0, '12'], [3, 0, '13'], [0, 3, '23']], links: [[0, 0, 3, 0], [0, 0, 0, 3]] },
  swordfish: { size: [5, 5], key: [[0, 0, '2'], [2, 0, '2'], [2, 2, '2'], [4, 2, '2'], [0, 4, '2'], [4, 4, '2']], links: [[0, 0, 2, 0], [2, 2, 4, 2], [0, 4, 4, 4], [0, 0, 0, 4], [2, 0, 2, 2], [4, 2, 4, 4]] },
};

const CELL = 20;
const INSET = 1.2;
/** Small pictures are drawn larger, but not so much that they stop looking related. */
const SMALLEST = 3.8;

export function Glyph({ technique, className = '' }: { technique: Technique; className?: string }) {
  const { size, key, off = [], links = [] } = PICTURES[technique];
  const [columns, rows] = size;
  const side = Math.max(columns, rows, SMALLEST) * CELL + 4;
  const left = (columns * CELL - side) / 2;
  const top = (rows * CELL - side) / 2;
  const mid = (i: number) => (i + 0.5) * CELL;
  const square = (x: number, y: number) => ({
    x: x * CELL + INSET,
    y: y * CELL + INSET,
    width: CELL - 2 * INSET,
    height: CELL - 2 * INSET,
    rx: 3.6,
  });
  return (
    <svg
      className={`${styles.glyph} ${className}`}
      viewBox={`${left} ${top} ${side} ${side}`}
      aria-hidden="true"
    >
      {Array.from({ length: columns * rows }, (_, i) => {
        const [x, y] = [i % columns, Math.floor(i / columns)];
        const taken = off.some(([a, b]) => a === x && b === y);
        return <rect key={i} className={taken ? styles.off : styles.cell} {...square(x, y)} />;
      })}
      {links.map(([x1, y1, x2, y2]) => (
        <line
          key={`${x1}${y1}${x2}${y2}`}
          className={styles.link}
          x1={mid(x1)}
          y1={mid(y1)}
          x2={mid(x2)}
          y2={mid(y2)}
        />
      ))}
      {key.map(([x, y, text]) => (
        <g key={`${x}${y}`}>
          <rect className={styles.key} {...square(x, y)} />
          <text
            className={styles.text}
            x={mid(x)}
            y={mid(y)}
            dy="0.36em"
            textAnchor="middle"
            fontSize={text.length > 1 ? 10.5 : 14}
          >
            {text}
          </text>
        </g>
      ))}
    </svg>
  );
}
