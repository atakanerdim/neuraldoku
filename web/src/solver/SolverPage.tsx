import { useEffect, useMemo, useState } from 'react';
import { LEVELS } from '../engine/difficulty';
import type { Level } from '../engine/difficulty';
import { parseGrid } from '../engine/grid';
import { randomSeed } from '../engine/random';
import { newPuzzle } from '../game/newPuzzle';
import { LEVEL_NAMES } from '../ui/labels';
import { DownloadBar } from './DownloadBar';
import { checkMind } from './mind';
import { MindBoard } from './MindBoard';
import { testPuzzles, toldApart, toldApartBeforeTraining } from './probe.json';
import styles from './Solver.module.css';
import { SolverTabs } from './SolverTabs';
import { brokenCells, changedCells, MAX_STEPS } from './thought';
import { ThoughtBoard } from './ThoughtBoard';
import { useSolver } from './useSolver';

const FRAME_MS = 900;

/** The button that started the thinking is gone by the time this one appears. */
const takeFocus = (button: HTMLElement | null) => button?.focus({ preventScroll: true });

/** Mostly singles, but two moves need an XY-wing. */
const SAMPLE = '2.7....346...231.7....4.6......7..8....9.4....7..3......4.1....7.968...186....9.3';

type Props = {
  /** The puzzle the player has just finished; the page opens with it if there is one. */
  finished: string | null;
};

