import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { exampleGames } from '../src/profile/examplePlayer';
import {
  collisions,
  openPuzzle,
  overflow,
  PAIR_AND_TRIPLE,
  saveGames,
  WHOLE,
  X_WING,
} from './helpers';

/** Notes that stick out of their tile. */
const outside = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('.marks > :not(:empty)')]
      .filter((note) => {
        const [a, b] = [note, note.closest('.cell')!].map((e) => e.getBoundingClientRect());
        return a!.x < b!.x || a!.right > b!.right || a!.y < b!.y || a!.bottom > b!.bottom;
      })
      .map((note) => note.textContent),
  );

/**
 * Reads a hint to its end and places its digit. No screen of it may hide a cell it talks about, and
 * the notes stay on their tiles.
 */
async function readHint(page: Page, look?: () => Promise<void>) {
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
    expect(await hidden(), (await panel.textContent())!).toBeLessThan(1);
    expect(await outside(page)).toEqual([]);
    await look?.();
    await next.click();
  }
  expect(await hidden(), (await panel.textContent())!).toBeLessThan(1);
  await look?.();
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

for (const viewport of [
  { width: 320, height: 568 },
  { width: 360, height: 640 },
  { width: 375, height: 667 },
]) {
  test(`the tallest hints hide nothing at ${viewport.width}x${viewport.height}`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    for (const puzzle of [X_WING, PAIR_AND_TRIPLE]) {
      await openPuzzle(page, puzzle);
      await readHint(page);
    }
  });
}

for (const viewport of [
  { width: 1280, height: 600 },
  { width: 1366, height: 768 },
  { width: 1920, height: 1080 },
]) {
  test(`the tallest hint does not move the board at ${viewport.width}x${viewport.height}`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await openPuzzle(page, X_WING);
    const top = () => page.getByRole('grid').evaluate((grid) => grid.getBoundingClientRect().top);
    const before = await top();
    await readHint(page, async () => expect(await top()).toBeCloseTo(before, 0));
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

/** Like a finger, this leaves the browser the time to draw the page before anything else happens. */
const scrollTo = (page: Page, top: number) =>
  page.evaluate(async (y) => {
    window.scrollTo(0, y);
    await new Promise(requestAnimationFrame);
  }, top);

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

  // The menu has a link to the page that is open, too. It leads to its top.
  await expect(page.getByRole('heading', { name: 'More to see in the lab' })).toBeAttached();
  await scrollTo(page, 1500);
  await expect(lab).not.toBeInViewport();
  await page.getByRole('link', { name: 'Lab', exact: true }).click();
  await expect(lab).toBeInViewport();
});

test('the slip leads to the part of the lab that shows how its round was picked', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 568 });
  await page.goto('/');
  await saveGames(page, exampleGames());
  await page.reload();
  const part = page.getByRole('heading', { name: 'How it picks your next round' });
  /** How far the heading is from the top of the screen. */
  const place = async () => Math.round((await part.boundingBox())?.y ?? NaN);
  await page.getByRole('link', { name: 'See how I pick' }).click();
  await expect.poll(place).toBe(24);
  // Doku's window above it is drawn by now, and the page has not moved.
  await expect(page.getByRole('img', { name: /^Layers of paper/ })).toBeAttached();
  expect(await place()).toBe(24);

  // Someone who scrolls on and reloads the page is not brought back to that part.
  await page.evaluate(async () => {
    window.scrollBy(0, 100);
    await new Promise(requestAnimationFrame);
  });
  await page.reload();
  await expect.poll(place).toBeLessThan(0);
});

test('Back and a reload return to the old place on the page', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 568 });
  const place = () => page.evaluate(() => window.scrollY);
  const round = page.getByRole('region', { name: 'Round 1' });
  await page.goto('/#lab');
  await expect(page.getByRole('heading', { name: 'More to see in the lab' })).toBeAttached();
  await scrollTo(page, 1500);
  await page.getByRole('link', { name: 'Play', exact: true }).click();
  await expect(round).toContainText('is my guess for');
  expect(await place()).toBe(0);
  await scrollTo(page, 400);

  // From a page that is shorter than the place is far down.
  await page.evaluate(() => (window.location.hash = '#learn'));
  await expect(page.getByRole('heading', { name: 'Sudoku in a minute' })).toBeAttached();
  await page.goBack();
  await expect(round).toBeAttached();
  await expect.poll(place).toBe(400);

  // To a page that has to read the games before it is that long.
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'More to see in the lab' })).toBeAttached();
  await expect.poll(place).toBe(1500);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'More to see in the lab' })).toBeAttached();
  await expect.poll(place).toBe(1500);
});

test('a first visit on a phone leads to the steps for the Home Screen', async ({ browser }) => {
  const agents = {
    'iPhone or iPad':
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1',
    'First, open this page in your browser':
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [LinkedInApp]/9.31',
  };
  for (const [title, userAgent] of Object.entries(agents)) {
    const context = await browser.newContext({
      userAgent,
      viewport: { width: 375, height: 667 },
    });
    const page = await context.newPage();
    await page.goto('/');
    await page.getByRole('link', { name: /^Put it on your Home Screen/ }).click();
    await expect(page.getByRole('heading', { name: 'Put it on your phone' })).toBeInViewport(WHOLE);
    await expect(page.getByRole('heading', { name: title })).toBeInViewport(WHOLE);
    await expect(page).toHaveTitle('Put it on your phone – Neuraldoku');
    expect(await overflow(page)).toBe(0);
    expect(await collisions(page)).toEqual([]);
    await context.close();
  }
});
