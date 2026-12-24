import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Env } from '../src/env';
import { answer } from '../src/router';
import { NEEDED } from '../../web/src/league/rules';
import { CONSENT, DAY, League, MINUTE, START, WEEK } from './league';

let league: League;
beforeAll(async () => {
  league = await League.open();
});
beforeEach(() => league.reset());
afterAll(() => league.close());

describe('signing in', () => {
  test('the same account comes back to the same nickname on another device', async () => {
    const first = await league.player('Ada');
    const second = await league.signIn('google-Ada', null);
    expect(second.session).not.toBe(first);
    expect(await league.ask('GET /me', { session: second.session })).toMatchObject({ nick: 'Ada' });
    // Signing out on one device leaves the other signed in.
    await league.ask('POST /me/sign-out', { session: first });
    expect((await league.ask('GET /me', { session: first })).status).toBe(401);
    expect((await league.ask('GET /me', { session: second.session })).status).toBe(200);
  });

  test('without consent nobody is admitted and nothing about them is kept', async () => {
    const before = await league.everything();
    expect(await league.signIn('google-Ada', null)).toMatchObject({ error: 'not_joined' });
    for (const box of NEEDED) {
      const answer = await league.ask('POST /sign-in', {
        body: { consent: { ...CONSENT, [box]: false } },
      });
      expect(answer).toMatchObject({ status: 400, error: 'consent_missing' });
    }
    expect(await league.everything()).toBe(before);
  });

  test('the database holds neither the account number nor the address', async () => {
    await league.player('Ada');
    const kept = await league.everything();
    expect(kept).toContain('Ada');
    expect(kept).not.toMatch(/google-Ada|@/);
  });

  test.each([
    ['another account', { sub: 'someone-else' }],
    ['a token for another app', { aud: 'client-2', resigned: true }],
    ['another issuer', { iss: 'https://evil.example', resigned: true }],
    ['an old token', { exp: START / 1000 - 60, resigned: true }],
    ['a token for another sign-in', { nonce: 'other', resigned: true }],
    ['a token without a signature', { alg: 'none' }],
  ])('refuses %s', async (_, forged) => {
    league.google.forged = forged;
    expect(await league.signIn('google-Ada')).toMatchObject({ error: 'sign_in_expired' });
    expect(await league.all('SELECT * FROM player')).toEqual([]);
  });

  test('needs both the ticket and the code, once and in time', async () => {
    const begin = async () => {
      const { ticket, url } = await league.ask<{ ticket: string; url: string }>('POST /sign-in', {
        body: { consent: CONSENT },
      });
      const { pathname, search } = new URL(league.google.choose(url, 'google-Ada'));
      const { location } = await league.ask<{ location: string }>(`GET ${pathname}${search}`);
      return { ticket, code: location.split('/').at(-1)!, back: `GET ${pathname}${search}` };
    };
    const finish = (body: object) => league.ask('POST /sign-in/finish', { body });
    const [mine, other] = [await begin(), await begin()];
    expect((await finish({ ticket: mine.ticket, code: other.code })).status).toBe(403);
    expect((await finish({ code: mine.code })).status).toBe(403);
    // Loading Google's answer a second time gives no second code.
    expect(await league.ask(mine.back)).toMatchObject({
      location: 'https://game.example/neuraldoku/#league/not-signed-in',
    });
    expect((await finish(mine)).status).toBe(200);
    expect((await finish(mine)).status).toBe(403);
    league.now += 11 * MINUTE;
    expect((await finish(other)).status).toBe(403);
  });

  test('stores nothing before Google has confirmed, and takes only its own state', async () => {
    const before = await league.everything();
    const { url } = await league.ask<{ url: string }>('POST /sign-in', {
      body: { consent: CONSENT },
    });
    const back = new URL(league.google.choose(url, 'google-Ada'));
    const state = back.searchParams.get('state')!;
    const [body, proof] = state.split('.');
    const changed = { ...JSON.parse(atob(body!)), until: Number.MAX_SAFE_INTEGER } as object;
    for (const forged of ['', 'x', body!, `${btoa(JSON.stringify(changed))}.${proof}`]) {
      back.searchParams.set('state', forged);
      expect(await league.ask(`GET ${back.pathname}${back.search}`)).toMatchObject({
        location: 'https://game.example/neuraldoku/#league/not-signed-in',
      });
    }
    expect(await league.everything()).toBe(before);
    back.searchParams.set('state', state);
    const { location } = await league.ask<{ location: string }>(
      `GET ${back.pathname}${back.search}`,
    );
    expect(location).toContain('#league/signed-in/');
  });

  test('two devices that sign in for the first time together get one player', async () => {
    const both = await Promise.all([league.signIn('google-Ada'), league.signIn('google-Ada')]);
    expect(both.map((answer) => answer.status)).toEqual([200, 200]);
    expect(await league.all('SELECT id FROM player')).toHaveLength(1);
    await league.ask('POST /me/sign-out', {
      session: both[0].session,
      body: { everywhere: true },
    });
    expect((await league.ask('GET /me', { session: both[1].session })).status).toBe(401);
  });

  test('is closed while there is no season', async () => {
    league.now = START - DAY;
    expect(await league.signIn('google-Ada')).toMatchObject({ error: 'no_season' });
    league.now = START + 4 * WEEK;
    expect(await league.signIn('google-Ada')).toMatchObject({ error: 'no_season' });
    expect(await league.signIn('google-Ada', null)).toMatchObject({ error: 'nothing_kept' });
  });

  test('players must agree again once the notice has changed', async () => {
    const ada = await league.player('Ada');
    await (await league.db()).exec("UPDATE player SET consent_version = 'earlier'");
    expect(await league.ask('GET /me', { session: ada })).toMatchObject({ joined: false });
    expect(await league.ask('POST /games', { session: ada, body: { slot: 0 } })).toMatchObject({
      error: 'consent_missing',
    });
    await league.ask('POST /me/consent', { session: ada, body: CONSENT });
    expect(await league.play(ada, 0)).toMatchObject({ state: 'solved' });
  });

  test('those who only look at the ranking do not use up the limit of the others', async () => {
    const limit = vi.fn(({ key }: { key: string }) =>
      Promise.resolve({ success: !key.startsWith('ranking') }),
    );
    const env = { SITE_URL: 'https://game.example/', LIMITER: { limit } } as unknown as Env;
    const status = async (path: string) =>
      (await answer(new Request(`https://league.example${path}`), { env, now: START })).status;
    expect(await status('/ranking')).toBe(429);
    expect(await status('/me')).toBe(401);
  });
});

