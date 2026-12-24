import type { Puzzle } from '../engine/generator';
import { bit, candidatesOf, formatGrid, has, parseGrid, PEERS } from '../engine/grid';
import type { Grid } from '../engine/grid';
import { techniqueFor } from '../engine/techniques';
import { SCHEMA } from './events';
import type { GameEvent, GameRecord } from './events';

type Board = { values: Grid; notes: readonly number[] };

export type GameState = Board & {
  givens: Grid;
  solution: Grid;
  status: 'playing' | 'paused' | 'completed' | 'abandoned';
  /** Active time of the last event. */
  elapsed: number;
  hints: number;
  mistakes: number;
  history: readonly Board[];
};

export function newRecord(
  puzzle: Puzzle,
  {
    id,
    player,
    startedAt,
    version,
    daily,
    broke,
    choice,
    forecast,
  }: {
    id: string;
    player: string;
    startedAt: Date;
    version?: string;
    daily?: string;
    broke?: string;
    choice?: GameRecord['choice'];
    forecast?: GameRecord['forecast'];
  },
): GameRecord {
  const { level, hardest, advanced, uses } = puzzle.rating;
  return {
    schema: SCHEMA,
    id,
    player,
    startedAt: startedAt.toISOString(),
    ...(version && { version }),
    ...(daily && { daily }),
    ...(broke && { broke }),
    puzzle: {
      givens: formatGrid(puzzle.givens),
      solution: formatGrid(puzzle.solution),
      seed: puzzle.seed,
      level,
      hardest,
      advanced,
      uses,
    },
    ...(choice && { choice }),
    ...(forecast && { forecast }),
    events: [],
  };
}

function initialState(record: GameRecord): GameState {
  const givens = parseGrid(record.puzzle.givens);
  return {
    givens,
    solution: parseGrid(record.puzzle.solution),
    values: givens,
    notes: givens.map(() => 0),
    status: 'playing',
    elapsed: 0,
    hints: 0,
    mistakes: 0,
    history: [],
  };
}

function edit(state: GameState, board: Partial<Board>): GameState {
  const { values, notes, history } = state;
  return { ...state, ...board, history: [...history, { values, notes }] };
}

const replaceAt = <T>(list: readonly T[], index: number, value: T) =>
  list.map((item, i) => (i === index ? value : item));

export function apply(previous: GameState, event: GameEvent): GameState {
  const state = { ...previous, elapsed: event.t };
  switch (event.type) {
    case 'place': {
      const { cell, digit } = event;
      const notes = state.notes.map((mask, c) =>
        c === cell ? 0 : PEERS[cell]!.includes(c) ? mask & ~bit(digit) : mask,
      );
      const next = edit(state, { values: replaceAt(state.values, cell, digit), notes });
      return { ...next, mistakes: next.mistakes + (event.correct ? 0 : 1) };
    }
    case 'erase':
      return edit(state, {
        values: replaceAt(state.values, event.cell, 0),
        notes: replaceAt(state.notes, event.cell, 0),
      });
    case 'note': {
      const mask = state.notes[event.cell]!;
      const next = event.on ? mask | bit(event.digit) : mask & ~bit(event.digit);
      return edit(state, { notes: replaceAt(state.notes, event.cell, next) });
    }
    case 'undo': {
      const board = state.history.at(-1);
      return board ? { ...state, ...board, history: state.history.slice(0, -1) } : state;
    }
    case 'hint':
    case 'check':
      return { ...state, hints: state.hints + 1 };
    case 'reveal':
    case 'offer':
    case 'decline':
      return state;
    case 'pause':
      return { ...state, status: 'paused' };
    case 'resume':
      return { ...state, status: 'playing' };
    case 'complete':
      return { ...state, status: 'completed' };
    case 'abandon':
      return { ...state, status: 'abandoned' };
  }
}

export const replay = (record: GameRecord): GameState =>
  record.events.reduce(apply, initialState(record));

const isSolved = ({ events }: GameRecord) => events.some((e) => e.type === 'complete');

/** Of two copies of one game, the one that got further; `a` if neither did. A solved one stays. */
export function further(a: GameRecord, b: GameRecord): GameRecord {
  if (isSolved(a) !== isSolved(b)) return isSolved(a) ? a : b;
  return b.events.length > a.events.length ? b : a;
}

/** Has another window changed the game since `mine`? Not if `mine` begins with all of `kept`. */
export const hasMovedOn = (kept: GameRecord, mine: GameRecord): boolean =>
  further(kept, mine) === kept &&
  kept.events.some((event, i) => JSON.stringify(event) !== JSON.stringify(mine.events[i]));

/** The board without the player's wrong digits; the engine reasons only from this. */
export const correctPart = ({ values, solution }: GameState): Grid =>
  values.map((d, c) => (d === solution[c] ? d : 0));

export type Action =
  | { type: 'digit'; cell: number; digit: number }
  | { type: 'note'; cell: number; digit: number }
  | { type: 'erase'; cell: number }
  | { type: 'undo' };

/** Turns the player's move into events; a move that would not change the board yields none. */
export function eventsFor(state: GameState, action: Action, t: number): GameEvent[] {
  if (state.status !== 'playing') return [];
  if (action.type === 'undo') return state.history.length > 0 ? [{ t, type: 'undo' }] : [];

  const { cell } = action;
  if (state.givens[cell] !== 0) return [];
  const value = state.values[cell]!;
  const notes = state.notes[cell]!;

  switch (action.type) {
    case 'erase':
      return value !== 0 || notes !== 0 ? [{ t, type: 'erase', cell }] : [];
    case 'note':
      if (value !== 0) return [];
      return [{ t, type: 'note', cell, digit: action.digit, on: !has(notes, action.digit) }];
    case 'digit': {
      const { digit } = action;
      if (value === digit) return [{ t, type: 'erase', cell }];
      const known = replaceAt(correctPart(state), cell, 0);
      const place: GameEvent = {
        t,
        type: 'place',
        cell,
        digit,
        correct: state.solution[cell] === digit,
        technique: techniqueFor(candidatesOf(known), cell),
      };
      const { values, solution } = apply(state, place);
      const done = values.every((d, c) => d === solution[c]);
      return done ? [place, { t, type: 'complete' }] : [place];
    }
  }
}
