import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { App } from '../App';
import { generate } from '../engine/generator';
import { CELLS, formatGrid } from '../engine/grid';
import { memoryStore } from '../game/storage';
import type { GameStore } from '../game/storage';
import { JOINING } from './joining';
import { NOTICE } from './notice';
import { CONSENT_VERSION, NEEDED } from './rules';
import { TERMS } from './terms';
import type { Text } from './texts';
import type { LeagueGame, Me } from './server';

const DAY = 24 * 3_600_000;
const WEEK = 7 * DAY;
const PUZZLE = generate('easy', 5);
/** How long the server's clock has been running when it gives out the game. */
const RUNNING = 65_000;

let servers = 0;

/** Plays the server (tested in league/): answers, and keeps what it was asked. */
class FakeServer {
  /** The pages ask once for each code and game, so every test has its own. */
  readonly code = `code-${++servers}`;
  readonly game = `game-${servers}`;
  online = true;
  /** How long ago the season ended. */
  over: number | null = null;
  week = 2;
  me: Me = {
    nick: null,
    hidden: false,
    joined: true,
    removed: false,
    models: false,
    owner: false,
    games: [],
    earlier: [],
    places: { week: null, season: null },
  };
  overview: Record<string, object[]> = {
    waiting: [],
    leading: [],
    rejected: [],
    reports: [],
    removed: [],
  };
  /** The player whom the owner looks up. */
  found = {};
  readonly asked: { route: string; body: Record<string, unknown>; session: string | null }[] = [];
  /** Route → the error it gives. */
  readonly refusals = new Map<string, string>();

  fetch = (address: string, { method, headers, body }: RequestInit) => {
    if (!this.online) return Promise.reject(new TypeError('Failed to fetch'));
    const url = new URL(address);
    const route = `${method} ${url.pathname}${url.search}`;
    const sent = JSON.parse((body as string | undefined) ?? '{}') as Record<string, unknown>;
    const session = (headers as Record<string, string>).Authorization ?? null;
    this.asked.push({ route, body: sent, session });
    const error = this.refusals.get(route);
    const status = error === 'signed_out' ? 401 : 400;
    return Promise.resolve(
      error ? Response.json({ error }, { status }) : Response.json(this.answer(route, sent)),
    );
  };

  private answer(route: string, body: Record<string, unknown>): object {
    const id = /^POST \/games\/(.+)/.exec(route)?.[1];
    if (id) {
      const known = this.me.games.find((g) => g.id === id)!;
      if (known.state !== 'playing') return known;
      const game = { ...known, state: body.left ? 'left' : 'solved', ms: 754_000, hints: 1 };
      this.me.games = this.me.games.map((g) => (g.id === id ? (game as LeagueGame) : g));
      return game;
    }
    switch (route) {
      case 'POST /sign-in':
        // Leaves out Google's page.
        return { ticket: 'ticket-1', url: `#league/signed-in/${this.code}` };
      case 'POST /sign-in/finish':
        return { session: 'session-1' };
      case 'POST /me/nick':
        this.me.nick = body.nick as string;
        return {};
      case 'GET /me':
        return this.me;
      case 'GET /ranking':
        return {
          season: {
            startsAt: Date.now() - WEEK - 1000,
            endsAt: Date.now() + (this.over === null ? WEEK : -this.over),
            weeks: 4,
            week: this.week,
            goesOn: true,
            hasLast: true,
          },
          week: this.over === null ? this.week : 0,
          madeAt: Date.now(),
          players: 2,
          rows: [
            { nick: 'Ada', solved: 3, hints: 0, ms: 900_000 },
            { nick: null, solved: 1, hints: 2, ms: 600_000 },
          ],
        };
      case 'POST /games': {
        const id = this.game;
        if (this.me.games.length === 0) {
          const fresh = { ms: null, hints: null, waiting: false, rejected: false };
          this.me.games.push({
            id,
            week: 1,
            slot: body.slot as number,
            state: 'playing',
            ...fresh,
          });
        }
        return { id, level: 'easy', givens: formatGrid(PUZZLE.givens), ms: RUNNING };
      }
      case 'GET /owner':
        return this.overview;
      case 'POST /owner/find':
        return this.found;
      case 'GET /ranking?week=last':
        return {
          ...this.answer('GET /ranking', {}),
          week: 'last',
          rows: [{ nick: 'Eve', solved: 12, hints: 0, ms: 900_000 }],
        };
      default:
        return {};
    }
  }

