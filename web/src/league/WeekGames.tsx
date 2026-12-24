import { useEffect, useRef, useState } from 'react';
import type { GameRecord } from '../game/events';
import type { GameStore } from '../game/storage';
import { formatTime, LEVEL_NAMES } from '../ui/labels';
import styles from './League.module.css';
import { movesOf } from './moves';
import { LEVELS } from './rules';
import { ask, codeOf } from './server';
import type { LeagueGame, Me } from './server';
import { hintCount, sentenceFor } from './words';

function stateOf(game: LeagueGame | undefined): string {
  if (!game) return 'Not played yet.';
  if (game.state === 'playing') return 'The clock is running.';
  if (game.state === 'left') return 'Given up.';
  if (game.state === 'expired') return 'Not finished within three hours.';
  const result = `Solved in ${formatTime(game.ms!)} with ${hintCount(game.hints!)}.`;
  if (game.waiting) return `${result} It is being checked and does not count yet.`;
  return game.rejected
    ? `${result} It was turned down and does not count. If that is wrong, write to the address in the terms.`
    : result;
}

/** What happens to the game that is going on. */
function endOf(current: GameRecord | null): string {
  if (!current) return '';
  return current.league
    ? ' The league game you are in counts as given up.'
    : ' Your current game is recorded as unfinished.';
}

type Props = {
  me: Me;
  store: GameStore;
  current: GameRecord | null;
  /** The player has just picked the nickname, and the form with the focus is gone. */
  isNew: boolean;
  onPlay: (slot: number) => Promise<void>;
  onGaveUp: (id: string) => void;
};

export function WeekGames({ me, store, current, isNew, onPlay, onGaveUp }: Props) {
  const heading = useRef<HTMLHeadingElement>(null);
  const [asking, setAsking] = useState<{ slot: number; what: 'start' | 'give up' } | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  // When what had the focus goes away, a keyboard or a screen reader goes on from the heading.
  useEffect(() => {
    if (isNew) heading.current?.focus();
  }, [isNew]);
  const close = () => {
    setAsking(null);
    heading.current?.focus();
  };

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setProblem(null);
    try {
      await work();
      close();
    } catch (error) {
      setProblem(codeOf(error));
    }
    setBusy(false);
  };
  const giveUp = async (game: LeagueGame) => {
    const record = (await store.all()).find(({ id }) => id === game.id);
    await ask(`POST /games/${game.id}`, { moves: record ? movesOf(record) : [], left: true });
    onGaveUp(game.id);
  };

  return (
    <section aria-labelledby="week-games" className={styles.section}>
      <h2 id="week-games" ref={heading} tabIndex={-1}>
        This week, {me.nick}
      </h2>
      {problem && <p role="alert">{sentenceFor(problem)}</p>}
      <ul className={styles.games}>
        {LEVELS.map((level, slot) => {
          const game = me.games.find((played) => played.slot === slot);
          const question = asking?.slot === slot ? asking.what : null;
          return (
            <li key={level} className={`paper ${game?.state === 'solved' ? styles.solved : ''}`}>
              <div className={styles.game}>
                <i className={styles.tile} aria-hidden="true">
                  {game?.state === 'solved' ? '✓' : slot + 1}
                </i>
                <span>
                  <strong>{LEVEL_NAMES[level]}</strong>
                  {stateOf(game)}
                </span>
                {!game && !question && (
                  <button
                    type="button"
                    className="primary"
                    disabled={busy}
                    aria-label={`Play ${LEVEL_NAMES[level]}`}
                    onClick={() => setAsking({ slot, what: 'start' })}
                  >
                    Play
                  </button>
                )}
                {game?.state === 'playing' && !question && (
                  <span className="actions">
                    <button
                      type="button"
                      className="primary"
                      disabled={busy}
                      onClick={() => void run(() => onPlay(slot))}
                    >
                      Go on
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setAsking({ slot, what: 'give up' })}
                    >
                      Give up
                    </button>
                  </span>
                )}
              </div>
              {question === 'start' && (
                <Question
                  text={`The clock starts when you see the puzzle and does not stop, not even when you leave the page. You have one try and three hours, and every hint counts.${endOf(current)}`}
                  yes="Start the clock"
                  busy={busy}
                  onYes={() => void run(() => onPlay(slot))}
                  onNo={close}
                />
              )}
              {question === 'give up' && (
                <Question
                  text="You cannot play this puzzle again, and it counts as not solved."
                  yes="Give up"
                  busy={busy}
                  onYes={() => void run(() => giveUp(game!))}
                  onNo={close}
                />
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Otherwise a player would not learn that a game was turned down after its week. */
export function EarlierGames({ games }: { games: Me['earlier'] }) {
  return (
    <section aria-labelledby="earlier-games" className={styles.section}>
      <h2 id="earlier-games">Games of earlier weeks that do not count</h2>
      <ul className={styles.games}>
        {games.map((game) => (
          <li key={game.id} className="paper">
            <p>
              <strong>
                {game.lastSeason ? 'Last season, week' : 'Week'} {game.week},{' '}
                {LEVEL_NAMES[LEVELS[game.slot]!]}.
              </strong>{' '}
              {stateOf(game)}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}

type QuestionProps = {
  text: string;
  yes: string;
  busy: boolean;
  onYes: () => void;
  onNo: () => void;
};

export function Question({ text, yes, busy, onYes, onNo }: QuestionProps) {
  const section = useRef<HTMLElement>(null);
  // Focus also scrolls the question into view when it opens below the edge of the screen.
  useEffect(() => section.current?.focus(), []);
  return (
    <section ref={section} tabIndex={-1} className={styles.question} aria-label={yes}>
      <p>{text}</p>
      <div className="actions">
        <button type="button" className="primary" disabled={busy} onClick={onYes}>
          {yes}
        </button>
        <button type="button" className="text" disabled={busy} onClick={onNo}>
          Not now
        </button>
      </div>
    </section>
  );
}
