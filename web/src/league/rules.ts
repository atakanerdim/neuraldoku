/** What the pages and the league's server (league/ in this repo) both have to go by. */

/** Goes up whenever the meaning of the terms, the notice or the boxes (terms.ts, notice.ts, joining.ts) changes. */
export const CONSENT_VERSION = '1';

/** The puzzles of a week, by their slot. */
export const LEVELS = ['easy', 'easy-plus', 'medium'] as const;

/** The boxes without which nobody can join. The one for measuring the models may stay empty. */
export const NEEDED = ['terms', 'notice'] as const;

/** A game that is not finished by then (ms) is over. */
export const GAME_LASTS = 3 * 60 * 60 * 1000;

/** After a season has ended (ms): for looking at the results and joining the next season. */
export const SEASON_KEPT = 30 * 24 * 60 * 60 * 1000;
/** After a decision against a player (ms): the data is still there for so long, to look again. */
export const OBJECTION_LASTS = 14 * 24 * 60 * 60 * 1000;
/** A copy of the games for the models that the owner has downloaded has to go by then (ms). */
export const COPY_KEPT = 30 * 24 * 60 * 60 * 1000;

/** A move as it is sent and stored: seconds since the start, what happened, the cell, the digit. */
export type Move =
  /** A digit was placed. */
  | [t: number, kind: 'p', cell: number, digit: number]
  /** A cell was emptied. */
  | [t: number, kind: 'e', cell: number]
  /** The last p or e was undone. */
  | [t: number, kind: 'u']
  /** A hint for this digit was opened. */
  | [t: number, kind: 'h', cell: number, digit: number]
  /** A hint was asked for, but wrong digits were shown instead. It counts as a hint too. */
  | [t: number, kind: 'c'];
