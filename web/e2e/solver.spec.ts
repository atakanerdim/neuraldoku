import { expect, test } from '@playwright/test';
import { errorsOf, overflow } from './helpers';

test('the network runs in a real browser and states its result', async ({ page }) => {
  test.setTimeout(100_000);
  const errors = errorsOf(page);
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/');
  await page.getByRole('link', { name: 'Watch it solve' }).click();
  await page.getByRole('button', { name: 'Watch it think' }).click();
  const words = page.getByRole('status');
  await expect(words).toHaveText(/^My first guess/, { timeout: 30_000 });
  expect(await overflow(page)).toBe(0);
  await expect(words).toHaveText(/^(Solved|Not solved)/, { timeout: 60_000 });

  await page.getByRole('radio', { name: 'Its notes' }).check();
  await expect(page.getByText(/^On this board, \d+ of \d+ digits match the clues/)).toBeVisible();
  expect(await overflow(page)).toBe(0);
  expect(errors).toEqual([]);
});
