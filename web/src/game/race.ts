/** Compares the player's log with the ghost's. Both are read with the same code. */
import type { GameEvent, GameRecord } from './events';
import { apply, replay } from './state';
import type { GameState } from './state';

/** From time `t` on, `filled` cells hold a digit the player or the ghost entered. */
export type Progress = { t: number; filled: number };

/** Counts wrong digits too: a count that leaves them out would give mistakes away. */
export const filledIn = ({ values, givens }: GameState): number =>
  values.filter((digit, cell) => digit !== 0 && givens[cell] === 0).length;

/** How the board filled up over time; only the moments at which the count changed. */
export function progressOf(record: GameRecord, events: readonly GameEvent[]): Progress[] {
  let state = replay({ ...record, events: [] });
  const points: Progress[] = [{ t: 0, filled: 0 }];
  for (const event of events) {
    state = apply(state, event);
    const filled = filledIn(state);
    if (filled !== points.at(-1)!.filled) points.push({ t: event.t, filled });
  }
  return points;
}

export const filledAt = (progress: readonly Progress[], t: number): number =>
  progress.findLast((point) => point.t <= t)?.filled ?? 0;

export const finishTime = (events: readonly GameEvent[]): number | null =>
  events.find((e) => e.type === 'complete')?.t ?? null;

/** How much earlier than the ghost the player finished (ms); null without a finished race. */
export function leadOf({ race, events }: GameRecord): number | null {
  const player = finishTime(events);
  const ghost = race ? finishTime(race.ghost) : null;
  return player === null || ghost === null ? null : ghost - player;
}
