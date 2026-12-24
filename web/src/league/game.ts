/** A league game is an ordinary game of the event log; here it is begun and handed in. */
import { describe } from '../engine/difficulty';
import { parseGrid } from '../engine/grid';
import { solveUnique } from '../engine/solver';
import type { GameRecord } from '../game/events';
import { isFinished } from '../game/session';
import type { GameSession } from '../game/session';
import { newRecord } from '../game/state';
import type { GameStore } from '../game/storage';
import { movesOf } from './moves';
import { GAME_LASTS } from './rules';
import { ask } from './server';
import type { LeagueGame, StartedGame } from './server';

/**
 * Asks for the puzzle, which starts the server's clock. A game that is already running comes back
 * as it was, with the moves made on this device.
 */
export async function beginLeagueGame(
  slot: number,
  past: readonly GameRecord[],
  player: string,
): Promise<GameRecord> {
  const { id, level, givens, ms } = await ask<StartedGame>('POST /games', { slot });
  const known = past.find((record) => record.id === id);
  if (known) return known;
  const grid = parseGrid(givens);
  const rating = { ...describe(grid)!, level };
  const record = newRecord(
    { givens: grid, solution: solveUnique(grid)!, rating, seed: 0 },
    { id, player, startedAt: new Date(Date.now() - ms) },
  );
  return { ...record, league: true };
}

/** The league's clock runs on while the player is away, as the server's does. */
export const clockOf = (session: GameSession) =>
  session.record.league ? Date.now() - Date.parse(session.record.startedAt) : session.elapsed();

export const isTooLate = ({ league, startedAt }: GameRecord) =>
  Boolean(league) && Date.now() - Date.parse(startedAt) > GAME_LASTS;

const sent = new Map<string, Promise<LeagueGame>>();

/** Sends the moves of a finished or abandoned game, once; again only if that failed. */
export function handIn(record: GameRecord): Promise<LeagueGame> {
  let answer = sent.get(record.id);
  if (!answer) {
    const left = record.events.at(-1)?.type !== 'complete';
    answer = ask<LeagueGame>(`POST /games/${record.id}`, { moves: movesOf(record), left });
    sent.set(record.id, answer);
    answer.catch(() => sent.delete(record.id));
  }
  return answer;
}

/** For a game that is left here. If it was solved in another window meanwhile, that copy goes. */
export const handInLeft = async (store: GameStore, record: GameRecord) =>
  handIn(await store.save(record).catch(() => record));

/**
 * Hands in what could not be sent when it ended. Says whether there was anything. `games`: what
 * the server says about this week; a game may also have begun just before the week did.
 */
export async function handInRest(store: GameStore, games: readonly LeagueGame[]) {
  const settled = new Set(games.filter((g) => g.state !== 'playing').map((g) => g.id));
  const waiting = (await store.all()).filter(
    (record) =>
      record.league && isFinished(record) && !settled.has(record.id) && !isTooLate(record),
  );
  await Promise.allSettled(waiting.map(handIn));
  return waiting.length > 0;
}
