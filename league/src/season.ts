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

/** The season being played, or else the last one, or else the next one. */
export async function latestSeason({ env, now }: Context): Promise<Season | null> {
  return env.DB.prepare('SELECT * FROM season ORDER BY starts_at > ?1, abs(starts_at - ?1) LIMIT 1')
    .bind(now)
    .first<Season>();
}

export const isOpen = (season: Season | null, now: number): season is Season =>
  season !== null && now >= season.starts_at && now < endOf(season);

export async function openSeason(context: Context): Promise<Season> {
  const season = await latestSeason(context);
  if (!isOpen(season, context.now)) throw new Refusal(403, 'no_season');
  return season;
}
