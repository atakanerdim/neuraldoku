import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import type { Rating } from '../src/engine/difficulty';
import { parseGrid } from '../src/engine/grid';
import { solveUnique } from '../src/engine/solver';
import { newRecord } from '../src/game/state';
import { saveGames, WHOLE } from './helpers';

/** Reads a hint to its end and places its digit. No screen of it may hide a cell it talks about. */
async function readHint(page: Page) {
  const panel = page.getByRole('region', { name: 'Hint', exact: true });
  /** How far the marked cells reach over the top of the screen or under the panel, in pixels. */
  const hidden = () =>
    panel.evaluate((element) => {
      const boxes = [...document.querySelectorAll('.cell.pattern, .cell.target')].map((cell) =>
        cell.getBoundingClientRect(),
      );
      const cover = element.getBoundingClientRect();
      return Math.max(
        ...boxes.map((box) => -box.top),
        ...boxes.map((box) => Math.min(box.bottom - cover.top, box.right - cover.left)),
      );
    });

  await page.getByRole('button', { name: 'Hint', exact: true }).click();
  const next = panel.getByRole('button', { name: /^(Why\?|Next step|Show the digit)$/ });
  const place = panel.getByRole('button', { name: /^Place/ });
  while (!(await place.isVisible())) {
    await expect(panel).toBeInViewport({ ratio: 0.99 });
    expect(await hidden()).toBeLessThan(1);
    await next.click();
  }
  expect(await hidden()).toBeLessThan(1);
  await place.click();
}

for (const { game, viewport } of [
  { game: 'Medium', viewport: { width: 375, height: 568 } },
  { game: 'Medium', viewport: { width: 320, height: 568 } },
  { game: 'Race Doku', viewport: { width: 375, height: 568 } },
  { game: 'Expert', viewport: { width: 568, height: 320 } },
  { game: 'Race Doku', viewport: { width: 667, height: 287 } },
]) {
  test(`hints never hide the cells they talk about: ${game}, ${viewport.width}x${viewport.height}`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await page.goto('/');
    await page.getByRole('button', { name: new RegExp(`^${game}`) }).click();
    await expect(page.getByRole('grid')).toBeVisible();
    for (let hint = 0; hint < 8; hint++) await readHint(page);
  });
}

/** The next step here is an X-wing between the first row and the last: many words, no room. */
const TALL = parseGrid(
  '..5.8.9..896....72.249.658168.4.3..7.4.7.1..8..78.9.344.....82997...8.....8.9.7..',
);

for (const viewport of [
  { width: 320, height: 568 },
  { width: 360, height: 640 },
  { width: 375, height: 667 },
]) {
  test(`the tallest hint hides nothing at ${viewport.width}x${viewport.height}`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await page.goto('/');
    await expect(page.getByRole('main')).toBeVisible();
    const rating: Rating = { level: 'hard', hardest: 'x-wing', advanced: 1, uses: [] };
    const puzzle = { givens: TALL, solution: solveUnique(TALL)!, rating, seed: 0 };
    const about = { id: 'tall', player: 'test', startedAt: new Date() };
    await saveGames(page, [newRecord(puzzle, about)]);
    await page.reload();
    await page.getByRole('button', { name: 'Go on' }).click();
    await expect(page.getByRole('grid')).toBeVisible();
    await readHint(page);
  });
}

for (const { game, viewport } of [
  { game: 'Medium', viewport: { width: 568, height: 320 } },
  { game: 'Race Doku', viewport: { width: 667, height: 287 } },
  { game: 'Medium', viewport: { width: 844, height: 390 } },
  { game: 'Race Doku', viewport: { width: 932, height: 430 } },
]) {
  test(`on its side, a phone shows the whole game at once: ${game}, ${viewport.width}x${viewport.height}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: viewport.height, height: viewport.width });
    await page.goto('/');
    await page.getByRole('button', { name: new RegExp(`^${game}`) }).click();
    await expect(page.getByRole('grid')).toBeVisible();

    // The player turns the phone in the middle of the game.
    await page.setViewportSize(viewport);
    await expect(page.getByRole('grid')).toBeInViewport(WHOLE);
    for (const button of await page.getByRole('main').getByRole('button').all())
      await expect(button).toBeInViewport(WHOLE);
  });
}

test('on its side, a phone shows everyone in the arena at once', async ({ page }) => {
  await page.setViewportSize({ width: 568, height: 320 });
  await page.goto('/#arena');
  const boards = page.getByRole('img', { name: /^Board of/ });
  await expect(boards).toHaveCount(3);
  await boards.first().scrollIntoViewIfNeeded();
  for (const board of await boards.all()) await expect(board).toBeInViewport(WHOLE);
});

test('a game opens with the board on screen, wherever the level list was scrolled', async ({
  page,
}) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await page.goto('/');
  await page.getByRole('button', { name: /^Expert/ }).click();
  await expect(page.getByRole('grid')).toBeVisible();
  await expect(page.getByRole('gridcell').first()).toBeInViewport(WHOLE);
});

test('a screen opens at its top when the one before was scrolled down', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 568 });
  await page.goto('/#lab');
  const lab = page.getByRole('heading', { level: 1, name: 'Inside Doku’s head' });
  await expect(lab).toBeVisible();
  await page.evaluate(() => (window.location.hash = ''));
  await expect(page.getByRole('heading', { level: 1, name: /rival that studies/ })).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  // The lab's code is already loaded, so nothing but the app itself resets the scroll position.
  await page.evaluate(() => (window.location.hash = '#lab'));
  await expect(lab).toBeInViewport();
});

test('the Back button returns to the old place on the page', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 568 });
  await page.goto('/');
  await expect(page.getByRole('region', { name: 'Round 1' })).toContainText('is my guess for');
  await page.evaluate(() => window.scrollTo(0, 400));
  await page.getByRole('link', { name: 'Lab', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Inside Doku’s head' })).toBeInViewport();
  await page.goBack();
  await expect(page.getByRole('heading', { level: 1, name: /rival that studies/ })).toBeAttached();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(400);
});
