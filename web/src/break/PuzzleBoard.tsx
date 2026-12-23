import { useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { colOf, ROWS, rowOf } from '../engine/grid';
import type { Grid } from '../engine/grid';
import { ARROWS, cellName } from '../ui/labels';

type Props = {
  givens: Grid;
  /** Digits found to be needed for a single answer. */
  needed: ReadonlySet<number>;
  disabled: boolean;
  onPress: (cell: number) => void;
};

/** Pressing a digit takes it away; pressing an empty cell puts its digit back. */
export function PuzzleBoard({ givens, needed, disabled, onPress }: Props) {
  const grid = useRef<HTMLDivElement>(null);
  const [current, setCurrent] = useState(0);

  const onKeyDown = (event: KeyboardEvent) => {
    const arrow = ARROWS[event.key];
    if (!arrow) return;
    event.preventDefault();
    const row = (rowOf(current) + arrow[0] + 9) % 9;
    const column = (colOf(current) + arrow[1] + 9) % 9;
    grid.current?.querySelector<HTMLElement>(`[data-cell="${row * 9 + column}"]`)?.focus();
  };

  const cellView = (cell: number) => {
    const digit = givens[cell]!;
    const label = [
      cellName(cell),
      digit === 0 ? 'empty' : String(digit),
      needed.has(cell) && 'has to stay',
    ];
    return (
      <button
        key={cell}
        type="button"
        role="gridcell"
        data-cell={cell}
        tabIndex={cell === current ? 0 : -1}
        aria-disabled={disabled}
        aria-label={label.filter(Boolean).join(', ')}
        className={['cell', digit !== 0 && 'given', needed.has(cell) && 'same']
          .filter(Boolean)
          .join(' ')}
        onFocus={() => setCurrent(cell)}
        onClick={() => !disabled && onPress(cell)}
      >
        {digit !== 0 && digit}
      </button>
    );
  };

  return (
    <div className="board" role="grid" aria-label="Your puzzle" ref={grid} onKeyDown={onKeyDown}>
      {ROWS.map((cells, row) => (
        <div className="board-row" role="row" key={row}>
          {cells.map(cellView)}
        </div>
      ))}
    </div>
  );
}
