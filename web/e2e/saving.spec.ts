/** What must not cost the player a game: a second window, and a lost connection to the storage. */
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import type { GameRecord } from '../src/game/events';
import { fillByKeyboard } from './helpers';

const stored = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<GameRecord[]>((resolve) => {
        const opening = indexedDB.open('neuraldoku');
        opening.onsuccess = () => {
          const all = opening.result.transaction('games').objectStore('games').getAll();
          all.onsuccess = () => resolve(all.result as GameRecord[]);
        };
      }),
  );
const ending = async (page: Page) =>
  (await stored(page)).map(({ events }) => events.at(-1)?.type).join();

/** The board has to be open, not paused. */
const emptyCells = async (page: Page) =>
  (await page.getByRole('gridcell').allTextContents()).filter((text) => !text).length;

async function startEasy(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: /^Easy(?!\+)/ }).click();
  await expect(page.getByRole('gridcell')).toHaveCount(81);
}

test('a window left open on a game does not undo what was played in another', async ({
  page,
  context,
}) => {
  await startEasy(page);
  await fillByKeyboard(page, 40);
  await page.getByRole('button', { name: 'Pause' }).click();

  const app = await context.newPage();
  await app.goto('/');
  await app.getByRole('button', { name: 'Go on' }).click();
  await expect(app.getByRole('gridcell')).toHaveCount(81);
  await fillByKeyboard(app, 20);
  await expect.poll(() => ending(app)).toBe('place');
  const played = (await stored(app))[0]!.events.length;

  // The old window catches up, and the game goes on there.
  await page.getByRole('button', { name: 'Go on' }).click();
  const goOn = page.getByRole('button', { name: 'Go on' });
  await expect(goOn).toBeVisible();
  expect((await stored(page))[0]!.events).toHaveLength(played);
  await goOn.click();
  expect(await emptyCells(page)).toBe(20);

  // Now the app is the old one. The game ends here, and that stays.
  await fillByKeyboard(page);
  await expect.poll(() => ending(page)).toBe('complete');
  await app.getByRole('link', { name: 'Back to the start page' }).click();
  await expect(app.getByRole('button', { name: /^Easy(?!\+)/ })).toBeVisible();
  await expect(app.getByRole('button', { name: 'Go on' })).toBeHidden();
  expect(await ending(app)).toBe('complete');
});

for (const forGood of [false, true])
  test(`no move is lost with the connection, ${forGood ? 'even if only a reload brings it back' : 'which is opened again'}`, async ({
    page,
  }) => {
    await page.addInitScript(() => {
      const open = indexedDB.open.bind(indexedDB);
      indexedDB.open = (...args) => {
        const request = open(...args);
        request.addEventListener('success', () => {
          Object.assign(window, { lose: () => request.result.close() });
        });
        return request;
      };
    });
    await startEasy(page);
    await fillByKeyboard(page, 30);
    await page.evaluate((stays) => {
      (window as unknown as { lose: () => void }).lose();
      // As in Safari before 26.5.
      if (stays)
        indexedDB.open = () => {
          throw new DOMException('Connection to Indexed Database server lost.', 'UnknownError');
        };
    }, forGood);
    await fillByKeyboard(page, 10);
    if (forGood) {
      await page.reload();
      await page.getByRole('button', { name: 'Go on' }).click();
      expect(await emptyCells(page)).toBe(10);
    }
    await fillByKeyboard(page);
    await expect.poll(() => ending(page)).toBe('complete');
  });
