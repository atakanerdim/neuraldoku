import { useMemo, useState } from 'react';
import type { PointerEvent } from 'react';
import type { GameRecord } from '../game/events';
import { OFFER_THRESHOLD } from '../predict/stuck';
import { formatPercent, formatTime } from '../ui/labels';
import { minuteTicks } from '../ui/RoundChart';
import styles from './StuckChart.module.css';
import { lastStuckGame } from './stuckGame';
import type { Offer, StuckGame } from './stuckGame';
import { usePerson } from './text';

const ANSWERS: Record<Offer['answer'], string> = {
  accepted: 'took it',
  declined: 'said no',
  ignored: 'played on',
};

/** Second by second through the last game: how likely it was that the player was stuck. */
export function StuckChart({ games }: { games: readonly GameRecord[] }) {
  const { they, their } = usePerson();
  const last = useMemo(() => lastStuckGame(games), [games]);
  return (
    <section aria-labelledby="stuck">
      <h2 id="stuck">
        When did {they} get stuck in {their} last game?
      </h2>
      {last ? (
        <>
          <p className={styles.intro}>
            The longer it takes until the next digit, the likelier I think it is that {they} are
            stuck. When the hill reaches the line, I offer a hint. A hidden Markov model works this
            out from {their} pauses alone.
          </p>
          <Timeline last={last} />
        </>
      ) : (
        <p className={styles.intro}>Play a game for a minute or longer, and it appears here.</p>
      )}
    </section>
  );
}

/** Inner size of the drawing; it stretches, so the text sits outside the SVG. */
const WIDTH = 1000;
const HEIGHT = 100;
const MINUTE = 60_000;

function Timeline({ last }: { last: StuckGame }) {
  const { they } = usePerson();
  const { duration, points, placements, offers, otherModel } = last;
  const [asked, setAsked] = useState<number | null>(null);
  const x = (t: number) => Number(((t / duration) * WIDTH).toFixed(1));
  const y = (chance: number) => Number((HEIGHT - chance * HEIGHT).toFixed(1));
  const at = (t: number) => ({ left: `${(t / duration) * 100}%` });
  const peak = points.reduce((a, b) => (b.stuck > a.stuck ? b : a));
  const shown = asked === null ? null : points[asked]!;
  const curve = points.map(({ t, stuck }) => `L${x(t)} ${y(stuck)}`).join('');

  const ask = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const share = (event.clientX - box.left) / box.width;
    const index = Math.round((share * duration) / 1000) - 1;
    setAsked(Math.min(points.length - 1, Math.max(0, index)));
  };

  return (
    <figure className={styles.chart}>
      <div
        className={styles.plot}
        onPointerMove={ask}
        onPointerDown={ask}
        onPointerLeave={() => setAsked(null)}
      >
        <svg
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          preserveAspectRatio="none"
          role="img"
          aria-label={`Chance of being stuck during the game. It was highest after ${formatTime(peak.t)}, at ${formatPercent(peak.stuck)}.`}
        >
          <path
            d={`M${x(points[0]!.t)} ${HEIGHT}${curve}L${x(points.at(-1)!.t)} ${HEIGHT}Z`}
            className={styles.hill}
          />
          <path d={`M0 ${y(OFFER_THRESHOLD)}H${WIDTH}`} className={styles.line} />
          {shown && <path d={`M${x(shown.t)} 0V${HEIGHT}`} className={styles.crosshair} />}
        </svg>
        {offers.map(({ t, answer }) => (
          <span
            key={t}
            className={answer === 'accepted' ? `${styles.offer} ${styles.taken}` : styles.offer}
            style={{ ...at(t), top: `${100 - OFFER_THRESHOLD * 100}%` }}
          />
        ))}
      </div>
      <div className={styles.digits} aria-hidden="true">
        {placements.map((t) => (
          <i key={t} style={at(t)} />
        ))}
      </div>
      <div className={styles.axis} aria-hidden="true">
        {minuteTicks(duration).map((minute, i) => (
          <span key={minute} style={at(minute * MINUTE)}>
            {minute}
            {i === 0 && ' min'}
          </span>
        ))}
      </div>
      <figcaption>
        <p className="key">
          <span>
            <i className={styles.hillKey} />
            chance that {they} are stuck
          </span>
          <span>
            <i className={styles.digitKey} />a digit
          </span>
          {offers.length > 0 && (
            <span>
              <i className={styles.offerKey} />
              hint offered
            </span>
          )}
        </p>
        <p className={styles.now}>
          {shown
            ? `After ${formatTime(shown.t)}: ${formatPercent(shown.stuck)}.`
            : `The highest point was ${formatPercent(peak.stuck)}, after ${formatTime(peak.t)}.`}
        </p>
        {offers.length > 0 && (
          <ul className={styles.offers}>
            {offers.map(({ t, answer }) => (
              <li key={t}>
                {formatTime(t)}: hint offered, {they} {ANSWERS[answer]}
              </li>
            ))}
          </ul>
        )}
        <p className={styles.small}>
          The line at {formatPercent(OFFER_THRESHOLD)} and the model’s other numbers were chosen by
          hand, not measured from players.
          {otherModel &&
            ' The offers in this game came from another version of the model, so the hill may not line up with them.'}
        </p>
      </figcaption>
    </figure>
  );
}
