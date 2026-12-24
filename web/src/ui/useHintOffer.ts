import { useEffect, useState } from 'react';
import type { GameSession } from '../game/session';
import { mayOffer, OFFER_THRESHOLD, STUCK_MODEL, StuckTracker } from '../predict/stuck';
import type { Pace } from '../predict/stuck';

/** Watches the game once a second and offers a hint if the player looks stuck and one is due. */
export function useHintOffer(session: GameSession, pace: Pace, allowed: boolean) {
  const [tracker] = useState(() => new StuckTracker(session.record, pace));
  useEffect(() => {
    const timer = setInterval(() => {
      session.tick();
      const { events } = session.record;
      tracker.update(events, session.elapsed());
      const stuck = tracker.settled && tracker.stuck >= OFFER_THRESHOLD;
      if (allowed && stuck && mayOffer(events)) {
        session.offer(tracker.stuck, STUCK_MODEL);
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [session, tracker, allowed]);
}
