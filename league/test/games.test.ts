import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { parseGrid } from '../../web/src/engine/grid';
import { describe as rate } from '../../web/src/engine/difficulty';
import { solveUnique } from '../../web/src/engine/solver';
import { GameSession } from '../../web/src/game/session';
import { newRecord } from '../../web/src/game/state';
import { movesOf } from '../../web/src/league/moves';
import { LEVELS } from '../../web/src/league/rules';
import { DAY, League, MINUTE, START, WEEK, type Ranking } from './league';

let league: League;
beforeAll(async () => {
  league = await League.open();
});
beforeEach(() => league.reset());
afterAll(() => league.close());

describe('playing', () => {
  test('everyone gets the same puzzle in a version of their own', async () => {
    const [ada, bob] = [await league.player('Ada'), await league.player('Bob')];
    for (const [slot, level] of LEVELS.entries()) {
      const [mine, theirs] = [await league.begin(ada, slot), await league.begin(bob, slot)];
      expect(mine.level).toBe(level);
      expect(mine.givens).not.toBe(theirs.givens);
      expect(solveUnique(parseGrid(mine.givens))).not.toBeNull();
      // A friend's solution does not fit.
      league.now += 60 * MINUTE;
      expect((await league.hand(ada, mine.id, theirs.moves)).status).toBe(400);
      expect(await league.hand(ada, mine.id, mine.moves)).toMatchObject({ state: 'solved' });
    }
  });

  test('what the game sends is understood, with notes, slips, undos and hints', async () => {
    const ada = await league.player('Ada');
    const { id, givens } = await league.begin(ada, 0);
    const grid = parseGrid(givens);
    const solution = solveUnique(grid)!;
    let now = 0;
    const session = new GameSession(
      newRecord(
        { givens: grid, solution, rating: rate(grid)!, seed: 0 },
        { id, player: 'x', startedAt: new Date(league.now) },
      ),
      () => {},
      () => now,
    );
    const [first, second, ...rest] = grid.flatMap((digit, cell) => (digit === 0 ? [cell] : []));
    const right = (cell: number) => ({ type: 'digit', cell, digit: solution[cell]! }) as const;
    const wrong = (cell: number) =>
      ({ type: 'digit', cell, digit: (solution[cell]! % 9) + 1 }) as const;
    session.act({ type: 'note', cell: first!, digit: 1 });
    session.act({ type: 'undo' });
    session.act(right(first!));
    session.act({ type: 'note', cell: second!, digit: 2 });
    session.act(wrong(second!));
    session.help();
    session.act({ type: 'undo' });
    session.act({ type: 'undo' });
    session.act({ type: 'undo' });
    session.act(wrong(second!));
    session.act({ type: 'erase', cell: second! });
    session.help();
    for (const cell of [first!, second!, ...rest]) {
      now += 20_000;
      session.act(right(cell));
    }
    expect(session.state).toMatchObject({ status: 'completed', hints: 2 });
    league.now += now;
    expect(await league.hand(ada, id, movesOf(session.record))).toMatchObject({
      state: 'solved',
      hints: 2,
      ms: now,
    });
  });

  test('a game that was left open is over after three hours', async () => {
    const ada = await league.player('Ada');
    await league.begin(ada, 0);
    const state = async () => {
      const { games } = await league.ask<{ games: { state: string }[] }>('GET /me', {
        session: ada,
      });
      return games[0]!.state;
    };
    expect(await state()).toBe('playing');
    league.now += 182 * MINUTE;
    expect(await state()).toBe('expired');
  });

  test('the server keeps the time, also over a reload', async () => {
    const ada = await league.player('Ada');
    const first = await league.begin(ada, 0);
    league.now += 10 * MINUTE;
    const again = await league.begin(ada, 0);
    expect(again).toMatchObject({ id: first.id, givens: first.givens, ms: 10 * MINUTE });
    league.now += 10 * MINUTE;
    const result = await league.hand(ada, first.id, first.moves);
    expect(result).toMatchObject({ state: 'solved', ms: 20 * MINUTE, hints: 0, waiting: false });
    // Sent again because the answer was lost: the same result, not a better or worse one.
    league.now += MINUTE;
    expect(await league.hand(ada, first.id, first.moves)).toEqual(result);
    expect(await league.ask('POST /games', { session: ada, body: { slot: 0 } })).toMatchObject({
      error: 'already_played',
    });
  });

  test('refuses games that do not solve the puzzle or cannot have happened', async () => {
    const [ada, bob] = [await league.player('Ada'), await league.player('Bob')];
    const { id, givens, moves } = await league.begin(ada, 0);
    league.now += 60 * MINUTE;
    const [t, , cell, digit] = moves[0]!;
    const given = [...givens].findIndex((character) => character !== '.');
    const tries = {
      half: moves.slice(0, 20),
      wrong: [[t, 'p', cell, (digit % 9) + 1], ...moves.slice(1)],
      given: [[0, 'p', given, 1], ...moves],
      backwards: [...moves].reverse(),
      future: moves.map(([at, ...rest]) => [at + 3600, ...rest]),
      text: ['x'],
      nothing: undefined as unknown as [],
    };
    for (const [name, moves] of Object.entries(tries)) {
      expect((await league.hand(ada, id, moves)).status, name).toBe(400);
    }
    expect((await league.hand(bob, id, moves)).status).toBe(404);
    expect((await league.hand(ada, id, moves)).status).toBe(200);
  });

  test('undoing, emptying and correcting are part of a game', async () => {
    const ada = await league.player('Ada');
    const { id, moves } = await league.begin(ada, 0);
    const [t, , cell, digit] = moves[0]!;
    const wrong = (digit % 9) + 1;
    league.now += 60 * MINUTE;
    const tried = [
      [0, 'p', cell, wrong],
      [0, 'e', cell],
      [0, 'p', cell, wrong],
      [0, 'c'],
      [0, 'u'],
      [t, 'p', cell, digit],
      ...moves.slice(1),
    ];
    expect(await league.hand(ada, id, tried)).toMatchObject({ state: 'solved', hints: 1 });
  });

  test('a game can be given up, and ends after three hours', async () => {
    const ada = await league.player('Ada');
    const given = await league.begin(ada, 0);
    league.now += MINUTE;
    expect(await league.hand(ada, given.id, [], true)).toMatchObject({ state: 'left' });
    const late = await league.begin(ada, 1);
    league.now += 182 * MINUTE;
    expect(await league.hand(ada, late.id, late.moves)).toMatchObject({ error: 'too_late' });
    expect(await league.nicks()).toEqual([]);
  });

  test('each week brings new puzzles, and only that week', async () => {
    const ada = await league.player('Ada');
    await league.play(ada, 0);
    league.now = START + WEEK + 1000;
    expect(await league.play(ada, 0)).toMatchObject({ state: 'solved' });
    expect(await league.ask('POST /games', { session: ada, body: { slot: 3 } })).toMatchObject({
      error: 'no_puzzle',
    });
    league.now = START + 4 * WEEK;
    expect(await league.ask('POST /games', { session: ada, body: { slot: 1 } })).toMatchObject({
      error: 'no_season',
    });
  });

  test('a game begun just before the season ends still counts', async () => {
    const ada = await league.player('Ada');
    league.now = START + 4 * WEEK - MINUTE;
    const { id, moves } = await league.begin(ada, 0);
    league.now += moves.at(-1)![0] * 1000;
    expect(league.now).toBeGreaterThan(START + 4 * WEEK);
    expect(await league.hand(ada, id, moves)).toMatchObject({ state: 'solved' });
    expect(await league.nicks(0)).toEqual(['Ada']);
  });
});

