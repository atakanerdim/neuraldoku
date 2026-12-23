import { useMemo, useState } from 'react';
import type { PointerEvent } from 'react';
import type { GameRecord } from '../game/events';
import { filledAt, finishTime, leadOf, progressOf } from '../game/race';
import type { Progress } from '../game/race';
import type { GameState } from '../game/state';
import { formatTime } from './labels';

/** The outcome of a finished race, and how it went. */
export function RaceResult({ record, state }: { record: GameRecord; state: GameState }) {
  const lead = leadOf(record);
  if (!record.race || lead === null) return null;
  const { moves, ghost } = record.race;
  const mistakes = ghost.filter((e) => e.type === 'place' && !e.correct).length;
  const margin = formatTime(Math.abs(lead));
  return (
    <section className="race-result" aria-label="Race result">
      <h3>
        {margin === '00:00'
          ? 'You and the ghost finished together'
          : lead > 0
            ? `You beat the ghost by ${margin}`
            : `The ghost beat you by ${margin}`}
      </h3>
      <RaceChart record={record} />
      <p>
        The ghost made {mistakes} {mistakes === 1 ? 'mistake' : 'mistakes'} and took no hints.
        {state.hints > 0 && ` You took ${state.hints}.`}
      </p>
      <p className="soft">
        The ghost is a model, not a person.{' '}
        {moves === 0
          ? 'It had no games of yours to go by, so it played at the pace assumed for a new player.'
          : `It played at the pace and with the chances of success estimated from your earlier games (pace measured on ${moves} ${moves === 1 ? 'digit' : 'digits'}).`}{' '}
        How long each technique usually takes is an assumption, not a measurement.
      </p>
    </section>
  );
}

/** Inner size of the drawing; it stretches, so the text sits outside the SVG. */
const WIDTH = 1000;
const HEIGHT = 100;

function RaceChart({ record }: { record: GameRecord }) {
  const [hovered, setHovered] = useState<number | null>(null);
  const { player, ghost, duration, total } = useMemo(() => {
    const ghostEvents = record.race?.ghost ?? [];
    return {
      player: progressOf(record, record.events),
      ghost: progressOf(record, ghostEvents),
      duration: Math.max(finishTime(record.events) ?? 0, finishTime(ghostEvents) ?? 0),
      total: [...record.puzzle.givens].filter((digit) => digit === '.').length,
    };
  }, [record]);

  const x = (t: number) => ((t / duration) * WIDTH).toFixed(1);
  const y = (filled: number) => (HEIGHT - (filled / total) * HEIGHT).toFixed(1);
  const line = (progress: Progress[]) =>
    `M0 ${HEIGHT}` + progress.map(({ t, filled }) => `H${x(t)}V${y(filled)}`).join('');
  const hover = (event: PointerEvent<SVGSVGElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const share = (event.clientX - box.left) / box.width;
    setHovered(Math.min(1, Math.max(0, share)) * duration);
  };
  const lanes = [
    { name: 'You', kind: 'player', progress: player, end: finishTime(record.events) ?? 0 },
    {
      name: 'Ghost',
      kind: 'model',
      progress: ghost,
      end: finishTime(record.race?.ghost ?? []) ?? 0,
    },
  ];

  return (
    <figure className="race-chart">
      <figcaption>
        {hovered === null ? 'Cells filled over time' : `Cells filled at ${formatTime(hovered)}`}
      </figcaption>
      <ul>
        {lanes.map(({ name, kind, progress, end }) => (
          <li key={kind}>
            <span className={`key-line ${kind}`} aria-hidden="true" />
            {name}:{' '}
            {hovered === null
              ? `finished at ${formatTime(end)}`
              : `${filledAt(progress, hovered)} of ${total}`}
          </li>
        ))}
      </ul>
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        preserveAspectRatio="none"
        role="img"
        aria-label="Cells filled over time by you and by the ghost"
        onPointerMove={hover}
        onPointerLeave={() => setHovered(null)}
      >
        {hovered !== null && <path d={`M${x(hovered)} 0V${HEIGHT}`} className="crosshair" />}
        <path d={line(ghost)} className="curve model" />
        <path d={line(player)} className="curve player" />
      </svg>
      <div className="time-axis" aria-hidden="true">
        <span>{formatTime(0)}</span>
        <span>{formatTime(duration)}</span>
      </div>
    </figure>
  );
}
