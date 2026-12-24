/**
 * How long will this game take the player? A forecast made before the first move.
 *
 * Two parts, multiplied:
 * - The puzzle: the measured seconds of every move on the easiest path (`MOVE_SECONDS`), added up.
 *   That is the expected time of a practiced player.
 * - The player: how many times longer than that their finished games took. Whole games are used,
 *   not the pace per digit (stuck.ts), so that reading the board, slips and hints count too.
 *
 * The second part is Bayesian. On a logarithmic scale the ratios of one player are taken as
 * normally distributed, with unknown mean and spread. Both start from a guess about new players
 * and are updated with every finished game; the forecast is then a Student t distribution. So the
 * range narrows as games come in, and widens for a player whose times vary a lot.
 *
 * On people's mean times the first part is right on average, for short and long puzzles alike
 * (forecast.test.ts). ASSUMPTION: every number in this file was chosen by hand, and the forecasts
 * themselves were not measured on players of this game.
 */
import type { Level } from '../engine/difficulty';
import { candidatesOf, parseGrid } from '../engine/grid';
import { deduceNext, easiestMove } from '../engine/techniques';
import type { GameRecord } from '../game/events';
import { finishTime } from '../game/race';
import { MOVE_SECONDS, NEW_PLAYER } from './stuck';

/** If any number below or the computation changes, this name changes too. */
export const FORECAST_MODEL = 'time-1';

/** The guess about new players: how many times longer than practiced ones they take. */
const PRIOR_LOG_RATIO = Math.log(NEW_PLAYER.slowness);
/** How much one player's games differ from each other: standard deviation of the log ratio. */
const PRIOR_SPREAD = 0.35;
/** The guess about the player counts as this many games. Players then differ by about 0.5. */
const PRIOR_GAMES = 0.5;
/** The guess about the spread counts as this many games. */
const PRIOR_SPREAD_GAMES = 6;

/**
 * A game at another level counts as this much of a game: someone slower than others on easy
 * puzzles is probably slower on expert ones too, but not by the same factor.
 */
const OTHER_LEVEL = 0.25;
/** Only the latest finished games count, because players get faster. */
const LATEST_GAMES = 20;

/** 90% of a normal distribution lies below this many standard deviations. */
const Z90 = 1.2816;
/** The same limit for a Student t distribution (Cornish-Fisher expansion). */
export const t90 = (freedom: number) =>
  Z90 +
  (Z90 ** 3 + Z90) / (4 * freedom) +
  (5 * Z90 ** 5 + 16 * Z90 ** 3 + 3 * Z90) / (96 * freedom ** 2);

/**
 * Seconds until a practiced player has each digit, placing the easiest next one each time. Null if
 * the known techniques do not solve the puzzle.
 */
export function practicedMoments(givens: string): number[] | null {
  const values = [...parseGrid(givens)];
  const moments: number[] = [];
  let seconds = 0;
  while (values.includes(0)) {
    const candidates = candidatesOf(values);
    const placement = deduceNext(candidates)?.at(-1)?.placement;
    if (!placement) return null;
    seconds += MOVE_SECONDS[easiestMove(candidates)];
    values[placement.cell] = placement.digit;
    moments.push(seconds);
  }
  return moments;
}

/** Seconds a practiced player needs for the whole puzzle. */
export function practicedSeconds(givens: string): number | null {
  const moments = practicedMoments(givens);
  return moments && (moments.at(-1) ?? 0);
}

/** One finished game, as the forecast sees it. */
export type PastGame = { logRatio: number; sameLevel: boolean };

function pastGames(games: readonly GameRecord[], level: Level): PastGame[] {
  return games
    .filter((game) => finishTime(game.events) !== null)
    .slice(-LATEST_GAMES)
    .flatMap(({ events, puzzle }) => {
      const practiced = practicedSeconds(puzzle.givens);
      if (practiced === null) return [];
      const seconds = Math.max(finishTime(events)! / 1000, 1);
      return [{ logRatio: Math.log(seconds / practiced), sameLevel: puzzle.level === level }];
    });
}

/** The player's log ratio in the next game: its middle, and how far the 80% range reaches. */
export function nextLogRatio(past: readonly PastGame[]): { middle: number; reach: number } {
  let games = PRIOR_GAMES;
  let freedom = PRIOR_SPREAD_GAMES;
  let middle = PRIOR_LOG_RATIO;
  let squares = PRIOR_SPREAD_GAMES * PRIOR_SPREAD ** 2;
  for (const { logRatio, sameLevel } of past) {
    const weight = sameLevel ? 1 : OTHER_LEVEL;
    const surprise = logRatio - middle;
    squares += ((games * weight) / (games + weight)) * surprise ** 2;
    middle += (weight / (games + weight)) * surprise;
    games += weight;
    freedom += weight;
  }
  // Unsure about the player (1 / games) and about how this one game will go (1).
  const deviation = Math.sqrt((squares / freedom) * (1 + 1 / games));
  return { middle, reach: t90(freedom) * deviation };
}

export type Forecast = NonNullable<GameRecord['forecast']>;

const MINUTE = 60_000;

/** Finer steps on a long game would claim a precision that is not there. */
const stepOf = (minutes: number) => (minutes < 30 ? 1 : 5);
const rounded = (minutes: number, round: (steps: number) => number) =>
  round(minutes / stepOf(minutes)) * stepOf(minutes) * MINUTE;

/** `games`: the player's earlier games, oldest first. Null if the puzzle cannot be rated. */
export function forecastTime(
  { givens, level }: { givens: string; level: Level },
  games: readonly GameRecord[],
): Forecast | null {
  const practiced = practicedSeconds(givens);
  if (practiced === null) return null;
  const past = pastGames(games, level);
  const { middle, reach } = nextLogRatio(past);
  const minutes = (logRatio: number) => (practiced * Math.exp(logRatio)) / 60;
  return {
    model: FORECAST_MODEL,
    // Rounded as shown: the range that is judged is the one the player saw.
    expected: Math.max(MINUTE, rounded(minutes(middle), Math.round)),
    low: rounded(minutes(middle - reach), Math.floor),
    high: rounded(minutes(middle + reach), Math.ceil),
    games: past.length,
    sameLevel: past.filter((game) => game.sameLevel).length,
  };
}

/** Was the time inside the range? */
export function outcomeOf({ low, high }: Forecast, time: number): 'held' | 'faster' | 'slower' {
  if (time < low) return 'faster';
  return time > high ? 'slower' : 'held';
}
