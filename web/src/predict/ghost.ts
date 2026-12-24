/**
 * The ghost: a simulated player at the player's own level, to race against.
 *
 * It runs the models that watch the player in the other direction: instead of reading an event
 * log to estimate pace and chances of success, it takes those estimates and writes a log.
 * - Time per digit: the measured time for the easiest next digit × the player's slowness
 *   (stuck.ts), spread at random.
 * - Right or wrong: drawn from the chance of success the decision model gives (decision.ts).
 * Read back by the same models, the log gives about the same estimates (ghost.test.ts).
 *
 * ASSUMPTION: that people play this way was not measured.
 */
import type { Chances } from '../engine/choose';
import { candidatesOf, digitsIn } from '../engine/grid';
import { normal, seededRandom } from '../engine/random';
import type { Random } from '../engine/random';
import { deduceNext, easiestMove, hardestOf } from '../engine/techniques';
import type { GameEvent, GameRecord } from '../game/events';
import { apply, eventsFor, replay } from '../game/state';
import { FIRST_MOVE_SECONDS, MOVE_SECONDS } from './stuck';
import type { Pace } from './stuck';

/** If any number below or the computation changes, this name changes too. */
export const GHOST_MODEL = 'ghost-2';

/** Spread of the time per digit: standard deviation of its logarithm. */
export const SPREAD = 0.6;

/** A log-normal factor with mean 1: mostly a bit under it, now and then far above. */
function timeFactor(random: Random): number {
  return Math.exp(SPREAD * normal(random) - SPREAD ** 2 / 2);
}

/** What the ghost is made from: the estimates before the race. */
export type GhostLevel = { pace: Pace; chances: Chances };

/**
 * Plays the puzzle of `record` to the end. The ghost always goes for the easiest next digit. A
 * failed attempt is a wrong digit that it corrects on its next move, so it costs one move.
 */
export function playGhost(
  record: GameRecord,
  { pace, chances }: GhostLevel,
  seed: number,
): GameEvent[] {
  const random = seededRandom(seed);
  const events: GameEvent[] = [];
  let state = replay({ ...record, events: [] });
  let t = 0;
  const place = (cell: number, digit: number, seconds: number) => {
    t += Math.round(seconds * pace.slowness * timeFactor(random) * 1000);
    for (const event of eventsFor(state, { type: 'digit', cell, digit }, t)) {
      events.push(event);
      state = apply(state, event);
    }
  };

  while (state.status === 'playing') {
    const candidates = candidatesOf(state.values);
    const steps = deduceNext(candidates);
    if (!steps) throw new Error('The known techniques do not solve this puzzle');
    const { cell, digit } = steps.at(-1)!.placement!;
    const technique = hardestOf(steps.map((s) => s.technique));
    const seconds = MOVE_SECONDS[easiestMove(candidates)];
    const first = events.length === 0 ? FIRST_MOVE_SECONDS[record.puzzle.level] : 0;

    if (random() >= chances[technique]) {
      // A digit that still looks possible, if there is one.
      const possible = digitsIn(candidates[cell]!).filter((d) => d !== digit);
      const wrong = possible[Math.floor(random() * possible.length)] ?? (digit % 9) + 1;
      place(cell, wrong, Math.max(first, seconds));
      place(cell, digit, seconds);
    } else {
      place(cell, digit, Math.max(first, seconds));
    }
  }
  return events;
}

/** Adds a ghost to a new game. Its whole game is drawn now, before the player's first move. */
export const withGhost = (record: GameRecord, level: GhostLevel, seed: number): GameRecord => ({
  ...record,
  race: {
    model: GHOST_MODEL,
    slowness: level.pace.slowness,
    moves: level.pace.moves,
    ghost: playGhost(record, level, seed),
  },
});
