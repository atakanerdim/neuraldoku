import { SEASON_KEPT } from '../../web/src/league/rules';
import type { Context } from './env';
import { DAY, Refusal } from './env';

export type Season = { id: number; starts_at: number; weeks: number };

export const WEEK = 7 * DAY;
export const endOf = (season: Season) => season.starts_at + season.weeks * WEEK;

/** The week that is open, from 1. */
export const weekAt = (season: Season, now: number) =>
  Math.floor((now - season.starts_at) / WEEK) + 1;

/** The open week, or else the nearest one. */
export const weekOf = (season: Season, now: number) =>
  Math.min(Math.max(weekAt(season, now), 1), season.weeks);

/** Seasons are loaded years ahead, so this has to find one without reading the others. */
const nearest = ({ env }: Context, side: '<=' | '<' | '>', time: number) =>
  env.DB.prepare(
    `SELECT * FROM season WHERE starts_at ${side} ?
     ORDER BY starts_at ${side === '>' ? 'ASC' : 'DESC'} LIMIT 1`,
  )
    .bind(time)
    .first<Season>();

/** The season being played, or else the last one, or else the next one. */
export const latestSeason = async (context: Context): Promise<Season | null> =>
  (await nearest(context, '<=', context.now)) ?? nearest(context, '>', context.now);

/** The one before, for as long as its results are kept. */
export async function seasonBefore(context: Context, season: Season): Promise<Season | null> {
  const before = await nearest(context, '<', season.starts_at);
  return before && context.now < endOf(before) + SEASON_KEPT ? before : null;
}

/** Whether the next season begins at the moment this one ends. */
export const goesOn = async (context: Context, season: Season) =>
  (await nearest(context, '>', season.starts_at))?.starts_at === endOf(season);

export const isOpen = (season: Season | null, now: number): season is Season =>
  season !== null && now >= season.starts_at && now < endOf(season);

export async function openSeason(context: Context): Promise<Season> {
  const season = await latestSeason(context);
  if (!isOpen(season, context.now)) throw new Refusal(403, 'no_season');
  return season;
}
