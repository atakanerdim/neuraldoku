import { expect, test } from '@playwright/test';

/** Norvig's puzzle without an answer: a plain search needs far longer than anyone would wait. */
const HOPELESS =
  '.....5.8....6.1.43..........1.5........1.6...3.......553.....61........4.........';

test('the network answers a changed puzzle, and a visitor puzzle is checked', async ({ page }) => {
  test.setTimeout(100_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));

  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/');
  await page.getByRole('link', { name: 'Solver' }).click();
  await page.getByRole('link', { name: 'Break it' }).click();
  await page.getByRole('button', { name: 'Take 3 away for me' }).click();
  await page.getByRole('button', { name: 'Ask the network' }).click();
  // Either outcome is fine: which puzzles break depends on the network.
  await expect(page.getByRole('status')).toHaveText(/^(Solved|You broke it)/, { timeout: 60_000 });

  await page.getByText('Bring your own puzzle').click();
  await page.getByRole('textbox').fill(HOPELESS);
  await page.getByRole('button', { name: 'Use this puzzle' }).click();
  await expect(page.getByRole('alert')).toHaveText(/no answer|takes too long/, { timeout: 15_000 });

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBe(0);
  expect(errors).toEqual([]);
});
