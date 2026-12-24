import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import type { LogExport } from '../src/game/events';

let errors: string[];

test.beforeEach(async ({ page }) => {
  errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
  await page.goto('/');
});
test.afterEach(() => expect(errors).toEqual([]));

async function exportLog(page: Page): Promise<LogExport> {
  await page.getByRole('link', { name: 'Records' }).click();
  const downloading = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download records' }).click();
  const file = await (await downloading).path();
  return JSON.parse(await readFile(file, 'utf8')) as LogExport;
}

test('a game survives a reload, is finished with hints and its record downloads', async ({
  page,
}) => {
  await page.getByRole('button', { name: /^Medium/ }).click();
  await expect(page.getByRole('gridcell')).toHaveCount(81);

  const place = page.getByRole('button', { name: /^Place \d$/ });
  const next = page.getByRole('button', { name: /^(Why\?|Next step|Show the digit)$/ });
  const solved = page.getByRole('heading', { name: 'Solved' });
  const step = async () => {
    await page.getByRole('button', { name: 'Hint', exact: true }).click();
    while (await next.isVisible()) await next.click();
    await place.click();
  };

  await step();
  const filled = page.getByRole('gridcell', { name: /column \d, \d/ });
  const before = await filled.count();
  await page.reload();
  await page.getByRole('main').getByRole('button', { name: 'Resume' }).last().click();
  await expect(filled).toHaveCount(before);

  while (!(await solved.isVisible())) await step();

  const { games } = await exportLog(page);
  expect(games).toHaveLength(1);
  expect(games[0]!.events.at(-1)!.type).toBe('complete');
});

test('the puzzle is prepared in a worker', async ({ page }) => {
  let workers = 0;
  page.on('worker', (worker) => worker.url().includes('generator') && workers++);
  await page.getByRole('button', { name: /^Hard/ }).click();
  await expect(page.getByRole('grid')).toBeVisible({ timeout: 20_000 });
  expect(workers).toBe(1);
});

test('"Pick for me" chooses in a worker and records what the decision was based on', async ({
  page,
}) => {
  let workers = 0;
  page.on('worker', (worker) => worker.url().includes('generator') && workers++);
  await page.getByRole('slider', { name: /Target success/ }).fill('0.6');
  await page.getByRole('button', { name: 'Pick for me', exact: true }).click();
  await expect(page.getByRole('grid')).toBeVisible({ timeout: 20_000 });
  expect(workers).toBe(1);

  const { games } = await exportLog(page);
  expect(games[0]!.choice).toMatchObject({ model: 'vote', target: 0.6 });
  expect(games[0]!.puzzle.level).not.toBe('easy');
});

test('nothing overflows sideways on a narrow screen', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.getByRole('button', { name: /^Easy(?!\+)/ }).click();
  await expect(page.getByRole('grid')).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBe(0);
});

for (const viewport of [
  { width: 1280, height: 800 },
  { width: 390, height: 844 },
]) {
  test(`leaving a game is asked in view at ${viewport.width}x${viewport.height}`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    // Playwright's iPhone keeps the old height of the page until it is loaded again.
    await page.reload();
    await page.getByRole('button', { name: /^Easy(?!\+)/ }).click();
    await expect(page.getByRole('grid')).toBeVisible();
    await page.getByRole('link', { name: 'Neuraldoku' }).click();

    const leave = page.getByRole('button', { name: 'Leave it and start' });
    const cancel = page.getByRole('button', { name: 'Cancel' });
    for (const name of [
      /^Pick for me/,
      /^Race a ghost/,
      /^Easy(?!\+)/,
      /^Easy\+/,
      /^Medium/,
      /^Hard/,
      /^Expert/,
    ]) {
      const choice = page.getByRole('button', { name });
      await choice.click();
      await expect(leave).toBeInViewport({ ratio: 1 });
      await expect(cancel).toBeInViewport({ ratio: 1 });
      await cancel.click();
      await expect(leave).toBeHidden();
      await expect(choice).toBeFocused();
    }
  });
}
