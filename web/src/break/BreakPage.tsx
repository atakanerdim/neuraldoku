import { useId, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { describe } from '../engine/difficulty';
import type { Puzzle } from '../engine/generator';
import { formatGrid, parseGrid } from '../engine/grid';
import type { Grid } from '../engine/grid';
import { randomSeed, seededRandom } from '../engine/random';
import { solveUnique } from '../engine/solver';
import { newPuzzle } from '../game/newPuzzle';
import { DownloadBar } from '../solver/DownloadBar';
import { NETWORK_ID } from '../solver/network';
import shared from '../solver/Solver.module.css';
import { SolverTabs } from '../solver/SolverTabs';
import { brokenCells, MAX_STEPS } from '../solver/thought';
import { ThoughtBoard } from '../solver/ThoughtBoard';
import { useSolver } from '../solver/useSolver';
import type { SolverEnd } from '../solver/useSolver';
import styles from './Break.module.css';
import { addBreak, digitsLeft, loadBreaks, saveBreaks } from './breaks';
import type { Break } from './breaks';
import { checkInWorker } from './check';
import { countDigits, takeAway, takeSomeAway } from './puzzle';
import { PuzzleBoard } from './PuzzleBoard';

/** An easy puzzle to start from; the network solves it with room to spare. */
const FIRST = '8.4...1.996........7.29.86.....5.91659.6.7.43621.3.....39.26.7........317.5...6.2';

const AT_ONCE = 3;

const NOTHING_NEEDED: ReadonlySet<number> = new Set();
const digits = (count: number) => `${count} ${count === 1 ? 'digit' : 'digits'}`;

type Attempt = { left: number; steps: number; solved: boolean };

type Props = {
  /** Is there an unfinished game that playing a puzzle from here would end? */
  inGame: boolean;
  onPlay: (puzzle: Puzzle, network: string) => void;
};

export default function BreakPage({ inGame, onPlay }: Props) {
  const { state, start, reset } = useSolver();
  const [givens, setGivens] = useState<Grid>(() => parseGrid(FIRST));
  const [solution, setSolution] = useState<Grid>(() => solveUnique(parseGrid(FIRST))!);
  const [needed, setNeeded] = useState(NOTHING_NEEDED);
  const [message, setMessage] = useState('');
  const [attempts, setAttempts] = useState<readonly Attempt[]>([]);
  /** The network's wrong answer to the puzzle on the board, while it is shown. */
  const [failure, setFailure] = useState<SolverEnd | null>(null);
  const [breaks, setBreaks] = useState(loadBreaks);
  const [busy, setBusy] = useState(false);

  const left = countDigits(givens);
  const thinking = state.phase === 'loading' || state.phase === 'thinking';
  const best = breaks.find((b) => b.network === NETWORK_ID);

  const change = (next: Grid, text = '') => {
    // A digit that had to stay still has to after more are taken away, but not after one returns.
    if (countDigits(next) > left) setNeeded(NOTHING_NEEDED);
    setGivens(next);
    setMessage(text);
  };
  const open = (next: Grid, answer: Grid) => {
    reset();
    setGivens(next);
    setSolution(answer);
    setNeeded(NOTHING_NEEDED);
    setAttempts([]);
    setFailure(null);
    setMessage('');
  };

  const press = (cell: number) => {
    if (givens[cell] === 0) {
      change(givens.with(cell, solution[cell]!));
      return;
    }
    const next = takeAway(givens, cell);
    if (next) {
      change(next);
      return;
    }
    setNeeded(new Set([...needed, cell]));
    setMessage('That digit has to stay: without it, the puzzle has more than one answer.');
  };

  const takeSome = () => {
    const next = takeSomeAway(givens, AT_ONCE, seededRandom(randomSeed()));
    if (next === givens)
      setMessage(
        'Every digit left has to stay. Put some back and take others away, or start a new puzzle.',
      );
    else change(next);
  };

  const ask = () => {
    setMessage('');
    start(givens, (end) => {
      const { solved, steps } = end;
      setAttempts((before) => [...before, { left, steps, solved }]);
      if (solved) {
        setMessage(
          steps === 1
            ? 'Solved on the first try. Take more digits away.'
            : `Solved, but the network needed ${steps} steps. Take more digits away.`,
        );
        return;
      }
      setFailure(end);
      const next = addBreak(breaks, { givens: formatGrid(givens), network: NETWORK_ID });
      setBreaks(next);
      saveBreaks(next);
    });
  };

  const another = async () => {
    setBusy(true);
    const next = await newPuzzle({ level: 'easy', seed: randomSeed() });
    open(next.givens, next.solution);
    setBusy(false);
  };

  return (
    <main className={shared.page}>
      <SolverTabs current="#break" />
      <h1>Break the AI</h1>
      <p>
        Take digits away until the network gets the puzzle wrong. The more digits you leave, the
        better your break. Press a digit to take it away, and an empty cell to put its digit back.
      </p>

      <div className={shared.layout}>
        <div className={shared.board}>
          {failure ? (
            <ThoughtBoard givens={givens} thought={failure.thought} before={null} />
          ) : (
            <PuzzleBoard
              givens={givens}
              needed={needed}
              disabled={thinking || busy}
              onPress={press}
            />
          )}
        </div>

        <div className={shared.side}>
          <dl className={shared.facts}>
            <dt>Digits left</dt>
            <dd>{left}</dd>
            <dt>Your best break</dt>
            <dd>{best ? `${digits(digitsLeft(best))} left` : 'None yet'}</dd>
          </dl>

          <p role="status" className={failure ? styles.won : styles.status}>
            {state.phase === 'error'
              ? 'The network could not be opened. Check your connection and try again.'
              : state.phase === 'loading'
                ? 'Getting the network ready.'
                : state.phase === 'thinking'
                  ? `Step ${state.thoughts.length} of up to ${MAX_STEPS}.`
                  : failure
                    ? `You broke it with ${digits(left)} left.`
                    : message}
            {state.phase === 'loading' && <DownloadBar percent={state.percent} />}
          </p>

          {failure ? (
            <Failure
              givens={givens}
              solution={solution}
              end={failure}
              inGame={inGame}
              onPlay={(puzzle) => onPlay(puzzle, NETWORK_ID)}
              onBack={() => setFailure(null)}
            />
          ) : (
            <div className={styles.actions}>
              <button type="button" className="primary" disabled={thinking || busy} onClick={ask}>
                {thinking ? 'The network is thinking' : 'Ask the network'}
              </button>
              <button type="button" disabled={thinking || busy} onClick={takeSome}>
                Take {AT_ONCE} away for me
              </button>
            </div>
          )}

          {attempts.length > 0 && (
            <section aria-label="Your attempts on this puzzle">
              <h2 className={styles.heading}>Attempts</h2>
              <ol className={styles.list} reversed>
                {attempts.toReversed().map((attempt, i) => (
                  <li key={attempts.length - i}>
                    <span>{digits(attempt.left)} left</span>
                    <span>
                      {attempt.solved
                        ? `Solved at step ${attempt.steps}`
                        : `Wrong after ${attempt.steps} steps`}
                    </span>
                  </li>
                ))}
              </ol>
            </section>
          )}

          <button type="button" disabled={thinking || busy} onClick={() => void another()}>
            {busy ? 'Preparing' : 'New puzzle'}
          </button>
        </div>
      </div>

      <OwnPuzzle disabled={thinking || busy} onOpen={open} />

      {breaks.length > 0 && (
        <Breaks
          breaks={breaks}
          disabled={thinking || busy}
          onOpen={(text) => {
            const next = parseGrid(text);
            open(next, solveUnique(next)!);
          }}
          onForget={() => {
            saveBreaks([]);
            setBreaks([]);
          }}
        />
      )}

      <p className={shared.soft}>
        Every puzzle here has exactly one answer, so a wrong answer is always the network&apos;s
        mistake; a rule check, not the network, decides. Researchers call an input made to fool a
        network an <a href="https://arxiv.org/abs/1312.6199">adversarial example</a>.
      </p>
    </main>
  );
}

type FailureProps = {
  givens: Grid;
  solution: Grid;
  end: SolverEnd;
  inGame: boolean;
  onPlay: (puzzle: Puzzle) => void;
  onBack: () => void;
};

function Failure({ givens, solution, end, inGame, onPlay, onBack }: FailureProps) {
  const rating = useMemo(() => describe(givens), [givens]);
  const broken = brokenCells(givens, end.thought.digits).size;
  return (
    <section aria-label="The network's mistake" className={styles.actions}>
      <p>
        After {end.steps} steps, {broken} cells of its answer still break a rule. They are marked on
        the board.
      </p>
      {rating ? (
        <>
          <p>Can you solve what the network could not?</p>
          <button
            type="button"
            className="primary"
            onClick={() => onPlay({ givens, solution, rating, seed: 0 })}
          >
            {inGame ? 'Leave your current game and play this' : 'Play it yourself'}
          </button>
        </>
      ) : (
        <p>
          You cannot play this one here: it needs techniques that the game&apos;s hints do not know.
        </p>
      )}
      <button type="button" onClick={onBack}>
        Back to the puzzle
      </button>
    </section>
  );
}

type OwnPuzzleProps = { disabled: boolean; onOpen: (givens: Grid, solution: Grid) => void };

function OwnPuzzle({ disabled, onOpen }: OwnPuzzleProps) {
  const id = useId();
  const [text, setText] = useState('');
  const [problem, setProblem] = useState('');
  const [checking, setChecking] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setChecking(true);
    setProblem('');
    const checked = await checkInWorker(text);
    setChecking(false);
    if ('problem' in checked) setProblem(checked.problem);
    else {
      onOpen(checked.givens, checked.solution);
      setText('');
    }
  };

  return (
    <details className={styles.own}>
      <summary>Bring your own puzzle</summary>
      <form onSubmit={(event) => void submit(event)}>
        <label htmlFor={id}>81 cells, row by row, with 0 or a dot for empty</label>
        <textarea
          id={id}
          rows={3}
          spellCheck={false}
          autoComplete="off"
          value={text}
          aria-describedby={`${id}-problem`}
          onChange={(event) => setText(event.target.value)}
        />
        <p id={`${id}-problem`} role="alert" className={styles.problem}>
          {problem}
        </p>
        <button type="submit" disabled={disabled || checking || text.trim() === ''}>
          {checking ? 'Checking' : 'Use this puzzle'}
        </button>
      </form>
    </details>
  );
}

type BreaksProps = {
  breaks: readonly Break[];
  disabled: boolean;
  onOpen: (givens: string) => void;
  onForget: () => void;
};

function Breaks({ breaks, disabled, onOpen, onForget }: BreaksProps) {
  return (
    <section aria-label="Your breaks" className={styles.breaks}>
      <h2>Your breaks</h2>
      <ul className={styles.list}>
        {breaks.map((item) => (
          <li key={item.network + item.givens}>
            <span>
              {digits(digitsLeft(item))} left
              {item.network !== NETWORK_ID && ', against an earlier network'}
            </span>
            <button type="button" disabled={disabled} onClick={() => onOpen(item.givens)}>
              {item.network === NETWORK_ID ? 'Open' : 'Try it on the new network'}
            </button>
          </li>
        ))}
      </ul>
      <button type="button" disabled={disabled} onClick={onForget}>
        Clear this list
      </button>
    </section>
  );
}
