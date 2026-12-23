import { expect, test } from '@playwright/test';

test('the profile fills from the game just played and fits a narrow screen', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/');

  await page.getByRole('link', { name: 'Profile' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'The model does not know you yet',
  );

  await page.getByRole('link', { name: 'Start a game' }).click();
  await page.getByRole('button', { name: /^Easy(?!\+)/ }).click();
  await page.getByRole('button', { name: 'Hint', exact: true }).click();
  await page.getByRole('button', { name: 'Why?' }).click();
  await page.getByRole('button', { name: 'Show the digit' }).click();
  await page.getByRole('button', { name: /^Place \d$/ }).click();

  await page.getByRole('link', { name: 'Profile' }).click();
  const skills = page.getByRole('region', { name: 'You, technique by technique' });
  // The only digit was placed with a hint: one attempt, no success.
  await expect(skills.getByRole('row').nth(1)).toContainText('Too little data yet');
  await expect(skills.getByRole('row').nth(1).getByRole('cell').nth(2)).toHaveText('0%');

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBe(0);
  expect(errors).toEqual([]);
});

test('the example player fills the profile without touching the records', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/#profile');

  await page.getByRole('link', { name: 'See an example player' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('the example player');
  await expect(page.getByText('Made-up player')).toBeInViewport();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBe(0);

  await page.getByRole('link', { name: 'Go to your own profile' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'The model does not know you yet',
  );
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'The model does not know you yet',
  );
  expect(errors).toEqual([]);
});
