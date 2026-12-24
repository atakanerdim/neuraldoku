import { useEffect, useState } from 'react';
import type { GameRecord } from '../game/events';
import { formatTime } from '../ui/labels';
import { handIn } from './game';
import styles from './League.module.css';
import { codeOf } from './server';
import type { LeagueGame } from './server';
import { hintCount, sentenceFor } from './words';

/** After these the same moves may well be taken a little later. */
const PASSING = new Set(['offline', 'server_error', 'too_many_requests']);

/** What the server says about a game that has just ended. */
export function LeagueResult({ record }: { record: GameRecord }) {
  const [game, setGame] = useState<LeagueGame | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [tries, setTries] = useState(1);
  useEffect(() => {
    let current = true;
    handIn(record).then(
      (answer) => current && setGame(answer),
      (error: unknown) => current && setProblem(codeOf(error)),
    );
    return () => void (current = false);
  }, [record, tries]);

  const again = () => {
    setProblem(null);
    setTries((n) => n + 1);
  };
  useEffect(() => {
    if (problem !== 'offline') return;
    window.addEventListener('online', again);
    return () => window.removeEventListener('online', again);
  }, [problem]);

  if (problem) {
    return (
      <div className={styles.result}>
        <p role="alert">{sentenceFor(problem)}</p>
        {PASSING.has(problem) && (
          <>
            <p>
              The clock runs until the game arrives. If you go on later, the League page sends it by
              itself.
            </p>
            <button type="button" onClick={again}>
              Send it again
            </button>
          </>
        )}
      </div>
    );
  }
  if (!game)
    return (
      <p role="status" className={styles.result}>
        Sending your game to the league.
      </p>
    );
  // On another device, for example.
  if (game.state !== 'solved')
    return (
      <p role="status" className={styles.result}>
        This game had been given up in the league before you solved it, so it does not count.
      </p>
    );
  return (
    <div className={styles.result}>
      <p role="status">
        In the league: <strong>{formatTime(game.ms!)}</strong> with {hintCount(game.hints!)}.{' '}
        {game.waiting
          ? 'The game was unusually even or quick, so someone looks at it before it counts.'
          : 'It counts for the ranking.'}
      </p>
    </div>
  );
}
