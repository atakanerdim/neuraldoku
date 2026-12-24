import { expect, test } from '@playwright/test';
import { errorsOf, overflow } from './helpers';

/** Norvig's puzzle without an answer: a plain search needs far longer than anyone would wait. */
const HOPELESS =
  '.....5.8....6.1.43..........1.5........1.6...3.......553.....61........4.........';

test('the network answers a changed puzzle, and a visitor puzzle is checked', async ({ page }) => {
  test.setTimeout(100_000);
  const errors = errorsOf(page);
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/');
  await page.getByRole('link', { name: 'Try to break it' }).click();
  await page.getByRole('button', { name: 'Take 3 away' }).click();
  await page.getByRole('button', { name: 'Ask Doku' }).click();
  // Either outcome is fine: which puzzles break depends on the network.
  await expect(page.getByRole('status')).toHaveText(/^(Solved|You broke it)/, { timeout: 60_000 });

  await page.getByText('Bring your own puzzle').click();
  await page.getByRole('textbox').fill(HOPELESS);
  await page.getByRole('button', { name: 'Use this puzzle' }).click();
  await expect(page.getByRole('alert')).toHaveText(/no answer|takes too long/, { timeout: 15_000 });

  expect(await overflow(page)).toBe(0);
  expect(errors).toEqual([]);
});
