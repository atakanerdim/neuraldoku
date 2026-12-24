import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import type { LogExport } from '../src/game/events';
import { errorsOf, fillByKeyboard, overflow, placeWithHint } from './helpers';

let errors: string[];
/** How many times a puzzle was prepared in a worker. */
let prepared: number;

test.beforeEach(async ({ page }) => {
  errors = errorsOf(page);
  prepared = 0;
  page.on('worker', (worker) => worker.url().includes('generator') && prepared++);
  await page.goto('/');
});
test.afterEach(() => expect(errors).toEqual([]));

async function exportLog(page: Page): Promise<LogExport> {
  await page.getByRole('link', { name: 'You', exact: true }).click();
  await page.getByRole('link', { name: /^Your games/ }).click();
  const downloading = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download all games' }).click();
  const file = await (await downloading).path();
  return JSON.parse(await readFile(file, 'utf8')) as LogExport;
}

test('a game survives a reload, is finished with keys and hints, and its record downloads', async ({
  page,
}) => {
  await page.getByRole('button', { name: /^Medium/ }).click();
  await expect(page.getByRole('gridcell')).toHaveCount(81);

  await placeWithHint(page);
  const filled = page.getByRole('gridcell', { name: /column \d, \d/ });
  const before = await filled.count();
  await page.reload();
  await page.getByRole('button', { name: 'Go on' }).click();
  await expect(filled).toHaveCount(before);

  await fillByKeyboard(page, 1);
  await placeWithHint(page);
  // The board has its moment; then the cards turn over.
  await expect(page.getByRole('heading', { level: 1, name: /^You beat Doku by/ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Watch again' })).toBeVisible({ timeout: 20_000 });

  const { games } = await exportLog(page);
  expect(games).toHaveLength(1);
  expect(games[0]!.events.at(-1)!.type).toBe('complete');
});

test('a puzzle of a level is prepared in a worker', async ({ page }) => {
  const slip = page.getByRole('region', { name: 'Round 1' });
  await expect(slip).toContainText('is my guess for', { timeout: 20_000 });
  const before = prepared;
  await page.getByRole('button', { name: /^Hard/ }).click();
  await expect(page.getByRole('grid')).toBeVisible({ timeout: 20_000 });
  expect(prepared).toBe(before + 1);
});

test('the round on the slip is the one that is played, and its record says what it rests on', async ({
  page,
}) => {
  const slip = page.getByRole('region', { name: 'Round 1' });
  await expect(slip).toContainText('is my guess for', { timeout: 20_000 });
  const guess = await slip.getByText(/^\d+ min$/).textContent();
  const before = prepared;
  await slip.getByRole('button', { name: 'Play round 1' }).click();
  await expect(page.getByText(`I say ${guess}.`)).toBeVisible();
  // It was ready before anybody asked for it.
  expect(prepared).toBe(before);

  await page.getByRole('link', { name: 'Back to the start page' }).click();
  const { games } = await exportLog(page);
  expect(games[0]!.choice).toMatchObject({ model: 'vote', target: 0.85 });
});

test('nothing overflows sideways on a narrow screen', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  expect(await overflow(page)).toBe(0);
  await page.getByRole('button', { name: /^Easy(?!\+)/ }).click();
  await expect(page.getByRole('grid')).toBeVisible();
  expect(await overflow(page)).toBe(0);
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
    await page.getByRole('link', { name: 'Back to the start page' }).click();

    const leave = page.getByRole('button', { name: 'Leave it and start' });
    const cancel = page.getByRole('button', { name: 'Cancel' });
    for (const name of [
      /^Deal me a new round/,
      /^Daily puzzle/,
      /^Race Doku/,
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
