import { useMemo, useRef, useState } from 'react';
import { formatGrid, parseGrid } from '../engine/grid';
import { randomSeed } from '../engine/random';
import { solveUnique } from '../engine/solver';
import { newPuzzle } from '../game/newPuzzle';
import lab from '../lab/Lab.module.css';
import { OtherRooms, Rooms } from '../lab/Rooms';
import { formatTime } from '../ui/labels';
import { bringUp } from '../ui/motion';
import styles from './Arena.module.css';
import { Contender, Player } from './Contender';
import { CONTESTANTS } from './contestants';
import { EXTREME, PUZZLE_SETS } from './puzzleSets';
import type { PuzzleSet } from './puzzleSets';
import { LanguageModels, Scoreboard } from './Scoreboard';
import { SET_NAMES } from './text';
import { useMatch } from './useMatch';

/** The rulebook gets halfway through this one before it is stuck. */
const FIRST = EXTREME[53]!;

type Props = {
  /** The puzzle the player has just solved, and how long it took. */
  played: { givens: string; elapsed: number } | null;
};

/** Doku's network against two programs that know the rules, on the same puzzle. */
export default function ArenaPage({ played }: Props) {
  const { results, percent, start } = useMatch();
  const [puzzle, setPuzzle] = useState(played?.givens ?? FIRST);
  const [preparing, setPreparing] = useState(false);
  const match = useRef<HTMLElement>(null);
  const givens = useMemo(() => parseGrid(puzzle), [puzzle]);
  const own = played?.givens === puzzle ? played : null;
  const answer = useMemo(() => (own ? solveUnique(givens) : null), [own, givens]);
  const running = !!results && CONTESTANTS.some((who) => results[who] === undefined);
  const over = !!results && !running;
  const disabled = preparing || running;

  const begin = (next: string) => {
    start(parseGrid(next));
    bringUp(match.current);
  };

  const another = async (set: PuzzleSet) => {
    setPreparing(true);
    const next =
      set === 'extreme'
        ? EXTREME[randomSeed() % EXTREME.length]!
        : formatGrid((await newPuzzle({ level: set, seed: randomSeed() })).givens);
    setPuzzle(next);
    setPreparing(false);
    begin(next);
  };

  return (
    <main className={`page ${lab.lab}`}>
      <Rooms current="#arena" />
      <header className={lab.lead}>
        <h1>The arena</h1>
        <p>
          {own
            ? 'You have just solved this puzzle. Now see how others do it: '
            : 'There is more than one way to solve a sudoku. Here the same puzzle goes to '}
          brute force, human logic and Doku’s neural network.
        </p>
      </header>

      <section aria-label="Match" className={styles.match} ref={match}>
        <div className={styles.start}>
          <button
            type="button"
            className="primary big"
            disabled={disabled}
            onClick={() => begin(puzzle)}
          >
            {running ? 'Solving' : over ? 'Run it again' : 'Start the match'}
          </button>
          <p role="status">
            {over
              ? 'The match is over. Your browser measured these times just now.'
              : 'They all run right here, on your device.'}
          </p>
        </div>
        <div className={styles.contenders} data-count={CONTESTANTS.length + (own ? 1 : 0)}>
          {own && answer && <Player givens={givens} grid={answer} time={formatTime(own.elapsed)} />}
          {CONTESTANTS.map((who) => (
            <Contender
              key={who}
              who={who}
              givens={givens}
              attempt={results?.[who]}
              started={!!results}
              percent={who === 'network' ? percent : null}
            />
          ))}
        </div>
        <fieldset className={styles.again}>
          <legend>Another match, with a puzzle that is</legend>
          {PUZZLE_SETS.map((set) => (
            <button key={set} type="button" disabled={disabled} onClick={() => void another(set)}>
              {SET_NAMES[set]}
            </button>
          ))}
        </fieldset>
      </section>

      <Scoreboard />
      <LanguageModels />
      <OtherRooms current="#arena" />
    </main>
  );
}
