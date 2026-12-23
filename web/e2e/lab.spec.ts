import { expect, test } from '@playwright/test';

test('the lab opens from the menu and an experiment finishes in a real browser', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));

  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/');
  await page.getByRole('link', { name: 'Lab' }).click();
  await expect(page.getByText(/^Generated examples, not your games/)).toContainText('so far');
  await page.getByRole('button', { name: 'Step too far' }).click();
  await expect(page.getByRole('status')).toContainText('Training blew up', { timeout: 15_000 });

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBe(0);
  expect(errors).toEqual([]);
});