describe('the ranking', () => {
  test('opens on the current week, and on the season once it is over', async () => {
    const shown = async () => (await league.ask<{ week: number }>('GET /ranking')).week;
    expect(await shown()).toBe(1);
    league.now = START + 3 * WEEK + DAY;
    expect(await shown()).toBe(4);
    league.now = START + 4 * WEEK;
    expect(await shown()).toBe(0);
  });

  test('shows the season before for as long as it is kept, once the next has begun', async () => {
    const [ada, bob] = [await league.player('Ada'), await league.player('Bob')];
    await league.makeOwner('Ada');
    await league.play(ada, 0);
    league.now = START + 3 * WEEK;
    await league.play(bob, 0);
    type Shown = Ranking & { season: { goesOn: boolean; hasLast: boolean }; week: unknown };
    const shown = async (week: string) => {
      const { season, week: which, rows } = await league.ask<Shown>(`GET /ranking?week=${week}`);
      return { ...season, which, nicks: rows.map(({ nick }) => nick) };
    };
    expect(await shown('4')).toMatchObject({ goesOn: false, hasLast: false });
    // Without a season before, the open week is shown.
    expect(await shown('last')).toMatchObject({ which: 4, nicks: ['Bob'] });
    await league.addSeason(2, START + 4 * WEEK);
    await league.addSeason(3, START + 8 * WEEK);
    expect(await shown('4')).toMatchObject({ goesOn: true, hasLast: false });

    league.now = START + 4 * WEEK + DAY;
    expect(await shown('1')).toMatchObject({ goesOn: true, hasLast: true, nicks: [] });
    expect((await shown('last')).nicks.sort()).toEqual(['Ada', 'Bob']);
    expect(await shown('last')).toMatchObject({ week: 1, which: 'last' });
    // The owner still gets to see who was ahead in the last week.
    const { leading } = await league.ask<{ leading: object[] }>('GET /owner', { session: ada });
    expect(leading).toMatchObject([{ nick: 'Bob', week: 4 }]);
    league.now = START + 4 * WEEK + 30 * DAY;
    // By now the third season is on, and the second is the one before.
    expect(await shown('last')).toMatchObject({ which: 'last', nicks: [] });
  });

  test('counts puzzles, then hints, then time, and is open to everyone', async () => {
    const plans = {
      Slow: [{ pace: 1.5 }, { pace: 1.5 }],
      Quick: [{ pace: 0.7 }, { pace: 0.7 }],
      Helped: [{ pace: 0.5, hints: 1 }, { pace: 0.5 }],
      One: [{ pace: 0.6 }],
    };
    for (const [nick, games] of Object.entries(plans)) {
      const session = await league.player(nick);
      for (const [slot, game] of games.entries()) await league.play(session, slot, game);
    }
    expect(await league.nicks()).toEqual(['Quick', 'Slow', 'Helped', 'One']);
    expect(await league.nicks(0)).toEqual(['Quick', 'Slow', 'Helped', 'One']);
    expect(await league.nicks(2)).toEqual([]);

    const { rows } = await league.ask<Ranking>('GET /ranking?week=1');
    expect(Object.keys(rows[0]!)).toEqual(['nick', 'solved', 'hints', 'ms']);
    const { session } = await league.signIn('google-Slow', null);
    expect(await league.ask('GET /me', { session })).toMatchObject({
      places: { week: 2, season: 2 },
    });
  });

  test('a week is final once its last games are in', async () => {
    const [ada, bob] = [await league.player('Ada'), await league.player('Bob')];
    await league.play(ada, 0);
    league.now = START + WEEK - MINUTE;
    const late = await league.begin(bob, 0, 0.5);
    const rows = async () => (await league.ask<Ranking>('GET /ranking?week=1')).rows.length;
    league.now = START + WEEK + 60 * MINUTE;
    expect(await rows()).toBe(1);
    await league.hand(bob, late.id, late.moves);
    // The list from before the end does not stay for good.
    league.now = START + WEEK + 182 * MINUTE;
    expect(await rows()).toBe(2);
    const madeAt = async () => (await league.ask<{ madeAt: number }>('GET /ranking?week=1')).madeAt;
    const made = await madeAt();
    league.now += 5 * DAY;
    expect(await madeAt()).toBe(made);
  });

  test('is worked out once for all who ask at the same moment', async () => {
    await league.play(await league.player('Ada'), 0);
    league.now += 31 * MINUTE;
    const lists = await Promise.all(
      Array.from({ length: 20 }, () => {
        league.now++;
        return league.ask<{ madeAt: number }>('GET /ranking');
      }),
    );
    expect(new Set(lists.map(({ madeAt }) => madeAt)).size).toBe(1);
  });

  test('games sent twice at the same moment count once', async () => {
    const ada = await league.player('Ada');
    const starts = await Promise.all([league.begin(ada, 0), league.begin(ada, 0)]);
    expect(starts[0].id).toBe(starts[1].id);
    league.now += 60 * MINUTE;
    const { id, moves } = starts[0];
    const hinted = [[0, 'c'], ...moves];
    const ends = await Promise.all([league.hand(ada, id, hinted), league.hand(ada, id, moves)]);
    expect(ends[0]).toEqual(ends[1]);
  });

  test('a copied game waits for the owner', async () => {
    const [ada, eve] = [await league.player('Ada'), await league.player('Eve')];
    await league.makeOwner('Ada');
    const { id, moves } = await league.begin(eve, 2);
    const copied = moves.map(([, ...rest], i) => [(i + 1) * 4, ...rest]);
    league.now += copied.length * 4000;
    expect(await league.hand(eve, id, copied)).toMatchObject({ state: 'solved', waiting: true });
    expect(await league.nicks()).toEqual([]);

    expect(await league.ask('GET /owner', { session: ada })).toMatchObject({
      waiting: [{ id, nick: 'Eve' }],
      leading: [],
    });
    await league.ask(`POST /owner/games/${id}`, { session: ada, body: { counts: true } });
    expect(await league.nicks()).toEqual(['Eve']);
    await league.ask(`POST /owner/games/${id}`, { session: ada, body: { counts: false } });
    expect(await league.nicks()).toEqual([]);
  });

  test('the owner can turn down a game that does not look copied, and take it back', async () => {
    const [ada, eve] = [await league.player('Ada'), await league.player('Eve')];
    await league.makeOwner('Ada');
    await league.play(ada, 0);
    expect(await league.play(eve, 0, { pace: 0.27 })).toMatchObject({ waiting: false });
    expect(await league.nicks()).toEqual(['Eve', 'Ada']);

    type Overview = Record<'waiting' | 'leading' | 'rejected', { id: string; nick: string }[]>;
    const overview = () => league.ask<Overview>('GET /owner', { session: ada });
    const { leading } = await overview();
    expect(leading).toMatchObject([
      { nick: 'Eve', week: 1, slot: 0 },
      { nick: 'Ada', week: 1, slot: 0 },
    ]);
    const decide = (id: string, counts: boolean) =>
      league.ask(`POST /owner/games/${id}`, { session: ada, body: { counts } });
    await decide(leading[0]!.id, false);
    expect(await league.nicks()).toEqual(['Ada']);
    expect(await overview()).toMatchObject({
      leading: [{ nick: 'Ada' }],
      rejected: leading.slice(0, 1),
    });
    // The week before can still be looked at.
    league.now = START + WEEK + DAY;
    expect((await overview()).leading).toMatchObject([{ nick: 'Ada', week: 1 }]);
    await decide(leading[0]!.id, true);
    expect(await league.nicks()).toEqual(['Eve', 'Ada']);
    expect(await decide('x'.repeat(32), false)).toMatchObject({ status: 404, error: 'no_game' });
  });
});
