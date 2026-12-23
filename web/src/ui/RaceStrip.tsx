import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { filledAt, filledIn, finishTime, progressOf } from '../game/race';
import type { GameSession } from '../game/session';
import { formatTime } from './labels';

/** The race so far: how many cells you and the ghost have filled. It pauses with the clock. */
export function RaceStrip({ session }: { session: GameSession }) {
  const state = useSyncExternalStore(session.subscribe, session.getState);
  const [, tick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(timer);
  }, []);
  // The ghost's game does not change during the race, so it is worked out once.
  const [{ record }] = useState(session);
  const ghost = useMemo(() => record.race?.ghost ?? [], [record]);
  const progress = useMemo(() => progressOf(record, ghost), [record, ghost]);

  const elapsed = session.elapsed();
  const total = state.givens.filter((digit) => digit === 0).length;
  const finished = finishTime(ghost);
  const ghostIsDone = finished !== null && finished <= elapsed;
  const lanes = [
    { name: 'You', kind: 'player', filled: filledIn(state) },
    { name: 'Ghost', kind: 'model', filled: filledAt(progress, elapsed) },
  ];

  return (
    <section className="race" aria-label="Race">
      {lanes.map(({ name, kind, filled }) => (
        <div key={kind} className="lane">
          <span>{name}</span>
          <span className="track" aria-hidden="true">
            <span className={`run ${kind}`} style={{ width: `${(filled / total) * 100}%` }} />
          </span>
          <span className="number">
            {filled} of {total}
          </span>
        </div>
      ))}
      <p role="status">
        {ghostIsDone && `The ghost finished at ${formatTime(finished)}. Your game goes on.`}
      </p>
    </section>
  );
}
