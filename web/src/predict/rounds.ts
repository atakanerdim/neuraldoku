/**
 * Every game is a round against Doku: it says how long the player will need, and the player tries
 * to be faster. In a race it plays the same puzzle itself (ghost.ts). This file follows its side
 * of a round and keeps the score.
 */
import type { GameRecord } from '../game/events';
import { finishTime, progressOf } from '../game/race';
import type { Progress } from '../game/race';
import { practicedMoments } from './forecast';

/** The time to beat (ms); null in older records, which have neither a forecast nor a race. */
export function rivalTime({ race, forecast }: GameRecord): number | null {
  return race ? finishTime(race.ghost) : (forecast?.expected ?? null);
}

/**
 * How its side of the board fills up. In a race that is what the ghost does. Otherwise it is how
 * the game goes if the forecast is right: at a practiced player's rhythm, stretched to that time.
 */
export function rivalProgress(record: GameRecord): Progress[] | null {
  const { race, forecast, puzzle } = record;
  if (race) return progressOf(record, race.ghost);
  const moments = forecast ? practicedMoments(puzzle.givens) : null;
  if (!forecast || !moments) return null;
  const stretch = forecast.expected / moments.at(-1)!;
  return [
    { t: 0, filled: 0 },
    ...moments.map((moment, i) => ({ t: moment * stretch, filled: i + 1 })),
  ];
}

/** One finished game against the time to beat. */
export type Round = {
  game: GameRecord;
  time: number;
  rival: number;
  /** The player was faster. */
  won: boolean;
};

export const roundsOf = (games: readonly GameRecord[]): Round[] =>
  games.flatMap((game) => {
    const [time, rival] = [finishTime(game.events), rivalTime(game)];
    return time === null || rival === null ? [] : [{ game, time, rival, won: time < rival }];
  });
