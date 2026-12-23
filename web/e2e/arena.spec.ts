import { expect, test } from '@playwright/test';

test('all three solvers finish a match in a real browser', async ({ page }) => {
  test.setTimeout(100_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));

  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/#solver');
  await page.getByRole('link', { name: 'Arena' }).click();
  await page.getByRole('button', { name: 'Start the match' }).click();
  await expect(page.getByRole('status')).toHaveText(/^The match is over/, { timeout: 60_000 });

  // The puzzle on the page at first is from Sudoku-Extreme and beyond the techniques.
  await expect(page.getByRole('region', { name: 'Search' })).toContainText(/Solved in/);
  await expect(page.getByRole('region', { name: 'Techniques' })).toContainText(/Stuck with/);
  await expect(page.getByRole('region', { name: 'Network' })).toContainText(/Solved in|Wrong:/);

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBe(0);
  expect(errors).toEqual([]);
});
