import { expect, test } from '@playwright/test';

test('Doku moves with the clock, waits while paused and survives a reload', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await page.clock.install();
  await page.goto('/');
  await page.getByRole('button', { name: /^Race Doku/ }).click();
  await expect(page.getByRole('grid')).toBeVisible({ timeout: 20_000 });

  const lanes = page.getByRole('region', { name: 'You and Doku' });
  const its = lanes.getByText(/^\d+ of \d+$/).nth(1);
  await expect(its).toHaveText(/^0 of/);
  await page.clock.runFor(300_000);
  await expect(its).not.toHaveText(/^0 of/);

  await page.getByRole('button', { name: 'Pause' }).click();
  const paused = await its.textContent();
  await page.clock.runFor(120_000);
  await expect(its).toHaveText(paused!);

  await page.reload();
  await page.getByRole('button', { name: 'Go on' }).click();
  await expect(its).toHaveText(paused!);

  await page.clock.runFor(3 * 3600_000);
  await expect(lanes.getByRole('status')).toContainText('Doku finished at');
  await expect(page.getByRole('grid')).toBeVisible();
});
