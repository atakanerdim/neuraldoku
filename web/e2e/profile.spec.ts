import { expect, test } from '@playwright/test';
import { errorsOf, overflow, placeWithHint } from './helpers';

test('the page about the player fills from the game just played', async ({ page }) => {
  const errors = errorsOf(page);
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/');

  await page.getByRole('link', { name: 'You', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Who are you?');
  await expect(page.getByRole('list', { name: 'Kinds of moves', exact: true })).toHaveCount(0);

  await page.getByRole('link', { name: 'Play the first round' }).click();
  await page.getByRole('button', { name: /^Easy(?!\+)/ }).click();
  await placeWithHint(page);
  await page.getByRole('link', { name: 'Back to the start page' }).click();

  await page.getByRole('link', { name: 'You', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('What I know about you');
  await expect(page.getByRole('heading', { level: 2 }).first()).toHaveText(
    'This round turned over 1 card',
  );
  // The only digit was placed with a hint: one attempt, no success.
  const cards = page.getByRole('list', { name: 'Kinds of moves', exact: true });
  await expect(cards.getByRole('listitem')).toHaveCount(1);
  const verdicts = page.getByRole('region', { name: 'Where I was right and wrong' });
  await verdicts.getByText('Too early to say: 1 kind of move').click();
  await expect(verdicts.getByRole('listitem')).toHaveText(/Too early to say.*0% of 1 move/);
  // The card turns over once it is in view. After that nothing lies on its number.
  await cards.getByText(/^\d+%$/).click({ trial: true });
  await cards.getByRole('button').click();
  await expect(page.getByRole('dialog').getByRole('heading')).toBeVisible();

  expect(await overflow(page)).toBe(0);
  expect(errors).toEqual([]);
});

test('the example player fills the page without touching the records', async ({ page }) => {
  const errors = errorsOf(page);
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/#profile');

  await page.getByRole('link', { name: 'See an example player' }).click();
  const title = page.getByRole('heading', { level: 1 });
  await expect(title).toHaveText('What I know about the example player', { timeout: 15_000 });
  await expect(page.getByText('Made-up player')).toBeInViewport();
  expect(await overflow(page)).toBe(0);

  await page.getByRole('link', { name: 'Go to your own page' }).click();
  await expect(title).toHaveText('Who are you?');
  await page.reload();
  await expect(title).toHaveText('Who are you?');
  expect(errors).toEqual([]);
});