describe('nicknames', () => {
  const choose = async (nick: unknown) => {
    const { session } = await league.signIn(`google-${Math.random()}`);
    return league.ask('POST /me/nick', { session, body: { nick } });
  };

  test('two cannot be confused', async () => {
    await league.player('Işık 80');
    for (const nick of ['Işık 80', 'ISIK80', 'isik_bo', 'lşlk 8O']) {
      expect(await choose(nick)).toMatchObject({ status: 409, error: 'nick_taken' });
    }
  });

  test.each([
    'ab',
    'x'.repeat(17),
    '<b>Ada</b>',
    '',
    null,
    'Neuraldoku',
    'f.u.c.k',
    'S1KT1R',
    'Аdа',
    'Ada\u202e',
    'A\u0337\u0336da',
    'League Team',
    'The 0wner',
    'Ada.com',
    '0555 123 45',
    '𝟙𝟚𝟛♥',
  ])('refuses %s', async (nick) => expect((await choose(nick)).status).toBe(400));

  test.each(['Ada', 'Çiğdem', 'Basiktaş', 'Müzik Kutusu', 'Søren-3', 'J.Doe 1987', 'Bilge'])(
    'accepts %s',
    async (nick) => expect(await choose(nick)).toMatchObject({ status: 200, nick }),
  );

  test('is chosen once, and again when the owner hides it', async () => {
    const [ada, bob] = [await league.player('Ada'), await league.player('Bob')];
    const change = (nick: string) => league.ask('POST /me/nick', { session: ada, body: { nick } });
    expect(await change('Eve')).toMatchObject({ error: 'nick_chosen' });
    await league.play(ada, 0);
    await league.ask('POST /report', { session: bob, body: { nick: 'Ada' } });

    expect((await league.ask('GET /owner', { session: bob })).status).toBe(404);
    await league.makeOwner('Bob');
    const { reports } = await league.ask<{ reports: { id: string }[] }>('GET /owner', {
      session: bob,
    });
    expect(reports).toMatchObject([{ nick: 'Ada', reports: 1 }]);
    await league.ask(`POST /owner/players/${reports[0]!.id}`, {
      session: bob,
      body: { hide: true },
    });
    expect(await league.nicks()).toEqual([null]);
    expect(await league.ask('POST /games', { session: ada, body: { slot: 1 } })).toMatchObject({
      error: 'no_nick',
    });
    // Weeks that are over get the new nickname too.
    league.now = START + 2 * WEEK;
    expect(await league.nicks()).toEqual([null]);
    expect((await change('Eve')).status).toBe(200);
    expect(await league.nicks()).toEqual(['Eve']);
  });
});
