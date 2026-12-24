import { useEffect, useMemo, useRef, useState } from 'react';
import report from '../arena/results.json';
import { EXTREME, PUZZLE_SETS } from '../arena/puzzleSets';
import type { PuzzleSet } from '../arena/puzzleSets';
import { SET_NAMES } from '../arena/text';
import { formatGrid, parseGrid } from '../engine/grid';
import { randomSeed } from '../engine/random';
import type { Mood } from '../doku/Doku';
import { newPuzzle } from '../game/newPuzzle';
import lab from '../lab/Lab.module.css';
import { OtherRooms, Rooms } from '../lab/Rooms';
import { bringUp } from '../ui/motion';
import { plural } from '../ui/words';
import { DownloadBar } from './DownloadBar';
import { Film } from './Film';
import { checkMind } from './mind';
import { MindBoard } from './MindBoard';
import { testPuzzles, toldApart, toldApartBeforeTraining } from './probe-trained.json';
import styles from './Solver.module.css';
import { Speaker } from './Speaker';
import { brokenCells, changedCells, MAX_STEPS } from './thought';
import { ThoughtBoard } from './ThoughtBoard';
import { useSolver } from './useSolver';

/** The first steps change the most, so they stay longer. */
const frameMs = (shown: number) => (shown === 0 ? 0 : shown < 4 ? 1100 : 700);

/** Mostly singles, but two moves need an XY-wing. */
const SAMPLE = '3..76......6.4.....5...16...3...81.....2...949.2...8....51..7...7..5...8..3..7.6.';

type Props = {
  /** The puzzle the player solved last; the page opens with it if there is one. */
  finished: string | null;
};

