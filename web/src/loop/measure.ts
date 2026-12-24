/** Summarizes many simulated players. `scripts/measure-loop.mjs` runs it. */
import { LEVELS } from '../engine/difficulty';
import { seededRandom } from '../engine/random';
import { SPREAD } from './players';
import type { playThrough, Round, Trial } from './play';

export { playThrough, PUZZLES_PER_LEVEL } from './play';

type Played = ReturnType<typeof playThrough>;

/** Games that are averaged together, first and last included. */
const WINDOWS: readonly (readonly [number, number])[] = [
  [1, 1],
  [2, 2],
  [5, 5],
  [10, 10],
  [30, 30],
  [21, 30],
  [1, 30],
];

/** Two thirds of a normal distribution lie closer to the middle, or further on one side. */
const THIRD = 0.4307 * SPREAD.ability;
const GROUPS: Record<string, (ability: number) => boolean> = {
  weakest: (ability) => ability < -THIRD,
  middle: (ability) => Math.abs(ability) <= THIRD,
  strongest: (ability) => ability > THIRD,
};

const rank = (level: Round['level']) => LEVELS.indexOf(level);

const METRICS: Record<string, (round: Round, target: number) => number | null> = {
  /** Chance of success with the player's weakest technique in the puzzle, and how far it is off. */
  success: ({ weakest }) => weakest,
  successTrying: ({ weakest, trying }) => (trying ? weakest : null),
  offTarget: ({ weakest }, target) => Math.abs(weakest - target),
  bestOffTarget: ({ best }, target) => Math.abs(best.weakest - target),
  easierThanBest: ({ level, best }) => Number(rank(level) < rank(best.level)),
  harderThanBest: ({ level, best }) => Number(rank(level) > rank(best.level)),
  /** Puzzles picked to try a new technique. */
  trying: ({ trying }) => Number(trying),
  /** How wrong the picker is about the technique it names, and about all techniques. */
  errorNamed: ({ named }) => Math.abs(named.expected - named.actual),
  errorMet: ({ error }) => error.met,
  errorUnmet: ({ error }) => error.unmet,
  met: ({ met }) => met,
};

const RESAMPLES = 1000;
const mean = (values: readonly number[]) => values.reduce((a, b) => a + b, 0) / values.length;
const rounded = (value: number) => Number(value.toFixed(4));

/** Mean over players with its 95% bootstrap interval; null if no player has a value. */
export function interval(perPlayer: readonly number[]) {
  if (perPlayer.length === 0) return null;
  const random = seededRandom(0);
  const samples = Array.from({ length: RESAMPLES }, () => {
    let sum = 0;
    for (let i = 0; i < perPlayer.length; i++)
      sum += perPlayer[Math.floor(random() * perPlayer.length)]!;
    return sum / perPlayer.length;
  }).sort((a, b) => a - b);
  return {
    value: rounded(mean(perPlayer)),
    low: rounded(samples[Math.floor(0.025 * RESAMPLES)]!),
    high: rounded(samples[Math.floor(0.975 * RESAMPLES)]!),
  };
}

type Window = (typeof WINDOWS)[number];
const nameOf = (window: Window) => [...new Set(window)].join('-');

/** The player's mean over the games that have a value; null if none has. */
function meanOf({ rounds }: Played, metric: string, [first, last]: Window, target: number) {
  const values = rounds
    .slice(first - 1, last)
    .map((round) => METRICS[metric]!(round, target))
    .filter((value) => value !== null);
  return values.length > 0 ? mean(values) : null;
}

function summarizeGroup(players: readonly Played[], target: number) {
  const inWindow = (window: Window) =>
    Object.fromEntries(
      Object.keys(METRICS).map((metric) => [
        metric,
        interval(
          players
            .map((player) => meanOf(player, metric, window, target))
            .filter((value) => value !== null),
        ),
      ]),
    );
  return {
    players: players.length,
    /** Share of players who were ever given a hard or an expert puzzle. */
    everHard: interval(
      players.map(({ rounds }) => Number(rounds.some(({ level }) => rank(level) >= rank('hard')))),
    ),
    games: Object.fromEntries(WINDOWS.map((window) => [nameOf(window), inWindow(window)])),
  };
}

/** All players together and, if they have an overall ability, each third by ability. */
export function summarize(players: readonly Played[], { target }: Trial) {
  const groups = Object.entries(GROUPS)
    .map(([name, belongs]) => ({
      name,
      members: players.filter(({ ability }) => ability !== null && belongs(ability)),
    }))
    .filter(({ members }) => members.length > 0);
  return Object.fromEntries(
    [{ name: 'all', members: players }, ...groups].map(({ name, members }) => [
      name,
      summarizeGroup(members, target),
    ]),
  );
}

/**
 * How much more one picker is off than another, for the same players and candidates. Negative:
 * the first is closer. The interval is over players, like the others.
 */
export const compare = (ours: readonly Played[], theirs: readonly Played[], { target }: Trial) =>
  Object.fromEntries(
    WINDOWS.map((window) => [
      nameOf(window),
      Object.fromEntries(
        ['offTarget', 'errorNamed'].map((metric) => [
          metric,
          interval(
            ours.map(
              (player, i) =>
                meanOf(player, metric, window, target)! -
                meanOf(theirs[i]!, metric, window, target)!,
            ),
          ),
        ]),
      ),
    ]),
  );

/** One player's picks: enough to notice that the game no longer picks as it did when measured. */
export const picksOf = ({ rounds }: Played) =>
  rounds.map(({ level, named }) => `${level}, ${named.technique} ${named.expected.toFixed(3)}`);
