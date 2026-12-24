/**
 * Who is ahead: more puzzles solved, then fewer hints, then less time. Reading every game on every
 * visit would use up the free quota, so a list is kept for a while once it has been worked out.
 */
import { GAME_LASTS } from '../../web/src/league/rules';
import type { Context } from './env';
import { MINUTE } from './env';
import { endOf, latestSeason, WEEK, weekAt } from './season';
import type { Season } from './season';

/** While games are still coming in. The whole season is longer to read and changes less. */
const LASTS = { week: 5 * MINUTE, season: 30 * MINUTE };
const SHOWN = 100;
/** Beyond it players still see their results, but not their place. */
const KEPT = 5000;

type Row = { player: string; nick: string | null; solved: number; hints: number; ms: number };
type List = { madeAt: number; rows: Row[] };

/** `week` 0: the whole season. */
async function listFor({ env, now }: Context, season: Season, week: number): Promise<List> {
  // Games begun at the last moment may still come in for a while.
  const final = (week ? season.starts_at + week * WEEK : endOf(season)) + GAME_LASTS + MINUTE;
  const oldest = now > final ? final : now - (week ? LASTS.week : LASTS.season);
  const kept = await env.DB.prepare(
    'SELECT made_at, body FROM ranking WHERE season = ? AND week = ? AND made_at > ?',
  )
    .bind(season.id, week, oldest)
    .first<{ made_at: number; body: string }>();
  if (kept) return { madeAt: kept.made_at, rows: JSON.parse(kept.body) as Row[] };

  const { results: rows } = await env.DB.prepare(
    `WITH result AS (
       SELECT player, count(*) AS solved, sum(hints) AS hints, sum(ms) AS ms FROM game
       WHERE season = ? AND week BETWEEN ? AND ? AND state = 'solved'
         AND (review IS NULL OR review = 'accepted')
       GROUP BY player ORDER BY solved DESC, hints, ms LIMIT ?
     )
     SELECT player, iif(nick_hidden, NULL, nick) AS nick, solved, hints, ms
     FROM result JOIN player ON player.id = result.player ORDER BY solved DESC, hints, ms`,
  )
    .bind(season.id, week || 1, week || season.weeks, KEPT)
    .all<Row>();
  await env.DB.prepare('INSERT OR REPLACE INTO ranking VALUES (?, ?, ?, ?)')
    .bind(season.id, week, now, JSON.stringify(rows))
    .run();
  return { madeAt: now, rows };
}

/** After a change that must show at once, such as a player who leaves. */
export const forgetRankings = async ({ env }: Context) =>
  env.DB.prepare('DELETE FROM ranking').run();

const weekOf = (season: Season, now: number) =>
  Math.min(Math.max(weekAt(season, now), 1), season.weeks);

/** Open to everyone; holds nothing but nicknames and results. */
export async function ranking(context: Context, query: URLSearchParams) {
  const season = await latestSeason(context);
  if (!season) return { season: null };
  const current = weekOf(season, context.now);
  // Once the season is over, its own ranking comes first.
  const usual = context.now < endOf(season) ? current : 0;
  const asked = Number(query.get('week') ?? usual);
  const week = Number.isInteger(asked) && asked >= 0 && asked <= season.weeks ? asked : usual;
  const { madeAt, rows } = await listFor(context, season, week);
  return {
    season: {
      number: season.id,
      startsAt: season.starts_at,
      endsAt: endOf(season),
      weeks: season.weeks,
      week: current,
    },
    week,
    madeAt,
    players: rows.length,
    rows: rows.slice(0, SHOWN).map(({ nick, solved, hints, ms }) => ({ nick, solved, hints, ms })),
  };
}

/** The player's own place this week and in the season; null without a result that counts. */
export async function placesOf(context: Context, player: string, season: Season) {
  const place = async (week: number) => {
    const { rows } = await listFor(context, season, week);
    const index = rows.findIndex((row) => row.player === player);
    return index < 0 ? null : index + 1;
  };
  return { week: await place(weekOf(season, context.now)), season: await place(0) };
}
