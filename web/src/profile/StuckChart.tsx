import { useMemo, useState } from 'react';
import type { PointerEvent } from 'react';
import type { GameRecord } from '../game/events';
import { OFFER_THRESHOLD } from '../predict/stuck';
import { formatPercent, formatTime, LEVEL_NAMES } from '../ui/labels';
import styles from './Profile.module.css';
import { lastStuckGame } from './stuckGame';
import type { Offer, StuckGame } from './stuckGame';
import { usePerson } from './text';

const ANSWERS: Record<Offer['answer'], string> = {
  accepted: 'accepted',
  declined: 'declined',
  ignored: 'kept playing',
};

export function StuckChart({ games }: { games: readonly GameRecord[] }) {
  const { they, their } = usePerson();
  const last = useMemo(() => lastStuckGame(games), [games]);
  return (
    <figure className={styles.panel}>
      <figcaption>
        <h2>
          When did {they} get stuck in {their} last game?
        </h2>
        {last ? (
          <p>
            The pink area is how likely the hidden Markov model thinks {they} are stuck; the blue
            ticks below are the digits {they} placed. The longer the gap, the higher the chance, and
            past the threshold the game offers a hint.
          </p>
        ) : (
          <p>Finish or abandon a game that lasts at least a minute and it will appear here.</p>
        )}
      </figcaption>
      {last && <Timeline last={last} />}
    </figure>
  );
}

/** Inner size of the drawing; width and height stretch separately, so the text sits outside the SVG. */
const WIDTH = 1000;
const HEIGHT = 100;

function Timeline({ last }: { last: StuckGame }) {
  const { they } = usePerson();
  const { game, duration, points, placements, offers, otherModel } = last;
  const [hovered, setHovered] = useState<number | null>(null);
  const x = (t: number) => (t / duration) * WIDTH;
  const y = (chance: number) => HEIGHT - chance * HEIGHT;
  const peak = points.reduce((a, b) => (b.stuck > a.stuck ? b : a));
  const shown = hovered === null ? peak : points[hovered]!;
  const curve = points.map(({ t, stuck }) => `L${x(t).toFixed(1)} ${y(stuck).toFixed(1)}`);

  const hover = (event: PointerEvent<SVGSVGElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const share = (event.clientX - box.left) / box.width;
    const index = Math.round((share * duration) / 1000) - 1;
    setHovered(Math.min(points.length - 1, Math.max(0, index)));
  };

  return (
    <>
      <p className={styles.readout}>
        <span>
          {LEVEL_NAMES[game.puzzle.level]} game, {formatTime(duration)}
        </span>
        <span>
          {hovered === null && 'Peak: '}
          {formatTime(shown.t)}, {formatPercent(shown.stuck)}
        </span>
      </p>
      <div>
        <svg
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          preserveAspectRatio="none"
          className={styles.timeline}
          role="img"
          aria-label={`Chance of being stuck during the game. Peak ${formatPercent(peak.stuck)} at ${formatTime(peak.t)}.`}
          onPointerMove={hover}
          onPointerLeave={() => setHovered(null)}
        >
          <path
            d={`M${x(points[0]!.t)} ${HEIGHT}${curve.join('')}L${x(points.at(-1)!.t)} ${HEIGHT}Z`}
            className={styles.area}
          />
          <path d={`M0 ${y(OFFER_THRESHOLD)}H${WIDTH}`} className={styles.threshold} />
          {offers.map(({ t, answer }) => (
            <path
              key={t}
              d={`M${x(t)} 0V${HEIGHT}`}
              className={answer === 'accepted' ? styles.acceptedMark : styles.offerMark}
            />
          ))}
          {hovered !== null && (
            <path d={`M${x(shown.t)} 0V${HEIGHT}`} className={styles.crosshair} />
          )}
        </svg>
        <svg
          viewBox={`0 0 ${WIDTH} 1`}
          preserveAspectRatio="none"
          className={styles.moves}
          aria-hidden="true"
        >
          <path d={placements.map((t) => `M${x(t)} 0V1`).join('')} className={styles.move} />
        </svg>
        <div className={styles.timeAxis} aria-hidden="true">
          {[0, duration / 2, duration].map((t) => (
            <span key={t}>{formatTime(t)}</span>
          ))}
        </div>
      </div>
      <p className={styles.keys}>
        <span>
          <svg viewBox="0 0 20 12" aria-hidden="true">
            <path d="M0 6H20" className={styles.threshold} />
          </svg>
          Hint threshold, {formatPercent(OFFER_THRESHOLD)}
        </span>
        {offers.map(({ t, answer }) => (
          <span key={t}>
            <svg viewBox="0 0 20 12" aria-hidden="true">
              <path
                d="M10 0V12"
                className={answer === 'accepted' ? styles.acceptedMark : styles.offerMark}
              />
            </svg>
            {formatTime(t)} hint offered, {they} {ANSWERS[answer]}
          </span>
        ))}
      </p>
      <p className={styles.soft}>
        The threshold and the model’s rates were chosen by hand, not measured from players.
        {otherModel &&
          ' The offers in this game came from another version of the model, so the curve may not line up with them.'}
      </p>
    </>
  );
}
