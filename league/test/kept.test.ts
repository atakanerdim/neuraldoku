import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import type { ModelGames } from '../scripts/records';
import type { Env } from '../src/env';
import { ranking } from '../src/ranking';
import { CONSENT, DAY, League, START, WEEK, type Ranking } from './league';

let league: League;
beforeAll(async () => {
  league = await League.open();
});
beforeEach(() => league.reset());
afterAll(() => league.close());

/** The database, but `before` runs ahead of every query. */
function slowed(db: D1Database, before: () => Promise<void>): D1Database {
  type Slowed = { inner: D1PreparedStatement; bind: unknown; first: unknown };
  const wrap = (inner: D1PreparedStatement): Slowed => ({
    inner,
    bind: (...values: unknown[]) => wrap(inner.bind(...values)),
    first: () => before().then(() => inner.first()),
  });
  return {
    prepare: (sql: string) => wrap(db.prepare(sql)),
    batch: (statements: Slowed[]) =>
      before().then(() => db.batch(statements.map(({ inner }) => inner))),
  } as unknown as D1Database;
}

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

  test('players reach their data for as long as it is kept', async () => {
    const [ada, bob] = [await league.player('Ada'), await league.player('Bob')];
    await league.play(ada, 0);
    league.now = START + 4 * WEEK + 29 * DAY;
    await league.cleanUp();
    expect(await league.ask('GET /me/data', { session: ada })).toMatchObject({
      player: { nick: 'Ada' },
      games: [{ state: 'solved' }],
    });
    const { session } = await league.signIn('google-Bob', null);
    expect(await league.ask('GET /me', { session })).toMatchObject({ nick: 'Bob' });
    expect((await league.ask('DELETE /me', { session: ada })).status).toBe(200);
    league.now += DAY;
    expect((await league.ask('GET /me', { session: bob })).status).toBe(401);
  });

  test('a player who leaves is out of the ranking, whatever happens at the same moment', async () => {
    let steps = 1;
    // Before each step of working out the list of a week that is over, one after the other.
    for (let leaving = 0; leaving < steps; leaving++) {
      await league.reset();
      const ada = await league.player('Ada');
      await league.play(ada, 0);
      league.now = START + WEEK + DAY;
      steps = 0;
      const before = async () => {
        if (steps++ === leaving) await league.ask('DELETE /me', { session: ada });
      };
      const env = { DB: slowed(await league.db(), before) } as Env;
      await ranking({ env, now: league.now }, new URLSearchParams('week=1'));
      expect((await league.ask<Ranking>('GET /ranking?week=1')).rows).toEqual([]);
    }
    expect(steps).toBeGreaterThan(1);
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

  test('the moves of a game that does not count stay for as long as the player can object', async () => {
    const owner = await league.player('Ada', withModels);
    await league.makeOwner('Ada');
    const eve = await league.player('Eve', withModels);
    const played = await league.play(eve, 0);
    expect(played.state).toBe('solved');
    await league.play(eve, 1);
    const id = (await league.all<{ id: string }>('SELECT id FROM game WHERE slot = 0'))[0]!.id;
    const decide = (counts: boolean) =>
      league.ask(`POST /owner/games/${id}`, { session: owner, body: { counts } });
    await decide(false);
    const seen = () => league.ask<{ earlier: object[] }>('GET /me', { session: eve });
    expect((await seen()).earlier).toEqual([]);

    league.now = START + 2 * WEEK + 1000;
    await league.cleanUp();
    const kept = () => league.all('SELECT slot FROM game WHERE moves IS NOT NULL');
    expect(await kept()).toEqual([{ slot: 0 }]);
    // What was turned down does not show how people play.
    expect((await modelGames()).map(({ number }) => number % 1000)).toEqual([2]);
    // The player learns of it when the week is over too, and after the season.
    expect((await seen()).earlier).toMatchObject([{ id, week: 1, slot: 0, rejected: true }]);
    league.now = START + 4 * WEEK + 14 * DAY;
    await league.cleanUp();
    expect((await seen()).earlier).toMatchObject([{ id }]);
    expect(await kept()).toEqual([{ slot: 0 }]);

    await decide(true);
    expect((await seen()).earlier).toEqual([]);
    expect(await league.nicks()).toEqual(['Eve']);
    await league.cleanUp();
    expect(await kept()).toEqual([]);
    expect((await modelGames()).map(({ number }) => number % 1000)).toEqual([1, 2]);
  });

  test('the owner can remove a player, who cannot come back in that season', async () => {
    const [ada, eve] = [await league.player('Ada'), await league.player('Eve', withModels)];
    await league.play(ada, 0);
    await league.play(eve, 0);
    const remove = (session: string, nick: string) =>
      league.ask('POST /owner/remove', { session, body: { nick } });
    expect((await remove(ada, 'Eve')).status).toBe(404);
    expect(await league.nicks()).toHaveLength(2);
    await league.makeOwner('Ada');

    // Not someone with a similar nickname, and not the owner.
    expect(await remove(ada, 'eve')).toMatchObject({ status: 404, error: 'no_player' });
    expect(await remove(ada, 'Ada')).toMatchObject({ status: 400, error: 'is_owner' });
    expect((await remove(ada, ' Eve ')).status).toBe(200);
    expect(await league.nicks()).toEqual(['Ada']);
    expect(await league.all('SELECT nick FROM player')).toEqual([{ nick: 'Ada' }]);
    expect(await league.all('SELECT player FROM game')).toHaveLength(1);
    expect((await league.ask('GET /me', { session: eve })).status).toBe(401);
    expect(await league.signIn('google-Eve')).toMatchObject({ error: 'left_this_season' });
  });

  test('whoever is removed before agreeing to the new season cannot join it', async () => {
    const [ada] = [await league.player('Ada'), await league.player('Eve')];
    await league.makeOwner('Ada');
    await league.addSeason(2, START + 4 * WEEK);
    league.now = START + 4 * WEEK + DAY;
    await league.ask('POST /owner/remove', { session: ada, body: { nick: 'Eve' } });
    expect(await league.signIn('google-Eve')).toMatchObject({ error: 'left_this_season' });
  });

  test('a player of the last season goes on with the same nickname after agreeing', async () => {
    const ada = await league.player('Ada');
    await league.addSeason(2, START + 5 * WEEK);
    league.now = START + 5 * WEEK + 1000;
    await league.cleanUp();
    expect(await league.ask('GET /me', { session: ada })).toMatchObject({
      nick: 'Ada',
      joined: false,
    });
    expect(await league.ask('POST /games', { session: ada, body: { slot: 0 } })).toMatchObject({
      error: 'consent_missing',
    });
    await league.ask('POST /me/consent', { session: ada, body: CONSENT });
    expect(await league.play(ada, 0)).toMatchObject({ state: 'solved' });
    // The data of the new season is kept longer, and the sign-in with it.
    league.now = START + 9 * WEEK + 29 * DAY;
    await league.cleanUp();
    expect(await league.ask('GET /me', { session: ada })).toMatchObject({ nick: 'Ada' });
  });

  test('who reported whom goes with the season, even if both play on', async () => {
    const [ada, bob] = [await league.player('Ada'), await league.player('Bob')];
    await league.ask('POST /report', { session: ada, body: { nick: 'Bob' } });
    await league.addSeason(2, START + 5 * WEEK);
    league.now = START + 5 * WEEK + 1000;
    for (const session of [ada, bob])
      await league.ask('POST /me/consent', { session, body: CONSENT });
    await league.cleanUp();
    expect(await league.all('SELECT season FROM report')).toEqual([{ season: 1 }]);
    league.now = START + 4 * WEEK + 30 * DAY + 1000;
    await league.cleanUp();
    expect(await league.all('SELECT * FROM report')).toEqual([]);
    expect(await league.all('SELECT * FROM player')).toHaveLength(2);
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
    const given = await league.ask<ModelGames>('GET /owner/model-games', { session: owner });
    expect(given.games).toHaveLength(1);
    // Downloaded copies go within 30 days, and with the season's data at the latest.
    expect(given.deleteBy).toBe(league.now + 30 * DAY);
    league.now = START + 4 * WEEK + 10 * DAY;
    expect(await league.ask('GET /owner/model-games', { session: owner })).toMatchObject({
      deleteBy: league.now + 20 * DAY,
    });
    expect(await league.ask('GET /me', { session })).toMatchObject({ models: false, nick: 'Bob' });
  });
});

test('says nothing about what went wrong inside', async () => {
  await (await league.db()).exec('ALTER TABLE ranking RENAME TO away');
  expect(await league.ask('GET /ranking')).toEqual({ status: 500, error: 'server_error' });
  await (await league.db()).exec('ALTER TABLE away RENAME TO ranking');
  expect((await league.ask('GET /nothing')).status).toBe(401);
});
