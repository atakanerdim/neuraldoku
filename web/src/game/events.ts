/**
 * Event log: the game's single source of data. Both the on-screen state and the data for the
 * prediction models are derived from it. If the meaning of a field changes, SCHEMA goes up.
 *
 * Cells are 0–80, row by row (row = cell / 9, column = cell % 9).
 * `t` is active time since the start of the game (ms); paused time does not count.
 */
import type { Level } from '../engine/difficulty';
import type { Technique } from '../engine/techniques';
import type { ModelId } from '../predict/types';

export const SCHEMA = 1;

/** What a hint has revealed: the technique and its place, then the reason, then the digit. */
export type HintStage = 'where' | 'why' | 'digit';

export type GameEvent = { t: number } & (
  | {
      type: 'place';
      cell: number;
      digit: number;
      correct: boolean;
      /**
       * The hardest technique needed to fill this cell on the board at that moment (ignoring wrong
       * digits). Null if the engine's techniques are not enough. Not what the player thought.
       */
      technique: Technique | null;
    }
  | { type: 'erase'; cell: number }
  | { type: 'note'; cell: number; digit: number; on: boolean }
  /** Undoes the last `place`, `erase` or `note`. */
  | { type: 'undo' }
  /**
   * A hint was opened: the techniques leading to the digit, in order, and the cell reached.
   * `stage`: what it showed on opening; the `reveal` events after it say how much more was shown.
   * Absent in records from before hints had stages: those showed the digit at once.
   */
  | { type: 'hint'; techniques: Technique[]; cell: number; digit: number; stage?: 'where' }
  /**
   * The open hint showed a further stage for the first time; going back and forth is not logged.
   * `step`: position in the hint's `techniques`, from 0. Only the last step reaches `digit`.
   */
  | { type: 'reveal'; step: number; stage: HintStage }
  /** A hint was asked for but the board had wrong digits; these cells were shown instead. */
  | { type: 'check'; wrong: number[] }
  /**
   * The game offered a hint because the player looked stuck. `stuck`: how likely that was
   * according to the model named in `model`; numbers from different models are not comparable.
   * Three outcomes: accepted (`hint` or `check` follows), declined (`decline`) or ignored.
   * An offer affects behavior. The next digit still counts as an attempt (predict/attempts.ts),
   * but the lab does not learn from the time it took (lab/ml/gameData.ts).
   */
  | { type: 'offer'; stuck: number; model: string }
  | { type: 'decline' }
  | { type: 'pause' }
  | { type: 'resume' }
  | { type: 'complete' }
  | { type: 'abandon' }
);

export type GameRecord = {
  schema: typeof SCHEMA;
  id: string;
  /** Random id of the player in this browser; renewed when the records are deleted. */
  player: string;
  /** ISO 8601, UTC. */
  startedAt: string;
  /**
   * The app that the game was started in (vite.config.ts), such as "0.1.0+f4de7e5": the version,
   * then the code it was built from. Absent in older records.
   */
  version?: string;
  /** YYYY-MM-DD if this is that day's daily puzzle, the same one for every player. */
  daily?: string;
  /**
   * Set if the player made this puzzle and the solver network failed on it: NETWORK_ID of that
   * network. Such a puzzle does not come from a seed (`seed` is 0), and its number of advanced
   * moves need not fit its level.
   */
  broke?: string;
  /**
   * Set if the game was played in the league (src/league/): `id` is then the server's id of the
   * game, and `startedAt` is when the server's clock started. That clock does not stop for breaks.
   */
  league?: true;
  puzzle: {
    /** 81 characters, '.' for an empty cell. */
    givens: string;
    solution: string;
    /** For looking back; `givens` is what counts, as the generator changes between versions. */
    seed: number;
    level: Level;
    hardest: Technique;
    /**
     * How often there is no single left. Absent in older records, whose level came
     * from the hardest technique alone.
     */
    advanced?: number;
    uses: { technique: Technique; count: number }[];
  };
  /**
   * What the decision was based on, if a prediction model picked the puzzle; absent if the player
   * picked the level. Used later to measure whether the target and the prediction held.
   */
  choice?: {
    model: ModelId;
    target: number;
    /** The technique the model expects to give the player the most trouble in this puzzle. */
    technique: Technique;
    /** Expected chance of success with that technique, before the game started. */
    chance: number;
    /** The techniques the puzzle was picked to try: the player had not met them. Often absent. */
    trying?: Technique[];
  };
  /**
   * How long the model named in `model` said the game would take, before the first move; the
   * player saw it. All times in ms of active time, rounded as shown. Absent in older records.
   */
  forecast?: {
    model: string;
    expected: number;
    /** The time should fall within this range in 8 of 10 games. */
    low: number;
    high: number;
    /** How many finished games of the player it rests on, and how many of them at this level. */
    games: number;
    sameLevel: number;
  };
  /**
   * Present if the game was a race against a ghost: a simulated player, not a person. `ghost` is
   * its whole game, drawn before the player's first move; it is never the player's own data.
   */
  race?: {
    model: string;
    /** The player's pace the ghost was given, and how many of their digits it was measured on. */
    slowness: number;
    moves: number;
    ghost: GameEvent[];
  };
  events: GameEvent[];
};

/** Sample file: shared/event-log-sample.json. The file that "Download all games" gives. */
export type LogExport = { schema: typeof SCHEMA; exportedAt: string; games: GameRecord[] };
