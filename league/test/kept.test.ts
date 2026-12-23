import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { CONSENT, DAY, League, START, WEEK, type Ranking } from './league';

let league: League;
beforeAll(async () => {
  league = await League.open();
});
beforeEach(() => league.reset());
afterAll(() => league.close());

describe('what is kept', () => {
  const withModels = { ...CONSENT, models: true };
  const modelGames = () =>
    league.all<{ model_number: string; number: number; solved: number }>(
      'SELECT * FROM model_game ORDER BY number',
    );

  test('players can download and delete everything about them', async () => {
    const ada = await league.player('Ada');
    await league.play(ada, 0);
    const data = await league.ask<{ player: object; games: object[] }>('GET /me/data', {
      session: ada,
    });
    expect(data.player).toMatchObject({ nick: 'Ada' });
    expect(data.games).toMatchObject([{ slot: 0, state: 'solved' }]);
    expect(await league.nicks()).toEqual(['Ada']);

    expect((await league.ask('DELETE /me', { session: ada })).status).toBe(200);
    expect((await league.ask<Ranking>('GET /ranking?week=1')).rows).toEqual([]);
    for (const table of ['player', 'game', 'session', 'sign_in', 'report']) {
      expect(await league.all(`SELECT * FROM ${table}`), table).toEqual([]);
    }
    // Only the fingerprint stays, so that the puzzles are not played twice.
    expect(await league.all('SELECT season FROM departed')).toEqual([{ season: 1 }]);
    expect(await league.signIn('google-Ada')).toMatchObject({ error: 'left_this_season' });
    league.now = START + 4 * WEEK + 1000;
    await league.cleanUp();
    expect(await league.all('SELECT * FROM departed')).toEqual([]);
  });

  test('moves go a week after the week, everything else a month after the season', async () => {
    const ada = await league.player('Ada');
    await league.play(ada, 0);
    const moves = () => league.all('SELECT moves IS NULL AS gone, state FROM game');
    league.now = START + 2 * WEEK - 1000;
    await league.cleanUp();
    expect(await moves()).toEqual([{ gone: 0, state: 'solved' }]);
    league.now += 2000;
    await league.cleanUp();
    expect(await moves()).toEqual([{ gone: 1, state: 'solved' }]);
    expect(await league.nicks()).toEqual(['Ada']);
    expect(await modelGames()).toEqual([]);

    league.now = START + 4 * WEEK + 30 * DAY + 1000;
    await league.cleanUp();
    for (const table of ['player', 'game', 'session', 'sign_in', 'ranking', 'departed']) {
      expect(await league.all(`SELECT * FROM ${table}`), table).toEqual([]);
    }
  });

  test('a player of the last season goes on with the same nickname after agreeing', async () => {
    const ada = await league.player('Ada');
    await league.addSeason(2, START + 5 * WEEK);
    league.now = START + 5 * WEEK + 1000;
    await league.cleanUp();
    expect((await league.ask('GET /me', { session: ada })).status).toBe(401);
    const { session } = await league.signIn('google-Ada', null);
    expect(await league.ask('GET /me', { session })).toMatchObject({ nick: 'Ada', joined: false });
    expect(await league.ask('POST /games', { session, body: { slot: 0 } })).toMatchObject({
      error: 'consent_missing',
    });
    await league.ask('POST /me/consent', { session, body: CONSENT });
    expect(await league.play(session, 0)).toMatchObject({ state: 'solved' });
  });

  test('games are copied for the models only with that consent and from then on', async () => {
    const ada = await league.player('Ada');
    const bob = await league.player('Bob', withModels);
    await league.play(ada, 0);
    await league.play(bob, 0);
    await league.ask('POST /me/models', { session: ada, body: { agree: true } });
    await league.play(ada, 1);
    const left = await league.begin(bob, 1);
    await league.hand(bob, left.id, [], true);

    league.now = START + 2 * WEEK + 1000;
    await league.cleanUp();
    await league.cleanUp();
    const copies = await modelGames();
    expect(copies.map(({ solved }) => solved).sort()).toEqual([0, 1, 1]);
    expect(new Set(copies.map((copy) => copy.model_number)).size).toBe(2);
    // Neither who played nor when.
    expect(Object.keys(copies[0]!)).toEqual([
      'model_number',
      'season',
      'number',
      'level',
      'givens',
      'seed',
      'solved',
      'moves',
    ]);

    await league.makeOwner('Ada');
    const { session } = await league.signIn('google-Bob', null);
    await league.ask('POST /me/models', { session, body: { agree: false } });
    const owner = (await league.signIn('google-Ada', null)).session;
    const given = await league.ask<{ games: object[]; withdrawn: string[] }>(
      'GET /owner/model-games',
      { session: owner },
    );
    expect(given.games).toHaveLength(1);
    expect(given.withdrawn).toHaveLength(1);
    expect(await league.ask('GET /me', { session })).toMatchObject({ models: false, nick: 'Bob' });
  });
});

test('says nothing about what went wrong inside', async () => {
  await (await league.db()).exec('ALTER TABLE ranking RENAME TO away');
  expect(await league.ask('GET /ranking')).toEqual({ status: 500, error: 'server_error' });
  await (await league.db()).exec('ALTER TABLE away RENAME TO ranking');
  expect((await league.ask('GET /nothing')).status).toBe(401);
});
