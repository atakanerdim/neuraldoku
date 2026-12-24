import { expect, test } from '@playwright/test';
import type { FreshPuzzle } from '../src/engine/choose';

test('the browser makes puzzles in the background, and the player gets one of them', async ({
  page,
}) => {
  const stock = () =>
    page.evaluate(
      () => JSON.parse(localStorage.getItem('neuraldoku-stock') ?? '[]') as FreshPuzzle[],
    );
  await page.clock.install();
  await page.goto('/');
  await expect(page.getByRole('main')).toBeVisible();
  // The search waits until the page has come to rest.
  await page.clock.fastForward(10_000);
  await expect.poll(async () => (await stock()).length, { timeout: 25_000 }).toBeGreaterThan(0);
  const made = (await stock()).find((puzzle) => puzzle.level === 'medium')!;

  await page.getByRole('button', { name: /^Medium/ }).click();
  const cells = page.getByRole('gridcell');
  await expect(cells).toHaveCount(81);
  const shown = await cells.allTextContents();
  expect(shown.map((text) => text.trim() || '.').join('')).toBe(made.givens);
  expect((await stock()).map(({ givens }) => givens)).not.toContain(made.givens);
});
