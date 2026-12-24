/** What the pages and the league's server (league/ in this repo) both have to go by. */

/** Goes up whenever the meaning of the text that players agree to (notice.ts) changes. */
export const CONSENT_VERSION = 'draft-1';

/** The boxes without which nobody can join. The one for measuring the models may stay empty. */
export const NEEDED = ['adult', 'notice', 'league', 'public', 'abroad'] as const;

/** A game that is not finished by then (ms) is over. */
export const GAME_LASTS = 3 * 60 * 60 * 1000;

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