export default function SolverPage({ finished }: Props) {
  const { state, start, reset } = useSolver();
  const [puzzle, setPuzzle] = useState(finished ?? SAMPLE);
  const [level, setLevel] = useState<Level>('expert');
  const [preparing, setPreparing] = useState(false);
  const [shown, setShown] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [view, setView] = useState<'answer' | 'marks'>('answer');

  const givens = useMemo(() => parseGrid(puzzle), [puzzle]);
  const { phase, thoughts, minds } = state;
  const count = thoughts.length;
  // Frames have their own pace: a fast network does not rush them, a slow one makes them wait.
  const waiting = playing && shown < count;
  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => setShown((s) => s + 1), shown === 0 ? 0 : FRAME_MS);
    return () => clearTimeout(timer);
  }, [waiting, shown]);

  const thought = thoughts[shown - 1] ?? null;
  const before = thoughts[shown - 2] ?? null;
  const mind = view === 'marks' ? minds[shown - 1] : undefined;
  const marks = mind && checkMind(givens, mind);
  const ended = phase === 'solved' || phase === 'gave-up';
  const atEnd = ended && shown === count;
  const broken = thought ? brokenCells(givens, thought.digits).size : 0;
  const changes = thoughts
    .slice(1)
    .map((next, i) => changedCells(thoughts[i]!.digits, next.digits).length);
  const mostChanges = Math.max(1, ...changes);

  const replaceWith = async () => {
    setPreparing(true);
    const next = await newPuzzle({ level, seed: randomSeed() });
    setPuzzle(next.givens.map((d) => d || '.').join(''));
    setShown(0);
    reset();
    setPreparing(false);
  };
  const think = () => {
    setShown(0);
    setPlaying(true);
    start(givens);
  };
  const goTo = (step: number) => {
    setPlaying(false);
    setShown(step);
  };

  let verdict = '';
  if (phase === 'error')
    verdict = 'The network could not be opened. Check your connection and try again.';
  else if (atEnd && phase === 'solved')
    verdict = `Solved: the answer at step ${count} follows every sudoku rule.`;
  else if (atEnd)
    verdict = `Not solved: after ${MAX_STEPS} steps, ${broken} cells still break a rule.`;

  return (
    <main className={styles.page}>
      <SolverTabs current="#solver" />
      <h1>Watch the network think</h1>
      <p>
        Nobody told this small neural network the rules of sudoku; it learned from solved examples.
        It fills in the whole board at once, then revises its answer up to {MAX_STEPS} times.
      </p>

      <p>
        This is an early version, trained for 25 minutes on an ordinary processor. It solves nearly
        every easy puzzle and about a third of the harder ones.
      </p>

      <div className={styles.layout}>
        <div className={styles.board}>
          {marks ? (
            <MindBoard givens={givens} check={marks} />
          ) : (
            <ThoughtBoard givens={givens} thought={thought} before={before} />
          )}
        </div>

        <div className={styles.side}>
          {phase === 'idle' || phase === 'error' ? (
            <button type="button" className="primary" disabled={preparing} onClick={think}>
              Start thinking
            </button>
          ) : phase === 'loading' ? (
            <p>
              Getting the network ready.
              <DownloadBar percent={state.percent} />
            </p>
          ) : (
            <section aria-label="Steps" className={styles.steps}>
              <div role="group" aria-label="Show on the board" className={styles.views}>
                <button
                  type="button"
                  aria-pressed={view === 'answer'}
                  onClick={() => setView('answer')}
                >
                  Its answer
                </button>
                <button
                  type="button"
                  aria-pressed={view === 'marks'}
                  onClick={() => setView('marks')}
                >
                  Its pencil marks
                </button>
              </div>
              <p className={styles.step}>
                Step {Math.max(shown, 1)}
                {!ended && ` of up to ${MAX_STEPS}`}
              </p>
              <dl className={styles.facts}>
                <dt>Cells changed</dt>
                <dd>{shown > 1 ? changes[shown - 2] : '–'}</dd>
                <dt>Cells breaking a rule</dt>
                <dd>{broken}</dd>
              </dl>
              {count > 1 && (
                <>
                  <div className={styles.changes} aria-hidden="true">
                    {thoughts.map((_, i) => (
                      <span
                        key={i}
                        data-shown={i + 1 === shown}
                        style={{ height: `${i ? (100 * changes[i - 1]!) / mostChanges : 0}%` }}
                      />
                    ))}
                  </div>
                  <input
                    type="range"
                    aria-label="Step shown"
                    min={1}
                    max={count}
                    value={Math.max(shown, 1)}
                    onChange={(e) => goTo(Number(e.target.value))}
                  />
                  <p className={styles.soft}>The bars show how many cells changed at each step.</p>
                </>
              )}
              <button
                ref={takeFocus}
                type="button"
                onClick={() => {
                  if (atEnd) setShown(1);
                  setPlaying(atEnd || !playing);
                }}
              >
                {atEnd ? 'Watch again' : playing ? 'Pause' : 'Resume'}
              </button>
            </section>
          )}

          <p role="status" className={styles.verdict}>
            {verdict}
          </p>

          {marks && <MarksLegend right={marks.right} total={marks.total} />}

          <form
            className={styles.choose}
            onSubmit={(e) => {
              e.preventDefault();
              void replaceWith();
            }}
          >
            <label htmlFor="solver-level">Level</label>
            <select
              id="solver-level"
              value={level}
              onChange={(e) => setLevel(e.target.value as Level)}
            >
              {LEVELS.map((l) => (
                <option key={l} value={l}>
                  {LEVEL_NAMES[l]}
                </option>
              ))}
            </select>
            <button type="submit" disabled={preparing || phase === 'loading'}>
              {preparing ? 'Preparing' : 'Another puzzle'}
            </button>
          </form>
        </div>
      </div>

      <p className={styles.soft}>
        In its answer, small digits mark cells the network is unsure about, and a red background
        marks cells that break a rule. A separate rule check, not the network, confirms the answer.
        Method:{' '}
        <a href="https://arxiv.org/abs/2510.04871">
          Less is More: Recursive Reasoning with Tiny Networks
        </a>
        .
      </p>
    </main>
  );
}

const percent = (share: number) => `${Math.round(100 * share)}%`;

function MarksLegend({ right, total }: { right: number; total: number }) {
  return (
    <section aria-label="Its pencil marks" className={styles.steps}>
      <p>
        The digits the network still counts as possible in each cell, read from the numbers inside
        it. Nobody told it to keep track of them.
      </p>
      <dl className={styles.legend}>
        <dt className={styles.known}>5</dt>
        <dd>Possible, and the network knows</dd>
        <dt className={styles.wrong}>5</dt>
        <dd>Ruled out by a clue, but the network missed it</dd>
        <dt className={styles.dropped}>5</dt>
        <dd>Allowed by the clues, but the network has dropped it</dd>
      </dl>
      <p>
        On this board, {right} of {total} digits match the clues.
      </p>
      <p className={styles.soft}>
        Tested on {testPuzzles} new puzzles, this reading tells a possible digit from an impossible
        one {percent(toldApart)} of the time. Guessing gets 50%. Before the network was trained, the
        same kind of reading got {percent(toldApartBeforeTraining)}.
      </p>
    </section>
  );
}
