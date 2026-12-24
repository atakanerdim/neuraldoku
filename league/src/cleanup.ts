/** Runs once a day and deletes what has served its purpose. */
import { GAME_LASTS, SEASON_KEPT } from '../../web/src/league/rules';
import type { Context } from './env';
import { DAY } from './env';
import { IS_IN } from './players';
import { WEEK } from './season';

/** After a week has closed, its moves are kept for checking results. */
const MOVES_KEPT = 7 * DAY;

export async function cleanUp({ env, now }: Context) {
  const run = (sql: string, ...values: unknown[]) => env.DB.prepare(sql).bind(...values);
  const weekClosed = `(SELECT starts_at + game.week * ${WEEK} FROM season WHERE id = game.season)`;
  const seasonEnd = `starts_at + weeks * ${WEEK}`;
  // The moves of the others stay as long as the game, to look at again if the player objects.
  const settled = `(review IS NULL OR review = 'accepted')
    AND EXISTS (SELECT 1 FROM player WHERE player.id = game.player AND ${IS_IN})`;
  const over = `(SELECT id FROM season WHERE ${seasonEnd} < ?)`;

  await env.DB.batch([
    run(
      `UPDATE game SET state = 'expired' WHERE state = 'playing' AND started_at < ?`,
      now - GAME_LASTS - DAY,
    ),
    // The copies for the models are made just before the moves are deleted.
    run(
      `INSERT OR IGNORE INTO model_game
       SELECT model_number, game.season,
              (game.season * 100 + game.week) * 1000 + place, level, givens, seed, state = 'solved', moves
       FROM (SELECT *, row_number() OVER (PARTITION BY player, season, week ORDER BY started_at)
                         AS place FROM game) AS game
       JOIN player ON player.id = game.player
       JOIN puzzle USING (season, week, slot)
       WHERE moves IS NOT NULL AND model_number IS NOT NULL
         AND started_at >= models_consented_at AND ${settled} AND ${weekClosed} < ?`,
      now - MOVES_KEPT,
    ),
    run(
      `UPDATE game SET moves = NULL WHERE moves IS NOT NULL AND ${settled} AND ${weekClosed} < ?`,
      now - MOVES_KEPT,
    ),
    run('DELETE FROM sign_in WHERE expires_at < ?', now),
    run('DELETE FROM session WHERE expires_at < ?', now),
    // Someone may be removed from a season that ends later than their data.
    run(
      `INSERT OR IGNORE INTO departed
       SELECT fingerprint, removed FROM player WHERE removed > season AND season IN ${over}`,
      now - SEASON_KEPT,
    ),
    run(`DELETE FROM departed WHERE season IN ${over}`, now),
    run(`DELETE FROM game WHERE season IN ${over}`, now - SEASON_KEPT),
    run(`DELETE FROM report WHERE season IN ${over}`, now - SEASON_KEPT),
    // Without its owner's account nobody could look after the league.
    run(`DELETE FROM player WHERE season IN ${over} AND NOT owner`, now - SEASON_KEPT),
    run(`DELETE FROM model_game WHERE season IN ${over}`, now - SEASON_KEPT),
    run(`DELETE FROM ranking WHERE season IN ${over}`, now - SEASON_KEPT),
  ]);
}
