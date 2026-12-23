import { expect, test } from '@playwright/test';

test('the network runs in a real browser and states its result', async ({ page }) => {
  test.setTimeout(100_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));

  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/');
  await page.getByRole('link', { name: 'Solver' }).click();
  await page.getByRole('button', { name: 'Start thinking' }).click();
  await expect(page.getByText(/^Step 2/)).toBeVisible({ timeout: 30_000 });

  const overflow = () =>
    page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
  expect(await overflow()).toBe(0);
  await expect(page.getByRole('status')).toHaveText(/^(Solved|Not solved):/, { timeout: 60_000 });

  await page.getByRole('button', { name: 'Its pencil marks' }).click();
  await expect(page.getByText(/^On this board, \d+ of \d+ digits match the clues/)).toBeVisible();
  expect(await overflow()).toBe(0);
  expect(errors).toEqual([]);
});