  bodies = (route: string) => this.asked.filter((r) => r.route === route).map((r) => r.body);
}

let server: FakeServer;
let store: GameStore;

beforeEach(() => {
  localStorage.clear();
  window.location.hash = '';
  store = { ...memoryStore(), persistent: true };
  server = new FakeServer();
  vi.stubGlobal('fetch', server.fetch);
  vi.stubEnv('VITE_LEAGUE_URL', 'https://league.example');
  vi.stubEnv('VITE_LEAGUE_IN_MENU', '1');
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const open = async (hash = '#league') => {
  window.location.hash = hash;
  await act(async () => render(<App store={store} games={await store.all()} />));
};
const press = async (name: string | RegExp) =>
  fireEvent.click(await screen.findByRole('button', { name }));

/** A player with a nickname, on the league's page. */
async function openSignedIn() {
  localStorage.setItem('neuraldoku-league-session', 'session-1');
  server.me.nick = 'Zoe';
  await open();
  await screen.findByRole('heading', { name: 'This week, Zoe' });
}

async function startGame() {
  await press('Play Easy');
  await press('Start the clock');
  await screen.findByRole('grid');
}

function solve() {
  PUZZLE.givens.forEach((given, cell) => {
    if (given !== 0) return;
    fireEvent.click(screen.getAllByRole('gridcell')[cell]!);
    fireEvent.click(screen.getByRole('button', { name: RegExp(`^${PUZZLE.solution[cell]},`) }));
  });
}

test('without a server in the build there is no league anywhere', async () => {
  vi.stubEnv('VITE_LEAGUE_URL', '');
  await open();
  expect(screen.getByRole('heading', { level: 1, name: /rival/ })).toBeInTheDocument();
  expect(screen.queryByText('League')).not.toBeInTheDocument();
  expect(server.asked).toEqual([]);
});

test('a visitor sees the ranking and is asked nothing', async () => {
  await open();
  const [, first, second] = await screen.findAllByRole('row');
  expect(first).toHaveTextContent('1Ada3015:00');
  expect(second).toHaveTextContent('2hidden1210:00');
  expect(
    screen.getByText(/^Week 2 of 4\. New puzzles come on \w+, \w+ \d+\.$/),
  ).toBeInTheDocument();
  expect(screen.queryByText('Report a nickname')).not.toBeInTheDocument();
  expect(server.asked.map((request) => request.route)).toEqual(['GET /ranking']);
});

test('the page names the next season and still shows the last one', async () => {
  server.week = 4;
  await open();
  expect(
    await screen.findByText(/^Week 4 of 4\. A new season starts on \w+, \w+ \d+\.$/),
  ).toBeInTheDocument();
  await press('Last season');
  expect(await screen.findByRole('cell', { name: 'Eve' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Last season', pressed: true })).toBeInTheDocument();
  expect(screen.queryByText(/^New results appear/)).not.toBeInTheDocument();
});

test('once the season is over, the page shows its ranking and asks nobody to join', async () => {
  server.over = 1000;
  await open();
  expect(await screen.findByText(/^The season ended on/)).toBeInTheDocument();
  expect(screen.getByText('The season is over. Thank you for playing!')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Season', pressed: true })).toBeInTheDocument();
  expect(screen.queryByText(/^New results appear/)).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Join the league' })).not.toBeInTheDocument();
});

test('inside another app the league says that signing in needs a browser', async () => {
  const note = /^This page is open inside another app/;
  await open();
  await screen.findByRole('button', { name: 'Join the league' });
  expect(screen.queryByText(note)).not.toBeInTheDocument();
  cleanup();
  const agent = vi.spyOn(navigator, 'userAgent', 'get');
  agent.mockReturnValue('Mozilla/5.0 (Linux; Android 10; K) Chrome/143.0.0.0 [LinkedInApp]/4.1');
  await open();
  expect(await screen.findByText(note)).toBeInTheDocument();
  agent.mockRestore();
});

test('after the season, players can still sign in to their data until it is deleted', async () => {
  server.over = 29 * DAY;
  server.me.nick = 'Zoe';
  await open();
  await press('I have joined before');
  fireEvent.click(await screen.findByRole('link', { name: 'Your data and signing out' }));
  expect(await screen.findByRole('button', { name: 'Download my data' })).toBeInTheDocument();
  expect(server.bodies('POST /sign-in')).toEqual([{ consent: null }]);
});

test('a month after the season there is nothing left to sign in to', async () => {
  // The page looks at the clock a moment before the server answers.
  server.over = 30 * DAY + 1000;
  await open();
  await screen.findByText(/^The season ended on/);
  expect(screen.queryByRole('button', { name: 'I have joined before' })).not.toBeInTheDocument();
});

test('the page with a player’s data offers to sign in again', async () => {
  localStorage.setItem('neuraldoku-league-session', 'old');
  server.refusals.set('GET /me', 'signed_out');
  await open('#league/you');
  expect(await screen.findByRole('button', { name: 'I have joined before' })).toBeInTheDocument();
  expect(screen.getByRole('alert')).toHaveTextContent('You are signed out');
});

test('signing out works without a connection, but not for other devices', async () => {
  await openSignedIn();
  act(() => void (window.location.hash = '#league/you'));
  const everywhere = await screen.findByRole('button', { name: 'Sign out on all devices' });
  server.online = false;
  fireEvent.click(everywhere);
  expect(await screen.findByRole('alert')).toHaveTextContent('cannot be reached');
  expect(localStorage.getItem('neuraldoku-league-session')).toBe('session-1');
  await press('Sign out');
  await screen.findByRole('heading', { name: 'League' });
  expect(localStorage.getItem('neuraldoku-league-session')).toBeNull();
});

test('the owner can turn down a game that counts', async () => {
  const game = { week: 2, slot: 2, ms: 600_000, hints: 0, moves: '[[4,"p",0,1]]', usual: 1500 };
  server.overview.leading = [{ ...game, id: 'g1', nick: 'Eve' }];
  localStorage.setItem('neuraldoku-league-session', 'session-1');
  await open('#league/owner');
  expect(await screen.findByText('Eve')).toBeInTheDocument();
  expect(screen.getByText(/week 2, Medium: 10:00 with no hints/)).toHaveTextContent('25:00');
  await press('Turn it down');
  await waitFor(() => expect(server.bodies('POST /owner/games/g1')).toEqual([{ counts: false }]));
});

test('the owner sees who has the nickname before removing the player', async () => {
  const since = Date.UTC(2027, 0, 5, 12);
  const eva = { id: 'p1', nick: 'Eva', hidden: false, since, games: 1 };
  server.found = eva;
  localStorage.setItem('neuraldoku-league-session', 'session-1');
  await open('#league/owner');
  const field = await screen.findByLabelText('Nickname of the player');
  const lookUp = async (nick: string) => {
    fireEvent.change(field, { target: { value: nick } });
    await press('Look up');
  };
  server.refusals.set('POST /owner/find', 'no_player');
  await lookUp('Eva');
  expect(await screen.findByText(/No player has this nickname/)).toBeInTheDocument();
  server.refusals.clear();
  await lookUp('Eva');
  expect(await screen.findByText(/Eva agreed to the terms on January 5/)).toHaveTextContent(
    '1 game.',
  );
  // Another nickname has to be looked up first.
  fireEvent.change(field, { target: { value: 'Eve' } });
  expect(screen.queryByRole('button', { name: 'Remove' })).toBeNull();
  server.found = { ...eva, id: 'p2', nick: 'Eve', hidden: true, games: 3 };
  await lookUp('Eve');
  expect(await screen.findByText(/3 games, and the nickname is hidden/)).toBeInTheDocument();

  server.refusals.set('POST /owner/remove/p2', 'no_time_to_object');
  await press('Remove');
  expect(await screen.findByText(/too late/i)).toBeInTheDocument();
  server.refusals.clear();
  await lookUp('Eve');
  server.overview.removed = [{ id: 'p2', nick: 'Eve', back: 0 }];
  await press('Remove');
  expect(await screen.findByText('Eve has been removed.')).toBeInTheDocument();
  expect(server.bodies('POST /owner/remove/p2')).toEqual([{ removed: true }, { removed: true }]);
  expect(field).toHaveValue('');
});

test('the owner can take a removal back, or delete the data after a question', async () => {
  server.overview.removed = [
    { id: 'p2', nick: 'Eve', back: 0 },
    { id: 'p3', nick: 'Tom', back: 1 },
  ];
  localStorage.setItem('neuraldoku-league-session', 'session-1');
  await open('#league/owner');
  await press('Let the player back in');
  await waitFor(() => expect(server.bodies('POST /owner/remove/p2')).toEqual([{ removed: false }]));
  await press('Delete the data');
  expect(await screen.findByText(/Nothing brings it back/)).toBeInTheDocument();
  expect(server.bodies('DELETE /owner/players/p2')).toEqual([]);
  await press('Delete for good');
  await waitFor(() => expect(server.bodies('DELETE /owner/players/p2')).toHaveLength(1));
});

test('a player who was removed learns of it and still reaches the data', async () => {
  server.me.removed = true;
  localStorage.setItem('neuraldoku-league-session', 'session-1');
  await open();
  const note = await screen.findByRole('region', { name: 'You were removed' });
  expect(note).toHaveTextContent('write to the address in the terms');
  expect(screen.queryByRole('button', { name: 'Play Easy' })).toBeNull();
  expect(screen.getByRole('link', { name: 'Your data and signing out' })).toBeInTheDocument();
});

test('the consent for the models can be read in Turkish where it is changed', async () => {
  localStorage.setItem('neuraldoku-league-session', 'session-1');
  await open('#league/you');
  await press('Türkçe');
  const box = await screen.findByRole('checkbox', { name: JOINING.tr.boxes.models });
  fireEvent.click(box);
  await waitFor(() =>
    expect(server.bodies('POST /me/models')).toEqual([{ agree: true, version: CONSENT_VERSION }]),
  );
});

test('a player learns that a game of an earlier week was turned down', async () => {
  const game = { id: 'g1', week: 1, slot: 2, state: 'solved', ms: 600_000, hints: 0 } as const;
  const rejected = { ...game, waiting: false, rejected: true, lastSeason: false };
  server.me.earlier = [{ ...rejected, id: 'g0', week: 4, lastSeason: true }, rejected];
  await openSignedIn();
  const list = await screen.findByRole('region', { name: /earlier weeks that do not count/ });
  expect(list).toHaveTextContent('Week 1, Medium. Solved in 10:00 with no hints. It was turned');
  expect(list).toHaveTextContent('Last season, week 4, Medium.');
});

test('joining needs two boxes, none of them ticked beforehand, and then a nickname', async () => {
  await open();
  await press('Join the league');
  await press('Türkçe');
  const text = JOINING.tr;
  for (const title of [TERMS.tr.title, NOTICE.tr.title, text.consent.title])
    expect(screen.getByRole('heading', { name: title })).toBeInTheDocument();
  for (const box of screen.getAllByRole('checkbox')) expect(box).not.toBeChecked();
  await press(text.signIn);
  expect(screen.getByRole('alert')).toHaveTextContent(text.missing);
  expect(server.bodies('POST /sign-in')).toEqual([]);

  for (const box of NEEDED)
    fireEvent.click(screen.getByRole('checkbox', { name: text.boxes[box] }));
  await press(text.signIn);
  const nickname = await screen.findByRole('textbox', { name: 'Nickname' });
  expect(server.bodies('POST /sign-in')).toEqual([
    {
      consent: {
        version: CONSENT_VERSION,
        terms: true,
        notice: true,
        models: false,
      },
    },
  ]);
  expect(server.bodies('POST /sign-in/finish')).toEqual([
    { ticket: 'ticket-1', code: server.code },
  ]);

  server.refusals.set('POST /me/nick', 'nick_taken');
  fireEvent.change(nickname, { target: { value: 'Zoe' } });
  await press('Take this nickname');
  expect(await screen.findByRole('alert')).toHaveTextContent('Someone has this nickname');
  server.refusals.clear();
  await press('Take this nickname');
  expect(await screen.findByRole('heading', { name: 'This week, Zoe' })).toHaveFocus();
  expect(server.asked.at(-1)!.session).toBe('Bearer session-1');
});

test('someone who has not joined is led from the sign-in to the notice', async () => {
  server.refusals.set('POST /sign-in/finish', 'not_joined');
  await open();
  await press('I have joined before');
  expect(await screen.findByRole('heading', { name: 'Join the league' })).toBeInTheDocument();
  expect(screen.getByRole('alert')).toHaveTextContent('has not joined yet');
  expect(server.bodies('POST /sign-in')).toEqual([{ consent: null }]);
});

test('a league game runs on the server’s clock and ends with the server’s result', async () => {
  await openSignedIn();
  await startGame();
  expect(screen.getByRole('heading', { name: 'League easy' })).toBeInTheDocument();
  expect(screen.getByRole('timer')).toHaveTextContent('01:05');
  expect(screen.queryByRole('button', { name: 'Pause' })).not.toBeInTheDocument();

  // A visit to another page does not stop it.
  act(() => void (window.location.hash = '#records'));
  expect(await screen.findByText(/Only league games are also sent/)).toBeInTheDocument();
  act(() => void (window.location.hash = '#game'));
  await screen.findByRole('grid');

  solve();
  expect(await screen.findByText(/^In the league:/)).toHaveTextContent(
    'In the league: 12:34 with 1 hint. It counts for the ranking.',
  );
  // The browser's own time would only compete with it.
  expect(screen.queryByText(/You took/)).not.toBeInTheDocument();
  const [sent] = server.bodies(`POST /games/${server.game}`);
  expect(sent!.left).toBe(false);
  expect(sent!.moves).toHaveLength(PUZZLE.givens.filter((digit) => digit === 0).length);
  expect((await store.all())[0]).toMatchObject({ id: server.game, league: true });

  fireEvent.click(await screen.findByRole('link', { name: 'Back to the league' }));
  expect(await screen.findByText('Solved in 12:34 with 1 hint.')).toBeInTheDocument();
  expect(server.bodies(`POST /games/${server.game}`)).toHaveLength(1);
});

test('a game that ends without a connection is sent later', async () => {
  await openSignedIn();
  await startGame();
  server.online = false;
  solve();
  expect(await screen.findByRole('alert')).toHaveTextContent('cannot be reached');
  fireEvent.click(await screen.findByRole('link', { name: 'Back to the league' }));
  // The end screen shows the same alert, so wait for the league's page before its own.
  await screen.findByRole('heading', { name: 'League' });
  expect(await screen.findByRole('alert')).toHaveTextContent('cannot be reached');
  server.online = true;
  await press('Try again');
  expect(await screen.findByText('Solved in 12:34 with 1 hint.')).toBeInTheDocument();
});

test('starting another game gives a league game up, after a warning', async () => {
  await openSignedIn();
  await startGame();
  act(() => void (window.location.hash = '#'));
  fireEvent.click(await screen.findByRole('button', { name: /^Easy(?!\+)/ }));
  const question = screen.getByRole('region', { name: 'Leave the current game' });
  expect(question).toHaveTextContent('In the league it counts as given up');
  fireEvent.click(within(question).getByRole('button', { name: 'Leave it and start' }));
  await waitFor(() =>
    expect(server.bodies(`POST /games/${server.game}`)).toEqual([{ moves: [], left: true }]),
  );
  await screen.findByRole('heading', { name: 'Easy' });
});

test('a game solved in another window is handed in as solved when it is left here', async () => {
  await openSignedIn();
  await startGame();
  act(() => void (window.location.hash = '#'));
  const easy = await screen.findByRole('button', { name: /^Easy(?!\+)/ });
  const [mine] = await store.all();
  const moves = CELLS.filter((cell) => PUZZLE.givens[cell] === 0).map((cell, i) => {
    const digit = PUZZLE.solution[cell]!;
    return { t: i * 1000, type: 'place', cell, digit, correct: true, technique: null } as const;
  });
  const end = { t: moves.length * 1000, type: 'complete' } as const;
  await store.save({ ...mine!, events: [...moves, end] });

  fireEvent.click(easy);
  await press('Leave it and start');
  await waitFor(() => expect(server.bodies(`POST /games/${server.game}`)).toHaveLength(1));
  const [sent] = server.bodies(`POST /games/${server.game}`);
  expect(sent!.left).toBe(false);
  expect(sent!.moves).toHaveLength(moves.length);
});

test('a game given up on another device does not count when it is solved here', async () => {
  await openSignedIn();
  await startGame();
  server.me.games = server.me.games.map((game) => ({ ...game, state: 'left', ms: 5000, hints: 0 }));
  solve();
  expect(await screen.findByText(/had been given up/)).toHaveTextContent('it does not count');
  expect(screen.queryByText(/It counts for the ranking/)).not.toBeInTheDocument();
});

test('a league game goes on by itself after the device has slept', async () => {
  await openSignedIn();
  await startGame();
  // Remount the screen so that its clock runs on fake time.
  act(() => void (window.location.hash = '#records'));
  await screen.findByRole('heading', { name: 'Your games' });
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'performance'] });
  act(() => void (window.location.hash = '#game'));
  await screen.findByRole('grid');
  act(() => void vi.advanceTimersByTime(1000));
  const now = performance.now.bind(performance);
  vi.spyOn(performance, 'now').mockImplementation(() => now() + 3_600_000);
  act(() => void vi.advanceTimersByTime(1000));

  expect(screen.getByRole('grid')).toBeInTheDocument();
  const { events } = (await store.all())[0]!;
  expect(events.slice(-2).map(({ type }) => type)).toEqual(['pause', 'resume']);
  expect(events.at(-1)!.t).toBeLessThan(60_000);
});

test('a game can be given up on the league’s page', async () => {
  await openSignedIn();
  await startGame();
  act(() => void (window.location.hash = '#league'));
  await press('Give up');
  expect(screen.getByText(/You cannot play this puzzle again/)).toBeInTheDocument();
  await press('Give up');
  expect(await screen.findByText('Given up.')).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: /^This week/ })).toHaveFocus();
  expect((await store.all())[0]!.events.at(-1)?.type).toBe('abandon');
});

