/**
 * What the server knows about sudoku: it turns a puzzle into the player's own version of it and
 * plays the submitted moves again to see whether they solve it.
 */
import { CELLS, formatGrid, parseGrid } from '../../web/src/engine/grid';
import type { Grid } from '../../web/src/engine/grid';
import { seededRandom, shuffled } from '../../web/src/engine/random';
import { Refusal } from './env';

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

/** `from[cell]`: the cell of the original puzzle that is shown here. `digits[d]`: d's new name. */
export type Version = { from: readonly number[]; digits: readonly number[] };

/**
 * Rows, columns and digits trade places in ways that keep the puzzle a sudoku with the same logic.
 * The same seed gives the same version.
 */
export function versionFor(seed: number): Version {
  const random = seededRandom(seed);
  const lines = () =>
    shuffled([0, 1, 2], random).flatMap((band) =>
      shuffled([0, 1, 2], random).map((line) => band * 3 + line),
    );
  const [rows, columns] = [lines(), lines()];
  return {
    from: CELLS.map((cell) => rows[Math.floor(cell / 9)]! * 9 + columns[cell % 9]!),
    digits: [0, ...shuffled([1, 2, 3, 4, 5, 6, 7, 8, 9], random)],
  };
}

export const inVersion = (grid: string, { from, digits }: Version): string => {
  const original = parseGrid(grid);
  return formatGrid(from.map((cell) => digits[original[cell]!]!));
};

const isInteger = (value: unknown, min: number, max: number) =>
  Number.isInteger(value) && (value as number) >= min && (value as number) <= max;

/** A game has about 60 moves; this leaves room for a lot of trying out. */
const MOST_MOVES = 3000;

/** Refuses anything that is not a list of moves on empty cells in order of time. */
export function readMoves(input: unknown, givens: Grid): Move[] {
  const bad = new Refusal(400, 'bad_moves');
  if (!Array.isArray(input) || input.length > MOST_MOVES) throw bad;
  let last = 0;
  return input.map((move: unknown): Move => {
    if (!Array.isArray(move)) throw bad;
    const [t, kind, cell, digit] = move as unknown[];
    if (!isInteger(t, last, 86_400)) throw bad;
    last = t as number;
    if (kind === 'u' || kind === 'c') return [last, kind];
    if (!isInteger(cell, 0, 80) || givens[cell as number] !== 0) throw bad;
    if (kind === 'e') return [last, kind, cell as number];
    if ((kind !== 'p' && kind !== 'h') || !isInteger(digit, 1, 9)) throw bad;
    return [last, kind, cell as number, digit as number];
  });
}

export type Played = {
  solved: boolean;
  hints: number;
  /** Seconds spent on each right digit since the move before it. */
  took: { cell: number; seconds: number }[];
};

export function play(givens: Grid, solution: Grid, moves: readonly Move[]): Played {
  const board = [...givens];
  const history: [cell: number, digit: number][] = [];
  const took: Played['took'] = [];
  let hints = 0;
  let last = 0;
  for (const move of moves) {
    if (move[1] === 'h' || move[1] === 'c') hints++;
    else if (move[1] === 'u') {
      const before = history.pop();
      if (before) board[before[0]] = before[1];
    } else {
      const [t, kind, cell] = move;
      history.push([cell, board[cell]!]);
      board[cell] = kind === 'p' ? move[3] : 0;
      if (board[cell] === solution[cell]) took.push({ cell, seconds: t - last });
      last = t;
    }
  }
  return { solved: board.every((digit, cell) => digit === solution[cell]), hints, took };
}

/** What a practiced player needs for a puzzle, in seconds (scripts/measures.ts). */
export type Measures = {
  whole: number;
  /** For each cell of the original puzzle, what is spent on it when it takes more than a single. */
  hard: Record<string, number>;
};

/** Fewer hard seconds than this say little: one or two hard cells can be found by luck. */
const ENOUGH_HARD_SECONDS = 300;
/**
 * Shares of a practiced player's time below which a game looks copied. In 1,000 simulated games of
 * medium puzzles, 1 was marked although played by people twice as fast as practiced ones, and none
 * at their pace or slower. Of 1,000 copied at about 8 seconds a digit, 930 were marked.
 * Most easier puzzles have too little that is hard; copying them slowly cannot be told from playing.
 * ASSUMPTION: not measured on people.
 */
const LEAST = { hard: 0.12, whole: 0.25 };

/**
 * Someone who copies from a solver types every digit at about the same pace; someone who plays
 * needs long for the cells that are hard to find.
 */
export function looksCopied(
  { took }: Played,
  ms: number,
  { from }: Version,
  { whole, hard }: Measures,
): boolean {
  if (ms / 1000 < LEAST.whole * whole) return true;
  let used = 0;
  let usual = 0;
  for (const { cell, seconds } of took) {
    const share = hard[from[cell]!];
    if (share === undefined) continue;
    used += seconds;
    usual += share;
  }
  return usual >= ENOUGH_HARD_SECONDS && used < LEAST.hard * usual;
}
