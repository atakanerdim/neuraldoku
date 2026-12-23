import type { ReactNode } from 'react';
import { ROWS } from '../engine/grid';
import type { Grid } from '../engine/grid';
import { brokenCells } from '../solver/thought';
import styles from './Arena.module.css';
import type { Attempt, Contestant } from './contestants';
import { formatDuration, NAMES } from './text';

const plural = (n: number, one: string, many = `${one}s`) =>
  `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;

const EFFORT: Record<Contestant, (effort: number) => string> = {
  search: (n) => (n === 0 ? 'Never guessed wrong.' : `Took back ${plural(n, 'wrong digit')}.`),
  techniques: (n) => `Took ${plural(n, 'step')} of reasoning.`,
  network: (n) => `Revised its answer over ${plural(n, 'round')}.`,
};

function verdictOf(givens: Grid, { grid, solved, ms }: Attempt): string {
  if (solved) return `Solved in ${formatDuration(ms)}`;
  const left = grid.filter((digit) => digit === 0).length;
  if (left > 0) return `Stuck with ${plural(left, 'empty cell')}`;
  return `Wrong: ${plural(brokenCells(givens, grid).size, 'cell breaks', 'cells break')} a rule`;
}

type Props = {
  who: Contestant;
  givens: Grid;
  /** Undefined: not finished. Null: could not take part. */
  attempt: Attempt | null | undefined;
  started: boolean;
  /** How much of its files has been downloaded; null if it needs none. */
  percent: number | null;
  children: ReactNode;
};

export function ContestantCard({ who, givens, attempt, started, percent, children }: Props) {
  const grid = attempt?.grid ?? givens;
  const broken = attempt ? brokenCells(givens, grid) : new Set<number>();
  let verdict = started ? 'Solving' : 'Ready';
  if (started && percent !== null && percent < 100) verdict = `Downloading: ${percent}%`;
  if (attempt) verdict = verdictOf(givens, attempt);
  else if (attempt === null) verdict = 'Could not start. Check your connection and try again.';

  return (
    <section className={styles.card} aria-label={NAMES[who]}>
      <h3>{NAMES[who]}</h3>
      <p className={styles.how}>{children}</p>
      <div className={styles.board} data-who={who}>
        <div className="board" role="img" aria-label={`Board of ${NAMES[who]}: ${verdict}`}>
          {ROWS.map((cells, row) => (
            <div className="board-row" key={row}>
              {cells.map((cell) => (
                <span
                  key={cell}
                  className={['cell', givens[cell] && 'given', broken.has(cell) && 'conflict']
                    .filter(Boolean)
                    .join(' ')}
                >
                  {grid[cell] || ''}
                </span>
              ))}
            </div>
          ))}
        </div>
      </div>
      <p className={styles.verdict}>{verdict}</p>
      <p className={styles.soft}>{attempt && EFFORT[who](attempt.effort)}</p>
    </section>
  );
}
