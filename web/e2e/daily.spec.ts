import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { fillByKeyboard, overflow, placeWithHint } from './helpers';

/** Midnight UTC on 21 December: already Monday morning in Tokyo, still Sunday in Los Angeles. */
const NOW = new Date('2026-12-21T00:30:00Z');

async function openDaily(page: Page) {
  await page.clock.setSystemTime(NOW);
  await page.goto('/');
  await page.getByRole('button', { name: /^Daily/ }).click();
  await expect(page.getByRole('grid')).toBeVisible({ timeout: 30_000 });
  return page
    .getByRole('gridcell')
    .evaluateAll((cells) => cells.map((c) => c.getAttribute('aria-label')).join());
}

test('the same date gives the same puzzle in every browser and time zone', async ({ browser }) => {
  const puzzle = async (timezoneId: string) => {
    const context = await browser.newContext({ timezoneId });
    const cells = await openDaily(await context.newPage());
    // An open game keeps working, which slowed the next test down to a third of its speed.
    await context.close();
    return cells;
  };
  const tokyo = await puzzle('Asia/Tokyo');
  expect(await puzzle('Europe/Istanbul')).toBe(tokyo);
  expect(await puzzle('America/Los_Angeles')).not.toBe(tokyo);
});

test('a solved daily puzzle gives a card to save and to copy', async ({ browser, browserName }) => {
  const context = await browser.newContext({
    timezoneId: 'Europe/Istanbul',
    viewport: { width: 320, height: 640 },
    // The other engines have no such permissions: they allow a copy after a click, but no reading.
    permissions: browserName === 'chromium' ? ['clipboard-read', 'clipboard-write'] : [],
  });
  const page = await context.newPage();
  await openDaily(page);
  await placeWithHint(page);
  await fillByKeyboard(page);
  const card = page.getByRole('img', { name: /daily puzzle, 21 December 2026/ });
  await expect(card).toBeVisible();
  expect(await overflow(page)).toBe(0);

  await page.getByRole('button', { name: 'Copy as text' }).click();
  await expect(page.getByText('Copied.')).toBeVisible();
  if (browserName === 'chromium') {
    const text = await page.evaluate(() => navigator.clipboard.readText());
    expect(text).toMatch(
      /^Neuraldoku, daily puzzle, 21 December 2026, easy\nI beat Doku by .+\. .+, 1 hint, 0 mistakes\./,
    );
    // The way back to the game, for whoever reads it.
    expect(text).toMatch(/\nhttps?:\/\/\S+$/);
  }

  const downloading = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save image' }).click();
  const download = await downloading;
  expect(download.suggestedFilename()).toBe('neuraldoku-2026-12-21.png');
  const png = await readFile(await download.path());
  // Width and height in the PNG header.
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1080, 1350]);

  await page.getByRole('link', { name: 'Neuraldoku' }).click();
  await page.getByRole('button', { name: /^Daily.*Solved/ }).click();
  await expect(card).toBeVisible();
  await context.close();
});
