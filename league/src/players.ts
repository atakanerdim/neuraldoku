import { CONSENT_VERSION } from '../../web/src/league/rules';
import type { Context } from './env';
import { Refusal, textOf } from './env';
import { gamesOf, notCounted } from './games';
import { forgetRankings, placesOf } from './ranking';
import { latestSeason, weekAt } from './season';
import type { Season } from './season';
import { hash } from './secrets';
import { agreeToModels } from './signIn';

export type Player = {
  id: string;
  fingerprint: string;
  season: number;
  consent_version: string;
  consented_at: number;
  model_number: string | null;
  models_consented_at: number | null;
  models_version: string | null;
  nick: string | null;
  nick_hidden: number;
  owner: number;
  removed: number | null;
};

/** To this season and to the notice as it is now. */
export const hasAgreed = (player: Player, season: Season | null) =>
  season?.id === player.season && player.consent_version === CONSENT_VERSION;

/** Taken out by the owner. */
export const isOut = (player: Player, season: number) =>
  player.removed !== null && player.removed >= season;
/** The same for a game, in SQL. */
export const IS_IN = '(player.removed IS NULL OR player.removed < game.season)';

export async function playerIn({ env, now }: Context, request: Request): Promise<Player> {
  const [scheme, session] = (request.headers.get('Authorization') ?? '').split(' ');
  const player =
    scheme === 'Bearer' && session
      ? await env.DB.prepare(
          `SELECT player.* FROM session JOIN player ON player.id = session.player
           WHERE hash = ? AND expires_at > ?`,
        )
          .bind(await hash(session), now)
          .first<Player>()
      : null;
  if (!player) throw new Refusal(401, 'signed_out');
  return player;
}

/** `everywhere`: also on the player's other devices, for example a lost phone. */
export async function signOut(
  { env }: Context,
  player: Player,
  request: Request,
  everywhere: boolean,
) {
  const session = (request.headers.get('Authorization') ?? '').split(' ')[1] ?? '';
  await env.DB.prepare('DELETE FROM session WHERE player = ? AND (? OR hash = ?)')
    .bind(player.id, everywhere ? 1 : 0, await hash(session))
    .run();
  return {};
}

export async function profile(context: Context, player: Player) {
  const season = await latestSeason(context);
  return {
    nick: player.nick,
    hidden: player.nick_hidden === 1,
    /** False for those who have to agree again before they play. */
    joined: hasAgreed(player, season),
    removed: season !== null && isOut(player, season.id),
    models: player.model_number !== null,
    owner: player.owner === 1,
    games: season ? await gamesOf(context, player, season.id, weekAt(season, context.now)) : [],
    earlier: season ? await notCounted(context, player, season) : [],
    places: season ? await placesOf(context, player.id, season) : { week: null, season: null },
  };
}

/** Everything kept about the player, for them to download. */
export async function download({ env }: Context, player: Player) {
  const all = async (sql: string, value: string | null) =>
    (await env.DB.prepare(sql).bind(value).all()).results;
  const { id, ...known } = player;
  return {
    player: known,
    games: await all(
      `SELECT season, week, slot, started_at, state, ms, hints, moves, review
       FROM game WHERE player = ? ORDER BY started_at`,
      id,
    ),
    modelGames: await all(
      'SELECT number, level, givens, seed, solved, moves FROM model_game WHERE model_number = ?',
      player.model_number,
    ),
    sessions: await all('SELECT expires_at FROM session WHERE player = ?', id),
    reportsMade: (await all('SELECT 1 FROM report WHERE reporter = ?', id)).length,
    // Not by whom: that is about the others.
    reportsOfNick: (await all('SELECT 1 FROM report WHERE player = ?', id)).length,
  };
}

/**
 * Deletes the player at once. Only the account's fingerprint stays, until the season ends, so that
 * nobody plays the same puzzles a second time.
 */
export async function leave(context: Context, player: Player) {
  const { env } = context;
  await agreeToModels(context, player.id, false);
  await env.DB.batch([
    env.DB.prepare('INSERT OR IGNORE INTO departed VALUES (?, ?)').bind(
      player.fingerprint,
      // Leaving is no way back for someone who was removed.
      Math.max(player.season, player.removed ?? 0),
    ),
    // Sessions, games and reports go with it (ON DELETE CASCADE).
    env.DB.prepare('DELETE FROM player WHERE id = ?').bind(player.id),
    env.DB.prepare('DELETE FROM sign_in WHERE fingerprint = ?').bind(player.fingerprint),
  ]);
  await forgetRankings(context);
  return {};
}

export async function report({ env }: Context, player: Player, nick: unknown) {
  if (isOut(player, player.season)) throw new Refusal(403, 'removed');
  await env.DB.prepare(
    `INSERT OR REPLACE INTO report (player, reporter, season)
     SELECT id, ?, ? FROM player WHERE nick = ? AND nick_hidden = 0`,
  )
    .bind(player.id, player.season, textOf(nick))
    .run();
  return {};
}
