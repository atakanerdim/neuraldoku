import { describe } from '../../web/src/engine/difficulty';
import type { Level } from '../../web/src/engine/difficulty';
import { candidatesOf, parseGrid } from '../../web/src/engine/grid';
import { solveUnique } from '../../web/src/engine/solver';
import { deduceNext, techniqueFor } from '../../web/src/engine/techniques';
import type { GameEvent, GameRecord, LogExport } from '../../web/src/game/events';
import { SCHEMA } from '../../web/src/game/events';
import { apply, correctPart, eventsFor, newRecord, replay } from '../../web/src/game/state';
import type { GameState } from '../../web/src/game/state';
import { inVersion, versionFor } from '../src/board';
import type { Move } from '../../web/src/league/rules';

export type ModelGame = {
  model_number: string;
  season: number;
  number: number;
  level: Level;
  givens: string;
  seed: number;
  solved: number;
  moves: string;
};
/** `deleteBy`: when this copy, and all that is made from it, has to be deleted. */
export type ModelGames = { games: ModelGame[]; deleteBy: number };

function eventsOf(state: GameState, move: Move): GameEvent[] {
  const t = move[0] * 1000;
  switch (move[1]) {
    case 'p':
      return eventsFor(state, { type: 'digit', cell: move[2], digit: move[3] }, t);
    // Not through eventsFor: it skips what changes nothing, and then an undo would go too far.
    case 'e':
      return [{ t, type: 'erase', cell: move[2] }];
    case 'u':
      return [{ t, type: 'undo' }];
    case 'c': {
      const wrong = state.values.flatMap((d, c) => (d !== 0 && d !== state.solution[c] ? [c] : []));
      return [{ t, type: 'check', wrong }];
    }
    case 'h': {
      const [, , cell, digit] = move;
      const candidates = candidatesOf(correctPart(state));
      const steps = deduceNext(candidates) ?? [];
      const single = techniqueFor(candidates, cell);
      const techniques =
        steps.at(-1)?.placement?.cell === cell
          ? steps.map((step) => step.technique)
          : single
            ? [single]
            : [];
      if (techniques.length === 0) return [];
      return [{ t, type: 'hint', techniques, cell, digit, stage: 'where' }];
    }
  }
}

function recordOf(game: ModelGame): GameRecord {
  const givens = parseGrid(inVersion(game.givens, versionFor(game.seed)));
  const puzzle = {
    givens,
    solution: solveUnique(givens)!,
    // In another version the engine can count differently; the league goes by the original's level.
    rating: { ...describe(givens)!, level: game.level },
    seed: 0,
  };
  const record = newRecord(puzzle, {
    id: `league-${game.model_number}-${game.number}`,
    player: game.model_number,
    // The server does not say when the game was played. This only keeps the games in order.
    startedAt: new Date(game.number * 1000),
  });
  const moves = JSON.parse(game.moves) as Move[];
  let state = replay(record);
  const add = (events: GameEvent[]) => {
    record.events.push(...events);
    state = events.reduce(apply, state);
  };
  for (const move of moves) add(eventsOf(state, move));
  if (!game.solved) add([{ t: state.elapsed, type: 'abandon' }]);
  return record;
}

/**
 * League games in the form of the game's own "Download records" file, for the evaluation in ml/.
 * Notes, pauses and how far a hint was opened are not sent to the league, so they are missing.
 */
export function toRecords(games: readonly ModelGame[], now: Date): LogExport {
  return {
    schema: SCHEMA,
    exportedAt: now.toISOString(),
    games: games.map(recordOf),
  };
}