test('an ended session shows the page as a visitor sees it', async () => {
  localStorage.setItem('neuraldoku-league-session', 'old');
  server.refusals.set('GET /me', 'signed_out');
  await open();
  expect(await screen.findByRole('button', { name: 'Join the league' })).toBeInTheDocument();
  expect(localStorage.getItem('neuraldoku-league-session')).toBeNull();
});

test('a browser that refuses storage shows the league and says why nobody can sign in', async () => {
  const refuse = () => {
    throw new DOMException('denied', 'SecurityError');
  };
  vi.stubGlobal('localStorage', { getItem: refuse, setItem: refuse, removeItem: refuse });
  await open();
  await press('I have joined before');
  expect(await screen.findByRole('alert')).toHaveTextContent('does not allow the site to save');
});

test('leaving the league asks first and forgets the session', async () => {
  await openSignedIn();
  act(() => void (window.location.hash = '#league/you'));
  await press('Leave the league');
  expect(server.bodies('DELETE /me')).toEqual([]);
  await press('Delete everything and leave');
  expect(await screen.findByRole('button', { name: 'Join the league' })).toBeInTheDocument();
  expect(server.bodies('DELETE /me')).toHaveLength(1);
  expect(localStorage.getItem('neuraldoku-league-session')).toBeNull();
});

test.each([
  ['terms', TERMS],
  ['privacy notice', NOTICE],
])('both languages of the %s say the same, part by part', (_, text) => {
  const shape = ({ parts }: Text) =>
    parts.map(({ text, items, after }) => [!!text, items?.length, !!after]);
  expect(shape(text.tr)).toEqual(shape(text.en));
});
