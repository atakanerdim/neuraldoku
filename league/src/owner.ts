/** What only the league's owner may do. */
import { COPY_KEPT, OBJECTION_LASTS, SEASON_KEPT } from '../../web/src/league/rules';
import type { Context } from './env';
import { Refusal, textOf } from './env';
import { IS_IN, isOut, leave } from './players';
import type { Player } from './players';
import { forgetRankings, listFor } from './ranking';
import { latestSeason, seasonBefore, WEEK, weekOf } from './season';
import type { Season } from './season';

export function onlyOwner(player: Player) {
  // The same answer as for a page that does not exist.
  if (!player.owner) throw new Refusal(404, 'not_found');
}

/** How many players from the top of a week the owner gets to see. */
const LEADING = 5;

const GAMES = `
  SELECT game.id, nick, week, slot, ms, hints, moves, measures ->> 'whole' AS usual FROM game
  JOIN player ON player.id = game.player JOIN puzzle USING (season, week, slot)`;

/**
 * `waiting`: look copied. `leading`: count, and decide who is ahead; a program can send moves that
 * do not look copied. `rejected`: turned down, so that this can be taken back.
 */
export async function overview(context: Context) {
  const { env, now } = context;
  const reviewed = (review: string) =>
    env.DB.prepare(`${GAMES} WHERE review = ? AND ${IS_IN} ORDER BY started_at`).bind(review);
  const leading: D1PreparedStatement[] = [];
  const season = await latestSeason(context);
  if (season) {
    const open = weekOf(season, now);
    const before = await seasonBefore(context, season);
    // The moves of the weeks before are deleted already.
    const weeks: [Season, number][] = [[season, open]];
    if (open > 1) weeks.push([season, open - 1]);
    else if (before) weeks.push([before, before.weeks]);
    for (const [its, week] of weeks) {
      const { rows } = await listFor(context, its, week);
      const players = rows.slice(0, LEADING).map((row) => row.player);
      leading.push(
        env.DB.prepare(
          `${GAMES} JOIN json_each(?) AS place ON place.value = game.player
           WHERE game.season = ? AND week = ? AND state = 'solved'
             AND (review IS NULL OR review = 'accepted')
           ORDER BY place.key, slot`,
        ).bind(JSON.stringify(players), its.id, week),
      );
    }
  }
  const [waiting, rejected, reports, removed, ...weeks] = await env.DB.batch([
    reviewed('waiting'),
    reviewed('rejected'),
    env.DB.prepare(
      `SELECT player.id, nick, count(*) AS reports FROM report
       JOIN player ON player.id = report.player
       WHERE nick_hidden = 0 AND (removed IS NULL OR removed < player.season)
       GROUP BY player.id ORDER BY reports DESC`,
    ),
    // `back`: plays again in a later season.
    env.DB.prepare(
      `SELECT id, nick, removed < season AS back FROM player
       WHERE removed IS NOT NULL ORDER BY nick`,
    ),
    ...leading,
  ]);
  return {
    waiting: waiting!.results,
    leading: weeks.flatMap(({ results }) => results),
    rejected: rejected!.results,
    reports: reports!.results,
    removed: removed!.results,
  };
}

/** Afterwards the data would be deleted before the player's time to object is over. */
function leaveTimeToObject({ now }: Context, seasonEnds: number) {
  if (now > seasonEnds + SEASON_KEPT - OBJECTION_LASTS) throw new Refusal(403, 'no_time_to_object');
}

/** Any solved game: one that nothing speaks against can still be copied. */
export async function decide(context: Context, id: string, counts: boolean) {
  const { env } = context;
  const ends = await env.DB.prepare(
    `SELECT starts_at + weeks * ${WEEK} AS ends FROM game JOIN season ON season.id = game.season
     WHERE game.id = ? AND state = 'solved'`,
  )
    .bind(id)
    .first<number>('ends');
  if (ends === null) throw new Refusal(404, 'no_game');
  if (!counts) leaveTimeToObject(context, ends);
  await env.DB.prepare('UPDATE game SET review = ? WHERE id = ?')
    .bind(counts ? 'accepted' : 'rejected', id)
    .run();
  await forgetRankings(context);
  return {};
}

/** A hidden nickname is not shown, and its player picks another. Not hiding clears the reports. */
export async function hideNick(context: Context, player: string, hide: unknown) {
  const { env } = context;
  if (hide === true) {
    await env.DB.prepare('UPDATE player SET nick_hidden = 1 WHERE id = ?').bind(player).run();
    await forgetRankings(context);
  } else {
    await env.DB.prepare('DELETE FROM report WHERE player = ?').bind(player).run();
  }
  return {};
}

/**
 * Before removing a player. Nicknames change hands, so the owner has to see since when this one has
 * been here, and goes on with the id. Only the exact nickname will do.
 */
export async function find(context: Context, input: unknown) {
  const nick = textOf(input).normalize('NFC').trim();
  const player = await context.env.DB.prepare(
    `SELECT *, (SELECT count(*) FROM game WHERE player = player.id) AS games
     FROM player WHERE nick = ?`,
  )
    .bind(nick)
    .first<Player & { games: number }>();
  if (!player) throw new Refusal(404, 'no_player');
  if (player.owner) throw new Refusal(400, 'is_owner');
  const season = await latestSeason(context);
  if (season && isOut(player, season.id)) throw new Refusal(409, 'already_removed');
  const { id, nick_hidden, consented_at: since, games } = player;
  return { id, nick, hidden: nick_hidden === 1, since, games };
}

/**
 * For players who break the rules or are too young. They are out of the rankings and cannot play
 * this season, even if they have not joined it yet. Their data stays, so that the owner can take it
 * back when they object.
 */
export async function remove(context: Context, id: string, removed: boolean) {
  const { env } = context;
  const ends = await env.DB.prepare(
    `SELECT starts_at + weeks * ${WEEK} AS ends FROM player JOIN season ON season.id = player.season
     WHERE player.id = ? AND NOT owner`,
  )
    .bind(id)
    .first<number>('ends');
  if (ends === null) throw new Refusal(404, 'no_player');
  if (removed) leaveTimeToObject(context, ends);
  const season = removed ? (await latestSeason(context))!.id : null;
  await env.DB.prepare('UPDATE player SET removed = ? WHERE id = ?').bind(season, id).run();
  await forgetRankings(context);
  return {};
}

/** For someone who was removed and is certainly too young, or who asks for it. Cannot be undone. */
export async function erase(context: Context, id: string) {
  const player = await context.env.DB.prepare(
    'SELECT * FROM player WHERE id = ? AND removed >= season',
  )
    .bind(id)
    .first<Player>();
  if (!player) throw new Refusal(404, 'no_player');
  return leave(context, player);
}

/** For `npm run to-records`. `deleteBy`: when the downloaded copy has to go (notice.ts). */
export async function modelGames({ env, now }: Context) {
  const [games, seasons] = await env.DB.batch([
    env.DB.prepare(
      `SELECT game.* FROM model_game AS game JOIN player USING (model_number)
       WHERE ${IS_IN} ORDER BY model_number, number`,
    ),
    env.DB.prepare(
      `SELECT min(starts_at + weeks * ${WEEK}) AS ends FROM season
       WHERE id IN (SELECT season FROM model_game)`,
    ),
  ]);
  const { ends } = (seasons!.results as { ends: number | null }[])[0]!;
  return {
    games: games!.results,
    deleteBy: Math.min(now + COPY_KEPT, (ends ?? now) + SEASON_KEPT),
  };
}
