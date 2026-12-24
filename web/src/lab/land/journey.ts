/** The way the game's Elo model really went: one small step after every move of the player. */
import type { Technique } from '../../engine/techniques';
import type { GameRecord } from '../../game/events';
import { MODELS } from '../../predict';
import { attemptsInGame } from '../../predict/attempts';
import type { EloTracker } from '../../predict/elo';
import type { Attempt } from '../../predict/types';
import { isQuick } from './land';
import type { Spot } from './land';

/** One move of the player, and where it brought the model. */
export type Hop = {
  technique: Technique;
  success: boolean;
  /** It had thought the other outcome the likelier one. */
  surprise: boolean;
  to: Spot;
};

export type Journey = {
  /** The typical new player. */
  from: Spot;
  /** Game by game; games without a move are left out. */
  games: { attempts: Attempt[]; hops: Hop[] }[];
};

/** Its ratings on the two axes of the land. A technique weighs as much as the player met it. */
function spotOf(tracker: EloTracker, counts: ReadonlyMap<Technique, number>): Spot {
  const rating = (quick: boolean) => {
    const own = [...counts].filter(([technique]) => isQuick(technique) === quick);
    const total = own.reduce((sum, [, count]) => sum + count, 0);
    const skill = own.reduce((sum, [t, count]) => sum + count * tracker.skill(t), 0);
    return tracker.ability + (total > 0 ? skill / total : 0);
  };
  return [rating(true), rating(false)];
}

export function journeyOf(records: readonly GameRecord[]): Journey {
  const games = records.map(attemptsInGame).filter((attempts) => attempts.length > 0);
  const counts = new Map<Technique, number>();
  for (const { technique } of games.flat()) counts.set(technique, (counts.get(technique) ?? 0) + 1);

  const tracker = MODELS.elo.startPlayer();
  return {
    from: [0, 0],
    games: games.map((attempts) => ({
      attempts,
      hops: attempts.map(({ technique, success }): Hop => {
        const surprise = tracker.predict({ technique }) > 0.5 !== success;
        tracker.observe({ technique, success });
        return { technique, success, surprise, to: spotOf(tracker, counts) };
      }),
    })),
  };
}
