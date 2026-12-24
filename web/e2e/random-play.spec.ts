/**
 * Plays at random in two windows that share their storage, and looks after every action whether a
 * game got lost. By hand only, as it takes minutes: `npm run test:random`. RANDOM_PLAY says how many
 * runs. A run always does the same, apart from how fast the browser is.
 */
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { seededRandom } from '../src/engine/random';
import type { GameRecord } from '../src/game/events';
import { fillByKeyboard } from './helpers';

const RUNS = Number(process.env.RANDOM_PLAY ?? 0);
const ACTIONS = 45;

/** What the page gets before its own code: a way to lose its connections, and one they do not share. */
type Tools = { rawOpen: IDBFactory['open']; lose: () => void };

const stored = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<GameRecord[]>((resolve, reject) => {
        const opening = (window as unknown as Tools).rawOpen('neuraldoku');
        opening.onerror = () => reject(new Error('The storage did not open'));
        opening.onsuccess = () => {
          const db = opening.result;
          const all = db.transaction('games').objectStore('games').getAll();
          all.onsuccess = () => {
            db.close();
            resolve(all.result as GameRecord[]);
          };
        };
      }),
  );

const waiting = (page: Page) =>
  page.evaluate(() => Object.keys(localStorage).filter((key) => key.includes('unsaved')));

async function press(page: Page, name: RegExp) {
  const button = page.getByRole('button', { name }).first();
  if ((await button.isVisible()) && (await button.isEnabled())) await button.click();
}

/** Fills `count` cells if there is a board to play on. */
async function play(page: Page, count: number) {
  const hint = page.getByRole('button', { name: 'Hint', exact: true });
  const cells = page.getByRole('gridcell');
  if (!(await hint.isVisible()) || (await cells.count()) !== 81) return;
  const empty = (await cells.allTextContents()).filter((text) => !text).length;
  await fillByKeyboard(page, Math.max(0, empty - count));
}

const show = (page: Page, hidden: boolean) =>
  page.evaluate((hidden) => {
    const state = hidden ? 'hidden' : 'visible';
    Object.defineProperty(document, 'hidden', { value: hidden, configurable: true });
    Object.defineProperty(document, 'visibilityState', { value: state, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);

const goTo = (hash: string) => (page: Page) =>
  page.evaluate((to) => void (window.location.hash = to), hash);

/** Finds a board to play on, if there is a way to one from here. */
async function playOn(page: Page, ways: RegExp, count: number) {
  await press(page, ways);
  await page.waitForTimeout(500);
  await play(page, count);
}

const digits = (page: Page) => playOn(page, /^(Go on|Easy(?!\+))/, 8);
const finish = (page: Page) => playOn(page, /^Go on/, 81);

/** Those that lead to moves are there more than once. */
const ACTS: [string, (page: Page) => Promise<unknown>][] = [
  ['easy', (page) => press(page, /^Easy(?!\+)/)],
  ['go on', (page) => press(page, /^Go on/)],
  ['go on', (page) => press(page, /^Go on/)],
  ['pause', (page) => press(page, /^Pause/)],
  ['next round', (page) => press(page, /^Play round/)],
  ['digits', digits],
  ['digits', digits],
  ['digits', digits],
  ['finish', finish],
  ['finish', finish],
  ['back', (page) => page.evaluate(() => window.history.back())],
  ['forward', (page) => page.evaluate(() => window.history.forward())],
  ['reload', (page) => page.reload()],
  ['start page', goTo('')],
  ['#game', goTo('#game')],
  ['#records', goTo('#records')],
  ['#daily', goTo('#daily')],
  ['lose the connection', (page) => page.evaluate(() => (window as unknown as Tools).lose())],
  [
    'look away',
    async (page) => {
      await show(page, true);
      await page.waitForTimeout(100);
      await show(page, false);
    },
  ],
];

const isSolved = ({ events }: GameRecord) => events.some(({ type }) => type === 'complete');

/** What is wrong with the games that are stored now, given those that were stored before. */
function lost(before: ReadonlyMap<string, GameRecord>, now: readonly GameRecord[]): string[] {
  const missing = [...before.keys()].filter((id) => !now.some((game) => game.id === id));
  return [
    ...missing.map((id) => `game ${id} is gone`),
    ...now.flatMap((game) => {
      const { id, events } = game;
      const old = before.get(id);
      const shorter = old && events.length < old.events.length;
      return [
        ...(old && isSolved(old) && !isSolved(game) ? [`game ${id} is no longer solved`] : []),
        // A solved copy may take the place of a longer one that is not.
        ...(shorter && isSolved(old) === isSolved(game)
          ? [`game ${id} went from ${old.events.length} events to ${events.length}`]
          : []),
        ...(events.some(({ t }, i) => i > 0 && t < events[i - 1]!.t)
          ? [`time runs back in game ${id}`]
          : []),
      ];
    }),
  ];
}

test.skip(RUNS === 0, 'By hand only: npm run test:random');

for (let seed = 1; seed <= RUNS; seed++)
  test(`random play in two windows loses no game, run ${seed}`, async ({ context }) => {
    test.setTimeout(240_000);
    await context.addInitScript(() => {
      const open = indexedDB.open.bind(indexedDB);
      const connections: IDBDatabase[] = [];
      const lose = () => connections.forEach((db) => db.close());
      Object.assign(window, { rawOpen: open, lose });
      indexedDB.open = (...args) => {
        const request = open(...args);
        request.addEventListener('success', () => connections.push(request.result));
        return request;
      };
    });
    const random = seededRandom(seed);
    const done: string[] = [];
    const problems: string[] = [];
    const report = (problem: string) =>
      problems.push(`${problem}, after ${done.slice(-8).join(' > ')}`);

    const pages = [await context.newPage(), await context.newPage()] as const;
    for (const page of pages) {
      page.on('pageerror', (error) => report(`error: ${error.message}`));
      page.setDefaultTimeout(4000);
      await page.goto('/');
    }

    let games = new Map<string, GameRecord>();
    let moves = 0;
    for (let step = 0; step < ACTIONS && problems.length === 0; step++) {
      const which = random() < 0.65 ? 0 : 1;
      const page = pages[which];
      const [name, act] = ACTS[Math.floor(random() * ACTS.length)]!;
      done.push(`${which + 1}: ${name}`);
      // A button may go away before it is pressed. That is no fault: a player would miss it, too.
      await act(page).catch(() => done.push('(not possible)'));
      await page.waitForTimeout(450);
      // Back may lead out of the app.
      if (page.url() === 'about:blank') await page.goto('/');

      const content = page.locator('main').getByText(/\S/).or(page.getByRole('gridcell'));
      await content
        .first()
        .waitFor()
        .catch(() => report(`window ${which + 1} is empty at ${page.url()}`));
      const now = await stored(page);
      lost(games, now).forEach(report);
      games = new Map(now.map((game) => [game.id, game]));
      moves = now.flatMap(({ events }) => events).filter(({ type }) => type === 'place').length;
    }
    expect(problems).toEqual([]);
    // Otherwise the run has tried nothing.
    expect(moves).toBeGreaterThan(20);

    // Whatever still waits in the second place gets into the database with a reload.
    await pages[0].reload();
    await expect.poll(() => waiting(pages[0])).toEqual([]);
    lost(games, await stored(pages[0])).forEach(report);
    expect(problems).toEqual([]);
  });
