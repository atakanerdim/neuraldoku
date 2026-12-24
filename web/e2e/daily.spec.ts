import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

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
  const puzzle = async (timezoneId: string) =>
    openDaily(await (await browser.newContext({ timezoneId })).newPage());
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
  const place = page.getByRole('button', { name: /^Place \d$/ });
  const next = page.getByRole('button', { name: /^(Why\?|Next step|Show the digit)$/ });
  const card = page.getByRole('img', { name: /daily puzzle, 21 December 2026/ });
  while (!(await page.getByRole('heading', { name: 'Solved' }).isVisible())) {
    await page.getByRole('button', { name: 'Hint', exact: true }).click();
    while (await next.isVisible()) await next.click();
    await place.click();
  }
  await expect(card).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBe(0);

  await page.getByRole('button', { name: 'Copy as text' }).click();
  await expect(page.getByText('Copied.')).toBeVisible();
  if (browserName === 'chromium') {
    const text = await page.evaluate(() => navigator.clipboard.readText());
    expect(text).toMatch(/^Neuraldoku, daily puzzle, 21 December 2026\nEasy: /);
  }

  const downloading = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save image' }).click();
  const download = await downloading;
  expect(download.suggestedFilename()).toBe('neuraldoku-2026-12-21.png');
  const png = await readFile(await download.path());
  // Width and height in the PNG header.
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1080, 1350]);

  await page.getByRole('link', { name: 'Neuraldoku' }).click();
  await page.getByRole('button', { name: /^Daily.*solved/ }).click();
  await expect(card).toBeVisible();
});
