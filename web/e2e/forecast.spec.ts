import { expect, test } from '@playwright/test';

test('the forecast is on screen from the start, and stays the same after a reload', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/');
  await page.getByRole('button', { name: /^Expert/ }).click();
  const note = page.getByText(/^Forecast/);
  await expect(note).toBeInViewport({ ratio: 1 });
  await expect(note).toContainText('It does not know you yet.');
  const text = await note.textContent();

  await page.reload();
  await expect(note).toHaveText(text!);
});
