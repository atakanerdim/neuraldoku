import { expect, test } from '@playwright/test';

for (const { game, viewport } of [
  { game: 'Medium', viewport: { width: 375, height: 568 } },
  { game: 'Medium', viewport: { width: 320, height: 568 } },
  { game: 'Race a ghost', viewport: { width: 375, height: 568 } },
  { game: 'Expert', viewport: { width: 568, height: 320 } },
  { game: 'Race a ghost', viewport: { width: 667, height: 287 } },
]) {
  test(`hints never hide the cells they talk about: ${game}, ${viewport.width}x${viewport.height}`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await page.goto('/');
    await page.getByRole('button', { name: new RegExp(`^${game}`) }).click();
    await expect(page.getByRole('grid')).toBeVisible();

    const panel = page.getByRole('region', { name: 'Hint', exact: true });
    /** How far the marked cells reach over the top of the screen or under the panel, in pixels. */
    const hidden = () =>
      page.evaluate(() => {
        const boxes = [...document.querySelectorAll('.cell.pattern, .cell.target')].map((cell) =>
          cell.getBoundingClientRect(),
        );
        const cover = document.querySelector('.hint')!.getBoundingClientRect();
        return Math.max(
          ...boxes.map((box) => -box.top),
          ...boxes.map((box) => Math.min(box.bottom - cover.top, box.right - cover.left)),
        );
      });

    for (let hint = 0; hint < 8; hint++) {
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
  });
}

for (const { game, viewport } of [
  { game: 'Medium', viewport: { width: 568, height: 320 } },
  { game: 'Race a ghost', viewport: { width: 667, height: 287 } },
  { game: 'Medium', viewport: { width: 844, height: 390 } },
  { game: 'Race a ghost', viewport: { width: 932, height: 430 } },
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
    await expect(page.getByRole('grid')).toBeInViewport({ ratio: 1 });
    for (const button of await page.locator('.game button').all())
      await expect(button).toBeInViewport({ ratio: 1 });
  });
}

test('on its side, a phone shows the three boards of the arena at once', async ({ page }) => {
  await page.setViewportSize({ width: 568, height: 320 });
  await page.goto('/#arena');
  const boards = page.getByRole('img', { name: /^Board of/ });
  await expect(boards).toHaveCount(3);
  await boards.first().scrollIntoViewIfNeeded();
  for (const board of await boards.all()) await expect(board).toBeInViewport({ ratio: 1 });
});

test('a game opens with the board on screen, wherever the level list was scrolled', async ({
  page,
}) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await page.goto('/');
  await page.getByRole('button', { name: /^Expert/ }).click();
  await expect(page.getByRole('grid')).toBeVisible();
  await expect(page.getByRole('gridcell').first()).toBeInViewport({ ratio: 1 });
});

test('a screen opens at its top when the one before was scrolled down', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 568 });
  await page.goto('/#lab');
  const lab = page.getByRole('heading', { level: 1, name: 'ML lab' });
  await expect(lab).toBeVisible();
  await page.evaluate(() => (window.location.hash = ''));
  await expect(page.getByRole('heading', { level: 1, name: 'Neuraldoku' })).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  // The lab's code is already loaded, so nothing but the app itself resets the scroll position.
  await page.evaluate(() => (window.location.hash = '#lab'));
  await expect(lab).toBeInViewport();
});
