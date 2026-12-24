import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import { generate } from '../../web/src/engine/generator';
import { formatGrid } from '../../web/src/engine/grid';
import { replay } from '../../web/src/game/state';
import { attemptsInGame } from '../../web/src/predict/attempts';
import { toRecords } from '../scripts/records';
import type { ModelGame } from '../scripts/records';
import { seasonsSql, seasonSql } from '../scripts/season';
import { secretsFrom } from '../scripts/secrets';
import { CONSENT, DAY, League, START, WEEK } from './league';

let league: League;
beforeAll(async () => {
  league = await League.open();
});
beforeEach(() => league.reset());
afterAll(() => league.close());

test('a new season can be loaded and played', async () => {
  const startsAt = START + 5 * WEEK;
  const sql = seasonSql(2, startsAt, 2, (level) => formatGrid(generate(level, 21).givens));
  await (await league.db()).exec(sql);
  league.now = startsAt + WEEK;
  const ada = await league.player('Ada');
  for (const [slot, level] of ['easy', 'easy-plus', 'medium'].entries()) {
    expect(await league.begin(ada, slot)).toMatchObject({ level });
  }
  expect(await league.play(ada, 0)).toMatchObject({ state: 'solved', waiting: false });
});

test('seasons that are loaded together follow each other by themselves', async () => {
  const startsAt = START + 4 * WEEK;
  const givens = { easy: 21, 'easy-plus': 22, medium: 23 };
  const { sql, endsAt } = seasonsSql(2, startsAt, 4, 3, (level) =>
    formatGrid(generate(level, givens[level as keyof typeof givens]).givens),
  );
  expect(endsAt).toBe(startsAt + 12 * WEEK);
  await (await league.db()).exec(sql);
  league.now = startsAt;
  const ada = await league.player('Ada');
  for (const season of [2, 3, 4]) {
    league.now = startsAt + (season - 2) * 4 * WEEK;
    await league.ask('POST /me/consent', { session: ada, body: CONSENT });
    expect(await league.play(ada, 0)).toMatchObject({ state: 'solved' });
    expect(await league.ask('GET /ranking')).toMatchObject({
      season: { number: season, week: 1, goesOn: season < 4 },
    });
    await league.cleanUp();
  }
  league.now = endsAt;
  expect(await league.ask('POST /games', { session: ada, body: { slot: 1 } })).toMatchObject({
    error: 'no_season',
  });
});

test('the trial of the owner leaves nothing but the owner', async () => {
  const [ada, bob] = [await league.player('Ada'), await league.player('Bob')];
  await league.makeOwner('Ada');
  await league.play(ada, 0);
  await league.play(bob, 0);
  await league.ask('POST /report', { session: ada, body: { nick: 'Bob' } });
  expect(await league.nicks()).toHaveLength(2);
  const startsAt = START + WEEK;
  await league.addSeason(2, startsAt);
  const script = readFileSync(new URL('../scripts/end-trial.sql', import.meta.url), 'utf8');
  const db = await league.db();
  const statements = script.replace(/--.*$/gm, '').split(';');
  await db.batch(statements.filter((sql) => sql.trim()).map((sql) => db.prepare(sql)));

  for (const table of ['game', 'report', 'ranking'])
    expect(await league.all(`SELECT * FROM ${table}`)).toEqual([]);
  expect(await league.all('SELECT nick, season FROM player')).toEqual([{ nick: 'Ada', season: 2 }]);
  // The page says when the season starts, and nobody can join yet.
  expect(await league.ask('GET /ranking')).toMatchObject({ season: { startsAt }, rows: [] });
  expect(await league.signIn('google-Eve')).toMatchObject({ error: 'no_season' });
  league.now = startsAt + 1000;
  expect(await league.play(ada, 0)).toMatchObject({ state: 'solved' });
});

test('league games become records that the models can be measured on', async () => {
  const consent = { ...CONSENT, models: true };
  const [ada, bob] = [await league.player('Ada', consent), await league.player('Bob', consent)];

  const { id, givens, moves } = await league.begin(ada, 2);
  const [[t1, , cell1, digit1], [t2, , cell2, digit2]] = [moves[0]!, moves[1]!];
  const wrong = (digit: number) => (digit % 9) + 1;
  league.now += 60 * 60_000;
  await league.hand(ada, id, [
    [0, 'p', cell1, wrong(digit1)],
    [1, 'c'],
    [2, 'u'],
    [3, 'e', cell1],
    [4, 'u'],
    [t1, 'p', cell1, digit1],
    [t2, 'h', cell2, digit2],
    [t2, 'p', cell2, digit2],
    ...moves.slice(2),
  ]);
  const left = await league.begin(ada, 0);
  league.now += 60 * 60_000;
  await league.hand(ada, left.id, left.moves.slice(0, 5), true);
  await league.play(bob, 0);

  league.now = START + WEEK + 8 * DAY;
  await league.cleanUp();
  const copies = await league.all<ModelGame>(
    'SELECT * FROM model_game ORDER BY model_number, number',
  );
  const { games } = toRecords(copies, new Date(league.now));
  expect(games).toHaveLength(3);

  const played = games.find((game) => game.puzzle.givens === givens)!;
  expect(replay(played)).toMatchObject({ status: 'completed', mistakes: 1, hints: 2 });
  const attempts = attemptsInGame(played);
  const empty = [...givens].filter((character) => character === '.').length;
  // One attempt per cell. The wrong first digit and the cell with the hint count as failures.
  expect(attempts).toHaveLength(empty);
  expect(attempts.filter((attempt) => !attempt.success).map((attempt) => attempt.cell)).toEqual([
    cell1,
    cell2,
  ]);

  const half = games.find((game) => game.puzzle.givens === left.givens)!;
  expect(replay(half).status).toBe('abandoned');
  expect(half.player).toBe(played.player);
  // In the order of playing, and without saying when.
  expect(half.startedAt > played.startedAt).toBe(true);
  expect(played.startedAt).toMatch(/^1970/);
});

test("the server's secrets come from Google's file and keep the fingerprint key", () => {
  const web = {
    client_id: 'id',
    client_secret: 'secret',
    redirect_uris: ['http://localhost/sign-in/back', 'https://league.example/sign-in/back'],
  };
  const { secrets, back } = secretsFrom({ web }, {}, () => 'new key');
  expect(secrets).toEqual({
    GOOGLE_CLIENT_ID: 'id',
    GOOGLE_CLIENT_SECRET: 'secret',
    FINGERPRINT_KEY: 'new key',
  });
  expect(back).toBe('https://league.example/sign-in/back');
  expect(secretsFrom({ web }, secrets, () => 'other').secrets.FINGERPRINT_KEY).toBe('new key');
  for (const wrong of [{}, { installed: web }, { web: { ...web, redirect_uris: [] } }]) {
    expect(() => secretsFrom(wrong, {}, () => '')).toThrow();
  }
});
