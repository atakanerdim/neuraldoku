import { DIGITS, ROWS } from '../engine/grid';
import type { Grid } from '../engine/grid';
import { cellName } from '../ui/labels';
import styles from './Solver.module.css';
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
    const changed = !!before && before.digits[cell] !== digit;
    const label = [
      cellName(cell),
      digit === 0 ? 'empty' : String(digit),
      given !== 0 && 'given',
      options.length > 0 && `unsure: ${options.join(', ')}`,
      broken.has(cell) && 'breaks a rule',
    ];
    return (
      <div
        key={cell}
        role="gridcell"
        aria-label={label.filter(Boolean).join(', ')}
        className={[
          'cell',
          given !== 0 ? 'given' : styles.answer,
          broken.has(cell) && 'conflict',
          changed && styles.changed,
          options.length > 0 && styles.unsure,
        ]
          .filter(Boolean)
          .join(' ')}
      >
        {options.length > 0 ? (
          <span className="marks">
            {DIGITS.map((d) => (
              <span key={d} className={d === digit ? 'key' : undefined}>
                {options.includes(d) ? d : ''}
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
    <div className="board" role="grid" aria-label="The network's draft answer">
      {ROWS.map((cells, row) => (
        <div className="board-row" role="row" key={row}>
          {cells.map(cellView)}
        </div>
      ))}
    </div>
  );
}
