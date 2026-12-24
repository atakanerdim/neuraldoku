/** What only the league's owner may do. */
import { COPY_KEPT, SEASON_KEPT } from '../../web/src/league/rules';
import type { Context } from './env';
import { Refusal } from './env';
import { leave } from './players';
import type { Player } from './players';
import { forgetRankings, listFor } from './ranking';
import { latestSeason, WEEK, weekOf } from './season';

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
    env.DB.prepare(`${GAMES} WHERE review = ? ORDER BY started_at`).bind(review);
  const leading: D1PreparedStatement[] = [];
  const season = await latestSeason(context);
  if (season) {
    const open = weekOf(season, now);
    // The moves of the weeks before are deleted already.
    for (const week of open > 1 ? [open, open - 1] : [open]) {
      const { rows } = await listFor(context, season, week);
      const players = rows.slice(0, LEADING).map((row) => row.player);
      leading.push(
        env.DB.prepare(
          `${GAMES} JOIN json_each(?) AS place ON place.value = game.player
           WHERE game.season = ? AND week = ? AND state = 'solved'
             AND (review IS NULL OR review = 'accepted')
           ORDER BY place.key, slot`,
        ).bind(JSON.stringify(players), season.id, week),
      );
    }
  }
  const [waiting, rejected, reports, ...weeks] = await env.DB.batch([
    reviewed('waiting'),
    reviewed('rejected'),
    env.DB.prepare(
      `SELECT player.id, nick, count(*) AS reports FROM report
       JOIN player ON player.id = report.player
       WHERE nick_hidden = 0 GROUP BY player.id ORDER BY reports DESC`,
    ),
    ...leading,
  ]);
  return {
    waiting: waiting!.results,
    leading: weeks.flatMap(({ results }) => results),
    rejected: rejected!.results,
    reports: reports!.results,
  };
}

/** Any solved game: one that nothing speaks against can still be copied. */
export async function decide(context: Context, game: string, counts: unknown) {
  const changed = await context.env.DB.prepare(
    `UPDATE game SET review = ? WHERE id = ? AND state = 'solved'`,
  )
    .bind(counts === true ? 'accepted' : 'rejected', game)
    .run();
  if (changed.meta.changes === 0) throw new Refusal(404, 'no_game');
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
 * For players who break the rules or are too young: the same as leaving, and this season is closed
 * to the account even if the player has not joined it yet. Only the exact nickname will do, because
 * nothing brings the player back.
 */
export async function remove(context: Context, nick: unknown) {
  const player = await context.env.DB.prepare('SELECT * FROM player WHERE nick = ?')
    .bind(String(nick).normalize('NFC').trim())
    .first<Player>();
  if (!player) throw new Refusal(404, 'no_player');
  if (player.owner) throw new Refusal(400, 'is_owner');
  const season = await latestSeason(context);
  return leave(context, { ...player, season: season?.id ?? player.season });
}

/** For `npm run to-records`. `deleteBy`: when the downloaded copy has to go (notice.ts). */
export async function modelGames({ env, now }: Context) {
  const [games, seasons] = await env.DB.batch([
    env.DB.prepare('SELECT * FROM model_game ORDER BY model_number, number'),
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
