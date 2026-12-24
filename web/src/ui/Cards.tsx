import { useEffect, useRef, useState } from 'react';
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

/** The time from one card to the next (ms). */
const PACE = 45;

/** The cards turn over in the order of the moves; at a wrong guess Doku needs a moment. */
export function useTurning(calls: readonly Call[]) {
  const [turned, setTurned] = useState(() => (isStill() ? calls.length : 0));
  /** When the last of them turned over. */
  const since = useRef(0);
  /** How often the player has watched it again. */
  const [round, setRound] = useState(0);
  const over = turned >= calls.length;
  useEffect(() => {
    if (over) return;
    const surprises = calls.filter((call) => call.surprise).length;
    // Many surprises take less time each, so that it never drags on.
    const pause = Math.max(550, Math.min(1500, 7000 / surprises));
    const passed = () => performance.now() - since.current;
    const resting = turned === 0 || calls[turned - 1]!.surprise;
    const wait = turned === 0 ? 900 : resting ? pause : Math.max(0, PACE - passed());
    const timer = setTimeout(() => {
      // A slow device turns several at a time instead of falling behind, but never past a surprise.
      const due = turned + (resting ? 1 : Math.max(1, Math.round(passed() / PACE)));
      const surprise = calls.findIndex((call, i) => i >= turned && call.surprise);
      since.current = performance.now();
      setTurned(Math.min(due, surprise < 0 ? calls.length : surprise + 1));
    }, wait);
    return () => clearTimeout(timer);
  }, [turned, over, calls]);
  return {
    turned,
    over,
    round,
    /** The card that has just turned over. */
    now: turned > 0 && !over ? calls[turned - 1]! : null,
    /** The latest wrong guess that has come to light. */
    surprise: calls.slice(0, turned).findLast((call) => call.surprise) ?? null,
    turnAll: () => setTurned(calls.length),
    again: () => {
      setTurned(0);
      setRound(round + 1);
    },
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
export function Cards({ record, lesson: { calls }, turning, asked, onAsk }: Props) {
  const { turned, over, turnAll, again } = turning;
  const { givens, solution } = record.puzzle;
  /** How many cards of a kind there are, and how many of them are open. */
  const count = (kind: (call: Call) => boolean) => ({
    all: calls.filter(kind).length,
    open: calls.slice(0, turned).filter(kind).length,
  });
  const right = count(({ surprise }) => !surprise);
  const better = count(({ surprise, success }) => surprise && success);
  const worse = count(({ surprise, success }) => surprise && !success);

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
          as it thought: {right.open}
        </span>
        {better.all > 0 && (
          <span>
            <i className="you" />
            <Arrow up />
            better: {better.open}
          </span>
        )}
        {worse.all > 0 && (
          <span>
            <i className="you" />
            <Arrow up={false} />
            worse: {worse.open}
          </span>
        )}
        <button type="button" className="text" onClick={over ? again : turnAll}>
          {over ? 'Watch again' : 'Turn them all'}
        </button>
      </p>
    </section>
  );
}
