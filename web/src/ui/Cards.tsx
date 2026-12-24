import { useEffect, useState } from 'react';
import { ROWS } from '../engine/grid';
import type { GameRecord } from '../game/events';
import type { Call, Lesson } from '../predict/lesson';
import styles from './Cards.module.css';
import { cellName } from './labels';
import { isStill } from './motion';
import { inTen, MOVES } from './words';

/** Whether a surprise was a move the player got right, or one they missed. */
const Arrow = ({ up }: { up: boolean }) => (
  <svg viewBox="0 0 10 9" className={styles.mark} aria-hidden="true">
    <path d={up ? 'M5 0l5 9H0z' : 'M5 9L0 0h10z'} />
  </svg>
);

/** The cards turn over in the order of the moves; at a wrong guess Doku needs a moment. */
export function useTurning(calls: readonly Call[]) {
  const [turned, setTurned] = useState(() => (isStill() ? calls.length : 0));
  const over = turned >= calls.length;
  useEffect(() => {
    if (over) return;
    const surprises = calls.filter((call) => call.surprise).length;
    // Many surprises take less time each, so that it never drags on.
    const pause = Math.max(550, Math.min(1500, 7000 / surprises));
    const wait = turned === 0 ? 900 : calls[turned - 1]!.surprise ? pause : 45;
    const timer = setTimeout(() => setTurned(turned + 1), wait);
    return () => clearTimeout(timer);
  }, [turned, over, calls]);
  return {
    turned,
    over,
    /** The card that has just turned over. */
    now: turned > 0 && !over ? calls[turned - 1]! : null,
    turnAll: () => setTurned(calls.length),
    again: () => setTurned(0),
  };
}

type Props = {
  record: GameRecord;
  lesson: Lesson;
  turning: ReturnType<typeof useTurning>;
  /** The card the player asks about. */
  asked: Call | null;
  onAsk: (call: Call | null) => void;
};

/** The board of the finished game: under every digit lies what the model had said about that move. */
export function Cards({ record, lesson: { calls, right }, turning, asked, onAsk }: Props) {
  const { turned, over, turnAll, again } = turning;
  const { givens, solution } = record.puzzle;
  const surprises = calls.filter((call) => call.surprise);
  const better = surprises.filter((call) => call.success).length;

  const cardOf = (cell: number) => {
    const index = calls.findIndex((call) => call.cell === cell);
    const call = calls[index];
    if (!call)
      return (
        <span key={cell} className={givens[cell] === '.' ? 'cell' : `cell ${styles.given}`}>
          {solution[cell]}
        </span>
      );
    const { technique, chance, success, surprise } = call;
    const flags = [
      'cell',
      styles.card,
      surprise && styles.surprise,
      index < turned && styles.open,
      asked === call && styles.asked,
    ];
    return (
      <button
        key={cell}
        type="button"
        // Tab goes from surprise to surprise; the other cards open with a click.
        tabIndex={surprise ? 0 : -1}
        aria-pressed={asked === call}
        aria-label={`${solution[cell]}. ${cellName(cell)}. ${MOVES[technique].name}: it gave you ${inTen(chance)}, ${success ? 'you got it' : 'you missed it'}`}
        className={flags.filter(Boolean).join(' ')}
        onClick={() => onAsk(asked === call ? null : call)}
      >
        <span className={styles.turn}>
          <span className={styles.back} />
          <span className={styles.front}>
            <b>{solution[cell]}</b>
            {surprise && <Arrow up={success} />}
          </span>
        </span>
      </button>
    );
  };

  return (
    <section aria-label="Its guess about every move">
      <div className={`paper ${styles.board}`}>
        <div className="board">
          {ROWS.map((cells, row) => (
            <div key={row} className={`board-row ${styles.row}`}>
              {cells.map(cardOf)}
            </div>
          ))}
        </div>
      </div>
      <p className={`key ${styles.legend}`}>
        <span>
          <i />
          as it thought: {right}
        </span>
        {better > 0 && (
          <span>
            <i className="you" />
            <Arrow up />
            better: {better}
          </span>
        )}
        {surprises.length > better && (
          <span>
            <i className="you" />
            <Arrow up={false} />
            worse: {surprises.length - better}
          </span>
        )}
        <button type="button" className="text" onClick={over ? again : turnAll}>
          {over ? 'Watch again' : 'Turn them all'}
        </button>
      </p>
    </section>
  );
}
