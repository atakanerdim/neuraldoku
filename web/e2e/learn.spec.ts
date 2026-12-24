import { expect, test } from '@playwright/test';
import { errorsOf, overflow } from './helpers';

for (const viewport of [
  { width: 320, height: 568 },
  { width: 568, height: 320 },
]) {
  test(`the lesson leads into a first game at ${viewport.width}x${viewport.height}`, async ({
    page,
  }) => {
    const errors = errorsOf(page);
    await page.setViewportSize(viewport);
    await page.goto('/');
    await page.getByRole('link', { name: /^Never played sudoku/ }).click();
    const next = page.getByRole('button', { name: 'Next', exact: true });
    for (const digit of ['5', '9', '8']) {
      const key = page.getByRole('button', { name: digit, exact: true });
      await key.click();
      await next.click();
    }
    await page.getByRole('button', { name: 'Row 9, column 7' }).click();
    await page.getByRole('button', { name: 'Got it' }).click();
    expect(await overflow(page)).toBe(0);
    await page.getByRole('button', { name: 'Play an easy one' }).click();
    await expect(page.getByRole('gridcell')).toHaveCount(81);
    await expect(page.getByRole('heading', { level: 1, name: 'Easy' })).toBeAttached();
    expect(errors).toEqual([]);
  });
}

test.describe('on a touch screen', () => {
  test.skip(({ browserName }) => browserName === 'firefox', 'It cannot act as a phone.');
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('the button tapped last leaves the taps around it alone', async ({ page }) => {
    await page.goto('/#learn');
    for (const name of ['5', 'Next', '9', 'Next', '8', 'Next', 'Row 9, column 7', 'Got it'])
      await page.getByRole('button', { name, exact: true }).tap();
    // The same button, which leads on from here.
    await expect(page.getByRole('button', { name: 'Play an easy one' })).toBeVisible();
    await page.getByRole('link', { name: 'Back to the start page' }).tap({ timeout: 5000 });
    await expect(page.getByRole('region', { name: 'Round 1' })).toBeVisible();
  });
});
