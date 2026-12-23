import { expect, test } from '@playwright/test';

test('the ghost moves with the clock, waits while paused and survives a reload', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await page.clock.install();
  await page.goto('/');
  await page.getByRole('button', { name: /^Race a ghost/ }).click();
  await expect(page.getByRole('grid')).toBeVisible({ timeout: 20_000 });

  const race = page.getByRole('region', { name: 'Race' });
  const ghost = race.locator('.lane', { hasText: 'Ghost' });
  await expect(ghost).toContainText(/Ghost\s*0 of/);
  await page.clock.runFor(300_000);
  await expect(ghost).not.toContainText(/Ghost\s*0 of/);

  await page.getByRole('button', { name: 'Pause' }).click();
  const paused = await ghost.textContent();
  await page.clock.runFor(120_000);
  await expect(ghost).toHaveText(paused!);

  await page.reload();
  await page.getByRole('main').getByRole('button', { name: 'Resume' }).last().click();
  await expect(ghost).toHaveText(paused!);

  await page.clock.runFor(3 * 3600_000);
  await expect(race.getByRole('status')).toContainText('The ghost finished at');
  await expect(page.getByRole('grid')).toBeVisible();
});
