import { useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { Doku } from '../doku/Doku';
import type { Mood } from '../doku/Doku';
import type { GameRecord } from '../game/events';
import { attemptsOf } from '../predict/attempts';
import { TEMPERS, temperOf } from '../predict/decision';
import type { Forecast } from '../predict/forecast';
import { roundsOf } from '../predict/rounds';
import { Glyph } from './Glyph';
import { formatMinutes, formatRange, LEVEL_NAMES } from './labels';
import styles from './Slip.module.css';
import type { Offer } from './useNextRound';
import { reasonFor } from './words';

type SlipProps = { title: string; level?: string; held?: boolean; children: ReactNode };

/** A note from Doku, in its own words. On the home page it holds the paper in its hands. */
export function Slip({ title, level, held, children }: SlipProps) {
  return (
    <section className={`paper ${styles.slip}`} aria-label={title}>
      {held && (
        <>
          <span className={styles.hand} aria-hidden="true" />
          <span className={styles.hand} aria-hidden="true" />
        </>
      )}
      <h2>
        {title}
        {level && <span className={styles.level}>{level}</span>}
      </h2>
      {children}
    </section>
  );
}

/** The app has just been opened. Later, Doku comes along from the page before. */
let opening = true;

/** Doku looks over the edge of the slip it holds. It does not mind a poke. */
export function Holding({
  mood,
  className = '',
  children,
}: {
  mood: Mood;
  className?: string;
  children: ReactNode;
}) {
  const [jumps, setJumps] = useState(0);
  const [arriving] = useState(() => opening);
  useEffect(() => void (opening = false), []);
  return (
    <div className={`${styles.holding} ${arriving ? styles.arriving : ''} ${className}`}>
      <button
        type="button"
        className={styles.face}
        aria-label="Poke Doku"
        onClick={() => setJumps(jumps + 1)}
      >
        <Doku lead mood={mood} jumps={jumps} />
      </button>
      {children}
    </div>
  );
}

/** The large words on a slip, and what they are about. */
export function Guess({
  large,
  thinking,
  children,
}: {
  large: string;
  thinking?: boolean;
  children: ReactNode;
}) {
  return (
    <p className={styles.guess}>
      <b className={thinking ? styles.thinking : undefined}>{large}</b>
      <span>{children}</span>
    </p>
  );
}

/** `known`: the player has made moves it could learn from. */
export function TimeGuess({ forecast, known }: { forecast?: Forecast | null; known: boolean }) {
  return (
    <Guess large={forecast ? formatMinutes(forecast.expected) : 'No idea'}>
      is my guess for {known ? 'you' : 'someone I never met'}.{' '}
      {forecast && <span>Likely {formatRange(forecast.low, forecast.high)}.</span>}
    </Guess>
  );
}

const MOODS: Record<(typeof TEMPERS)[number]['name'], Mood> = {
  Kind: 'calm',
  Fair: 'smug',
  Mean: 'sore',
};
const OFTEN = { Kind: '9 in 10 right', Fair: '7 in 10 right', Mean: 'half right' };

type TemperProps = Pick<Offer, 'target' | 'onTarget'> & {
  /** Whom it should be hard on. */
  on?: string;
};

/** How hard the next puzzle should be. */
export function Temper({ target, onTarget, on = 'you' }: TemperProps) {
  return (
    <fieldset className={`choices ${styles.temper}`}>
      <legend>How hard should it be on {on}?</legend>
      {TEMPERS.map((temper) => (
        <label key={temper.name}>
          <input
            type="radio"
            name="temper"
            checked={temper === temperOf(target)}
            onChange={() => onTarget(temper.target)}
          />
          <span>
            <Doku mood={MOODS[temper.name]} look={{ x: 0, y: 0.2 }} />
            {temper.name}
            <small>{OFTEN[temper.name]}</small>
          </span>
        </label>
      ))}
    </fieldset>
  );
}

type NextProps = Offer & {
  /** All of the player's records. */
  past: readonly GameRecord[];
  /** On the home page Doku holds it. */
  held?: boolean;
  /** The page has the choice of how hard it should be somewhere else. */
  plain?: boolean;
};

/** The round it offers next: its guess about the player's time, and why it picked this puzzle. */
export function NextSlip(props: NextProps) {
  const { past, round, held, plain, starting, target, onPlay, onTarget } = props;
  const number = useMemo(() => roundsOf(past).length + 1, [past]);
  const attempts = useMemo(() => attemptsOf(past), [past]);
  const known = attempts.length > 0;
  const met = attempts.some((attempt) => attempt.technique === round?.choice.technique);
  const { technique, trying: [tried] = [] } = round?.choice ?? {};
  return (
    <Slip
      title={`Round ${number}`}
      level={round ? LEVEL_NAMES[round.puzzle.rating.level] : undefined}
      held={held}
    >
      {!round ? (
        <Guess large="Let me think" thinking>
          I am going through my puzzles to find one for you.
        </Guess>
      ) : (
        <TimeGuess forecast={round.forecast} known={known} />
      )}
      <button
        type="button"
        className={`primary big ${styles.play}`}
        disabled={starting}
        onClick={onPlay}
      >
        {starting ? 'One moment' : `Play round ${number}`}
      </button>
      <div className={styles.why}>
        {round && technique && (
          <>
            <Glyph technique={known ? (tried ?? technique) : 'hidden-single'} />
            <p>
              {known
                ? reasonFor(round.choice, met)
                : 'I know nothing about you yet. Play this one, and I start guessing how you play.'}{' '}
              {known && !plain && <a href="#pick">See how I pick</a>}
            </p>
          </>
        )}
      </div>
      {known && !plain && <Temper target={target} onTarget={onTarget} />}
    </Slip>
  );
}
