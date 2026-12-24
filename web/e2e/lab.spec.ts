import { expect, test } from '@playwright/test';
import { errorsOf, overflow } from './helpers';

test('the lab opens from the menu, and four walkers race down the map', async ({ page }) => {
  const errors = errorsOf(page);
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/');
  await page.getByRole('link', { name: 'Lab', exact: true }).click();
  await expect(page.getByText(/this is the map of a made-up player/)).toBeVisible();
  await page.getByRole('button', { name: 'Send them down' }).click();
  await expect(page.getByText(/got there first, in \d+ steps/)).toBeVisible({ timeout: 20_000 });
  expect(await overflow(page)).toBe(0);
  expect(errors).toEqual([]);
});

test('on a phone, what a setting changes stays in view while its slider moves', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/#models');
  await page.getByRole('button', { name: 'Lucky guess' }).click();
  const inside = page.getByRole('region', { name: 'Inside Detective' });
  const chance = inside.getByRole('listitem').filter({ hasText: 'your settings' });
  const before = await chance.textContent();
  for (const name of ['Learn', 'Slip', 'Guess', 'Known from the start']) {
    const slider = inside.getByRole('slider', { name });
    await slider.focus();
    await page.keyboard.press('ArrowLeft');
    await expect(chance).toBeInViewport({ ratio: 1 });
    // Neither under that strip nor under the menu at the bottom.
    const covered = await slider.evaluate((input) => {
      const { x, y, width, height } = input.getBoundingClientRect();
      return document.elementFromPoint(x + width / 2, y + height / 2) !== input;
    });
    expect(covered, `${name} is hidden`).toBe(false);
  }
  await expect(chance).not.toHaveText(before!);
  expect(await overflow(page)).toBe(0);
});

test('a little network learns and takes its exam in a real browser', async ({ page }) => {
  const errors = errorsOf(page);
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/#training');
  await page.getByRole('button', { name: 'Train it' }).click();
  await expect(page.getByRole('region', { name: 'Exam' })).toContainText(/\d+ of 100 points/, {
    timeout: 25_000,
  });
  expect(await overflow(page)).toBe(0);
  expect(errors).toEqual([]);
});
