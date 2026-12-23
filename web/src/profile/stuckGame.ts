import type { GameEvent, GameRecord } from '../game/events';
import { isFinished } from '../game/session';
import { learnPace, STUCK_MODEL, stuckTimeline } from '../predict/stuck';

/** A shorter game has no curve worth drawing. */
const SHORTEST = 60_000;

/** `accepted`: a hint followed. `declined`: turned down. `ignored`: the player kept playing. */
export type Offer = { t: number; answer: 'accepted' | 'declined' | 'ignored' };

export type StuckGame = {
  game: GameRecord;
  duration: number;
  points: { t: number; stuck: number }[];
  placements: number[];
  offers: Offer[];
  /** The offers came from a model with other settings, so the curve may not line up with them. */
  otherModel: boolean;
};

export function offersIn(events: readonly GameEvent[]): Offer[] {
  return events.flatMap((event, i): Offer[] => {
    if (event.type !== 'offer') return [];
    const next = events
      .slice(i + 1)
      .find((e) => ['hint', 'check', 'decline', 'place', 'offer'].includes(e.type));
    const answer =
      next?.type === 'hint' || next?.type === 'check'
        ? 'accepted'
        : next?.type === 'decline'
          ? 'declined'
          : 'ignored';
    return [{ t: event.t, answer }];
  });
}

/** The last finished or abandoned game; the curve is recomputed with the live game's stuck model. */
export function lastStuckGame(games: readonly GameRecord[]): StuckGame | null {
  const finished = games.filter(isFinished).sort((a, b) => a.startedAt.localeCompare(b.startedAt));
  const index = finished.findLastIndex((g) => g.events.at(-1)!.t >= SHORTEST);
  const game = finished[index];
  if (!game) return null;
  return {
    game,
    duration: game.events.at(-1)!.t,
    points: stuckTimeline(game, learnPace(finished.slice(0, index))),
    placements: game.events.flatMap((e) => (e.type === 'place' ? [e.t] : [])),
    offers: offersIn(game.events),
    otherModel: game.events.some((e) => e.type === 'offer' && e.model !== STUCK_MODEL),
  };
}
