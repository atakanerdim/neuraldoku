import { useMemo } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { Doku } from '../doku/Doku';
import type { Mood } from '../doku/Doku';
import { candidatesOf, CELLS, ROWS } from '../engine/grid';
import type { Grid } from '../engine/grid';
import { solveLogically } from '../engine/techniques';
import { brokenCells } from '../solver/thought';
import { plural } from '../ui/words';
import styles from './Contender.module.css';
import type { Attempt, Contestant } from './contestants';
import { formatDuration, NAMES, WAYS } from './text';

/** Doku is the only one that learned anything, so it is the only one with a face. */
export function Badge({ who, mood = 'calm' }: { who: Contestant | 'you'; mood?: Mood }) {
  if (who === 'network') return <Doku mood={mood} look={{ x: 0, y: 0.5 }} />;
  return (
    <svg viewBox="0 0 48 52" aria-hidden="true" data-who={who} className={styles.badge}>
      <rect x="1" y="5" width="46" height="46" rx="11" className={styles.edge} />
      <rect x="1" y="1" width="46" height="46" rx="11" className={styles.top} />
      {who === 'search' ? (
        <g transform="rotate(42 24 24)">
          <rect x="21" y="17" width="6" height="25" rx="3" />
          <rect x="11" y="7" width="26" height="13" rx="4" />
        </g>
      ) : who === 'techniques' ? (
        <>
          <path d="M24 13.5C19 9.5 12 9.5 7.5 11.5v24c4.5-2 11.5-2 16.5 2 5-4 12-4 16.5-2v-24c-4.5-2-11.5-2-16.5 2Z" />
          <path
            d="M24 15v21M13 18.5c2-.4 4.5-.1 6.5 1M13 25c2-.4 4.5-.1 6.5 1M35 18.5c-2-.4-4.5-.1-6.5 1M35 25c-2-.4-4.5-.1-6.5 1"
            className={styles.lines}
          />
        </>
      ) : (
        <>
          <circle cx="24" cy="17" r="7.5" />
          <path d="M9.5 38.5c0-8 6.5-11.5 14.5-11.5s14.5 3.5 14.5 11.5c0 2-29 2-29 0Z" />
        </>
      )}
    </svg>
  );
}

const EFFORT: Record<Contestant, (effort: number) => string> = {
  search: (n) => (n === 0 ? 'Never guessed wrong.' : `Took back ${plural(n, 'wrong digit')}.`),
  techniques: (n) => `Took ${plural(n, 'step')} of reasoning.`,
  network: (n) => `Went over its answer ${n === 1 ? 'once' : `${n} times`}.`,
};

function verdictOf(givens: Grid, { grid, solved, ms }: Attempt): string {
  if (solved) return `Solved in ${formatDuration(ms)}`;
  const left = grid.filter((digit) => digit === 0).length;
  if (left > 0) return `Stuck with ${plural(left, 'empty cell')}`;
  return `Wrong: ${plural(brokenCells(givens, grid).size, 'cell breaks', 'cells break')} a rule`;
}

/** When each cell gets its digit, from 0 to 1. The rulebook goes in the order of its reasoning. */
function turns(who: Contestant | 'you', givens: Grid): readonly number[] {
  const empty = CELLS.filter((cell) => givens[cell] === 0);
  const order =
    who === 'techniques'
      ? solveLogically(givens, candidatesOf(givens)).steps.flatMap(({ placement }) =>
          placement ? [placement.cell] : [],
        )
      : who === 'search'
        ? empty
        : empty.toSorted((a, b) => ((a * 37) % 81) - ((b * 37) % 81));
  const turn = new Map(order.map((cell, i) => [cell, i / order.length]));
  return CELLS.map((cell) => turn.get(cell) ?? 0);
}

type BoardProps = {
  who: Contestant | 'you';
  givens: Grid;
  /** What it made of the puzzle; null before it is done. */
  grid: Grid | null;
  label: string;
};

function Board({ who, givens, grid, label }: BoardProps) {
  const order = useMemo(() => turns(who, givens), [who, givens]);
  const broken = grid ? brokenCells(givens, grid) : new Set<number>();
  return (
    <div className={`paper ${styles.board}`} data-who={who}>
      <div className="board" role="img" aria-label={label}>
        {ROWS.map((cells, row) => (
          <div className="board-row" key={row}>
            {cells.map((cell) => {
              const filled = givens[cell] === 0 && !!grid?.[cell];
              return (
                <span
                  key={cell}
                  className={[
                    'cell',
                    givens[cell] ? styles.given : filled && styles.filled,
                    broken.has(cell) && 'conflict',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  style={{ '--turn': order[cell] } as CSSProperties}
                >
                  {grid?.[cell] || givens[cell] || ''}
                </span>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}

type FrameProps = BoardProps & {
  name: string;
  mood?: Mood;
  /** How it did, or where it stands. */
  verdict: string | null;
  children: ReactNode;
};

/** On a phone a row with a small board, so that all of them are in view; otherwise a column. */
function Frame({ name, mood, verdict, children, ...board }: FrameProps) {
  return (
    <section className={styles.contender} aria-label={name}>
      <span className={styles.face}>
        <Badge who={board.who} {...(mood && { mood })} />
      </span>
      <div className={styles.text}>
        <h2>{name}</h2>
        {verdict && <p className={styles.verdict}>{verdict}</p>}
        <p className={styles.way}>{children}</p>
      </div>
      <Board {...board} />
    </section>
  );
}

type Props = {
  who: Contestant;
  givens: Grid;
  /** Undefined: not finished. Null: could not take part. */
  attempt: Attempt | null | undefined;
  started: boolean;
  /** How much of its files has been downloaded; null if it needs none. */
  percent: number | null;
};

export function Contender({ who, givens, attempt, started, percent }: Props) {
  let verdict = started ? 'Solving' : null;
  if (started && percent !== null && percent < 100) verdict = `Downloading: ${percent}%`;
  if (attempt) verdict = verdictOf(givens, attempt);
  else if (attempt === null) verdict = 'Could not start. Check your connection and try again.';
  const mood = attempt ? (attempt.solved ? 'glad' : 'sore') : started ? 'hmm' : 'smug';
  return (
    <Frame
      who={who}
      name={NAMES[who]}
      mood={mood}
      givens={givens}
      grid={attempt?.grid ?? null}
      label={`Board of ${NAMES[who]}: ${verdict ?? 'the puzzle'}`}
      verdict={verdict}
    >
      {attempt ? EFFORT[who](attempt.effort) : WAYS[who]}
    </Frame>
  );
}

/** The player has solved this puzzle, so they are in it too. */
export function Player({ givens, grid, time }: { givens: Grid; grid: Grid; time: string }) {
  return (
    <Frame
      who="you"
      name="You"
      givens={givens}
      grid={grid}
      label={`Your board: solved in ${time}`}
      verdict={`Solved in ${time}`}
    >
      You learned this by playing.
    </Frame>
  );
}
