import { DIGITS, digitsIn, has, ROWS } from '../engine/grid';
import type { Grid } from '../engine/grid';
import { cellName } from '../ui/labels';
import styles from './Boards.module.css';
import type { MindCheck } from './mind';

type Props = { givens: Grid; check: MindCheck };

/** The digits that the network counts as possible, as small marks in the empty cells. */
export function MindBoard({ givens, check: { known, wrong, dropped } }: Props) {
  const cellView = (cell: number) => {
    const given = givens[cell]!;
    const list = (name: string, mask: number) => mask && `${name}: ${digitsIn(mask).join(', ')}`;
    const label = [
      cellName(cell),
      given !== 0 && `${given}, given`,
      list('possible', known[cell]!),
      list('wrongly possible', wrong[cell]!),
      list('dropped', dropped[cell]!),
    ];
    const markClass = (digit: number) =>
      has(known[cell]!, digit)
        ? styles.known
        : has(wrong[cell]!, digit)
          ? styles.wrong
          : has(dropped[cell]!, digit)
            ? styles.dropped
            : undefined;
    return (
      <div
        key={cell}
        role="gridcell"
        aria-label={label.filter(Boolean).join(', ')}
        className={given === 0 ? `cell ${styles.answer}` : 'cell'}
      >
        {given !== 0 ? (
          given
        ) : (
          <span className="marks">
            {DIGITS.map((digit) => {
              const mark = markClass(digit);
              return (
                <span key={digit} className={mark}>
                  {mark && digit}
                </span>
              );
            })}
          </span>
        )}
      </div>
    );
  };

  return (
    <div className="board" role="grid" aria-label="Digits the network counts as possible">
      {ROWS.map((cells, row) => (
        <div className="board-row" role="row" key={row}>
          {cells.map(cellView)}
        </div>
      ))}
    </div>
  );
}
