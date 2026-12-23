import { useMemo, useState } from 'react';
import { formatGrid, parseGrid } from '../engine/grid';
import { randomSeed } from '../engine/random';
import { newPuzzle } from '../game/newPuzzle';
import { SolverTabs } from '../solver/SolverTabs';
import { formatTime } from '../ui/labels';
import styles from './Arena.module.css';
import { ContestantCard } from './ContestantCard';
import { CONTESTANTS } from './contestants';
import type { Contestant } from './contestants';
import { EXTREME, PUZZLE_SETS } from './puzzleSets';
import type { PuzzleSet } from './puzzleSets';
import { LanguageModels, Scoreboard } from './Scoreboard';
import { SET_NAMES } from './text';
import { useMatch } from './useMatch';

const HOW: Record<Contestant, string> = {
  search: 'Tries digits one by one and takes them back at every dead end.',
  techniques: 'Reasons step by step like a person and never guesses. It also writes your hints.',
  network: 'Learned from solved examples. Nobody told it the rules.',
};

/** The techniques get halfway through this one before they are stuck. */
const FIRST = EXTREME[53]!;

type Props = {
  /** The puzzle the player has just solved, and how long it took. */
  played: { givens: string; elapsed: number } | null;
};

export default function ArenaPage({ played }: Props) {
  const { results, percent, start, reset } = useMatch();
  const [puzzle, setPuzzle] = useState(played?.givens ?? FIRST);
  const [set, setSet] = useState<PuzzleSet>('extreme');
  const [preparing, setPreparing] = useState(false);
  const givens = useMemo(() => parseGrid(puzzle), [puzzle]);
  const running = !!results && CONTESTANTS.some((who) => results[who] === undefined);

  const replacePuzzle = async () => {
    setPreparing(true);
    const next =
      set === 'extreme'
        ? EXTREME[randomSeed() % EXTREME.length]!
        : formatGrid((await newPuzzle({ level: set, seed: randomSeed() })).givens);
    reset();
    setPuzzle(next);
    setPreparing(false);
  };

  return (
    <main className={styles.page}>
      <SolverTabs current="#arena" />
      <h1>Solver arena</h1>
      <p>
        Three ways to solve a sudoku, on the same puzzle: brute force, human logic and a neural
        network.
      </p>

      <section className={styles.section} aria-label="Match">
        {played?.givens === puzzle && (
          <p>
            This is the puzzle you just solved. It took you{' '}
            <strong className="by-player">{formatTime(played.elapsed)}</strong>.
          </p>
        )}
        <form
          className={styles.choose}
          onSubmit={(e) => {
            e.preventDefault();
            void replacePuzzle();
          }}
        >
          <button
            type="button"
            className="primary"
            disabled={preparing || running}
            onClick={() => start(givens)}
          >
            {running ? 'Solving' : results ? 'Run again' : 'Start the match'}
          </button>
          <label htmlFor="arena-set">Puzzles</label>
          <select id="arena-set" value={set} onChange={(e) => setSet(e.target.value as PuzzleSet)}>
            {PUZZLE_SETS.map((s) => (
              <option key={s} value={s}>
                {SET_NAMES[s]}
              </option>
            ))}
          </select>
          <button type="submit" disabled={preparing || running}>
            {preparing ? 'Preparing' : 'Another puzzle'}
          </button>
        </form>
        <div className={styles.cards}>
          {CONTESTANTS.map((who) => (
            <ContestantCard
              key={who}
              who={who}
              givens={givens}
              attempt={results?.[who]}
              started={!!results}
              percent={who === 'network' ? percent : null}
            >
              {HOW[who]}
            </ContestantCard>
          ))}
        </div>
        <p role="status" className={styles.soft}>
          {results && !running && 'The match is over. Your browser measured these times just now.'}
        </p>
      </section>

      <Scoreboard />
      <LanguageModels />
    </main>
  );
}
