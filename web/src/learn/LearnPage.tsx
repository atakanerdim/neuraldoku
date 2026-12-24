import { useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { Doku } from '../doku/Doku';
import type { Mood } from '../doku/Doku';
import { CELLS, DIGITS, ROWS } from '../engine/grid';
import type { Grid } from '../engine/grid';
import game from '../ui/GameScreen.module.css';
import { cellName } from '../ui/labels';
import styles from './LearnPage.module.css';
import { boardAfter, clash, GIVEN, LESSONS, SOLUTION } from './lessons';
import type { Lesson } from './lessons';

type Props = {
  /** A game is open; the last button leads back to it instead of starting an easy one. */
  waiting: boolean;
  starting: boolean;
  onPlay: () => void;
};

/** What there is to see, for screen readers. */
function describe(lesson: Lesson | undefined, grid: Grid): string {
  if (!lesson) return 'The board of the lesson';
  const { lit, find, digit } = lesson;
  if (find === 'digit') return lit.map((cell) => grid[cell] || 'empty').join(', ');
  const others = CELLS.filter((cell) => grid[cell] === digit && !lit.includes(cell));
  return `There is a ${digit} at ${others.map((cell) => cellName(cell).toLowerCase()).join('; ')}`;
}

/** The rules of sudoku in four little tasks. It looks like the game that comes after it. */
export default function LearnPage({ waiting, starting, onPlay }: Props) {
  const [step, setStep] = useState(0);
  const [solved, setSolved] = useState(false);
  /** The last wrong answer: a digit, or a cell for one. */
  const [wrong, setWrong] = useState<{ cell: number; digit: number } | null>(null);
  const [tries, setTries] = useState(0);
  const title = useRef<HTMLHeadingElement>(null);

  const lesson = LESSONS[step];
  const grid = lesson ? boardAfter(step + (solved ? 1 : 0)) : SOLUTION;
  const problem = wrong && clash(grid, wrong.cell, wrong.digit);

  const answer = (cell: number, digit: number) => {
    if (!lesson || solved) return;
    const right = cell === lesson.cell && digit === lesson.digit;
    setSolved(right);
    setWrong(right ? null : { cell, digit });
    setTries(tries + 1);
  };
  const goOn = () => {
    setStep(step + 1);
    setSolved(false);
    setWrong(null);
    title.current?.focus();
  };

  const onKey = (event: KeyboardEvent) => {
    const digit = /^(?:Digit|Numpad)([1-9])$/.exec(event.code)?.[1];
    if (!digit || event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
    if (lesson?.find === 'digit') answer(lesson.cell, Number(digit));
  };
  useEffect(() => {
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  let mood: Mood = 'calm';
  let says = 'I did the rest. Now play me, and I will guess how long you need.';
  if (lesson) {
    says = lesson.question;
    if (solved) [mood, says] = ['glad', lesson.praise];
    else if (problem)
      [mood, says] = [
        'hmm',
        `No, this ${problem.name} has ${wrong.digit === 8 ? 'an' : 'a'} ${wrong.digit} already.`,
      ];
  } else mood = 'smug';

  return (
    <main className={`${game.game} ${styles.learn}`}>
      <h1 className={game.name}>Sudoku in a minute</h1>
      <div className={`${game.seat} ${styles.seat}`}>
        <a href="#" className={game.icon} aria-label="Back to the start page">
          <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true">
            <path
              d="M14 4l-7 7 7 7"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </a>
        <div className={game.watcher}>
          <Doku lead mood={mood} look={{ x: -0.7, y: 0.6 }} jumps={solved ? step + 1 : 0} />
        </div>
        <p className={`paper ${game.bubble} ${styles.says}`} role="status" key={tries}>
          {says}
        </p>
      </div>

      <div className={styles.rule}>
        <h2 ref={title} tabIndex={-1}>
          {lesson ? lesson.rule : 'That is sudoku.'}
        </h2>
        <span className={styles.progress} aria-hidden="true">
          {LESSONS.map((_, i) => (
            <i key={i} className={i < step + (solved ? 1 : 0) ? styles.done : undefined} />
          ))}
        </span>
      </div>

      <div className={`paper ${game.board}`}>
        <div className="board" role="group" aria-label={describe(lesson, grid)}>
          {ROWS.map((cells, row) => (
            <div className="board-row" key={row} style={{ '--row': row } as CSSProperties}>
              {cells.map((cell) => {
                const digit = grid[cell]!;
                const own = LESSONS.findIndex((l) => l.cell === cell);
                const lit = !lesson || lesson.lit.includes(cell);
                const choosing = lesson?.find === 'cell' && !solved;
                const open = choosing && lit && digit === 0;
                const same = choosing && digit === lesson.digit;
                const inLine = !!problem?.cells.includes(cell);
                const tried = choosing && wrong?.cell === cell;
                const className = [
                  'cell',
                  !lit && !inLine && !same && styles.dim,
                  same && 'same',
                  inLine && 'related',
                  open && styles.open,
                  (problem?.cell === cell || tried) && 'conflict',
                  own === step && lesson?.find === 'digit' && !solved && 'selected',
                  own >= 0 && (own < step ? !lesson : solved && own === step) && styles.found,
                  !lesson && own < 0 && !GIVEN.has(cell) && styles.filled,
                ]
                  .filter(Boolean)
                  .join(' ');
                return open ? (
                  <button
                    key={cell}
                    type="button"
                    className={className}
                    aria-label={cellName(cell)}
                    onClick={() => answer(cell, lesson.digit)}
                  >
                    {tried && wrong.digit}
                  </button>
                ) : (
                  <span key={cell} className={className} aria-hidden="true">
                    {digit || ''}
                  </span>
                );
              })}
            </div>
          ))}
        </div>
      </div>

      {!lesson ? (
        <div className={styles.end}>
          <p>
            Notes keep track of what could still go in a cell. When you are stuck, Hint explains the
            next move.
          </p>
          <button type="button" className="primary big" disabled={starting} onClick={onPlay}>
            {waiting ? 'Go on with your game' : 'Play an easy one'}
          </button>
        </div>
      ) : solved ? (
        <div className={styles.end}>
          <p>{lesson.note}</p>
          <button type="button" className="primary big" autoFocus onClick={goOn}>
            {step < LESSONS.length - 1 ? 'Next' : 'Got it'}
          </button>
        </div>
      ) : lesson.find === 'cell' ? (
        <p className={styles.end}>Press the yellow tile where it goes.</p>
      ) : (
        <div className={game.pad} role="group" aria-label="Digits">
          {DIGITS.map((digit) => (
            <button
              key={digit}
              type="button"
              className={game.digit}
              onClick={() => answer(lesson.cell, digit)}
            >
              {digit}
            </button>
          ))}
        </div>
      )}
    </main>
  );
}
