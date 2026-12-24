import type { CSSProperties } from 'react';
import { DIGITS, ROWS } from '../engine/grid';
import type { Grid } from '../engine/grid';
import { cellName } from '../ui/labels';
import styles from './Boards.module.css';
import { brokenCells } from './thought';
import type { Thought } from './thought';

/** Below this probability a cell counts as unsure and its options are shown. */
const SURE = 0.8;
/** Digits below this probability are not shown in an unsure cell. */
const WORTH_SHOWING = 0.1;

type Props = { givens: Grid; thought: Thought | null; before: Thought | null };

export function ThoughtBoard({ givens, thought, before }: Props) {
  const broken = thought ? brokenCells(givens, thought.digits) : new Set<number>();
  const solved = !!thought && broken.size === 0;

  const cellView = (cell: number) => {
    const given = givens[cell]!;
    const digit = thought?.digits[cell] ?? given;
    const odds = thought?.probabilities[cell] ?? [];
    const unsure = !solved && given === 0 && !!thought && (odds[digit - 1] ?? 0) < SURE;
    const likely = unsure ? DIGITS.filter((d) => (odds[d - 1] ?? 0) >= WORTH_SHOWING) : [];
    const options = likely.length > 1 ? likely : [];
    // Its first guess turns every tile over, a later one only those it has changed.
    const changed = given === 0 && !!thought && before?.digits[cell] !== digit;
    const label = [
      cellName(cell),
      digit === 0 ? 'empty' : String(digit),
      given !== 0 && 'given',
      options.length > 0 && `unsure: ${options.join(', ')}`,
      broken.has(cell) && 'breaks a rule',
    ];
    return (
      <div
        // A new key starts the turn again.
        key={changed ? `${cell} ${digit}` : cell}
        role="gridcell"
        aria-label={label.filter(Boolean).join(', ')}
        className={[
          'cell',
          given === 0 ? !!thought && styles.answer : styles.given,
          broken.has(cell) && (given === 0 ? 'conflict' : styles.against),
          changed && styles.changed,
        ]
          .filter(Boolean)
          .join(' ')}
        style={{ '--turn': (cell * 37) % 81 } as CSSProperties}
      >
        {options.length > 0 ? (
          <span className={styles.options}>
            {options.map((d) => (
              <span key={d} style={{ '--odds': odds[d - 1] } as CSSProperties}>
                {d}
              </span>
            ))}
          </span>
        ) : (
          digit !== 0 && digit
        )}
      </div>
    );
  };

  return (
    <div
      className={solved ? 'board solved' : 'board'}
      role="grid"
      aria-label="The network’s answer so far"
    >
      {ROWS.map((cells, row) => (
        <div className="board-row" role="row" key={row} style={{ '--row': row } as CSSProperties}>
          {cells.map(cellView)}
        </div>
      ))}
    </div>
  );
}
