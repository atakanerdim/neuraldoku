import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import { generate } from '../../web/src/engine/generator';
import { formatGrid } from '../../web/src/engine/grid';
import { replay } from '../../web/src/game/state';
import { attemptsInGame } from '../../web/src/predict/attempts';
import { toRecords } from '../scripts/records';
import type { ModelGames } from '../scripts/records';
import { seasonSql } from '../scripts/season';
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
  const given: ModelGames = {
    games: await league.all('SELECT * FROM model_game ORDER BY model_number, number'),
    withdrawn: [],
  };
  const { games } = toRecords(given, new Date(league.now));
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

  const later = toRecords({ ...given, withdrawn: [played.player] }, new Date(league.now));
  expect(later.games.map((game) => game.player)).not.toContain(played.player);
  expect(later.games).toHaveLength(1);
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
