import { parseGrid } from '../../web/src/engine/grid';
import type { Level } from '../../web/src/engine/difficulty';
import { GAME_LASTS } from '../../web/src/league/rules';
import { inVersion, looksCopied, play, readMoves, versionFor } from './board';
import type { Measures } from './board';
import type { Context } from './env';
import { MINUTE, Refusal } from './env';
import { hasAgreed, isOut } from './players';
import type { Player } from './players';
import { openSeason, weekAt } from './season';
import type { Season } from './season';
import { randomToken } from './secrets';

/** Clocks and slow connections may differ by this much. */
const SLACK = 5000;

type Puzzle = { level: Level; givens: string; solution: string; measures: string };
type Game = {
  id: string;
  season: number;
  week: number;
  slot: number;
  seed: number;
  started_at: number;
  state: 'playing' | 'solved' | 'left' | 'expired';
  ms: number | null;
  hints: number | null;
  review: 'waiting' | 'accepted' | 'rejected' | null;
};

const FIELDS = 'id, season, week, slot, seed, started_at, state, ms, hints, review';

const puzzleOf = async ({ env }: Context, game: Pick<Game, 'season' | 'week' | 'slot'>) =>
  env.DB.prepare('SELECT * FROM puzzle WHERE season = ? AND week = ? AND slot = ?')
    .bind(game.season, game.week, game.slot)
    .first<Puzzle>();

/** From then on the server no longer takes the moves. */
const isOver = (startedAt: number, now: number) => now - startedAt > GAME_LASTS + MINUTE;

/** What the player may know about a game. */
const shown = ({ id, week, slot, state, started_at, ms, hints, review }: Game, now: number) => ({
  id,
  week,
  slot,
  // The cleanup writes it down only later.
  state: state === 'playing' && isOver(started_at, now) ? 'expired' : state,
  ms,
  hints,
  waiting: review === 'waiting',
  rejected: review === 'rejected',
});

/**
 * Starts the clock and gives out the puzzle, in that order and only once. Asking again while the
 * game is on, for example after a reload, gives the same game with the clock still running.
 */
export async function start(context: Context, player: Player, input: unknown) {
  const { env, now } = context;
  const season = await openSeason(context);
  if (isOut(player, season.id)) throw new Refusal(403, 'removed');
  if (!hasAgreed(player, season)) throw new Refusal(403, 'consent_missing');
  if (player.nick === null || player.nick_hidden) throw new Refusal(403, 'no_nick');
  const slot = Number(input);
  const place = { season: season.id, week: weekAt(season, now), slot };
  const puzzle = await puzzleOf(context, place);
  if (!puzzle) throw new Refusal(404, 'no_puzzle');

  await env.DB.prepare(
    `INSERT INTO game (id, player, season, week, slot, seed, started_at, state)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'playing') ON CONFLICT DO NOTHING`,
  )
    .bind(
      randomToken(),
      player.id,
      place.season,
      place.week,
      slot,
      crypto.getRandomValues(new Uint32Array(1))[0]!,
      now,
    )
    .run();
  const game = await env.DB.prepare(
    `SELECT ${FIELDS} FROM game WHERE player = ? AND season = ? AND week = ? AND slot = ?`,
  )
    .bind(player.id, place.season, place.week, slot)
    .first<Game>();
  if (game!.state !== 'playing' || now > game!.started_at + GAME_LASTS) {
    throw new Refusal(409, 'already_played');
  }
  return {
    id: game!.id,
    level: puzzle.level,
    givens: inVersion(puzzle.givens, versionFor(game!.seed)),
    /** How long the clock has been running. */
    ms: now - game!.started_at,
  };
}

/** `left`: the player gives up. The time is the server's own, from handing out to handing in. */
export async function end(
  context: Context,
  player: Player,
  id: string,
  { moves: input, left }: { moves?: unknown; left?: unknown },
) {
  const { env, now } = context;
  const find = () =>
    env.DB.prepare(`SELECT ${FIELDS} FROM game WHERE id = ? AND player = ?`)
      .bind(id, player.id)
      .first<Game>();
  const game = await find();
  if (!game) throw new Refusal(404, 'no_game');
  // The answer to the first try may have been lost on the way.
  if (game.state === 'solved' || game.state === 'left') return shown(game, now);
  const ms = now - game.started_at;
  if (game.state === 'expired' || isOver(game.started_at, now)) throw new Refusal(409, 'too_late');

  const puzzle = (await puzzleOf(context, game))!;
  const version = versionFor(game.seed);
  const givens = parseGrid(inVersion(puzzle.givens, version));
  const solution = parseGrid(inVersion(puzzle.solution, version));
  const moves = readMoves(input, givens);
  if ((moves.at(-1)?.[0] ?? 0) * 1000 > ms + SLACK) throw new Refusal(400, 'bad_moves');
  const played = play(givens, solution, moves);
  if (!played.solved && left !== true) throw new Refusal(400, 'not_solved');

  const measures = JSON.parse(puzzle.measures) as Measures;
  const waits = played.solved && looksCopied(played, ms, version, measures);
  await env.DB.prepare(
    `UPDATE game SET state = ?, ms = ?, hints = ?, moves = ?, review = ?
     WHERE id = ? AND state = 'playing'`,
  )
    .bind(
      played.solved ? 'solved' : 'left',
      ms,
      played.hints,
      JSON.stringify(moves),
      waits ? 'waiting' : null,
      id,
    )
    .run();
  return shown((await find())!, now);
}

/**
 * Of weeks that are over, and of the season before for as long as it is kept: their player has to
 * learn of it to be able to object.
 */
export async function notCounted({ env, now }: Context, player: Player, season: Season) {
  const { results } = await env.DB.prepare(
    `SELECT ${FIELDS} FROM game WHERE player = ?1 AND (season <> ?2 OR week < ?3)
     AND review IN ('waiting', 'rejected') ORDER BY season, week, slot`,
  )
    .bind(player.id, season.id, weekAt(season, now))
    .all<Game>();
  return results.map((game) => ({ ...shown(game, now), lastSeason: game.season !== season.id }));
}

export async function gamesOf({ env, now }: Context, player: Player, season: number, week: number) {
  const { results } = await env.DB.prepare(
    `SELECT ${FIELDS} FROM game WHERE player = ? AND season = ? AND week = ? ORDER BY slot`,
  )
    .bind(player.id, season, week)
    .all<Game>();
  return results.map((game) => shown(game, now));
}
