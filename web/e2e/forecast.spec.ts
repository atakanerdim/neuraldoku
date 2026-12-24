import { expect, test } from '@playwright/test';

test('the time to beat is on screen from the start, and stays the same after a reload', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/');
  await page.getByRole('button', { name: /^Expert/ }).click();
  const says = page.getByText(/^I say .+\.$/);
  await expect(says).toBeInViewport({ ratio: 1 });
  const text = await says.textContent();
  const lanes = page.getByRole('region', { name: 'You and Doku' });
  await expect(lanes).toBeInViewport({ ratio: 1 });
  await expect(lanes).toContainText(/Doku\s*0 of \d+\s*[\d:]+:00/);

  // Nothing has been played yet, so the game does not wait behind a pause.
  await page.reload();
  await expect(says).toHaveText(text!);
});
