import { CONSENT_VERSION } from '../../web/src/league/rules';
import { readConsent } from './consent';
import type { Context } from './env';
import { Refusal } from './env';
import { end, start } from './games';
import { chooseNick } from './nickname';
import { decide, erase, find, hideNick, modelGames, onlyOwner, overview, remove } from './owner';
import { download, leave, playerIn, profile, report, signOut } from './players';
import { ranking } from './ranking';
import { agreeToModels, beginSignIn, finishSignIn, join, returnFromGoogle } from './signIn';

/** Far above the longest game that is accepted. */
const LONGEST_BODY = 100_000;
/** At the end of a path: an id from randomToken (secrets.ts). */
const ID = /\/[\w-]{32}$/;

async function bodyOf(request: Request): Promise<Record<string, unknown>> {
  const text = await request.text();
  if (text.length > LONGEST_BODY) throw new Refusal(413, 'too_long');
  try {
    const body: unknown = JSON.parse(text || '{}');
    if (typeof body === 'object' && body !== null) return body as Record<string, unknown>;
  } catch {
    // Falls through to the refusal.
  }
  throw new Refusal(400, 'bad_request');
}

/**
 * Visitors behind one address share the limit. The address is only used as a key, in memory. An
 * IPv6 connection has countless addresses, which share their first half. `what`: each has a limit
 * of its own, so that those who only look at the ranking do not keep others from playing.
 */
async function limit(request: Request, { env }: Context, what: 'ranking' | 'rest') {
  const address = request.headers.get('CF-Connecting-IP') ?? '';
  const start = [...address.split('::')[0]!.split(':'), '0', '0', '0', '0'];
  const key = address.includes(':') ? start.slice(0, 4).join(':') : address;
  if (env.LIMITER && !(await env.LIMITER.limit({ key: `${what} ${key}` })).success) {
    throw new Refusal(429, 'too_many_requests');
  }
}

async function route(request: Request, context: Context): Promise<unknown> {
  const url = new URL(request.url);
  const id = url.pathname.split('/').at(-1)!;
  const name = `${request.method} ${url.pathname.replace(ID, '/:id')}`;
  const back = `${url.origin}/sign-in/back`;

  const isRanking = name === 'GET /ranking';
  await limit(request, context, isRanking ? 'ranking' : 'rest');
  if (isRanking) return ranking(context, url.searchParams);
  switch (name) {
    case 'POST /sign-in':
      return beginSignIn(context, back, await bodyOf(request));
    case 'GET /sign-in/back':
      return new Response(null, {
        status: 302,
        headers: { Location: await returnFromGoogle(context, back, url.searchParams) },
      });
    case 'POST /sign-in/finish':
      return finishSignIn(context, await bodyOf(request));
  }

  const player = await playerIn(context, request);
  switch (name) {
    case 'GET /me':
      return profile(context, player);
    case 'GET /me/data':
      return download(context, player);
    case 'DELETE /me':
      return leave(context, player);
    case 'POST /me/sign-out':
      return signOut(context, player, request, (await bodyOf(request)).everywhere === true);
    case 'POST /me/nick':
      return chooseNick(context, player, (await bodyOf(request)).nick);
    case 'POST /me/consent': {
      const consent = readConsent(await bodyOf(request));
      await join(context, player, consent!);
      return {};
    }
    case 'POST /me/models': {
      const { agree, version } = await bodyOf(request);
      if (agree === true && version !== CONSENT_VERSION) throw new Refusal(400, 'old_consent');
      await agreeToModels(context, player.id, agree === true);
      return {};
    }
    case 'POST /report':
      return report(context, player, (await bodyOf(request)).nick);
    case 'POST /games':
      return start(context, player, (await bodyOf(request)).slot);
    case 'POST /games/:id':
      return end(context, player, id, await bodyOf(request));
  }

  if (/^\/owner(\/|$)/.test(url.pathname)) {
    onlyOwner(player);
    switch (name) {
      case 'GET /owner':
        return overview(context);
      case 'GET /owner/model-games':
        return modelGames(context);
      case 'POST /owner/games/:id':
        return decide(context, id, (await bodyOf(request)).counts === true);
      case 'POST /owner/find':
        return find(context, (await bodyOf(request)).nick);
      case 'POST /owner/remove/:id':
        return remove(context, id, (await bodyOf(request)).removed === true);
      case 'DELETE /owner/players/:id':
        return erase(context, id);
      case 'POST /owner/players/:id':
        return hideNick(context, id, (await bodyOf(request)).hide);
    }
  }
  throw new Refusal(404, 'not_found');
}

/** Only the game's own page may read the answers. */
const headersFor = ({ env }: Context) => ({
  'Access-Control-Allow-Origin': new URL(env.SITE_URL).origin,
  'Access-Control-Allow-Methods': 'GET, POST, DELETE',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type',
  'Access-Control-Max-Age': '86400',
  'Cache-Control': 'no-store',
  'X-Robots-Tag': 'noindex',
});

export async function answer(request: Request, context: Context): Promise<Response> {
  const headers = headersFor(context);
  if (request.method === 'OPTIONS') return new Response(null, { headers });
  try {
    const result = await route(request, context);
    return result instanceof Response ? result : Response.json(result, { headers });
  } catch (error) {
    // What went wrong is not logged: it could hold something about a player.
    const { status, code } = error instanceof Refusal ? error : new Refusal(500, 'server_error');
    return Response.json({ error: code }, { status, headers });
  }
}
