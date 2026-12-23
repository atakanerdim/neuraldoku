/** What only the league's owner may do. */
import type { Context } from './env';
import { Refusal } from './env';
import type { Player } from './players';
import { forgetRankings } from './ranking';

export function onlyOwner(player: Player) {
  // The same answer as for a page that does not exist.
  if (!player.owner) throw new Refusal(404, 'not_found');
}

export async function waiting({ env }: Context) {
  const [games, reports] = await env.DB.batch([
    env.DB.prepare(
      `SELECT game.id, nick, game.season, week, slot, ms, hints, moves FROM game
       JOIN player ON player.id = game.player WHERE review = 'waiting' ORDER BY started_at`,
    ),
    env.DB.prepare(
      `SELECT player.id, nick, count(*) AS reports FROM report
       JOIN player ON player.id = report.player
       WHERE nick_hidden = 0 GROUP BY player.id ORDER BY reports DESC`,
    ),
  ]);
  return { games: games!.results, reports: reports!.results };
}

export async function decide(context: Context, game: string, counts: unknown) {
  await context.env.DB.prepare('UPDATE game SET review = ? WHERE id = ? AND review IS NOT NULL')
    .bind(counts === true ? 'accepted' : 'rejected', game)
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

/** For `npm run to-records`. */
export async function modelGames({ env }: Context) {
  const [games, withdrawn] = await env.DB.batch([
    env.DB.prepare('SELECT * FROM model_game ORDER BY model_number, number'),
    env.DB.prepare('SELECT model_number FROM withdrawn'),
  ]);
  return {
    games: games!.results,
    withdrawn: (withdrawn!.results as { model_number: string }[]).map((row) => row.model_number),
  };
}
