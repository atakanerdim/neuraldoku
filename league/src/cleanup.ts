/** Runs once a day and deletes what has served its purpose. */
import { GAME_LASTS } from '../../web/src/league/rules';
import type { Context } from './env';
import { DAY } from './env';
import { WEEK } from './season';

/** After a week has closed, its moves are kept for checking results. */
const MOVES_KEPT = 7 * DAY;
/** After a season has ended, for looking at the results and joining the next one. */
const SEASON_KEPT = 30 * DAY;

export async function cleanUp({ env, now }: Context) {
  const run = (sql: string, ...values: unknown[]) => env.DB.prepare(sql).bind(...values);
  const weekClosed = `(SELECT starts_at + game.week * ${WEEK} FROM season WHERE id = game.season)`;
  const seasonEnd = `starts_at + weeks * ${WEEK}`;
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
              (game.season * 100 + game.week) * 1000 +
                row_number() OVER (PARTITION BY player, game.season, game.week ORDER BY started_at),
              level, givens, seed, state = 'solved', moves
       FROM game JOIN player ON player.id = game.player
       JOIN puzzle USING (season, week, slot)
       WHERE moves IS NOT NULL AND model_number IS NOT NULL
         AND started_at >= models_consented_at AND ${weekClosed} < ?`,
      now - MOVES_KEPT,
    ),
    run(
      `UPDATE game SET moves = NULL WHERE moves IS NOT NULL AND ${weekClosed} < ?`,
      now - MOVES_KEPT,
    ),
    run('DELETE FROM sign_in WHERE expires_at < ?', now),
    run('DELETE FROM session WHERE expires_at < ?', now),
    run(`DELETE FROM departed WHERE season IN ${over}`, now),
    run(`DELETE FROM game WHERE season IN ${over}`, now - SEASON_KEPT),
    run(`DELETE FROM player WHERE season IN ${over}`, now - SEASON_KEPT),
    run(`DELETE FROM model_game WHERE season IN ${over}`, now - SEASON_KEPT),
    run(`DELETE FROM withdrawn WHERE season IN ${over}`, now - SEASON_KEPT),
    run(`DELETE FROM ranking WHERE season IN ${over}`, now - SEASON_KEPT),
  ]);
}
