/** Talks to the league's server (league/ in this repo). Nothing here runs unless the build has one. */
import type { Level } from '../engine/difficulty';

/** Read when needed, so that tests can set it. The Android app has no internet permission. */
const address = () =>
  import.meta.env.MODE === 'android' ? undefined : import.meta.env.VITE_LEAGUE_URL;

export const hasLeague = () => Boolean(address());
/** The pages can be tried at #league before the menu shows them to everyone. */
export const leagueInMenu = () => hasLeague() && import.meta.env.VITE_LEAGUE_IN_MENU === '1';

export type LeagueGame = {
  id: string;
  week: number;
  /** Position of the puzzle in its week. */
  slot: number;
  state: 'playing' | 'solved' | 'left' | 'expired';
  ms: number | null;
  hints: number | null;
  /** The owner is looking at it; it does not count yet. */
  waiting: boolean;
  rejected: boolean;
};
export type Me = {
  nick: string | null;
  /** The owner has hidden the nickname; the player picks another. */
  hidden: boolean;
  /** False for those who have to agree again: a new season, or a changed notice. */
  joined: boolean;
  /** The owner has taken the player out of this season. */
  removed: boolean;
  models: boolean;
  owner: boolean;
  games: LeagueGame[];
  /** Those of earlier weeks that do not count. */
  earlier: (LeagueGame & { lastSeason: boolean })[];
  places: { week: number | null; season: number | null };
};
export type Season = {
  startsAt: number;
  endsAt: number;
  weeks: number;
  /** The week that is open, from 1. */
  week: number;
  /** The next season begins at the moment this one ends. */
  goesOn: boolean;
  /** The results of the season before are still there. */
  hasLast: boolean;
};
/** A week of the season, 0 for the whole season, or the whole season before. */
export type Span = number | 'last';
export type Row = { nick: string | null; solved: number; hints: number; ms: number };
export type Ranking =
  { season: null } | { season: Season; week: Span; madeAt: number; players: number; rows: Row[] };
export type StartedGame = { id: string; level: Level; givens: string; ms: number };

/** A request the server turned down, or `offline` when it could not be reached. */
export class LeagueError extends Error {
  readonly code: string;

  constructor(code: string) {
    super(code);
    this.code = code;
  }
}
export const codeOf = (error: unknown) =>
  error instanceof LeagueError ? error.code : 'server_error';

const SESSION = 'neuraldoku-league-session';
const TICKET = 'neuraldoku-league-ticket';

/** Some browsers are set to refuse any storage. */
function kept(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function keep(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    throw new LeagueError('no_storage');
  }
}

export const isSignedIn = () => hasLeague() && kept(SESSION) !== null;

export async function ask<Answer = object>(route: string, body?: object): Promise<Answer> {
  const [method, path] = route.split(' ');
  const session = kept(SESSION);
  let response: Response;
  try {
    response = await fetch(`${address()}${path}`, {
      method,
      headers: session ? { Authorization: `Bearer ${session}` } : {},
      ...(body && { body: JSON.stringify(body) }),
    });
  } catch {
    throw new LeagueError('offline');
  }
  const answer = (await response.json().catch(() => ({}))) as { error?: string };
  if (response.ok) return answer as Answer;
  const code = answer.error ?? 'server_error';
  if (code === 'signed_out') localStorage.removeItem(SESSION);
  throw new LeagueError(code);
}

/** Leaves the page for Google's. `consent`: the boxes; null for someone who has joined before. */
export async function goToGoogle(consent: object | null) {
  const { ticket, url } = await ask<{ ticket: string; url: string }>('POST /sign-in', { consent });
  keep(TICKET, ticket);
  window.location.assign(url);
}

let finishing: { code: string; done: Promise<void> } | null = null;

/** The code works once, so asking twice about the same one gives the same answer. */
export function finishSignIn(code: string): Promise<void> {
  if (finishing?.code !== code) {
    const ticket = kept(TICKET);
    if (ticket) localStorage.removeItem(TICKET);
    const done = ask<{ session: string }>('POST /sign-in/finish', { ticket, code }).then(
      ({ session }) => keep(SESSION, session),
    );
    finishing = { code, done };
  }
  return finishing.done;
}

/** `everywhere`: on all of the player's devices, which only the server can do. */
export async function signOut(everywhere: boolean) {
  const answer = ask('POST /me/sign-out', { everywhere });
  if (everywhere) await answer;
  // Without a connection too: someone else may use this device next.
  localStorage.removeItem(SESSION);
  await answer.catch(() => {});
}

export async function leaveLeague() {
  await ask('DELETE /me');
  localStorage.removeItem(SESSION);
}
