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

  describe('removing a player', () => {
    type Found = { id: string; hidden: boolean; since: number; games: number; error?: string };
    const find = (session: string, nick?: unknown) =>
      league.ask<Found>('POST /owner/find', { session, body: { nick } });
    const remove = (session: string, id: string, removed = true) =>
      league.ask(`POST /owner/remove/${id}`, { session, body: { removed } });
    const erase = (session: string, id: string) =>
      league.ask(`DELETE /owner/players/${id}`, { session });
    const me = (session: string) =>
      league.ask<{ nick: string; removed: boolean }>('GET /me', { session });

    test('only the owner can, and only someone they have looked up', async () => {
      const [ada, eve] = [await league.player('Ada'), await league.player('Eve')];
      await league.play(eve, 0);
      const since = START + 1000;
      expect((await find(eve, 'Ada')).status).toBe(404);
      await league.makeOwner('Ada');
      expect(await find(ada, 'eve')).toMatchObject({ status: 404, error: 'no_player' });
      expect(await find(ada, 'Ada')).toMatchObject({ status: 400, error: 'is_owner' });
      const { id, ...eva } = await find(ada, ' Eve ');
      expect(eva).toMatchObject({ nick: 'Eve', hidden: false, since, games: 1 });
      expect((await remove(eve, id)).status).toBe(404);
      expect((await erase(eve, id)).status).toBe(404);
      // Deleting comes only after removing, which can be taken back.
      expect((await erase(ada, id)).status).toBe(404);
      expect(await me(eve)).toMatchObject({ nick: 'Eve', removed: false });
      const own = (await league.all<{ id: string }>('SELECT id FROM player WHERE owner'))[0]!.id;
      expect((await remove(ada, own)).status).toBe(404);
    });

    test('a request without a nickname finds nobody', async () => {
      const [ada] = [await league.player('Ada'), await league.player('undefined')];
      await league.makeOwner('Ada');
      expect(await find(ada)).toMatchObject({ status: 400, error: 'bad_request' });
      expect(await league.ask('POST /report', { session: ada, body: {} })).toMatchObject({
        status: 400,
      });
    });

    test('does not hit whoever has taken the nickname since', async () => {
      const [ada, rude] = [await league.player('Ada'), await league.player('Rude')];
      await league.makeOwner('Ada');
      const { id } = await find(ada, 'Rude');
      await league.ask(`POST /owner/players/${id}`, { session: ada, body: { hide: true } });
      await league.ask('POST /me/nick', { session: rude, body: { nick: 'Polite' } });
      league.now += DAY;
      const { session: next } = await league.signIn('google-next');
      await league.ask('POST /me/nick', { session: next, body: { nick: 'Rude' } });
      // The day shows the owner that this is someone else.
      expect((await find(ada, 'Rude')).since).toBe(league.now);
      await remove(ada, id);
      expect(await me(next)).toMatchObject({ nick: 'Rude', removed: false });
      expect(await me(rude)).toMatchObject({ nick: 'Polite', removed: true });
    });

    test('takes the player out of the season, until the owner takes it back', async () => {
      const [ada, eve] = [await league.player('Ada'), await league.player('Eve', withModels)];
      await league.makeOwner('Ada');
      await league.play(ada, 0);
      await league.play(eve, 0);
      const running = await league.begin(eve, 1);
      await league.ask('POST /report', { session: ada, body: { nick: 'Eve' } });
      expect(await league.nicks()).toHaveLength(2);
      const { id } = await find(ada, 'Eve');
      expect((await remove(ada, id)).status).toBe(200);

      expect((await league.ask<Ranking>('GET /ranking?week=1')).rows).toHaveLength(1);
      expect(await find(ada, 'Eve')).toMatchObject({ error: 'already_removed' });
      expect(await league.ask('GET /owner', { session: ada })).toMatchObject({
        leading: [{ nick: 'Ada' }],
        reports: [],
        removed: [{ id, nick: 'Eve', back: 0 }],
      });
      const out = { status: 403, error: 'removed' };
      const ask = (route: string, body: object) => league.ask(route, { session: eve, body });
      expect(await ask('POST /games', { slot: 2 })).toMatchObject(out);
      expect(await ask('POST /me/consent', CONSENT)).toMatchObject(out);
      expect(await ask('POST /report', { nick: 'Ada' })).toMatchObject(out);
      // The player still reaches the data, from a new device too.
      const again = await league.signIn('google-Eve');
      expect(await me(again.session)).toMatchObject({ nick: 'Eve', removed: true });
      expect((await league.hand(eve, running.id, running.moves, true)).status).toBe(200);

      // The moves stay to be looked at again, and the models do not get them.
      league.now = START + 2 * WEEK + 1000;
      await league.cleanUp();
      expect(await modelGames()).toEqual([]);
      const kept = () => league.all('SELECT * FROM game WHERE moves IS NOT NULL');
      expect(await kept()).toHaveLength(2);

      expect((await remove(ada, id, false)).status).toBe(200);
      expect(await league.nicks()).toHaveLength(2);
      expect(await me(eve)).toMatchObject({ removed: false });
      expect(await league.play(eve, 0)).toMatchObject({ state: 'solved' });
      await league.cleanUp();
      expect(await modelGames()).toHaveLength(2);
      // Copies that were made before are not given out either.
      const given = async () =>
        (await league.ask<ModelGames>('GET /owner/model-games', { session: ada })).games;
      expect(await given()).toHaveLength(2);
      await remove(ada, id);
      expect(await given()).toEqual([]);
    });

    test('deleting the data keeps the account out until the season ends', async () => {
      const [ada, eve] = [await league.player('Ada'), await league.player('Eve', withModels)];
      await league.makeOwner('Ada');
      await league.play(eve, 0);
      const { id } = await find(ada, 'Eve');
      await remove(ada, id);
      expect((await erase(ada, id)).status).toBe(200);
      expect(await league.all('SELECT nick FROM player')).toEqual([{ nick: 'Ada' }]);
      expect(await league.all('SELECT * FROM game')).toEqual([]);
      expect((await me(eve)).status).toBe(401);
      expect(await league.signIn('google-Eve')).toMatchObject({ error: 'left_this_season' });
    });

    test('holds for the season that is on, even if the player has not joined it', async () => {
      const [ada, eve] = [await league.player('Ada'), await league.player('Eve')];
      const tom = await league.player('Tom');
      await league.makeOwner('Ada');
      await league.play(tom, 0);
      await league.addSeason(2, START + 4 * WEEK);
      league.now = START + 4 * WEEK + DAY;
      await league.ask('POST /me/consent', { session: ada, body: CONSENT });
      await remove(ada, (await find(ada, 'Eve')).id);
      await remove(ada, (await find(ada, 'Tom')).id);
      const agree = (session: string) => league.ask('POST /me/consent', { session, body: CONSENT });
      expect(await agree(eve)).toMatchObject({ error: 'removed' });
      // Leaving is no way back in either.
      await league.ask('DELETE /me', { session: tom });
      expect(await league.signIn('google-Tom')).toMatchObject({ error: 'left_this_season' });
    });

    test('outlasts the data of the season before', async () => {
      const [ada] = [await league.player('Ada'), await league.player('Eve')];
      await league.makeOwner('Ada');
      await league.addSeason(2, START + 4 * WEEK, 8);
      league.now = START + 4 * WEEK + DAY;
      await league.ask('POST /me/consent', { session: ada, body: CONSENT });
      await remove(ada, (await find(ada, 'Eve')).id);
      league.now = START + 4 * WEEK + 31 * DAY;
      await league.cleanUp();
      expect(await league.all('SELECT nick FROM player')).toEqual([{ nick: 'Ada' }]);
      expect(await league.signIn('google-Eve')).toMatchObject({ error: 'left_this_season' });
      league.now = START + 12 * WEEK + DAY;
      await league.cleanUp();
      expect(await league.all('SELECT * FROM departed')).toEqual([]);
    });

    test('is over when the next season begins', async () => {
      const [ada, eve] = [await league.player('Ada'), await league.player('Eve')];
      await league.makeOwner('Ada');
      await league.play(eve, 0);
      await remove(ada, (await find(ada, 'Eve')).id);
      await league.addSeason(2, START + 4 * WEEK);
      league.now = START + 4 * WEEK + DAY;
      expect(await me(eve)).toMatchObject({ removed: false });
      const agreed = await league.ask('POST /me/consent', { session: eve, body: CONSENT });
      expect(agreed.status).toBe(200);
      expect(await league.play(eve, 0)).toMatchObject({ state: 'solved' });
      expect(await league.nicks()).toEqual(['Eve']);
      // The new season's games are safe from the old decision.
      const id = (await league.all<{ id: string }>('SELECT id FROM player WHERE NOT owner'))[0]!.id;
      expect(await erase(ada, id)).toMatchObject({ status: 404 });
      expect(await league.ask('GET /owner', { session: ada })).toMatchObject({
        removed: [{ id, nick: 'Eve', back: 1 }],
      });
      // What was taken out of the season before stays out.
      expect(await league.all('SELECT removed, season FROM player WHERE NOT owner')).toEqual([
        { removed: 1, season: 2 },
      ]);
    });
  });

  test('decisions against a player stop while there is still time to object', async () => {
    const [ada, eve] = [await league.player('Ada'), await league.player('Eve')];
    await league.makeOwner('Ada');
    await league.play(eve, 0);
    const game = (await league.all<{ id: string }>('SELECT id FROM game'))[0]!.id;
    const player = (
      await league.all<{ id: string }>("SELECT id FROM player WHERE nick = 'Eve'")
    )[0]!;
    const decide = (counts: boolean) =>
      league.ask(`POST /owner/games/${game}`, { session: ada, body: { counts } });
    const remove = (removed: boolean) =>
      league.ask(`POST /owner/remove/${player.id}`, { session: ada, body: { removed } });
    // The data is deleted 30 days after the season.
    league.now = START + 4 * WEEK + 16 * DAY - 1000;
    expect((await decide(false)).status).toBe(200);
    expect((await remove(true)).status).toBe(200);
    league.now += 2000;
    expect((await decide(true)).status).toBe(200);
    expect((await remove(false)).status).toBe(200);
    expect(await decide(false)).toMatchObject({ status: 403, error: 'no_time_to_object' });
    expect(await remove(true)).toMatchObject({ status: 403, error: 'no_time_to_object' });
  });

  test('a player still sees what was turned down when the next season has begun', async () => {
    const [ada, eve] = [await league.player('Ada'), await league.player('Eve')];
    await league.makeOwner('Ada');
    await league.play(eve, 0);
    const { id } = (await league.all<{ id: string }>('SELECT id FROM game'))[0]!;
    await league.ask(`POST /owner/games/${id}`, { session: ada, body: { counts: false } });
    await league.addSeason(2, START + 4 * WEEK);
    league.now = START + 3 * WEEK;
    const seen = async () =>
      (await league.ask<{ earlier: object[] }>('GET /me', { session: eve })).earlier;
    expect(await seen()).toMatchObject([{ id, week: 1, lastSeason: false }]);
    league.now = START + 4 * WEEK + DAY;
    expect(await seen()).toMatchObject([{ id, week: 1, lastSeason: true }]);
  });

  test('the consent for the models is kept with the version of its text', async () => {
    const ada = await league.player('Ada');
    await (await league.db()).exec("UPDATE player SET consent_version = 'draft-0'");
    const agree = (body: object) => league.ask('POST /me/models', { session: ada, body });
    expect(await agree({ agree: true })).toMatchObject({ status: 400, error: 'old_consent' });
    const version = async () => (await league.all('SELECT models_version FROM player'))[0];
    expect(await version()).toEqual({ models_version: null });
    expect((await agree({ agree: true, version: CONSENT.version })).status).toBe(200);
    expect(await version()).toEqual({ models_version: CONSENT.version });
    // Taking it back works on a page that is out of date too.
    expect((await agree({ agree: false })).status).toBe(200);
    expect(await version()).toEqual({ models_version: null });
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

  test('the owner stays, even without playing', async () => {
    const [ada, bob] = [await league.player('Ada'), await league.player('Bob')];
    await league.makeOwner('Ada');
    await league.play(ada, 0);
    await league.play(bob, 0);
    await league.addSeason(2, START + 4 * WEEK);
    league.now = START + 4 * WEEK + 31 * DAY;
    await league.cleanUp();
    expect(await league.all('SELECT nick FROM player')).toEqual([{ nick: 'Ada' }]);
    expect(await league.all('SELECT * FROM game')).toEqual([]);
    const { session } = await league.signIn('google-Ada', null);
    expect((await league.ask('GET /owner', { session })).status).toBe(200);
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
    const agreed = { agree: true, version: CONSENT.version };
    await league.ask('POST /me/models', { session: ada, body: agreed });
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
