import { useMemo, useState } from 'react';
import type { PointerEvent } from 'react';
import { Doku } from '../doku/Doku';
import type { GameRecord } from '../game/events';
import { filledAt, finishTime, progressOf } from '../game/race';
import type { Progress } from '../game/race';
import { rivalProgress, rivalTime } from '../predict/rounds';
import { OFFER_THRESHOLD, stuckTimeline } from '../predict/stuck';
import type { Pace } from '../predict/stuck';
import { formatTime } from './labels';
import styles from './RoundChart.module.css';
import { plural } from './words';

/** Inner size of the drawing; it stretches, so the text sits outside the SVG. */
const WIDTH = 1000;
const HEIGHT = 100;
const MINUTE = 60_000;

/** Whole minutes along the axis, five steps at most. */
export function minuteTicks(duration: number): number[] {
  const minutes = duration / MINUTE;
  const step = [1, 2, 5, 10, 15, 20, 30, 60].find((size) => minutes / size <= 5) ?? 120;
  return Array.from({ length: Math.floor(minutes / step) + 1 }, (_, i) => i * step);
}

/** Between two changes of either count, who was ahead and by how much. */
function leads(player: Progress[], rival: Progress[], duration: number) {
  const times = [...new Set([...player, ...rival].map(({ t }) => t)), duration]
    .filter((t) => t <= duration)
    .sort((a, b) => a - b);
  return times.slice(0, -1).map((from, i) => {
    const [you, its] = [filledAt(player, from), filledAt(rival, from)];
    return {
      from,
      to: times[i + 1]!,
      low: Math.min(you, its),
      high: Math.max(you, its),
      ahead: you > its,
    };
  });
}

/** Stretches in which the player seemed stuck, from the model that decides when to offer a hint. */
function stretches(points: readonly { t: number; stuck: number }[]) {
  const found: { from: number; to: number }[] = [];
  for (const { t, stuck } of points) {
    if (stuck < OFFER_THRESHOLD) continue;
    const last = found.at(-1);
    if (last && t - last.to <= 1000) last.to = t;
    else found.push({ from: t, to: t });
  }
  return found;
}

/** The round minute by minute: the digits of both sides, and who was ahead. */
export function RoundChart({ record, pace }: { record: GameRecord; pace: Pace }) {
  const [asked, setAsked] = useState<number | null>(null);
  const round = useMemo(() => {
    const rival = rivalProgress(record);
    const time = finishTime(record.events);
    const its = rivalTime(record);
    if (!rival || time === null || its === null) return null;
    const player = progressOf(record, record.events);
    const duration = Math.max(time, its);
    return {
      player,
      rival,
      time,
      its,
      duration,
      total: player.at(-1)!.filled,
      leads: leads(player, rival, duration),
      stuck: stretches(stuckTimeline(record, pace)),
      hints: record.events.filter(({ type }) => type === 'hint'),
    };
  }, [record, pace]);
  if (!round) return null;

  const { player, rival, time, its, duration, total, stuck, hints } = round;
  const x = (t: number) => Number(((t / duration) * WIDTH).toFixed(1));
  const y = (filled: number) => Number((HEIGHT - (filled / total) * HEIGHT).toFixed(1));
  const at = (t: number) => ({ left: `${(t / duration) * 100}%` });
  const line = (progress: Progress[]) =>
    `M0 ${HEIGHT}${progress.map(({ t, filled }) => `H${x(t)}V${y(filled)}`).join('')}`;
  const area = (ahead: boolean) =>
    round.leads
      .filter((lead) => lead.ahead === ahead && lead.high > lead.low)
      .map(({ from, to, low, high }) => `M${x(from)} ${y(low)}V${y(high)}H${x(to)}V${y(low)}z`)
      .join('');
  const ask = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const share = (event.clientX - box.left) / box.width;
    setAsked(Math.min(1, Math.max(0, share)) * duration);
  };
  const [you, doku] = asked === null ? [0, 0] : [filledAt(player, asked), filledAt(rival, asked)];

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
          aria-label={`Digits over time. You had all ${total} after ${formatTime(time)}; Doku’s time was ${formatTime(its)}.`}
        >
          <path d={area(true)} className={styles.ahead} />
          <path d={area(false)} className={styles.behind} />
          <path d={line(rival)} className={styles.line} />
          <path d={line(player)} className={`${styles.line} ${styles.you}`} />
          {asked !== null && <path d={`M${x(asked)} 0V${HEIGHT}`} className={styles.crosshair} />}
        </svg>
        <span className={styles.end} style={at(its)}>
          <Doku look={{ x: -0.4, y: 0.4 }} />
        </span>
        <span className={`${styles.end} ${styles.you}`} style={at(time)} />
        <div className={styles.under} aria-hidden="true">
          {stuck.map(({ from, to }) => (
            <span
              key={from}
              className={styles.stuck}
              style={{ ...at(from), width: `${((to - from) / duration) * 100}%` }}
            />
          ))}
          {hints.map(({ t }) => (
            <span key={t} className={styles.hint} style={at(t)} />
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
      </div>
      <figcaption>
        <p className={`key ${styles.legend}`}>
          <span>
            <i className="you" />
            you, done at {formatTime(time)}
          </span>
          <span>
            <i />
            {record.race ? 'Doku, done at' : 'Doku’s guess,'} {formatTime(its)}
          </span>
          {stuck.length > 0 && (
            <span>
              <i className={styles.stuckKey} />
              it thought you were stuck
            </span>
          )}
          {hints.length > 0 && (
            <span>
              <i className={styles.hintKey} />
              you took a hint
            </span>
          )}
        </p>
        <p className={styles.now}>
          {asked === null
            ? 'The colored area shows who was ahead.'
            : `At ${formatTime(asked)}: ${plural(you, 'digit')} for you, ${doku} for Doku.`}
        </p>
      </figcaption>
    </figure>
  );
}
