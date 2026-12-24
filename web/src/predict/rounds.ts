/**
 * Every game is a round against Doku: it says how long the player will need, and the player tries
 * to be faster. In a race it plays the same puzzle itself (ghost.ts). This file follows its side
 * of a round and keeps the score.
 */
import type { GameRecord } from '../game/events';
import { filledAt, finishTime, progressOf } from '../game/race';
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

/**
 * How many digits a player with `filled` of them is ahead at time `t`; negative if Doku is. Null
 * without a time to beat, and once that time is up: from then on nobody runs beside the player.
 */
export function leadAt(
  record: GameRecord,
  rival: readonly Progress[] | null,
  filled: number,
  t: number,
): number | null {
  const time = rivalTime(record);
  return rival && time !== null && t < time ? filled - filledAt(rival, t) : null;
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

/** A guess this close to the player's time counts as a hit. */
const CLOSE = 0.06;

export type Ending = {
  /** From the player's side. `known`: Doku had guessed the time almost exactly. */
  verdict: 'won' | 'lost' | 'known' | 'even';
  /** By how much the player was faster (ms). */
  lead: number;
};

/** How a finished game went; null without a time to beat. */
export function endingOf(game: GameRecord): Ending | null {
  const [round] = roundsOf([game]);
  if (!round) return null;
  const lead = round.rival - round.time;
  if (!game.race && Math.abs(lead) < CLOSE * round.rival) return { verdict: 'known', lead };
  if (Math.abs(lead) < 1000) return { verdict: 'even', lead };
  return { verdict: lead > 0 ? 'won' : 'lost', lead };
}
