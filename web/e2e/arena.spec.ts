import { expect, test } from '@playwright/test';
import { errorsOf, overflow } from './helpers';

test('all three finish a match in a real browser', async ({ page }) => {
  test.setTimeout(100_000);
  const errors = errorsOf(page);
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/#solver');
  await page.getByRole('navigation', { name: 'Lab' }).getByRole('link', { name: 'Arena' }).click();
  await page.getByRole('button', { name: 'Start the match' }).click();
  await expect(page.getByRole('status')).toHaveText(/^The match is over/, { timeout: 60_000 });

  // The puzzle on the page at first is from Sudoku-Extreme and beyond the techniques.
  await expect(page.getByRole('region', { name: 'Brute force' })).toContainText(/Solved in/);
  await expect(page.getByRole('region', { name: 'Rulebook' })).toContainText(/Stuck with/);
  await expect(page.getByRole('region', { name: 'Doku', exact: true })).toContainText(
    /Solved in|Wrong:/,
  );
  expect(await overflow(page)).toBe(0);
  expect(errors).toEqual([]);
});
