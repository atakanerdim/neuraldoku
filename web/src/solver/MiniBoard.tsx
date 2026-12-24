import { memo } from 'react';
import { CELLS, colOf, rowOf } from '../engine/grid';
import type { Grid } from '../engine/grid';
import styles from './MiniBoard.module.css';

type Props = {
  givens: Grid;
  /** The network's answer to it; without one the empty cells stay empty. */
  digits?: Grid;
  broken?: ReadonlySet<number>;
};

/** A whole board at the size of a stamp: colors instead of digits. */
export const MiniBoard = memo(function MiniBoard({ givens, digits, broken }: Props) {
  // A little more room around the boxes, as on the real board.
  const at = (index: number) => 0.5 + index * 3 + Math.floor(index / 3);
  return (
    <svg viewBox="0 0 30 30" className={styles.board} aria-hidden="true">
      {CELLS.map((cell) => {
        const kind = broken?.has(cell)
          ? styles.broken
          : givens[cell] !== 0
            ? styles.given
            : digits
              ? styles.answer
              : styles.empty;
        return (
          <rect
            key={cell}
            x={at(colOf(cell))}
            y={at(rowOf(cell))}
            width="2.6"
            height="2.6"
            rx="0.6"
            className={kind}
          />
        );
      })}
    </svg>
  );
});
