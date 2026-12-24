import { expect, test } from '@playwright/test';
import { WHOLE } from './helpers';

test('a stuck player is offered a hint', async ({ page }) => {
  await page.clock.install();
  await page.goto('/');
  await page.getByRole('button', { name: /^Easy(?!\+)/ }).click();
  await expect(page.getByRole('grid')).toBeVisible();

  const offer = page.getByRole('region', { name: 'Hint offer' });
  await page.clock.runFor(10_000);
  await expect(offer).toHaveCount(0);
  await page.clock.runFor(140_000);
  await offer.getByRole('button', { name: 'Yes, show a hint' }).click();
  await expect(offer).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Hint', exact: true })).toBeVisible();
});

for (const height of [667, 568]) {
  test(`the offer is fully visible without scrolling on a 375x${height} phone`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height });
    await page.clock.install();
    await page.goto('/');
    await page.getByRole('button', { name: /^Easy(?!\+)/ }).click();
    await expect(page.getByRole('grid')).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.clock.runFor(150_000);
    for (const name of ['Yes, show a hint', 'No, thanks'])
      await expect(page.getByRole('button', { name })).toBeInViewport(WHOLE);
    // Nothing lies over the digits: a player who goes on without a hint can.
    for (const digit of await page.getByRole('group', { name: 'Digits' }).getByRole('button').all())
      await digit.click({ trial: true });

    await page.getByRole('button', { name: 'Yes, show a hint' }).click();
    await expect(page.getByRole('region', { name: 'Hint', exact: true })).toBeInViewport({
      // Scrolling lands on whole pixels, the panel does not.
      ratio: 0.99,
    });
  });
}