/** The network that plays sudoku itself: every step of its thinking, on the player's own board. */
export default function SolverPage({ finished }: Props) {
  const { state, start, reset } = useSolver();
  const [puzzle, setPuzzle] = useState(finished ?? SAMPLE);
  const [preparing, setPreparing] = useState(false);
  /** The step on the board, from 1; 0 before the first. */
  const [shown, setShown] = useState(0);
  /** The film goes this far; it stays when the visitor goes back to an earlier step. */
  const [reached, setReached] = useState(0);
  /** How often it has tried this puzzle; from the second time on it starts from a random draft. */
  const [tries, setTries] = useState(1);
  const [playing, setPlaying] = useState(true);
  const [view, setView] = useState<'answer' | 'notes'>('answer');
  const stage = useRef<HTMLDivElement>(null);

  const givens = useMemo(() => parseGrid(puzzle), [puzzle]);
  const { phase, thoughts, minds } = state;
  const count = thoughts.length;
  // Frames have their own pace: a fast network does not rush them, a slow one makes them wait. The
  // first guess comes up even if the visitor pressed Pause while the network was getting ready.
  const waiting = (playing || shown === 0) && shown < count;
  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => {
      setShown(shown + 1);
      setReached((r) => Math.max(r, shown + 1));
    }, frameMs(shown));
    return () => clearTimeout(timer);
  }, [waiting, shown]);

  const thought = thoughts[shown - 1] ?? null;
  const before = thoughts[shown - 2] ?? null;
  const mind = view === 'notes' ? minds[shown - 1] : undefined;
  const notes = mind && checkMind(givens, mind);
  const ended = phase === 'solved' || phase === 'gave-up';
  const atEnd = ended && shown === count;
  const broken = thought ? brokenCells(givens, thought.digits).size : 0;
  const changed = thought && before ? changedCells(before.digits, thought.digits).length : 0;
  const idle = phase === 'idle' || phase === 'error';
  const own = puzzle === finished;

  const rewind = () => {
    setShown(0);
    setReached(0);
  };
  const replaceWith = async (set: PuzzleSet) => {
    setPreparing(true);
    if (set === 'extreme') {
      const others = EXTREME.filter((text) => text !== puzzle);
      setPuzzle(others[randomSeed() % others.length]!);
    } else setPuzzle(formatGrid((await newPuzzle({ level: set, seed: randomSeed() })).givens));
    rewind();
    reset();
    setPreparing(false);
    bringUp(stage.current);
  };
  const think = (attempt = 1) => {
    rewind();
    setTries(attempt);
    setPlaying(true);
    if (attempt === 1) start(givens);
    else start(givens, undefined, randomSeed());
    bringUp(stage.current);
  };

  const [mood, words] = ((): [Mood, string] => {
    if (phase === 'error')
      return ['sore', 'My network could not be opened. Check your connection and try again.'];
    if (phase === 'loading' || (shown === 0 && !idle)) return ['hmm', 'Getting my network ready.'];
    if (idle)
      return [
        'smug',
        own
          ? 'You have solved this one. Now let me try.'
          : 'Let me try this one. Nobody ever told me the rules.',
      ];
    const breaks = `${plural(broken, 'cell breaks', 'cells break')} a rule`;
    if (atEnd && phase === 'solved')
      return [
        'glad',
        tries > 1
          ? `Solved on try ${tries}. A fresh start was all I needed.`
          : count === 1
            ? 'Solved with my very first guess.'
            : `Solved. It took me ${count} steps to get every rule right.`,
      ];
    if (atEnd)
      return [
        'sore',
        `Not solved. After ${MAX_STEPS} steps, ${breaks}.${own ? ' This one goes to you.' : ''}`,
      ];
    if (shown <= 1)
      return ['smug', `${tries > 1 ? 'A fresh start' : 'My first guess'}, all at once. ${breaks}.`];
    if (changed === 0) return ['hmm', `I would leave it like this, but ${breaks}.`];
    return [
      broken < 8 ? 'smug' : 'hmm',
      `I changed my mind about ${plural(changed, 'cell')}. ${broken > 0 ? `${breaks} now.` : 'Is that it?'}`,
    ];
  })();

  return (
    <main className={`page ${lab.lab}`}>
      <Rooms current="#solver" />
      <header className={lab.lead}>
        <h1>Now it is Doku’s turn</h1>
        <p>
          The other half of Doku is a neural network that learned sudoku from solved puzzles. It
          fills every cell at once, then goes over its answer, up to {MAX_STEPS} times.
        </p>
      </header>

      <div className={styles.stage} ref={stage}>
        <div className={styles.speaker}>
          <Speaker mood={mood} quiet={!idle && !atEnd}>
            <p>{words}</p>
            {phase === 'loading' && <DownloadBar percent={state.percent} />}
          </Speaker>
          {idle && (
            <button
              type="button"
              className="primary big"
              disabled={preparing}
              onClick={() => think()}
            >
              Watch it think
            </button>
          )}
        </div>

        <div className={`paper ${styles.sheet}`}>
          {notes ? (
            <MindBoard givens={givens} check={notes} />
          ) : (
            <ThoughtBoard givens={givens} thought={thought} before={before} />
          )}
        </div>

        <div className={styles.more}>
          {/* All of it stands there before the first answer, so that nothing jumps when it comes. */}
          {!idle && (
            <Film
              givens={givens}
              thoughts={thoughts.slice(0, reached)}
              shown={shown}
              ended={ended && reached === count}
              playing={playing && !atEnd}
              onShow={(step) => {
                setPlaying(false);
                setShown(step);
              }}
              onPlay={() => {
                if (atEnd) setShown(1);
                setPlaying(atEnd || !playing);
              }}
            />
          )}
          {!idle && (
            <fieldset className="choices">
              <legend className="unseen">What the board shows</legend>
              {(['answer', 'notes'] as const).map((id) => (
                <label key={id}>
                  <input
                    type="radio"
                    name="view"
                    checked={view === id}
                    onChange={() => setView(id)}
                  />
                  <span>{id === 'answer' ? 'Its answer' : 'Its notes'}</span>
                </label>
              ))}
            </fieldset>
          )}
          {notes ? <AboutNotes right={notes.right} total={notes.total} /> : !idle && <AnswerKey />}
          {atEnd && phase === 'gave-up' && (
            <div className={styles.again}>
              <button type="button" className="primary" onClick={() => think(tries + 1)}>
                Let it try again
              </button>
              <p>
                It starts from a random draft this time. In a test, up to seven new starts took it
                to about 95 of 100 Extreme puzzles.
              </p>
            </div>
          )}
          {atEnd && phase === 'solved' && !notes && (
            <p>
              Too easy for it? Give it an Extreme one, or{' '}
              <a href="#break">beat its first version</a>, which had far less training.
            </p>
          )}

          <section aria-labelledby="another" className={styles.another}>
            <h2 id="another">Give it another puzzle</h2>
            <p>The bar shows how many of {report.puzzlesPerSet} such puzzles it solves.</p>
            <ul>
              {PUZZLE_SETS.map((level) => {
                const share = (100 * report.results[level].network.solved) / report.puzzlesPerSet;
                return (
                  <li key={level}>
                    <button
                      type="button"
                      disabled={preparing || phase === 'loading'}
                      onClick={() => void replaceWith(level)}
                    >
                      <b>{SET_NAMES[level]}</b>
                      <span className={styles.share} aria-hidden="true">
                        <i style={{ width: `${share}%` }} />
                      </span>
                      <small>
                        <span className="unseen">, solves </span>
                        {Math.round(share)}%
                      </small>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        </div>
      </div>

      <details className={styles.about}>
        <summary>What kind of network is this?</summary>
        <p>
          A small one, with 1.2 million numbers to learn, trained for 11 hours on one graphics card.
          It follows the paper{' '}
          <a href="https://arxiv.org/abs/2510.04871">
            Less is More: Recursive Reasoning with Tiny Networks
          </a>
          : a very small network that reads its own last answer and improves it. A separate rule
          check, not the network, decides whether the answer is right. Everything runs in your
          browser.
        </p>
      </details>
      <OtherRooms current="#solver" />
    </main>
  );
}

const AnswerKey = () => (
  <p className="key">
    <span>
      <i />
      its answer
    </span>
    <span>
      <i className={styles.brokenKey} />
      breaks a rule
    </span>
    <span>Several digits: it is not sure, and the largest is its favorite.</span>
  </p>
);

const NotesKey = () => (
  <dl className={styles.notesKey}>
    <dt className={styles.known}>5</dt>
    <dd>possible, and it knows</dd>
    <dt className={styles.wrong}>5</dt>
    <dd>ruled out by a clue, but it missed that</dd>
    <dt className={styles.dropped}>5</dt>
    <dd>the clues allow it, but it has dropped it</dd>
  </dl>
);

const percent = (share: number) => `${Math.round(100 * share)}%`;

function AboutNotes({ right, total }: { right: number; total: number }) {
  return (
    <section aria-label="Its notes" className={styles.about}>
      <p>
        The digits it still counts as possible in each cell, read from the numbers inside it. Nobody
        told it to keep notes.
      </p>
      <NotesKey />
      <p>
        On this board, {right} of {total} digits match the clues.
      </p>
      <details>
        <summary>How can anyone read that?</summary>
        <p>
          A simple formula turns its inner numbers into notes. Tested on {testPuzzles} new puzzles,
          it tells a possible digit from an impossible one {percent(toldApart)} of the time.
          Guessing gets 50%. Before the network was trained, the same kind of formula got{' '}
          {percent(toldApartBeforeTraining)}.
        </p>
      </details>
    </section>
  );
}
