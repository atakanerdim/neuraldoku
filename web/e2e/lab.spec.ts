import { expect, test } from '@playwright/test';
import { exampleGames } from '../src/profile/examplePlayer';
import { errorsOf, overflow, saveGames, WHOLE } from './helpers';

test('the lab opens from the menu, and four walkers race down the map', async ({ page }) => {
  const errors = errorsOf(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByRole('link', { name: 'Lab', exact: true }).click();
  await expect(page.getByText(/this is the map of a made-up player/)).toBeVisible();
  const race = page.getByRole('region', { name: 'Is there a faster way down?' });
  await race.getByRole('slider').scrollIntoViewIfNeeded();
  const start = race.getByRole('button', { name: 'Start somewhere else' });
  await start.press('Enter');
  await expect(race.getByRole('status')).toContainText('All four start at the top right.');
  await start.click({ position: { x: 40, y: 170 } });
  await expect(race.getByRole('status')).toContainText('All four start on the left.');
  await race.getByRole('button', { name: 'Send them down' }).click();
  // The map and the names of all four are on the screen together.
  await expect(race.getByRole('img')).toBeInViewport(WHOLE);
  for (const name of await race.getByRole('listitem').all())
    await expect(name).toBeInViewport(WHOLE);
  await expect(race.getByText(/got there first, in \d+ steps/)).toBeVisible({ timeout: 20_000 });
  await race.getByRole('button', { name: /^Momentum/ }).click();
  await expect(race.getByRole('img')).toHaveAccessibleName(/with the way of Momentum alone/);
  await page.setViewportSize({ width: 280, height: 640 });
  // The drawings follow the size of their boxes a moment later.
  await expect.poll(() => overflow(page)).toBe(0);
  expect(errors).toEqual([]);
});

test('the next round is picked in the lab, and played from there', async ({ page }) => {
  await page.goto('/#lab');
  await saveGames(page, exampleGames());
  await page.reload();
  const pick = page.getByRole('region', { name: 'How it picks your next round' });
  await expect(pick).toContainText('The trickiest move in it is');
  // As a component asks for it, whatever order the build gives to its styles and the general ones.
  const widths = await pick
    .locator('fieldset label')
    .evaluateAll((labels) => labels.map((label) => label.getBoundingClientRect().width));
  expect(Math.max(...widths) - Math.min(...widths)).toBeLessThan(1);

  await pick.getByRole('radio', { name: /^Mean/ }).check();
  // The picked tile flies over to the slip and leaves nothing behind.
  await page.waitForFunction(() => document.querySelector('body > span'));
  await expect(page.locator('body > span')).toHaveCount(0);
  await expect(pick).toContainText('The trickiest move in it is');
  await pick.getByRole('button', { name: /^Play round/ }).click();
  await expect(page.getByRole('grid')).toBeVisible();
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
    await expect(chance).toBeInViewport(WHOLE);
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
