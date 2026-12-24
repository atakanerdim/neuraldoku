import { useId, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import type { Mood } from '../doku/Doku';
import { describe } from '../engine/difficulty';
import type { Puzzle } from '../engine/generator';
import { formatGrid, parseGrid } from '../engine/grid';
import type { Grid } from '../engine/grid';
import { randomSeed, seededRandom } from '../engine/random';
import { solveUnique } from '../engine/solver';
import { newPuzzle } from '../game/newPuzzle';
import lab from '../lab/Lab.module.css';
import { OtherRooms, Rooms } from '../lab/Rooms';
import { DownloadBar } from '../solver/DownloadBar';
import { MiniBoard } from '../solver/MiniBoard';
import { NETWORK_ID } from '../solver/network';
import shared from '../solver/Solver.module.css';
import { Speaker } from '../solver/Speaker';
import { brokenCells, MAX_STEPS } from '../solver/thought';
import { ThoughtBoard } from '../solver/ThoughtBoard';
import { useSolver } from '../solver/useSolver';
import type { SolverEnd } from '../solver/useSolver';
import { bringUp } from '../ui/motion';
import { plural } from '../ui/words';
import styles from './Break.module.css';
import { addBreak, digitsLeft, loadBreaks, saveBreaks } from './breaks';
import type { Break } from './breaks';
import { checkInWorker } from './check';
import { Gauge } from './Gauge';
import type { Attempt } from './Gauge';
import { countDigits, playableWithOneMore, takeAway, takeSomeAway } from './puzzle';
import { PuzzleBoard } from './PuzzleBoard';

/** An easy puzzle to start from; the network solves it with room to spare. */
const FIRST = '8.4...1.996........7.29.86.....5.91659.6.7.43621.3.....39.26.7........317.5...6.2';

const AT_ONCE = 3;

/** How many ways to put a digit back are tried. It gets most of them wrong. */
const MOST_TRIES = 8;

const NOTHING_NEEDED: ReadonlySet<number> = new Set();

type Props = {
  /** Is there an unfinished game that playing a puzzle from here would end? */
  inGame: boolean;
  onPlay: (puzzle: Puzzle, network: string) => void;
};

/** What Doku says besides its answers. */
type Remark = { mood: Mood; text: string };

export default function BreakPage({ inGame, onPlay }: Props) {
  const { state, start, reset } = useSolver('first');
  const [givens, setGivens] = useState<Grid>(() => parseGrid(FIRST));
  /** The puzzle as it was opened. */
  const [opened, setOpened] = useState(givens);
  const [solution, setSolution] = useState<Grid>(() => solveUnique(parseGrid(FIRST))!);
  const [needed, setNeeded] = useState(NOTHING_NEEDED);
  const [remark, setRemark] = useState<Remark | null>(null);
  const [attempts, setAttempts] = useState<readonly Attempt[]>([]);
  /** The network's wrong answer to the puzzle on the board, while it is shown. */
  const [failure, setFailure] = useState<SolverEnd | null>(null);
  const [breaks, setBreaks] = useState(loadBreaks);
  const [busy, setBusy] = useState(false);
  const stage = useRef<HTMLDivElement>(null);

  const left = countDigits(givens);
  const { phase, thoughts } = state;
  const thinking = phase === 'loading' || phase === 'thinking';
  const best = breaks.find((b) => b.network === NETWORK_ID);

  const change = (next: Grid) => {
    // A digit that had to stay still has to after more are taken away, but not after one returns.
    if (countDigits(next) > left) setNeeded(NOTHING_NEEDED);
    setGivens(next);
    setRemark(null);
  };
  const open = (next: Grid, answer: Grid) => {
    reset();
    setGivens(next);
    setOpened(next);
    setSolution(answer);
    setNeeded(NOTHING_NEEDED);
    setAttempts([]);
    setFailure(null);
    setRemark(null);
    bringUp(stage.current);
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
    setRemark({
      mood: 'smug',
      text: 'That digit has to stay: without it, the puzzle has more than one answer.',
    });
  };

  const takeSome = () => {
    const next = takeSomeAway(givens, AT_ONCE, seededRandom(randomSeed()));
    if (next === givens)
      setRemark({
        mood: 'smug',
        text: 'Every digit left has to stay. Put some back and take others away, or start with a new puzzle.',
      });
    else change(next);
  };

  /** `onSolved`: what to do instead of praising itself. */
  const ask = (puzzle = givens, onSolved?: () => void) => {
    setRemark(null);
    bringUp(stage.current);
    start(puzzle, (end) => {
      const { solved, steps } = end;
      setAttempts((before) => [...before, { left: countDigits(puzzle), steps, solved }]);
      if (solved && onSolved) onSolved();
      else if (solved) {
        setRemark({
          mood: 'glad',
          text:
            steps === 1
              ? 'Solved at first sight. Take more digits away.'
              : `Solved, but it took me ${steps} steps. Take more digits away.`,
        });
      } else {
        setFailure(end);
        const next = addBreak(breaks, { givens: formatGrid(puzzle), network: NETWORK_ID });
        setBreaks(next);
        saveBreaks(next);
      }
    });
  };

  /** Goes through puzzles that people can play until it gets one wrong. */
  const askUntilWrong = ([puzzle, ...others]: readonly Grid[]) => {
    if (!puzzle) {
      setRemark({
        mood: 'glad',
        text: 'With a digit back I got it right every time. Take others away.',
      });
      return;
    }
    setFailure(null);
    setNeeded(NOTHING_NEEDED);
    setGivens(puzzle);
    ask(puzzle, () => askUntilWrong(others));
  };

  const another = async () => {
    setBusy(true);
    const next = await newPuzzle({ level: 'easy', seed: randomSeed() });
    open(next.givens, next.solution);
    setBusy(false);
  };

  const says = (): Remark => {
    if (phase === 'error')
      return {
        mood: 'sore',
        text: 'My network could not be opened. Check your connection and try again.',
      };
    if (phase === 'loading') return { mood: 'hmm', text: 'Getting my network ready.' };
    if (phase === 'thinking')
      return { mood: 'hmm', text: `Step ${thoughts.length} of up to ${MAX_STEPS}.` };
    if (failure) {
      const broken = brokenCells(givens, failure.thought.digits).size;
      return {
        mood: 'sore',
        text: `You broke it with ${plural(left, 'digit')} left. ${plural(broken, 'cell', 'cells')} of my answer break a rule.`,
      };
    }
    if (remark) return remark;
    return attempts.length === 0 && givens === opened
      ? { mood: 'smug', text: `With ${left} digits this is easy. Take some off the board first.` }
      : { mood: 'calm', text: 'Ask me whenever you like.' };
  };
  const { mood, text } = says();
  const disabled = thinking || busy;

  return (
    <main className={`page ${lab.lab}`}>
      <Rooms current="#break" />
      <header className={lab.lead}>
        <h1>Can you break it?</h1>
        <p>
          Take digits off the board until the first version of Doku’s network gets the puzzle wrong.
          Press a digit to take it away, and an empty cell to put its digit back.
        </p>
      </header>

      <div className={shared.stage} ref={stage}>
        <div className={shared.speaker}>
          <Speaker mood={mood} quiet={thinking}>
            <p>{text}</p>
            {phase === 'loading' && <DownloadBar percent={state.percent} />}
          </Speaker>
        </div>

        <div className={`paper ${shared.sheet}`}>
          {failure || phase === 'thinking' ? (
            <ThoughtBoard
              givens={givens}
              thought={failure?.thought ?? thoughts.at(-1) ?? null}
              before={failure ? null : (thoughts.at(-2) ?? null)}
            />
          ) : (
            <PuzzleBoard
              givens={givens}
              start={opened}
              solution={solution}
              needed={needed}
              disabled={disabled}
              onPress={press}
            />
          )}
        </div>

        <div className={shared.more}>
          {failure ? (
            <Failure
              givens={givens}
              solution={solution}
              inGame={inGame}
              onPlay={(puzzle) => onPlay(puzzle, NETWORK_ID)}
              onEase={(puzzles) => askUntilWrong(puzzles.slice(0, MOST_TRIES))}
              onBack={() => setFailure(null)}
            />
          ) : (
            <div className={styles.controls}>
              <button
                type="button"
                className="primary big"
                disabled={disabled}
                onClick={() => ask()}
              >
                {thinking ? 'Doku is thinking' : 'Ask Doku'}
              </button>
              <button type="button" disabled={disabled} onClick={takeSome}>
                Take {AT_ONCE} away
              </button>
              <button type="button" disabled={disabled} onClick={() => void another()}>
                {busy ? 'Preparing' : 'New puzzle'}
              </button>
            </div>
          )}
          <Gauge left={left} attempts={attempts} best={best ? digitsLeft(best) : null} />
        </div>
      </div>

      {breaks.length > 0 && (
        <Breaks
          breaks={breaks}
          disabled={disabled}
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

      <div className={styles.extras}>
        <OwnPuzzle disabled={disabled} onOpen={open} />
        <details>
          <summary>Why the first version?</summary>
          <p>
            It trained for 25 minutes and leaves you something to find. Taking digits away hardly
            ever breaks the network that Doku uses now: it solved all of 400 puzzles that had no
            digit left to spare.
          </p>
        </details>
        <details>
          <summary>Is this fair?</summary>
          <p>
            Every puzzle here has exactly one answer, so a wrong answer is always the network’s
            mistake; a rule check, not the network, decides. Researchers call an input made to fool
            a network an <a href="https://arxiv.org/abs/1312.6199">adversarial example</a>.
          </p>
        </details>
      </div>
      <OtherRooms current="#break" />
    </main>
  );
}

type FailureProps = {
  givens: Grid;
  solution: Grid;
  inGame: boolean;
  onPlay: (puzzle: Puzzle) => void;
  /** Try these instead, which people can play. */
  onEase: (puzzles: readonly Grid[]) => void;
  onBack: () => void;
};

function Failure({ givens, solution, inGame, onPlay, onEase, onBack }: FailureProps) {
  const rating = useMemo(() => describe(givens), [givens]);
  const easier = useMemo(
    () => (rating ? [] : playableWithOneMore(givens, solution)),
    [rating, givens, solution],
  );
  /** The game is about to open. A second press would start another one. */
  const [starting, setStarting] = useState(false);
  return (
    <section aria-labelledby="your-turn" className={styles.turn}>
      <h2 id="your-turn">{rating ? 'Can you solve it?' : 'Too hard to play here'}</h2>
      <p>
        {rating
          ? 'Now it is your turn, on the same board.'
          : easier.length > 0
            ? 'The hints cannot explain it. One more digit fixes that, and Doku often still fails.'
            : 'The hints cannot explain the moves it needs.'}
      </p>
      <div className={styles.controls}>
        {rating ? (
          <button
            type="button"
            className="primary big"
            disabled={starting}
            onClick={() => {
              setStarting(true);
              onPlay({ givens, solution, rating, seed: 0 });
            }}
          >
            {inGame ? 'Leave your game and play this' : 'Play it yourself'}
          </button>
        ) : (
          easier.length > 0 && (
            <button type="button" className="primary big" onClick={() => onEase(easier)}>
              Put one digit back
            </button>
          )
        )}
        <button type="button" onClick={onBack}>
          Back to the puzzle
        </button>
      </div>
      <SecondOpinion key={formatGrid(givens)} givens={givens} />
    </section>
  );
}

/** The same puzzle for the network that Doku uses everywhere else. */
function SecondOpinion({ givens }: { givens: Grid }) {
  const { state, start } = useSolver('trained');
  const { phase, thoughts, percent } = state;
  const steps = plural(thoughts.length, 'step');
  if (phase === 'idle')
    return (
      <p>
        This network trained for 25 minutes. The one Doku uses now had 11 hours.{' '}
        <button type="button" className="text" onClick={() => start(givens)}>
          Show it to that one
        </button>
      </p>
    );
  return (
    <div aria-live="polite">
      <p>
        {phase === 'solved'
          ? `The trained network solved it in ${steps}.`
          : phase === 'gave-up'
            ? 'You broke the trained network too. That is rare.'
            : phase === 'error'
              ? 'The trained network could not be opened.'
              : 'The trained network is thinking.'}
      </p>
      {phase === 'loading' && <DownloadBar percent={percent} />}
    </div>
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
      <ul>
        {breaks.map((item) => {
          const known = item.network === NETWORK_ID;
          return (
            <li key={item.network + item.givens}>
              <button type="button" disabled={disabled} onClick={() => onOpen(item.givens)}>
                <MiniBoard givens={parseGrid(item.givens)} />
                <span>
                  <b>{plural(digitsLeft(item), 'digit')} left</b>
                  <small>{known ? 'Open it again' : 'Try it on the new network'}</small>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <button type="button" className="text" disabled={disabled} onClick={onForget}>
        Clear this list
      </button>
    </section>
  );
}
